'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const battleDeath = battleCase('r128-heir-battle', async page => {
  const result = await page.evaluate(async () => {
    const fid = 'shu';
    const ruler = getFactionRuler(fid);
    const city = G.cities.chengdu;
    const cities = Object.values(G.cities).filter(c => c.fac === fid);
    G.generals[fid] = G.generals[fid].filter(g => g.name === ruler);
    G.genPendingPool.push({name: '延迟出场武将', _pendingFac: fid, minTurn: G.turn + 1});
    const { army, stage, roll } = battleFixture;
    const commander = army(fid, ruler, 1000);
    const remnant = army(fid, '乡勇', 700);
    const bystander = army('wei', '张辽', 1000, {status: 'siege', siegeTarget: city.id});
    stage(commander, remnant, bystander);
    G.selUnitId = remnant.id;
    city.prefect = ruler;
    city.billetPool = [{genName: ruler, troops: 500}];
    city.siegeDecay = 0.5;
    G.factions[fid].strategist = ruler;
    G.diplo['wei-shu'] = {status: 'vassal', suzerain: 'shu', rel: 95};
    G.diplo['shu-wei'] = {...G.diplo['wei-shu']};
    G.claims = {'wei-shu': {type: 'revenge'}, 'wei-wu': {type: 'revenge'}};
    G._tradeAgreements = [{factions: ['wei', 'shu']}, {factions: ['wei', 'wu']}];
    G._eventPromises = [{fid, genName: ruler}, {fid: 'wei', genName: '张辽'}];
    const envoyVisit = EVENT_DEFS.find(event => event.id === 'envoy_visit');
    const envoyEvent = targetFid => ({def: envoyVisit, fid: 'wei', ctx: {fid: 'wei', targetFid, targetName: targetFid}});
    G._eventQueue = [envoyEvent(fid), envoyEvent('wu')];
    _showEventToPlayer(envoyEvent(fid));
    _pendingPeaceOffer = {from: fid, to: 'wei'};
    _pendingVassalOffer = {vassal: 'wei', suzerain: fid};
    _pendingSiegeArrival = {unitId: bystander.id, cityId: city.id};
    G._pendingEnvoyIntel = [{targetFid: fid, turn: G.turn}, {targetFid: 'wu', turn: G.turn}];
    G._activeEnvoyIntel = {targetFid: fid, text: '旧情报'};

    GEN_MAP['张辽'].war = 100;
    GEN_MAP[ruler].war = 10;
    G.genWounded[ruler] = G.turn + 1;
    const random = Math.random;
    roll(0.5, 0, 0);
    const duel = resolveDuel('张辽', ruler, 'active');
    Math.random = random;
    const state = () => ({
      dead: G.deadGenerals.has(ruler), ruler: getFactionRuler(fid), eliminated: G.factions[fid]._eliminated,
      stats: [G.factions[fid].cityCount, G.factions[fid].totalTroops, G.factions[fid].totalPop],
      active: G.generals[fid].length, strategist: G.factions[fid].strategist,
      cities: cities.map(({id}) => {
        const c = G.cities[id];
        return [c.fac, c.prefect, c.garrison, c.billetPool.length, c.siegeDecay];
      }),
      units: G.units.map(u => [u.id, u.status, u.siegeTarget, getUnitTroops(u)]), selected: G.selUnitId,
      diplomacy: Object.keys(G.diplo).filter(key => key.split('-').includes(fid)),
      claims: Object.keys(G.claims), trade: G._tradeAgreements.map(a => a.factions),
      promises: G._eventPromises.map(p => p.fid),
      delayed: G.genPendingPool.some(g => g._pendingFac === fid),
      peace: _pendingPeaceOffer, vassal: _pendingVassalOffer, siegeArrival: _pendingSiegeArrival,
      reports: G._pendingEnvoyIntel.map(r => r.targetFid), activeReport: G._activeEnvoyIntel,
    });
    const before = state();
    const events = [G._pendingEvent, G._eventQueue.map(e => e.ctx.targetFid)];
    _deserializeG(_serializeG());
    const after = state();
    const restoredEvent = G._pendingEvent?.ctx.targetFid;
    _clearPendingEvent();
    G._pendingEnvoyIntel = [];
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(e => [e.id, 100]));
    const start = G.turn;
    await fastForwardTurns(2);
    const continuation = state();
    return {duel: duel.duelKillResult, ruler, before, after, events, restoredEvent,
      bystander: bystander.id, cityCount: cities.length, turns: G.turn - start,
      continuation: [continuation.eliminated, continuation.active, continuation.diplomacy,
        continuation.cities.map(c => c[0]), continuation.stats]};
  });

  assert.deepEqual(result.duel, {loser: result.ruler, result: 'dead'});
  assert.ok(result.cityCount > 0);
  assert.deepEqual(result.before, {
    dead: true, ruler: null, eliminated: true, stats: [0, 0, 0], active: 0, strategist: null,
    cities: Array.from({length: result.cityCount}, () => ['none', null, 0, 0, 0]),
    units: [[result.bystander, 'halt', null, 1000]], selected: null, diplomacy: [],
    claims: ['wei-wu'], trade: [['wei', 'wu']], promises: ['wei'], delayed: false,
    peace: null, vassal: null, siegeArrival: null, reports: ['wu'], activeReport: null,
  });
  assert.deepEqual(result.after, result.before);
  assert.deepEqual(result.events, [null, ['wu']]);
  assert.equal(result.restoredEvent, 'wu');
  assert.equal(result.turns, 2);
  assert.deepEqual(result.continuation, [true, 0, [], Array(result.cityCount).fill('none'), [0, 0, 0]]);
});

