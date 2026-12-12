'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r15-siege-victor-position');
  try {
    await setup(page, 'field');
    const data = await page.evaluate(() => {
      const fac = 'shu';
      const defender = 'wu';
      const city = G.cities.hefei;
      const nearby = G.cities.shouchun;
      const originalRandom = Math.random;
      function army(fid, genName, troops, hq, hr, status) {
        return Object.assign(createUnit({ fac: fid, spawnCityId: city.id,
          squads: [{ genName, troops, maxTroops: troops, morale: 80, type: 'heavy' }],
        }), { hq, hr, status, _apRemaining: 0 });
      }
      function trail(unit) {
        return { status: unit.status, node: getUnitNodeId(unit), retreat: !!unit._retreatedThisTurn,
          troops: getUnitTroops(unit), role: unit._aiRole, target: unit.siegeTarget };
      }
      function scenario(neighborOwner, atWar) {
        city.fac = defender;
        city.garrison = 50;
        city.siegeDecay = 0.9;
        nearby.fac = neighborOwner;
        const relation = atWar ? 'enemy' : 'neutral';
        G.diplo[fac + '-' + defender].status = G.diplo[defender + '-' + fac].status = relation;
        const main = army(fac, '马超', 12000, 65, 28, 'siege');
        Object.assign(main, { siegeTarget: city.id, _aiTarget: city.id, _aiRole: 'attack' });
        const support = army(fac, '魏延', 5000, 63, 27, 'halt');
        const field = army(fac, '伊籍', 1000, 65, 28, 'halt');
        const marcher = army(fac, '吴懿', 800, 65, 28, 'march');
        const opponent = army(defender, '吕蒙', 6000, 63, 26, 'halt');
        G.units = [main, support, field, marcher, opponent];
        const start = _battleReports.length;
        const animationCount = _pendingBattleAnimations.length;
        if (atWar) doRetreat([support], [opponent], 'partial');
        const before = trail(support);
        aiDoSiege(fac);
        aiDoSiege(fac);
        const report = _battleReports.length > start ? _battleReports.at(-1) : null;
        const anim = _pendingBattleAnimations.length > animationCount ? _pendingBattleAnimations.at(-1) : null;
        return { before, after: trail(support), main: trail(main), field: trail(field),
          marcher: trail(marcher), owners: [city.fac, nearby.fac], remainingGarrison: city.garrison,
          battleCount: _battleReports.length - start,
          animationCount: _pendingBattleAnimations.length - animationCount, won: report?.atkWins,
          participants: report?._atkUnitIds, expectedParticipants: [main.id, support.id, field.id],
          supportAtStart: anim?.posSnap[support.id]?.troops };
      }
      try {
        Math.random = () => 0.5;
        return { foreign: scenario(defender, true), friendly: scenario(fac, true),
          peaceful: scenario(defender, false) };
      } finally {
        Math.random = originalRandom;
      }
    });
    for (const state of [data.foreign, data.friendly]) {
      assert.deepEqual(state.before, { status: 'halt', node: 'shouchun', retreat: true,
        troops: 4360, role: undefined, target: undefined });
      assert.equal(state.won, true);
      assert.equal(state.battleCount, 1);
      assert.equal(state.animationCount, 1);
      assert.equal(state.remainingGarrison, 0);
      assert.deepEqual(state.participants, state.expectedParticipants);
      assert.equal(state.supportAtStart, state.before.troops);
      assert.equal(state.after.node, 'shouchun');
      assert.ok(state.after.troops > 0 && state.after.troops <= state.before.troops);
      assert.equal(state.main.status, 'garrison');
      assert.equal(state.main.node, 'hefei');
      assert.equal(state.main.target, null);
      assert.equal(state.main.role, 'idle');
      assert.equal(state.field.status, 'halt');
      assert.equal(state.field.node, null);
      assert.equal(state.marcher.status, 'march');
      assert.equal(state.marcher.troops, 800);
    }
    assert.deepEqual(data.foreign.owners, ['shu', 'wu']);
    assert.equal(data.foreign.after.status, 'halt');
    assert.deepEqual(data.friendly.owners, ['shu', 'shu']);
    assert.equal(data.friendly.after.status, 'garrison');
    assert.deepEqual(data.peaceful.owners, ['wu', 'wu']);
    assert.equal(data.peaceful.battleCount, 0);
    assert.equal(data.peaceful.animationCount, 0);
    assert.equal(data.peaceful.remainingGarrison, 50);
    assert.equal(data.peaceful.main.status, 'halt');
    assert.equal(data.peaceful.main.target, null);
    assert.equal(data.peaceful.main.role, 'idle');
    console.log('PASS AI siege victory keeps marchers, field support, and garrisons on their proper footing');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

