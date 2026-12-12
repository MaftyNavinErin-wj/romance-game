'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r16-ai-ambush-orders');
  try {
    await setup(page, 'field');
    const outcomes = await page.evaluate(() => {
      const fid = 'wei';
      const originalRandom = Math.random;
      const originalFog = G.fog.wei;
      const originalFastForward = _fastForward;
      const fac = G.factions[fid];
      const gen = '荀彧';
      const create = (side, name, position, troops, opts) => Object.assign(createUnit({
        fac: side, spawnCityId: side === fid ? 'xuchang' : 'chengdu',
        squads: [{ genName: name, type: 'cavalry', troops, maxTroops: troops, morale: 80 }],
      }), { hq: position.col, hr: position.row, ...opts });
      const summarize = u => ({ status: u.status, hex: hkey(u.hq, u.hr), path: u.hexPath.length,
        targetHex: u._aiAmbushTarget && hkey(u._aiAmbushTarget.col, u._aiAmbushTarget.row),
        role: u._aiRole, target: u._aiTarget });

      try {
        Math.random = () => 0.5;
        _fastForward = true;
        delete G.fog.wei;
        Object.assign(fac.res, { gold: 0, wood: 0 });
        const city = G.cities.youzhou;
        const { q, r } = CITY_MAP[city.id];
        const unit = create(fid, gen, { col: q, row: r }, 4000,
          { status: 'garrison', _aiRole: 'defend', _aiTarget: city.id });
        const enemy = create('shu', '张飞', { col: 50, row: 7 }, 3500, { status: 'halt' });
        G.units = [unit, enemy];
        const hex = _aiFindAmbushHex(unit, enemy, city.id, fid);
        if (!hex) throw Error('Expected a defensive ambush tile on the route to 蓟城');
        const estimate = fuzzyEstimateWinRate([unit], [enemy], fid);
        const threshold = getAiPersonality(fid).atkThreshold;
        const busy = create(fid, '陈群', hex, 500, { status: 'halt' });
        G.units.push(busy);
        const occupied = _aiFindAmbushHex(unit, enemy, city.id, fid);
        G.units.pop();
        const enemyBefore = getUnitTroops(enemy);

        aiExecuteOrders(fid);
        const queued = summarize(unit);
        let steps = 0;
        while (unit.status === 'march' && steps++ < 6) processUnitMovement();
        const arrived = summarize(unit);
        const node = getUnitNodeId(unit);
        const word = type => executeClaudeActions(fid, [{ type, army_leader: gen }]).executed;
        const deferred = executeClaudeActions(fid, [{ type: 'move', army_leader: gen, target_city: city.id }]).executed;
        const cancelled = word('cancel_special');
        const duplicate = word('cancel_special');
        const after = summarize(unit);
        const reentered = word('set_ambush');
        const again = summarize(unit);
        const finalCancel = word('cancel_special');
        return { estimate, threshold, queued, arrived, node, deferred, cancelled, duplicate, after,
          reentered, again, finalCancel, final: summarize(unit), destination: hkey(hex.col, hex.row),
          occupied: occupied && hkey(occupied.col, occupied.row), target: city.id,
          enemyBefore, enemyAfter: getUnitTroops(enemy), resources: [fac.res.gold, fac.res.wood] };
      } finally {
        G.fog.wei = originalFog;
        Math.random = originalRandom;
        _fastForward = originalFastForward;
      }
    });
    assert.ok(outcomes.estimate < outcomes.threshold);
    assert.equal(outcomes.destination, '56,8');
    assert.notEqual(outcomes.occupied, outcomes.destination);
    assert.equal(outcomes.queued.status, 'march');
    assert.equal(outcomes.queued.targetHex, outcomes.destination);
    assert.ok(outcomes.queued.path > 1);
    assert.deepEqual(outcomes.arrived, { status: 'ambush', hex: outcomes.destination, path: 0,
      targetHex: undefined, role: 'defend', target: outcomes.target });
    assert.equal(outcomes.node, null);
    assert.deepEqual([outcomes.deferred, outcomes.cancelled, outcomes.duplicate, outcomes.reentered,
      outcomes.finalCancel], [0, 1, 0, 1, 1]);
    assert.deepEqual(outcomes.after, { ...outcomes.arrived, status: 'halt' });
    assert.deepEqual(outcomes.again, outcomes.arrived);
    assert.deepEqual(outcomes.final, outcomes.after);
    assert.equal(outcomes.enemyBefore, outcomes.enemyAfter);
    assert.deepEqual(outcomes.resources, [0, 0]);
    console.log('PASS tactical AI chooses defensive terrain, routes into ambush, and cancels and re-enters safely');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

