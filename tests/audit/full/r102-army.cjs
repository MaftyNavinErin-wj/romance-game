'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r102-army', async page => {
  const result = await page.evaluate(() => {
    const { army, stage } = battleFixture;
    const fid = 'wei';
    G.playerFac = 'wu';
    const faction = G.factions[fid];
    const [general, absent, capped] = G.generals[fid].slice(0, 3);
    const winners = [general, capped, absent].map(g => army(fid, g.name, 1000));
    stage(...winners);
    setRetainers(general.name, 200, 'heavy');
    setRetainers(capped.name, 500, 'heavy');
    setRetainers(absent.name, 1000, 'heavy');
    applyBattleExp({ type: 'battle', atkWins: true, atkFac: fid, defFac: 'shu',
      _atkUnitIds: winners.map(u => u.id), _defUnitIds: [] });
    const retainers = [getRetainers(general.name), getRetainers(capped.name), getRetainers(absent.name)];

    ensureCityNeighbors();
    const cities = Object.values(G.cities);
    for (const city of cities) {
      city.fac = 'shu';
      city.recruitedThisTurn = true;
      city.billetPool = [];
    }
    const front = G.cities.xuchang;
    const rear = G.cities.luoyang;
    front.fac = rear.fac = fid;
    for (const id of ROAD_ADJ[rear.id]) {
      if (G.cities[id]) G.cities[id].fac = fid;
    }
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    const entry = fields => ({ type: 'heavy', troops: 500, maxTroops: 500,
      level: 3, readyTurn: G.turn, ...fields });
    const blocked = entry({ genName: absent.name });
    const generic = entry({ type: 'light' });
    const delayed = entry({ readyTurn: G.turn + 1 });
    front.billetPool = [blocked, delayed];
    rear.billetPool = [generic];
    G.generals[fid] = [general];
    faction._aiPlan = null;
    faction._aiBudget = { military: 100000000 };
    for (const key of Object.keys(faction.res)) faction.res[key] = 100000000;
    stage();
    const gold = faction.res.gold;
    aiDoRecruit(fid);
    const poolsInOrder = getBilletCities(fid).filter(id => id === front.id || id === rear.id);
    const frontier = [...aiFrontierEnemyCities(fid)];
    const adjacentEnemy = ROAD_ADJ[front.id].find(id => G.cities[id]?.fac === 'shu');
    const frontierChecks = [frontier.includes(adjacentEnemy), frontier.every(id => G.cities[id].fac !== fid)];
    const fallback = [G.units.length, getUnitNodeId(G.units[0]), G.units[0].mobilizingTurns,
      front.billetPool.length, rear.billetPool.length, faction.res.gold === gold];

    stage();
    front.billetPool = [entry({ genName: general.name }), delayed];
    aiDoRecruit(fid);
    const named = [G.units.length, getUnitNodeId(G.units[0]), getRetainers(general.name),
      front.billetPool.length, faction.res.gold === gold];

    const atCap = Array.from({ length: MAX_FIELD_UNITS_ABS },
      () => army(fid, capped.name, 10, { _aiRole: 'attack' }));
    stage(...atCap);
    front.billetPool = [entry()];
    aiDoRecruit(fid);
    const cap = [G.units.length === MAX_FIELD_UNITS_ABS, front.billetPool.length];
    stage(army(fid, general.name, 10));
    aiDoRecruit(fid);
    const noGeneral = [G.units.length, front.billetPool.length];

    front.billetPool = [];
    const matrix = _aiGetThreatMatrix;
    function recruitCity(highestThreat, budget = 100000000) {
      stage();
      front.recruitedThisTurn = rear.recruitedThisTurn = false;
      _aiGetThreatMatrix = () => ({ highestThreat, threats: { shu: highestThreat } });
      faction._aiBudget.military = budget;
      const before = faction.res.gold;
      aiDoRecruit(fid);
      const unit = G.units[0];
      return unit ? [getUnitNodeId(unit), unit.mobilizingTurns, faction.res.gold < before]
        : [null, 0, faction.res.gold < before];
    }
    try {
      const wartime = recruitCity(2);
      const peacetime = recruitCity(1);
      const unfunded = recruitCity(2, 1);
      return { retainers, poolsInOrder, frontierChecks, fallback, named, cap, noGeneral, wartime, peacetime, unfunded };
    } finally {
      _aiGetThreatMatrix = matrix;
    }
  });

  assert.deepEqual(result.retainers, [201, 500, 1000]);
  assert.deepEqual(result.poolsInOrder, ['xuchang', 'luoyang']);
  assert.deepEqual(result.frontierChecks, [true, true]);
  assert.deepEqual(result.fallback, [1, 'luoyang', 2, 2, 0, true]);
  assert.deepEqual(result.named, [1, 'xuchang', 500, 1, true]);
  assert.deepEqual(result.cap, [true, 1]);
  assert.deepEqual(result.noGeneral, [1, 1]);
  assert.deepEqual(result.wartime, ['xuchang', 1, true]);
  assert.deepEqual(result.peacetime, ['luoyang', 1, true]);
  assert.deepEqual(result.unfunded, [null, 0, false]);
});

module.exports = { run };
