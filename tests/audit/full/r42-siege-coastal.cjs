'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

const confirm = '#battleConfirmModal';
const arrival = '#siegeArrivalModal';
const report = '#battleModal';

async function openScenario(page, scenario) {
  if (scenario === '214') return start214ShuViaClicks(page);
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'190\')"]').click();
  await page.locator('[onclick="startAs(\'caocao\',\'190\')"]').click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function stage(page, mode) {
  return page.evaluate(mode => {
    const player = G.playerFac;
    const enemy = player === 'shu' ? 'wei' : 'liubei';
    const defends = ['defend', 'sortie', 'panel', 'ai-water-city', 'garrison-click'].includes(mode);
    const approaches = ({ q, r }) => {
      const neighbors = hexNeighbors(q, r).filter(({ col, row }) => !HEX_CITY[hkey(col, row)]);
      const water = neighbors.filter(({ col, row }) => isWaterHex(col, row)
        && getHexMoveCost(col, row, 'heavy', true) < 999);
      const land = neighbors.filter(({ col, row }) => !isWaterHex(col, row)
        && getHexMoveCost(col, row, 'heavy', false) < 999);
      return { land, water };
    };
    const city = Object.values(G.cities).find(city => {
      const hex = CITY_MAP[city.id];
      if (isWaterHex(hex.q, hex.r)) return false;
      const { land, water } = approaches(hex);
      return land.length && water.some(w => land.some(l => hexDist(w.col, w.row, l.col, l.row) === 1));
    });
    const { q, r } = CITY_MAP[city.id];
    const inside = { col: q, row: r };
    const { land: lands, water: waters } = approaches(CITY_MAP[city.id]);
    const water = waters.find(w => lands.some(l => hexDist(w.col, w.row, l.col, l.row) === 1));
    const land = lands.find(l => hexDist(l.col, l.row, water.col, water.row) === 1);
    const attackerFac = defends ? enemy : player;
    const defenderFac = defends ? player : enemy;
    city.fac = defenderFac;
    city.garrison = 700;
    city.siegeDecay = defends ? 0.35 : 0;
    G.diplo[attackerFac + '-' + defenderFac] = { status: 'enemy', rel: 0 };
    G.diplo[defenderFac + '-' + attackerFac] = { status: 'enemy', rel: 0 };
    const names = { shu: '赵云', wei: '曹仁', caocao: '曹仁', liubei: '关羽' };
    const army = (fac, position, status, troops) => Object.assign(createUnit({
      fac, spawnCityId: city.id, squads: [{ genName: names[fac], troops, maxTroops: troops, type: 'heavy', morale: 80 }],
    }), { hq: position.col, hr: position.row, status, mobilizingTurns: 0, _apRemaining: 12 });
    const outsideWater = ['water-city', 'water-flag', 'ai-water-city', 'intercept-land'].includes(mode);
    const alreadySieging = defends && mode !== 'ai-water-city';
    const attacker = army(attackerFac, outsideWater ? water : land, alreadySieging ? 'siege' : 'halt', 5200);
    const defenderPos = mode === 'intercept-water' ? water : mode === 'intercept-land' ? land : inside;
    const defender = army(defenderFac, defenderPos, defenderPos === inside ? 'garrison' : 'halt', 4200);
    if (alreadySieging) Object.assign(attacker, { siegeTarget: city.id, _siegeTurnCount: 3 });
    if (mode.startsWith('intercept')) defender._retreatedThisTurn = true;
    G.units = [attacker, defender];
    G.selUnitId = null;
    updateFog(G.playerFac);
    const center = hexToPixel(q, r);
    _mapScale = 3;
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    Math.random = () => 0.55;
    const calls = [];
    const observe = (name, original) => (...args) => {
      calls.push({ name, arg: name === 'resolveBattle' ? args[2] : null,
        sides: args.slice(0, 2).map(side => side.map(unit => ({
          id: unit.id, hex: [unit.hq, unit.hr], water: isUnitOnWater(unit),
        }))) });
      return original(...args);
    };
    resolveBattle = observe('resolveBattle', resolveBattle);
    resolveSiegeBattle = observe('resolveSiegeBattle', resolveSiegeBattle);
    resolveNavalBattle = observe('resolveNavalBattle', resolveNavalBattle);
    window.coastalAudit = { attacker, defender, city, calls, inside };
    invalidateCityCache();
    renderAll();
    return { attacker: attacker.id, defender: defender.id, city: city.id };
  }, mode);
}

function unit(page, id) {
  return page.locator("#unitsLayer g[onclick^=\"onUnitLeftClick('" + id + "',\"]");
}

async function clickCity(page) {
  const point = await page.evaluate(() => {
    const { inside: { col, row }, city } = window.coastalAudit;
    const { x, y } = hexToPixel(col, row);
    const p = new DOMPoint(x, y).matrixTransform(document.getElementById('mapRoot').getScreenCTM());
    for (const offset of [0, 8, 16, 24, -8, -16, -24]) {
      const point = { x: p.x, y: p.y + offset };
      const marker = document.elementFromPoint(point.x, point.y)?.closest('.city-g[data-city-id]');
      if (marker?.dataset.cityId === city.id) return point;
    }
    return { x: p.x + 20, y: p.y + 10 };
  });
  await page.mouse.click(point.x, point.y);
}

