'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const legacySave = battleCase('r133-core-legacy-save', async page => {
  const result = await page.evaluate(async () => {
    const { army, stage } = battleFixture;
    const stranded = army('wei', '张辽', 3000, { _noSupplyTurns: 4, _extraRations: 8, _siegeDebuff: .25 });
    const supplied = army('wei', '曹仁', 3000, { _noSupplyTurns: 0, _extraRations: 8 });
    stranded.squads[0]._fireDebuff = .5;
    stranded.id = 'u9000';
    stage(stranded, supplied);
    pushStatsSnapshot();
    const saved = await saveToSlot(1);
    const key = SAVE_KEY_PREFIX + 1;
    const raw = JSON.parse((await _store.get(key)).value);
    raw._pendingSiegeAftermath = 'xuchang';
    delete raw._wildGenDefs;
    delete raw.facIdentity;
    delete raw.__meta._statsHistory;
    delete raw.cities.xuchang.counties;
    delete raw.genNaturalDeathTurn;
    raw.__meta._unitIdCounter = 1;
    raw.factions.wei._eliminated = true;
    for (const fid of getScenarioFactions()) {
      if (fid !== 'shu') raw.factions[fid]._eliminated = true;
    }
    raw.factionRulers.wei = null;
    await _store.set(SAVE_KEY_PREFIX + 2, JSON.stringify(raw));
    const loaded = await loadFromSlot(2);
    const migrated = {
      scenario: G.scenarioId, identity: !!G.facIdentity.wei, wild: Object.keys(G._wildGenDefs).length > 0,
      aftermath: G._pendingSiegeAftermath, stats: _statsHistory.length, ages: Object.keys(G.genNaturalDeathTurn).length,
      counties: [Object.hasOwn(G.cities.xuchang, 'counties'), !!G.cities.chengdu.counties?.length],
      rations: G.units.map(u => u._extraRations ?? null),
      effects: [G.units[0]._siegeDebuff ?? null, G.units[0].squads[0]._fireDebuff ?? null],
      issued: newUnitId(), ending: document.getElementById('gameEndOverlay')?.textContent,
      winner: getFactionDef('shu').full,
    };
    const restored = await loadFromSlot(1);
    return { saved, loaded, migrated, restored, restoredStats: _statsHistory.length,
      restoredAftermath: G._pendingSiegeAftermath ?? null, counties: !!G.cities.xuchang.counties?.length };
  });
  assert.deepEqual([result.saved, result.loaded, result.restored, result.restoredStats,
    result.restoredAftermath, result.counties], [true, true, true, 1, null, true]);
  const state = result.migrated;
  assert.deepEqual([state.scenario, state.identity, state.wild, state.aftermath, state.stats],
    ['214', true, true, ['xuchang'], 0]);
  assert.ok(state.ages > 0);
  assert.deepEqual([state.counties, state.rations, state.effects, state.issued],
    [[false, true], [2, null], [null, null], 'u9001']);
  assert.ok(state.ending.includes(`${state.winner}横扫天下`));
});

