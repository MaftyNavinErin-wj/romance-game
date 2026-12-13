'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r29-siege-ownership', async page => {
  const results = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const city = G.cities.xuchang;
    const { q, r } = CITY_MAP[city.id];
    const cityHex = { col: q, row: r };
    const approach = ({ q, r }) => hexNeighbors(q, r).filter(p =>
      !HEX_CITY[hkey(p.col, p.row)] && !isWaterHex(p.col, p.row) &&
      getHexMoveCost(p.col, p.row, 'heavy') < 999);
    const entrances = approach(CITY_MAP[city.id]);
    for (const [first, second] of [['shu', 'wei'], ['wu', 'wei'], ['shu', 'wu']]) {
      G.diplo[`${first}-${second}`] = { status: 'enemy', rel: 0 };
      G.diplo[`${second}-${first}`] = { status: 'enemy', rel: 0 };
    }
    G.cities.luoyang.fac = 'wei';
    _fastForward = true;

    const inspect = unit => ({
      status: unit.status, siegeTarget: unit.siegeTarget, turns: unit._siegeTurnCount,
      aiTarget: unit._aiTarget, aiRole: unit._aiRole, troops: getUnitTroops(unit),
      pos: [unit.hq, unit.hr], ap: unit._apRemaining,
    });

    const contest = shouldWin => {
      city.fac = 'wei';
      city.garrison = shouldWin ? 450 : 18000;
      city.siegeDecay = shouldWin ? 0.7 : 0;
      stage();
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      const participant = army('shu', '魏延', shouldWin ? 22000 : 500, {
        pos: entrances[0], status: 'siege', siegeTarget: city.id, _siegeTurnCount: 4, _apRemaining: 6,
      });
      const guard = army('wei', '曹仁', shouldWin ? 1200 : 13000, { pos: cityHex, status: 'garrison' });
      G.units.push(participant, guard);
      const triggered = aiInitiateBattle(participant, guard);
      const pending = _pendingBattleConfirms.shift();
      if (!pending || !pending.siegeBattle) throw new Error('No player-involved siege was queued');

      const march = (name, pos, target) => army('shu', name, 2900, {
        pos, status: 'march', hexPath: [cityHex], movePath: [city.id], _aiRole: 'attack', _aiTarget: target,
      });
      const arriving = march('张飞', entrances[1], 'luoyang');
      const matchingTarget = march('关羽', entrances[2], city.id);
      const unrelated = army('shu', '赵云', 3100, { pos: approach(CITY_MAP.luoyang)[0],
        status: 'siege', siegeTarget: 'luoyang', _siegeTurnCount: 3 });
      const otherFaction = army('wu', '甘宁', 2700, { pos: entrances[3],
        status: 'siege', siegeTarget: city.id, _siegeTurnCount: 5 });
      G.units.push(arriving, matchingTarget, unrelated, otherFaction);
      processUnitMovement();
      processSiegeDecay();

      const before = [arriving, matchingTarget, unrelated, otherFaction].map(inspect);
      roll(0.999);
      autoResolvePendingBattle(pending);
      const report = _battleReports[0];
      return { triggered, win: report?.atkWins, owner: city.fac, participantId: participant.id,
        fighters: report?._atkUnitIds, participant: inspect(participant), before,
        after: [arriving, matchingTarget, unrelated, otherFaction].map(inspect),
      };
    };
    return { win: contest(true), loss: contest(false), cityHex };
  });

  const { win, loss, cityHex } = results;
  assert.deepEqual([win.triggered, win.win, win.owner], [true, true, 'shu']);
  assert.deepEqual(win.fighters, [win.participantId]);
  assert.deepEqual([win.participant.status, win.participant.pos, win.participant.ap],
    ['garrison', [cityHex.col, cityHex.row], 0]);

  const [arriving, matchingTarget, unrelated, otherFaction] = win.before;
  assert.deepEqual(win.before.map(unit => [unit.status, unit.siegeTarget, unit.turns]),
    [['siege', 'xuchang', 1], ['siege', 'xuchang', 1], ['siege', 'luoyang', 4], ['siege', 'xuchang', 6]]);
  assert.deepEqual(win.after, [
    { ...arriving, status: 'halt', siegeTarget: null, turns: 0 },
    { ...matchingTarget, status: 'halt', siegeTarget: null, turns: 0, aiTarget: null, aiRole: 'idle' },
    unrelated,
    otherFaction,
  ]);
  assert.deepEqual([loss.triggered, loss.win, loss.owner], [true, false, 'wei']);
  assert.deepEqual(loss.after, loss.before);
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });