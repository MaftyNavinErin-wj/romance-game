'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-recruit');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const city = G.cities.xuchang;
      const fac = G.factions[fid];
      const general = G.generals[fid].find(g => g.role !== 'ruler' &&
        !_genDeployed(g.name, fid) &&
        !Object.values(G.cities).some(c => c.fac === fid && c.prefect === g.name)).name;
      Object.assign(fac.res, { gold: 5000, wood: 5000, iron: 5000, horses: 5000 });
      const action = { type: 'recruit', city: city.id, general };
      const invalid = [
        { troops: 'bad' }, { troops: null }, { troops: 0 }, { troops: 501.5 },
        { troop_type: 'unknown' }, { troop_type: 'toString' }, { troop_type: 'hubao' },
      ];
      const state = () => ({
        res: { ...fac.res }, pop: city.pop, recruited: !!city.recruitedThisTurn, units: G.units.length,
      });
      const before = state();
      const rejected = executeClaudeActions(fid, invalid.map(fields => ({ ...action, ...fields })));
      const afterRejected = state();
      const troops = 3000;
      const troop_type = 'archer';
      const costs = { gold: calcRecruitCost(fid, city.id, troops), ...calcSlotMatCost(troop_type, troops) };
      const accepted = executeClaudeActions(fid, [{ ...action, troop_type }, { ...action, troop_type }]);
      const unit = G.units.find(u => u.fac === fid && u.squads.some(s => s.genName === general));
      return {
        before, afterRejected, rejected, accepted, costs, afterAccepted: state(),
        squad: unit?.squads[0], mobilizing: unit?.mobilizingTurns,
      };
    });
    assert.equal(result.rejected.executed, 0);
    assert.equal(result.rejected.skipped, 7);
    assert.deepEqual(result.afterRejected, result.before);
    assert.equal(result.accepted.executed, 1);
    assert.equal(result.accepted.skipped, 1);
    const expectedResources = { ...result.before.res };
    for (const [resource, cost] of Object.entries(result.costs)) expectedResources[resource] -= cost;
    assert.deepEqual(result.afterAccepted, {
      res: expectedResources, pop: result.before.pop - 3000,
      recruited: true, units: result.before.units + 1,
    });
    assert.equal(result.squad.type, 'archer');
    assert.equal(result.squad.troops, 3000);
    assert.equal(result.mobilizing, 3);
    console.log('PASS invalid AI recruitment preserves resources and a valid order deducts the exact cost');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
