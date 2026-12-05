'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../visual_common');

const target = 'shangyong';
const aftermath = '#genericModal button[onclick^="_onSiegeAftermath"]';

async function start(page, scenario = '214', faction = 'wei') {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'' + scenario + '\')"]').click();
  await page.locator('[onclick="startAs(\'' + faction + '\',\'' + scenario + '\')"]').click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function snapshot(page, city = target) {
  return page.evaluate(id => {
    const city = G.cities[id];
    const ids = Object.keys(G.factions);
    if (!ids.includes('rebel')) ids.push('rebel');
    const count = Object.fromEntries(ids.map(fid => [fid, countFacCities(fid)]));
    const card = [...document.querySelectorAll('.fc.' + G.playerFac + ' .sr')]
      .find(row => row.firstChild?.textContent.includes('城池'));
    return {
      turn: G.turn,
      owner: city.fac,
      members: ids.filter(fid => Object.values(G.cities).filter(c => c.fac === fid).some(c => c.id === id)),
      count,
      history: G.cityHistory[id] ?? null,
      changes: G._cityChangeLog.filter(entry => entry.cityId === id),
      control: getKnownCityFac(G.playerFac, id),
      occupied: city.occupied,
      prefect: city.prefect,
      summary: G.factions[G.playerFac].cityCount,
      card: card?.querySelector('.sr-v')?.textContent ?? null,
      morale: city.morale,
      emperorHolder: G.emperor?.holder ?? null,
    };
  }, city);
}

function assertTransfer(before, after, from, to, city = target) {
  assert.equal(before.owner, from);
  assert.equal(after.owner, to);
  assert.deepEqual(after.members, [to]);
  assert.equal(after.count[from], before.count[from] - 1);
  assert.equal(after.count[to], before.count[to] + 1);
  const change = { turn: after.turn, cityId: city, from, to };
  assert.deepEqual(after.changes, [...before.changes, change]);
  assert.deepEqual(after.history, from === 'rebel' || to === 'rebel'
    ? before.history : { takenBy: to, fromFac: from, turn: after.turn });
  assert.equal(after.prefect, null);
}

async function setupSiege(page, faction, options = {}) {
  return page.evaluate(({ faction, cityId, garrison, decay, num, attackTroops }) => {
    const city = G.cities[cityId];
    const { q, r } = CITY_MAP[cityId];
    const near = hexNeighbors(q, r).filter(n => !HEX_CITY[hkey(n.col, n.row)]);
    const attackers = G.units.filter(u => u.fac === faction).slice(0, num);
    if (attackers.length !== num) throw new Error('Not enough source units for siege fixture');
    attackers.forEach((u, index) => {
      Object.assign(u, { hq: near[index].col, hr: near[index].row, status: 'siege',
        siegeTarget: cityId, hexPath: [], _siegeTurnCount: 0 });
      if (attackTroops) u.squads.forEach(s => {
        s.troops = s.maxTroops = attackTroops;
        s.morale = 100;
      });
    });
    city.garrison = garrison;
    city.siegeDecay = decay;
    if (city.fac !== 'rebel') {
      G.diplo[faction + '-' + city.fac].status = G.diplo[city.fac + '-' + faction].status = 'enemy';
    }
    G.fog[G.playerFac][hkey(q, r)] = FOG_VISIBLE;
    return attackers.map(u => u.id);
  }, { faction, cityId: target, garrison: 50, decay: 1, num: 1, attackTroops: 0, ...options });
}

async function fight(page, id, viaArrival = false) {
  if (viaArrival) {
    await page.evaluate(({ id, cityId }) => {
      const unit = G.units.find(u => u.id === id);
      const { q, r } = CITY_MAP[cityId];
      Object.assign(unit, { status: 'march', siegeTarget: null, hexPath: [{ col: q, row: r }] });
      processUnitMovement();
      _checkSiegeArrival();
    }, { id, cityId: target });
    await page.locator('#siegeArrivalModal button[onclick*="attack"]').click();
  } else {
    await page.evaluate(id => {
      G.selUnitId = id;
      switchTab('mil');
    }, id);
    await page.locator('button[onclick^="launchSiegeAttack"]').click();
    await page.locator('#bcBtnFight').click();
  }
  await page.locator('#battleModal button[onclick="closeBattleModal()"]').click({ timeout: 25000 });
  await page.locator(aftermath).first().waitFor();
}