const naturalDeath = battleCase('r128-heir-natural-fast-forward', async page => {
  const result = await page.evaluate(async () => {
    const fid = G.playerFac;
    const ruler = getFactionRuler(fid);
    const start = G.turn;
    const cities = Object.values(G.cities).filter(c => c.fac === fid).map(c => c.id);
    G.generals[fid] = G.generals[fid].filter(g => g.name === ruler);
    G.genNaturalDeathTurn[ruler] = start + 1;
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(e => [e.id, 100]));
    runAI = async () => {};
    await fastForwardTurns(4);
    const result = {turns: G.turn - start, dead: G.deadGenerals.has(ruler), ruler: getFactionRuler(fid),
      eliminated: G.factions[fid]._eliminated, defeat: G._defeatShown,
      neutral: cities.every(id => G.cities[id].fac === 'none'),
      troops: G.units.filter(u => u.fac === fid).length};
    return result;
  });
  assert.deepEqual(result, {turns: 1, dead: true, ruler: null, eliminated: true, defeat: true, neutral: true, troops: 0});
  await page.locator('#gameEndOverlay').waitFor();
  assert.match(await page.locator('#gameEndOverlay').innerText(), /君主已亡，无人继位/);
  const restored = await page.evaluate(async () => {
    const turn = G.turn;
    _deserializeG(_serializeG());
    await nextTurn();
    await fastForwardTurns(2);
    return [G.turn === turn, getFactionRuler(G.playerFac), document.querySelectorAll('#gameEndOverlay').length];
  });
  assert.deepEqual(restored, [true, null, 1]);
});

const siegeDeath = battleCase('r128-heir-during-siege', async page => {
  const result = await page.evaluate(() => {
    const fid = 'shu';
    const rival = 'wu';
    const ruler = getFactionRuler(fid);
    const city = G.cities.chengdu;
    const otherCities = Object.values(G.cities).filter(c => c.fac === fid && c !== city);
    const {army, stage, roll} = battleFixture;
    const {q, r} = CITY_MAP[city.id];
    const attacker = army(rival, '周泰', 6000, {status: 'siege', siegeTarget: city.id});
    const defender = army(fid, ruler, 1000, {status: 'garrison', pos: {col: q, row: r}});
    stage(attacker, defender);
    G.generals[fid] = G.generals[fid].filter(g => g.name === ruler);
    city.garrison = 0;
    GEN_MAP['周泰'].war = 100;
    GEN_MAP[ruler].war = 10;
    G.genWounded[ruler] = G.turn + 1;
    tryPassiveDuel = () => resolveDuel('周泰', ruler, 'passive');
    roll(0.1);
    const report = resolveSiegeBattle([attacker], [defender], city, city.name);
    return {duel: report.passiveDuel.duelKillResult?.result, won: report.atkWins,
      city: city.fac, attacker: [attacker.status, getUnitNodeId(attacker)],
      dispersed: !G.units.includes(defender), otherNeutral: otherCities.length > 0 && otherCities.every(c => c.fac === 'none')};
  });
  assert.deepEqual(result, {duel: 'dead', won: true, city: 'wu', attacker: ['garrison', 'chengdu'], dispersed: true, otherNeutral: true});
});

const normalSuccession = battleCase('r128-heir-succession', async page => {
  const result = await page.evaluate(async () => {
    const fid = G.playerFac;
    const dead = getFactionRuler(fid);
    const candidates = G.generals[fid].filter(g => g.name !== dead);
    const relatives = candidates.filter(g => _isClanRoyalty(g.name, fid, dead));
    const unrelated = candidates.find(g => !relatives.includes(g));
    for(const g of relatives) g.cha = 40;
    const heir = relatives[0];
    heir.cha = 70;
    unrelated.cha = 100;
    G.genNaturalDeathTurn[dead] = G.turn + 1;
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(e => [e.id, 100]));
    runAI = async () => {};
    await nextTurn();
    const read = () => [getFactionRuler(fid), G.generals[fid].filter(g => g.role === 'ruler').map(g => g.name),
      !!G.factions[fid]._eliminated, G.cities.xuchang.fac, G.genLoyalty[heir.name], G.deadGenerals.has(dead)];
    const before = read();
    _deserializeG(_serializeG());
    return {heir: heir.name, fid, before, after: read()};
  });
  assert.deepEqual(result.before, [result.heir, [result.heir], false, result.fid, 100, true]);
  assert.deepEqual(result.after, result.before);
});

async function run(launch) {
  await battleDeath(launch);
  await naturalDeath(launch);
  await siegeDeath(launch);
  await normalSuccession(launch);
}

module.exports = {run};
