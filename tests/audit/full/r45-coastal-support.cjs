'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { openScenario, stage, unit, clickCity, snapshot } = require('./r42-siege-coastal.cjs');

const arrival = '#siegeArrivalModal';
const confirm = '#battleConfirmModal';

async function addSupport(page, { lead, order }) {
  return page.evaluate(({ lead, order }) => {
    const { attacker, defender, city } = window.coastalAudit;
    if (order === 'solo') return null;
    const target = CITY_MAP[city.id];
    const supportWater = lead === 'land';
    const tile = hexNeighbors(target.q, target.r).find(({ col, row }) =>
      !HEX_CITY[hkey(col, row)] && isWaterHex(col, row) === supportWater &&
      getHexMoveCost(col, row, 'heavy', supportWater) < 999 &&
      hexDist(col, row, attacker.hq, attacker.hr) === 1
    );
    if (!tile) throw new Error('No adjacent opposite-terrain support position');
    const support = Object.assign(createUnit({
      fac: attacker.fac,
      spawnCityId: city.id,
      squads: [{ genName: '魏延', troops: 5000, maxTroops: 5000, type: 'heavy', morale: 80 }],
    }), { hq: tile.col, hr: tile.row, status: 'halt', mobilizingTurns: 0, _apRemaining: 12 });
    G.units = order === 'support-first' ? [support, attacker, defender] : [attacker, support, defender];
    window.coastalAudit.support = support;
    updateFog(G.playerFac);
    renderAll();
    return { id: support.id, hex: [support.hq, support.hr], water: isUnitOnWater(support) };
  }, { lead, order });
}

async function runCase(page, { lead, order, target, wait }) {
  const ids = await stage(page, lead === 'water' ? 'water-city' : 'attack');
  const support = await addSupport(page, { lead, order });
  const before = await snapshot(page);

  await unit(page, ids.attacker).click({ timeout: 5000 });
  if (target === 'flag') await unit(page, ids.defender).click({ timeout: 5000 });
  else await clickCity(page);

  const result = { lead, order, target, wait, city: ids.city, leadHex: before.units[0].hex, support };
  if (lead === 'water') {
    // The log is emitted by the actual instant march handler before the animation lock is released.
    await page.waitForFunction(() => !_marchAnimating && G.logs.some(log => /无法直接围城/.test(log.msg)));
    const after = await snapshot(page);
    assert.equal(await page.locator(arrival).isVisible(), false);
    assert.equal(await page.locator(confirm).isVisible(), false);
    assert.deepEqual(after.units, before.units);
    assert.deepEqual(after.city, before.city);
    assert.deepEqual(after.calls, []);
    return { ...result, outcome: 'blocked', log: after.logs.find(log => /无法直接围城/.test(log)) };
  }

  const expectedOrder = order === 'solo' ? [ids.attacker] : order === 'support-first'
    ? [support.id, ids.attacker] : [ids.attacker, support.id];
  const modal = page.locator(arrival);
  await modal.waitFor({ timeout: 5000 });
  const arrivalText = await modal.innerText();
  const arrivalTroops = arrivalText.match(/攻方兵力\s+([^\s]+)/)?.[1];
  const arrivalRoster = await modal.evaluate(el => el._ctx.attackers.map(army => army.id));
  assert.deepEqual(arrivalRoster, expectedOrder);
  assert.match(arrivalText, /赵云部 兵临/);
  assert.equal(arrivalTroops?.replace(/,/g, ''), support ? '1.0万' : '5200');
  let shownTurns = null;
  let actualTurns = null;
  if (wait) {
    await modal.getByRole('button', { name: /围而不攻/ }).click();
    await unit(page, ids.attacker).click({ timeout: 5000 });
    await page.locator('button[onclick="launchSiegeAttack(\'' + ids.attacker + '\')"]').click({ timeout: 5000 });
    await page.locator(confirm).waitFor({ timeout: 5000 });
    shownTurns = Number((await page.locator('#bcPlayerContent').innerText()).match(/已围城(\d+)旬/)?.[1]);
    actualTurns = (await snapshot(page)).units[0].turns;
    assert.equal(actualTurns, 1);
    assert.equal(shownTurns, actualTurns, order + ' should show the besieger’s own count');
    await page.locator('#bcBtnFight').click();
  } else {
    await modal.getByRole('button', { name: /直接攻城/ }).click();
  }

  await page.locator('#battleModal').waitFor({ timeout: 18000 });
  const after = await snapshot(page);
  const battle = await page.evaluate(() => {
    const r = _currentBattleReport;
    return { type: r.type, atkWins: r.atkWins, troops: r.atkTroops, losses: [r.atkLost, r.defLost],
      attackerIds: r._atkUnitIds };
  });
  assert.deepEqual(after.calls.map(call => call.name), ['resolveSiegeBattle', 'resolveBattle']);
  assert.equal(after.calls[1].arg, 'plain');
  assert.deepEqual(after.calls[0].sides[0].map(army => army.id), expectedOrder);
  assert.deepEqual(battle.attackerIds, expectedOrder);
  assert.equal(battle.type, 'siege');
  if (wait) assert.ok(after.logs.some(msg => /攻城战：赵云部 攻城/.test(msg)), after.logs.join(' '));
  assert.equal(battle.troops, support ? 10200 : 5200);
  return { ...result, arrivalTroops, actualTurns, shownTurns, battle, calls: after.calls,
    defenderTroops: after.report.defTroops, cityOwner: after.city.owner };
}

async function run() {
  const { browser, page, consoleCollector } = await launchGame('r45-coastal-support', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    const matrix = [];
    for (const lead of ['land', 'water']) {
      for (const target of ['city', 'flag']) {
        for (const order of ['lead-first', 'support-first']) {
          matrix.push({ lead, target, order, wait: false });
        }
      }
    }
    matrix.push(
      { lead: 'land', target: 'city', order: 'solo', wait: false },
      { lead: 'land', target: 'city', order: 'lead-first', wait: true },
      { lead: 'land', target: 'city', order: 'support-first', wait: true },
    );
    for (const test of matrix) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await openScenario(page, '214');
      console.log(JSON.stringify(await runCase(page, test)));
    }
    consoleCollector.assertClean();
    console.log('PASS r45-coastal-support');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