async function setupContact(page, options = {}) {
  const [unit] = await setupSiege(page, 'wei', { attackTroops: 8000, ...options });
  return page.evaluate(({ unit, cityId }) => {
    const attacker = G.units.find(u => u.id === unit);
    const defender = G.units.find(u => u.fac === 'shu');
    const { q, r } = CITY_MAP[cityId];
    Object.assign(attacker, { status: 'halt', siegeTarget: null });
    Object.assign(defender, { hq: q, hr: r, status: 'garrison', hexPath: [] });
    defender.squads.forEach(sq => { sq.troops = sq.maxTroops = 100; });
    return attacker.id;
  }, { unit, cityId: target });
}

async function pickPacify(page) {
  await page.locator(aftermath).filter({ hasText: '安民' }).click();
}

async function advance(page) {
  const turn = await page.evaluate(() => G.turn);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(old => G.turn === old + 1 && !document.querySelector('#btnTurn').disabled, turn);
}

async function fastForwardOwnership(page) {
  const before = await snapshot(page);
  await page.evaluate(cityId => {
    window.__ownershipTrace = [];
    const siege = resolveSiegeBattle;
    resolveSiegeBattle = function(attackers, defenders, city, location) {
      const owner = city.fac;
      const fromConfirmation = _currentBattleConfirm?.siegeCity === city;
      const result = siege(attackers, defenders, city, location);
      if (city.id === cityId) {
        window.__ownershipTrace.push({ action: 'siege', turn: G.turn, owner, currentOwner: city.fac,
          attack: result?.atkFac, defense: result?.defFac, victory: result?.atkWins, occupation: city.occupied,
          fromConfirmation, retreated: attackers.filter(u => u._retreatedThisTurn).map(u => u.id) });
      }
      return result;
    };
    const gentry = _triggerGentryBetray;
    _triggerGentryBetray = function(id, faction) {
      const owner = G.cities[id].fac;
      const result = gentry(id, faction);
      if (id === cityId) window.__ownershipTrace.push({ action: 'gentry', turn: G.turn, owner, faction });
      return result;
    };
    const settle = _applySiegeAftermath;
    _applySiegeAftermath = function(id, faction, choice) {
      const morale = G.cities[id].morale;
      const gold = G.factions[faction].res.gold;
      const result = settle(id, faction, choice);
      if (id === cityId) window.__ownershipTrace.push({ action: choice, turn: G.turn, faction,
        morale, newMorale: G.cities[id].morale, gold, newGold: G.factions[faction].res.gold });
      return result;
    };
  }, target);
  await page.locator('.tab[onclick="switchTab(\'stats\')"]').click();
  await page.locator('#ffSelect').selectOption('5');
  await page.locator('#btnFastForward').click();
  await page.waitForFunction(turn => G.turn === turn + 5 && !document.querySelector('#btnFastForward').disabled,
    before.turn);
  const after = await snapshot(page);
  const firstTurn = before.turn + 1;
  const trace = await page.evaluate(() => window.__ownershipTrace);
  console.log('  快进操作跟踪', trace);
  console.log('  快进：魏实时/缓存/势力卡、上庸易手记录', after.count.wei, after.summary, after.card, after.changes);
  assert.equal(await page.locator(aftermath + ':visible').count(), 0);
  return { after, firstTurn, actions: trace.filter(action => action.turn === firstTurn) };
}

function assertFastForwardConquest({ after, firstTurn, actions }, fromConfirmation) {
  assert.deepEqual(actions.map(entry => entry.action), ['siege', 'pacify']);
  const [siege, pacify] = actions;
  assert.deepEqual([siege.attack, siege.defense, siege.victory, siege.fromConfirmation],
    ['wei', 'shu', true, fromConfirmation]);
  assert.equal(pacify.faction, 'wei');
  assert.equal(pacify.newMorale, Math.min(100, pacify.morale + 10));
  assert.equal(after.owner, 'wei');
  assert.deepEqual(after.changes.filter(change => change.turn === firstTurn),
    [{ turn: firstTurn, cityId: target, from: 'shu', to: 'wei' }]);
}