const turnSettlement = battleCase('r133-core-turn-settlement', async page => {
  const result = await page.evaluate(async () => {
    const { army, stage, field, roll } = battleFixture;
    const nearCity = id => ({ col: CITY_MAP[id].q, row: CITY_MAP[id].r });
    const inCity = army('shu', '赵云', 5000, { pos: nearCity('chengdu') });
    const enemyCity = army('wei', '张辽', 5000, { pos: nearCity('jianye') });
    const idle = army('shu', '魏延', 5000, { pos: field });
    const tiny = army('wei', '曹仁', 1, { pos: nearCity('xuchang') });
    stage(inCity, enemyCity, idle, tiny);
    roll(.99);
    runAI = async () => {};
    processReinforcement = processUnitMovement = rollEventsV2 = () => {};
    G.diplo['wei-wu'].status = G.diplo['wu-wei'].status = 'neutral';
    G.turn = 36;
    const baseYear = G.year;
    G.selUnitId = tiny.id;
    enemyCity._starvWatch = { targetId: idle.id, expireTurn: G.turn };
    G._threatBonus = { wei: { shu: 10 } };
    G.courtDecrees = [{ fid: 'wei', buffKey: 'goldProd', effectVal: .25, expiresAt: 37 }];
    const bonuses = [];
    const production = processFacEconomy;
    processFacEconomy = () => {
      bonuses.push(G.factions.wei._postBuffs.goldProd);
      production();
    };
    const refresh = refreshPostBuffs;
    const refreshes = [];
    refreshPostBuffs = (fid, settling) => {
      if (fid === 'wei') refreshes.push(!!settling);
      return refresh(fid, settling);
    };
    const valid = G.generals.wei.find(g => GEN_BASE[g.name]?.deathCause === 'natural' && GEN_BASE[g.name].deathYear != null);
    Object.keys(G.genNaturalDeathTurn).forEach(name => { G.genNaturalDeathTurn[name] = 10000; });
    delete valid.birthYear;
    delete valid.deathYear;
    delete G.genNaturalDeathTurn[valid.name];
    const unknown = { ...valid, name: '缺失生年', role: 'general' };
    G.generals.wei.push(unknown);
    G.genLoyalty[unknown.name] = G.loyaltyAccum[unknown.name] = 100;
    G.genNaturalDeathTurn['已离场'] = 500;
    G.genPendingPool = [];
    G.cities.outdated = { ...G.cities.chengdu, id: 'outdated', name: '旧城记录' };
    G._victoryShown = true;
    await nextTurn();
    const held = G.turn;
    G._victoryShown = false;
    await nextTurn();
    const after = { turn: G.turn, year: G.year - baseYear, season: G.seasonIdx, held,
      removed: [G.selUnitId, G.units.includes(tiny)], statuses: [inCity.status, enemyCity.status, idle.status],
      path: idle.movePath, watch: !!enemyCity._starvWatch, threat: G._threatBonus,
      age: [G.genNaturalDeathTurn[valid.name], G.genNaturalDeathTurn[unknown.name] ?? null,
        G.genNaturalDeathTurn['已离场'] ?? null],
      bonuses: [bonuses[0], G.factions.wei._postBuffs.goldProd], refreshes: refreshes.slice(0, 2),
    };
    delete G.cities.outdated;
    return after;
  });
  assert.deepEqual([result.turn, result.year, result.season, result.held], [37, 1, 0, 36]);
  assert.deepEqual(result.removed, [null, false]);
  assert.deepEqual(result.statuses, ['garrison', 'halt', 'march']);
  assert.ok(result.path.length && result.path[0] !== 'outdated');
  assert.equal(result.watch, false);
  assert.deepEqual(result.threat, {});
  assert.deepEqual(result.age.slice(1), [null, null]);
  assert.ok(result.age[0] > result.turn);
  assert.ok(Math.abs(result.bonuses[0] - result.bonuses[1] - .25) < 1e-9);
  assert.deepEqual(result.refreshes, [true, false]);
});