function snapshot(page) {
  return page.evaluate(() => {
    const { attacker, defender, city, calls } = window.coastalAudit;
    const battle = _currentBattleReport;
    return {
      units: [attacker, defender].map(unit => ({
        id: unit.id, hex: [unit.hq, unit.hr], terrain: getTerrainAt(unit.hq, unit.hr), water: isUnitOnWater(unit),
        troops: getUnitTroops(unit), ap: unit._apRemaining, status: unit.status,
        node: getUnitNodeId(unit), target: unit.siegeTarget ?? null, turns: unit._siegeTurnCount ?? 0,
      })),
      city: { owner: city.fac, garrison: city.garrison, decay: city.siegeDecay },
      report: battle && { type: battle.type, isNaval: !!battle.isNaval, atkWins: battle.atkWins,
        atkFac: battle.atkFac, defFac: battle.defFac, defTroops: battle.defTroops,
        defMult: battle.defMult ?? null },
      calls,
      logs: G.logs.slice(0, 6).map(entry => entry.msg),
    };
  });
}

async function controls(page, modal) {
  return page.locator(modal).evaluate(element => [...element.querySelectorAll('button,input')].map(control => ({
    label: control.textContent.trim() || control.id, disabled: control.disabled,
    visible: !!control.getClientRects().length,
  })));
}

async function runCase(page, mode) {
  const ids = await stage(page, mode);
  const before = await snapshot(page);
  let modal = confirm;
  let choice = '#bcBtnFight';
  if (mode === 'panel') {
    await clickCity(page);
    await page.getByRole('button', { name: /出城迎击/ }).click({ timeout: 5000 });
  } else if (mode === 'garrison-click') {
    await unit(page, ids.defender).click({ timeout: 5000 });
    await unit(page, ids.attacker).click({ timeout: 5000 });
  } else if (mode === 'defend' || mode === 'sortie') {
    assert.equal(await page.evaluate(() => {
      const { attacker, defender } = window.coastalAudit;
      const launched = aiInitiateBattle(attacker, defender);
      _showNextBattleConfirm();
      return launched;
    }), true);
    if (mode === 'sortie') choice = '#bcBtnRetreat';
  } else {
    await unit(page, ids.attacker).click({ timeout: 5000 });
    if (mode.startsWith('intercept') || mode === 'water-flag') {
      await unit(page, ids.defender).click({ timeout: 5000 });
    }
    else {
      await clickCity(page);
      modal = arrival;
      choice = mode === 'siege' ? 'button[onclick*="\'siege\'"]' : 'button[onclick*="\'attack\'"]';
    }
  }
  if (mode === 'water-city' || mode === 'water-flag') {
    await page.waitForFunction(() => !_marchAnimating);
    const after = await snapshot(page);
    assert.equal(await page.locator(arrival).isVisible(), false);
    assert.equal(await page.locator(confirm).isVisible(), false);
    assert.deepEqual(after.units[0].hex, before.units[0].hex);
    assert.deepEqual(after.calls, []);
    assert.equal(after.units[0].status, 'halt');
    assert.ok(after.logs.some(log => /无法直接围城/.test(log)), JSON.stringify(after));
    return { ids, before, after };
  }
  await page.locator(modal).waitFor({ timeout: 5000 });
  const options = await controls(page, modal);
  const heading = (await page.locator(modal === confirm ? '#bcLocation' : modal).innerText()).split('\n')[0];
  const atConfirm = await snapshot(page);
  await page.locator(modal).locator(choice).click({ timeout: 5000 });
  if (mode !== 'siege') await page.locator(report).waitFor({ timeout: 18000 });
  const after = await snapshot(page);
  assert.deepEqual(atConfirm.calls, []);
  if (mode === 'siege') {
    assert.deepEqual(after.calls, []);
    assert.deepEqual(after.city, before.city);
    assert.deepEqual([after.units[0].status, after.units[0].target], ['siege', ids.city]);
  } else if (mode === 'attack' || mode === 'defend') {
    assert.equal(after.calls[0].name, 'resolveSiegeBattle');
    assert.equal(after.report.type, 'siege');
    if (!after.report.atkWins && after.units[1].troops > 0) {
      assert.equal(after.units[1].status, 'garrison');
      assert.deepEqual(after.units[1].hex, before.units[1].hex);
      assert.equal(after.units[1].node, ids.city);
    }
  } else {
    assert.equal(after.calls[0].name, mode === 'intercept-water' ? 'resolveNavalBattle' : 'resolveBattle');
    assert.equal(after.report.type, 'battle');
    assert.equal(after.report.isNaval, mode === 'intercept-water');
  }
  return { ids, before, heading, options, atConfirm, after };
}

async function run() {
  const { browser, page, consoleCollector } = await launchGame('r42-siege-coastal', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    const cases = process.argv.slice(2);
    for (const entry of cases.length ? cases : [
      '214:water-city', '214:water-flag', '214:siege', '214:attack', '214:intercept-water', '214:intercept-land',
      '214:defend', '214:sortie', '214:panel', '214:garrison-click',
      '190:siege', '190:attack', '190:intercept-water',
    ]) {
      const [scenario, mode] = entry.split(':');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await openScenario(page, scenario);
      const state = await runCase(page, mode);
      console.log(JSON.stringify({ scenario, mode, ...state }));
    }
    consoleCollector.assertClean();
    console.log('PASS r42-siege-coastal');
  } finally {
    await browser.close();
  }
}

module.exports = { openScenario, stage, unit, clickCity, controls, snapshot };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