const cases = {
  'start-save': async page => {
    await start(page, '190', 'caocao');
    const baseline = await page.evaluate(() => ({
      owners: Object.fromEntries(Object.entries(G.cities).map(([id, c]) => [id, c.fac])),
      definitions: Object.fromEntries(CITIES_DEF.map(c => [c.id, c.fac])),
      summaries: Object.fromEntries(getScenarioFactions().map(id => [id, [countFacCities(id), G.factions[id].cityCount]])),
    }));
    assert.equal(Object.keys(baseline.owners).length, 55);
    assert.deepEqual(baseline.owners, baseline.definitions);
    for (const [actual, summary] of Object.values(baseline.summaries)) assert.equal(summary, actual);
    await saveSlot(page, 1);
    page = await reopenSlot(page, 1);
    assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.entries(G.cities).map(([id, c]) => [id, c.fac]))),
      baseline.owners);
  },
  'manual-save': async page => {
    await start(page);
    await saveSlot(page, 1);
    const [unit] = await setupSiege(page, 'wei');
    const before = await snapshot(page);
    await fight(page, unit);
    const occupied = await snapshot(page);
    assertTransfer(before, occupied, 'shu', 'wei');
    assert.equal(occupied.control, 'wei');
    console.log('  同旬处置窗口：魏实时/缓存/势力卡', occupied.count.wei, occupied.summary, occupied.card);
    await saveSlot(page, 2);
    page = await reopenSlot(page, 2);
    await page.locator(aftermath).first().waitFor();
    assert.deepEqual(await snapshot(page), occupied);
    await pickPacify(page);
    const settled = await snapshot(page);
    assert.deepEqual(settled.changes, occupied.changes);
    assert.equal(settled.owner, 'wei');
    await page.evaluate(() => _onSiegeAftermath('shangyong', 'wei', 'pacify'));
    assert.deepEqual(await snapshot(page), settled);
    await saveSlot(page, 3);
    page = await reopenSlot(page, 3);
    assert.equal(await page.locator(aftermath + ':visible').count(), 0);
    assert.deepEqual(await snapshot(page), settled);
    await advance(page);
    const advanced = await snapshot(page);
    assert.equal(advanced.summary, advanced.count.wei);
    assert.equal(advanced.card, String(advanced.count.wei));
    assert.deepEqual(advanced.changes, settled.changes);
    page = await reopenSlot(page, 1);
    const restored = await snapshot(page);
    assert.equal(restored.owner, 'shu');
    assert.deepEqual(restored.changes, []);
  },
  'manual-city-card': async page => {
    await start(page);
    const [unit] = await setupSiege(page, 'wei');
    await fight(page, unit);
    await pickPacify(page);
    const sameTurn = await snapshot(page);
    await saveSlot(page, 1);
    page = await reopenSlot(page, 1);
    const reloaded = await snapshot(page);
    const facts = state => [state.turn, state.owner, state.count.wei, state.summary, state.card];
    console.log('  处置后与重新读档：旬/归属/魏实时/缓存/势力卡', facts(sameTurn), facts(reloaded));
    assert.equal(sameTurn.owner, 'wei');
    assert.equal(reloaded.owner, 'wei');
    assert.deepEqual([sameTurn.card, reloaded.card], [String(sameTurn.count.wei), String(reloaded.count.wei)],
      '势力卡的同旬及读档城数应与实时归属一致');
  },
  'arrival': async page => {
    await start(page);
    const [unit] = await setupSiege(page, 'wei');
    const before = await snapshot(page);
    await fight(page, unit, true);
    assertTransfer(before, await snapshot(page), 'shu', 'wei');
    await pickPacify(page);
    assert.deepEqual((await snapshot(page)).changes, [{ turn: before.turn, cityId: target, from: 'shu', to: 'wei' }]);
  },
  'gentry': async page => {
    await start(page);
    const [unit] = await setupSiege(page, 'wei', { garrison: 2000, decay: 0 });
    await page.evaluate(cityId => {
      G.cities[cityId].counties.filter(c => c.popShare >= .2).forEach(c => { c.loyalty = 0; });
    }, target);
    const before = await snapshot(page);
    await advance(page);
    const after = await snapshot(page);
    assertTransfer(before, after, 'shu', 'wei');
    assert.equal(after.occupied, 12);
    assert.equal(after.summary, after.count.wei);
    assert.equal(after.card, String(after.count.wei));
    assert.equal(await page.evaluate(id => G.units.find(u => u.id === id).status, unit), 'garrison');
    assert.equal(await page.locator(aftermath + ':visible').count(), 0);
    await page.evaluate(() => fastForwardTurns(1));
    assert.deepEqual((await snapshot(page)).changes, after.changes);
  },
  'rebellion-recapture': async page => {
    await start(page);
    await page.evaluate(cityId => {
      const city = G.cities[cityId];
      city.morale = 0;
      city.garrison = 0;
      const rng = Math.random;
      Math.random = () => 0;
      try { checkRebellions(); } finally { Math.random = rng; }
    }, target);
    const rebel = await snapshot(page);
    assert.equal(rebel.owner, 'rebel');
    assert.deepEqual(rebel.members, ['rebel']);
    assert.deepEqual(rebel.changes, [{ turn: rebel.turn, cityId: target, from: 'shu', to: 'rebel' }]);
    assert.equal(rebel.history, null);
    await page.evaluate(() => checkRebellions());
    assert.deepEqual((await snapshot(page)).changes, rebel.changes);
    const [unit] = await setupSiege(page, 'wei');
    await fight(page, unit);
    const recaptured = await snapshot(page);
    assertTransfer(rebel, recaptured, 'rebel', 'wei');
    assert.equal(recaptured.occupied, 3);
  },
  'normal-ai': async page => {
    await start(page, '214', 'wu');
    const units = await setupSiege(page, 'wei', { num: 2, attackTroops: 8000 });
    const before = await snapshot(page);
    await page.evaluate(() => aiDoSiege('wei'));
    const after = await snapshot(page);
    assertTransfer(before, after, 'shu', 'wei');
    assert.equal(await page.evaluate(id => _battleReports.filter(report => report.cityName === G.cities[id].name).length, target), 1);
    assert.deepEqual(await page.evaluate(ids => ids.map(id => G.units.find(u => u.id === id).status), units),
      ['garrison', 'garrison']);
    await page.evaluate(() => aiDoSiege('wei'));
    assert.deepEqual((await snapshot(page)).changes, after.changes);
  },
  'contact-ai': async page => {
    await start(page, '214', 'wu');
    const unit = await setupContact(page);
    const before = await snapshot(page);
    const result = await page.evaluate(id => {
      const attacker = G.units.find(u => u.id === id);
      return [aiInitiateBattle(attacker), aiInitiateBattle(attacker),
        _battleReports.map(report => [report.type, report.atkWins])];
    }, unit);
    assert.deepEqual(result, [true, false, [['siege', true]]]);
    assertTransfer(before, await snapshot(page), 'shu', 'wei');
  },
  'defender': async page => {
    await start(page, '214', 'shu');
    const unit = await setupContact(page);
    const before = await snapshot(page);
    assert.equal(await page.evaluate(id => aiInitiateBattle(G.units.find(u => u.id === id)), unit), true);
    await page.locator('#bcBtnFight').filter({ hasText: '坚守城池' }).click();
    await page.locator('#battleModal button[onclick="closeBattleModal()"]').click({ timeout: 25000 });
    assertTransfer(before, await snapshot(page), 'shu', 'wei');
    assert.equal(await page.locator(aftermath + ':visible').count(), 0);
  },
  'fast-forward': async page => {
    await start(page);
    await setupContact(page);
    assertFastForwardConquest(await fastForwardOwnership(page), false);
  },
  'fast-forward-contact': async page => {
    await start(page);
    await setupContact(page, { garrison: 40000 });
    assertFastForwardConquest(await fastForwardOwnership(page), true);
  },
  'fast-forward-siege-loss': async page => {
    await start(page);
    const unit = await setupContact(page);
    await page.evaluate(cityId => {
      const firstTurn = G.turn + 1;
      const siege = aiDoSiege;
      aiDoSiege = function(faction) {
        // 接敌已入队时才加强城防，确保即时攻城仍会发起并败退。
        if (faction === 'wei' && G.turn === firstTurn) {
          Object.assign(G.cities[cityId], { garrison: 100000, siegeDecay: 1 });
        }
        return siege(faction);
      };
    }, target);
    const { after, firstTurn, actions } = await fastForwardOwnership(page);
    assert.deepEqual(actions.map(entry => entry.action), ['siege']);
    const [siege] = actions;
    assert.deepEqual([siege.attack, siege.defense, siege.victory, siege.fromConfirmation],
      ['wei', 'shu', false, false]);
    assert.deepEqual(siege.retreated, [unit]);
    assert.deepEqual(after.changes.filter(change => change.turn === firstTurn), []);
  },
  'siege-loss': async page => {
    await start(page);
    const [unit] = await setupSiege(page, 'wei', { garrison: 18000, decay: 0, attackTroops: 50 });
    const before = await snapshot(page);
    await page.evaluate(id => launchSiegeAttack(id), unit);
    await page.locator('#bcBtnFight').click();
    await page.locator('#battleModal button[onclick="closeBattleModal()"]').waitFor({ timeout: 25000 });
    assert.deepEqual(await page.evaluate(() => [_currentBattleReport.type, _currentBattleReport.atkWins]),
      ['siege', false]);
    await page.locator('#battleModal button[onclick="closeBattleModal()"]').click();
    const after = await snapshot(page);
    assert.equal(after.owner, before.owner);
    assert.deepEqual(after.count, before.count);
    assert.deepEqual(after.changes, before.changes);
    assert.equal(await page.locator(aftermath + ':visible').count(), 0);
  },
  'rebel-ai': async page => {
    await start(page);
    const before = await snapshot(page);
    await page.evaluate(cityId => {
      const city = G.cities[cityId];
      const { q, r } = CITY_MAP[cityId];
      const near = hexNeighbors(q, r).find(n => !HEX_CITY[hkey(n.col, n.row)]);
      city.garrison = 50;
      city.siegeDecay = 1;
      G.units.push({
        id: 'rebel_ownership_fixture', fac: 'rebel', status: 'siege', siegeTarget: cityId,
        hq: near.col, hr: near.row, rebelOrigin: cityId, _siegeTurnCount: 1, hexPath: [], movePath: [],
        squads: [{ genName: '叛军', type: 'light', troops: 8000, maxTroops: 8000, morale: 100, _rebelCom: 50 }],
      });
      runRebelAI();
    }, target);
    const after = await snapshot(page);
    assertTransfer(before, after, 'shu', 'rebel');
    assert.equal(await page.evaluate(id => _battleReports.filter(report => report.cityName === G.cities[id].name).length, target), 1);
    await page.evaluate(() => runRebelAI());
    assert.deepEqual((await snapshot(page)).changes, after.changes);
  },
};

async function main() {
  const requested = process.argv.slice(2);
  const keys = requested.length ? requested : Object.keys(cases);
  let failed = 0;
  for (const name of keys) {
    assert.ok(Object.hasOwn(cases, name), 'Unknown case: ' + name);
    const { browser, page } = await launchGame('ownership');
    try {
      await cases[name](page);
      console.log('PASS ' + name);
    } catch (error) {
      failed++;
      console.error('FAIL ' + name + '\n' + error.stack);
    } finally {
      await browser.close();
    }
  }
  console.log('ownership: ' + (keys.length - failed) + '/' + keys.length + ' passed');
  process.exitCode = failed ? 1 : 0;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