const deferred = battleCase('r133-core-deferred-turns', async page => {
  const cancellation = await page.evaluate(async () => {
    const results = [];
    runAI = async () => {};
    rollEventsV2 = () => {};
    battleFixture.stage();
    const saved = await saveToSlot(1);
    const original = sleep;
    for (const phase of [350, 250]) {
      let count = 0;
      sleep = async ms => {
        if (ms === phase) {
          if (!await loadFromSlot(1)) throw new Error('could not reload saved game');
          count++;
        } else await original(ms);
      };
      const before = [G.turn, G.factions.wei.res.gold, _statsHistory.length];
      await nextTurn();
      results.push([count, before, [G.turn, G.factions.wei.res.gold, _statsHistory.length],
        document.getElementById('btnTurn').disabled, document.getElementById('turnOv').classList.contains('show')]);
    }
    sleep = original;
    // A completion queued inside the turn must defer intel until the siege choice is resolved.
    battleFixture.roll(.99);
    const city = G.cities.chengdu;
    const c = CITY_MAP[city.id];
    const pos = hexNeighbors(c.q, c.r).find(p => !isWaterHex(p.col, p.row) && !HEX_CITY[hkey(p.col, p.row)]);
    const besieger = battleFixture.army('wei', '张辽', 8000, { pos, status: 'siege', siegeTarget: city.id });
    battleFixture.stage(besieger);
    for (const key of ['wei-shu', 'shu-wei']) {
      Object.assign(G.diplo[key], { status: 'enemy', rel: -80, _warDeclaredTurn: G.turn });
    }
    G._pendingEnvoyIntel = [{ targetFid: 'wu', turn: G.turn }];
    const movement = processUnitMovement;
    processUnitMovement = () => {
      const moved = movement();
      Object.assign(besieger, { status: 'siege', siegeTarget: city.id });
      queueSiegeArrival(besieger.id, city.id);
      return moved;
    };
    window.coreArrivalStart = G.turn;
    return { saved, results };
  });
  assert.equal(cancellation.saved, true);
  for (const row of cancellation.results) assert.deepEqual(row, [1, row[1], row[1], false, false]);
  await page.locator('#btnTurn').click();
  const arrival = page.locator('#siegeArrivalModal');
  await arrival.waitFor();
  assert.deepEqual(await page.evaluate(() => [G.turn - coreArrivalStart, G._pendingEnvoyIntel.length, G._activeEnvoyIntel ?? null]),
    [1, 1, null]);
  const keepSiege = arrival.locator('button').nth(1);
  assert.match(await keepSiege.innerText(), /围而不攻/);
  await keepSiege.click();
  await arrival.waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => _pendingSiegeArrival), null);
});

const fastGuards = battleCase('r133-core-fast-guards', async page => {
  const result = await page.evaluate(async () => {
    battleFixture.stage();
    battleFixture.roll(.99);
    const start = G.turn;
    _marchAnimating = true;
    await fastForwardTurns(1);
    const marchHeld = G.turn === start && _fastForward === false;
    _marchAnimating = false;
    // Exercise cleanup even if the regular turn button is detached from this view.
    const button = document.getElementById('btnTurn');
    const parent = button.parentElement;
    const sibling = button.nextSibling;
    button.remove();
    const advance = nextTurn;
    nextTurn = async () => {
      parent.insertBefore(button, sibling);
      try { await advance(); } finally { button.remove(); }
    };
    const choices = [];
    const invalidated = { id: 'invalid', category: 'audit', name: '已失效', choices: () => [{ effect: () => choices.push('stale') }] };
    const repeatable = { id: 'repeatable', category: 'audit', cooldown: 4, name: '重复事件', icon: '◆',
      oneTime: false, choices: () => [{ effect: () => choices.push('valid') }] };
    rollEventsV2 = () => {
      const invalid = G.turn === start + 1;
      G._pendingEvent = { def: invalid ? invalidated : repeatable, fid: G.playerFac,
        ctx: invalid ? { city: { id: 'captured-city' } } : {} };
    };
    runAI = async () => { _pendingBattleAnimations.push({ kind: 'battle' }); };
    await fastForwardTurns(2);
    parent.insertBefore(button, sibling);
    nextTurn = advance;
    return { marchHeld, turns: G.turn - start, animations: _pendingBattleAnimations.length, choices,
      pending: G._pendingEvent, flags: [G._eventFired.invalid ?? null, G._eventFired.repeatable ?? null,
        G._eventCooldown.repeatable, _fastForward, document.getElementById('turnOv').classList.contains('show')] };
  });
  assert.deepEqual(result, { marchHeld: true, turns: 2, animations: 0, choices: ['valid'], pending: null,
    flags: [null, null, 4, false, false] });
});

