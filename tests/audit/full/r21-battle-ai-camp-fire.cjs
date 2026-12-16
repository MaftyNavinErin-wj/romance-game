'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r21-battle-ai-camp-fire', async page => {
  const cases = await page.evaluate(() => {
    const { army, stage, roll } = window.battleFixture;
    const [home, camp] = window.battleAudit.positions;
    return [
      { owner: 'wei', fast: false, fire: true, modes: ['raid', 'assault'] },
      { owner: 'wu', fast: false, fire: true, modes: ['raid', 'assault'] },
      { owner: 'wei', fast: true, fire: false, modes: ['raid'] },
    ].flatMap(({ owner, fast, fire, modes }) => modes.map(mode => {
      const atk = army('shu', mode === 'raid' ? '诸葛亮' : '张飞', 9000, { pos: home });
      const def = army(owner, owner === 'wei' ? '许褚' : '甘宁', 2600, { pos: camp, status: 'camp' });
      const cost = getFireCost('shu');
      const stock = G.factions.shu.res;
      Object.assign(stock, { gold: cost.gold, wood: cost.wood - Number(!fire) });
      G.diplo['shu-' + owner].status = G.diplo[owner + '-shu'].status = 'enemy';
      stage(atk, def);
      _aiBattleProcessedThisTurn.clear();
      _fastForward = fast;
      roll(0.2);
      const initiated = aiInitiateBattle(atk);
      const after = { stock: [stock.gold, stock.wood], count: _battleReports.length, report: _battleReports[0],
        animation: _pendingBattleAnimations[0]?.kind ?? null,
        cleanup: def.squads.every(sq => !Object.hasOwn(sq, '_fireDebuff')) };
      _fastForward = false;
      return { owner, fast, fire, mode, initiated, after, cost, logs: G.logs.map(entry => entry.msg) };
    }));
  });
  for (const { owner, fast, fire, mode, initiated, after, cost, logs } of cases) {
    assert.equal(initiated, true);
    assert.equal(after.count, 1);
    assert.equal(after.report.mode, mode);
    assert.equal(after.animation, fast ? null : 'camp');
    assert.equal(after.report.playerWasAttacker, owner === 'wei' ? false : undefined);
    const usedFire = fire && (mode === 'raid' || owner === 'wei');
    assert.deepEqual(after.stock, usedFire ? [0, 0] : [cost.gold, cost.wood - Number(!fire)], owner + '/' + mode);
    assert.equal(after.report.fireResult?.success ?? false, usedFire);
    assert.equal(after.cleanup, true);
    assert.equal(logs.some(msg => /（火攻）|🔥火攻/.test(msg)), usedFire);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