const arrivalMetadata = battleCase('r133-core-arrival-metadata', async page => {
  const result = await page.evaluate(async () => {
    battleFixture.stage();
    const [first, second] = G.genPendingPool.filter(g => g._pendingFac === 'shu');
    const custom = { ...G.genPendingPool.find(g => g._pendingFac === 'wu'), _pendingFac: 'exile' };
    const arrivals = [first, second, custom];
    G.generals.exile = [];
    for (const g of arrivals) {
      g.minTurn = G.turn + 1;
      G.genStatBase[g.name] = { war: 123 };
      G.genAptExp[g.name] = { heavy: 7 };
    }
    G.genPendingPool = arrivals;
    const definitions = getFactionDef;
    getFactionDef = fid => fid === 'shu' && G.turn > 1 ? { ...definitions(fid), ruler: '刘备', declared: false } : definitions(fid);
    runAI = async () => {};
    // This field can be absent in a legacy snapshot. Stage the absence just before arrivals.
    const details = processGentry;
    processGentry = () => { details(); delete G.loyaltyAccum; };
    rollEventsV2 = () => {};
    await nextTurn();
    return arrivals.map((g, i) => ({ name: g.name, roster: G.generals[i < 2 ? 'shu' : 'exile'].some(p => p.name === g.name),
      stats: G.genStatBase[g.name].war, apt: G.genAptExp[g.name].heavy,
      bio: JSON.stringify(G.genChronicle[g.name]), notice: G.logs.some(entry => JSON.stringify(entry).includes(`${g.name}成年出仕`)) }));
  });
  for (const row of result) assert.deepEqual([row.roster, row.stats, row.apt, row.notice], [true, 123, 7, false]);
  assert.ok(result.slice(0, 2).every(row => row.bio.includes('刘备迎来新锐')));
  assert.ok(result[2].bio.includes('exile迎来新锐'));
});

const scenarioDefaults = battleCase('r133-core-scenario-defaults', async page => {
  const state = await page.evaluate(() => {
    const apply = applyScenario;
    const makeUnit = createUnit;
    let selected;
    let attempts = 0;
    createUnit = options => {
      ++attempts;
      if (attempts === 1) return null;
      if (attempts === 2) options.squads = [{ ...options.squads[0], genName: null }];
      return makeUnit(options);
    };
    applyScenario = id => {
      const m = apply(id);
      const regular = m.GENS_FULL.wei.find(g => g.name === '张辽');
      const wild = Object.values(G._wildGenDefs)[0];
      const detached = { ...regular, name: '无生平资料', birthYear: null, role: 'general' };
      selected = { active: regular.name, wild: wild.name, detached: detached.name, count: m.initialUnits.length };
      m.CITIES_DEF = m.CITIES_DEF.filter(city => city.id !== 'jianning');
      m.GENS_FULL.wei.push({ ...regular });
      m.GENS_FULL.legacy = [detached];
      G._wildGenDefs[regular.name] = { ...regular };
      delete m.initialMerit[regular.name];
      delete m.initialMerit[wild.name];
      m.initialPosts[detached.name] = '旧版未知官职';
      for (const city of m.CITIES_DEF.filter(c => c.fac === 'wei')) city.isCapital = false;
      m.initialRetainers[regular.name] = { count: 500, type: 'heavy' };
      return m;
    };
    initGame('214');
    return {
      absentCity: !G.cities.jianning, count: [attempts, G.units.length, selected.count],
      unnamedSquad: G.units.some(u => u.squads.some(sq => sq.genName === null)),
      merit: [G.genMerit[selected.active], G.genMerit[selected.wild]],
      activeBio: G.genChronicle[selected.active], unknownBio: G.genChronicle[selected.detached],
      invalid: [Object.hasOwn(G.genNaturalDeathTurn, selected.detached), Object.hasOwn(G.genPost, selected.detached)],
      retainers: G.genRetainers[selected.active],
      billeted: Object.values(G.cities).some(c => c.billetPool?.some(sq => sq.genName === selected.active)),
    };
  });
  assert.equal(state.absentCity, true);
  assert.deepEqual(state.count, [state.count[2], state.count[2] - 1, state.count[2]]);
  assert.equal(state.unnamedSquad, true);
  assert.deepEqual(state.merit, [20, 10]);
  assert.equal(state.activeBio.length, 1);
  assert.ok(JSON.stringify(state.activeBio).includes('仕于魏'));
  assert.equal(state.unknownBio.length, 1);
  assert.ok(JSON.stringify(state.unknownBio).includes('仕于legacy。'));
  assert.deepEqual(state.invalid, [false, false]);
  assert.deepEqual([state.retainers, state.billeted], [{ count: 500, type: 'heavy' }, false]);
});

const localAiSnapshot = battleCase('r133-core-local-ai-snapshot', async page => {
  const state = await page.evaluate(() => {
    const { army, stage, field } = battleFixture;
    const deployed = army('wei', '张辽', 1000, { status: 'halt' });
    const noSquads = { ...deployed, id: 'empty', squads: [] };
    const foe = army('shu', '赵云', 2000, { pos: field, status: 'halt' });
    stage(deployed, noSquads, foe);
    G.fog.wei[hkey(field.col, field.row)] = FOG_VISIBLE;
    G.cities.unmappedEnemy = { ...G.cities.chengdu, id: 'unmappedEnemy' };
    G.cities.unmappedOwn = { ...G.cities.xuchang, id: 'unmappedOwn' };
    BLDS.auditNoLevels = {};
    aiFrontierEnemyCities = () => ['chengdu', 'unmappedEnemy'];
    calcUnitAP = () => 0;
    const power = effectivePowerAgainst;
    effectivePowerAgainst = (self, target) => target === 'shu' ? { selfPow: 3000, targetPow: 0 } : power(self, target);
    _aiGetThreatMatrix = () => ({ threats: { shu: 12 } });
    const snapshot = getGameState('wei');
    delete G.cities.unmappedEnemy;
    const fogAfter = _buildFogEstimates('wei');
    return {
      cities: snapshot.cities.length,
      noBuilding: snapshot.cities.every(city => !city.can.split(',').includes('auditNoLevels')),
      armies: snapshot.armies.map(unit => [unit.leader, unit.mor, unit.targets ?? null]),
      power: snapshot.diplo.find(row => row.fid === 'shu').pow,
      threats: snapshot.threats.map(row => [row.fid, row.n, row.units.length]),
      fog: [snapshot.fog_estimates, fogAfter],
    };
  });
  assert.ok(state.cities > 0);
  assert.equal(state.noBuilding, true);
  assert.deepEqual(state.armies, [['张辽', 80, null], ['?', 50, null]]);
  assert.equal(state.power, 99);
  assert.deepEqual(state.threats, [['shu', 1, 1]]);
  assert.deepEqual(state.fog[0], state.fog[1]);
});

const eventGuards = battleCase('r133-core-event-guards', async page => {
  const result = await page.evaluate(() => {
    battleFixture.roll(0);
    const event = id => EVENT_DEFS.find(def => def.id === id);
    const horses = event('horse_trader');
    G.factions.wei.res.horses = 199;
    const lowStock = horses.condition('wei');
    G.factions.wei.res.horses = 200;
    const ampleStock = horses.condition('wei');
    const rebel = horses.condition('rebel');
    const penalty = G.reputation.wei;
    const flood = event('flood_siege').choices({ fid: 'wei', cityId: 'missing-city' })[0];
    flood.effect();
    calcFactionInfluence = () => ({ total: 0, factions: {} });
    const pressure = event('gentry_pressure').condition('wei');
    return [lowStock, ampleStock, rebel, G.reputation.wei === penalty, pressure];
  });
  assert.deepEqual(result, [{ horses: 199 }, false, false, true, false]);
});

async function run(launch) {
  for (const audit of [legacySave, turnSettlement, deferred, fastGuards, arrivalMetadata,
    scenarioDefaults, localAiSnapshot, eventGuards]) await audit(launch);
}

module.exports = { run };
