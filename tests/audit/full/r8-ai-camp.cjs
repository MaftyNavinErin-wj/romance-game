'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-camp');
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const unit = G.units.find(u => u.fac === fid);
      const army_leader = unit.squads[0].genName;
      const land = [unit.hq, unit.hr];
      const water = Object.keys(HEX_TERRAIN).find(key => HEX_TERRAIN[key] === 'water').split(',').map(Number);
      const fac = G.factions[fid];
      const cost = getCampCost(fid);
      Object.assign(unit, { status: 'halt', mobilizingTurns: 0, campMobilizeTurns: 0 });
      Object.assign(fac.res, { gold: cost.gold * 3, wood: cost.wood * 3 });
      const snapshot = () => ({
        gold: fac.res.gold, wood: fac.res.wood, status: unit.status, timer: unit.campMobilizeTurns,
      });
      const camp = { type: 'set_camp', army_leader };
      [unit.hq, unit.hr] = water;
      const initial = snapshot();
      const wet = executeClaudeActions(fid, [camp]);
      const afterWater = snapshot();
      [unit.hq, unit.hr] = land;
      unit.status = 'halt';
      const dry = executeClaudeActions(fid, [camp, camp, { type: 'cancel_special', army_leader },
        { type: 'move', army_leader, target_city: 'xuchang' }]);
      return { initial, afterWater, wet, dry, cost, final: snapshot(), turns: CAMP_MOBILIZE_TURNS };
    });
    assert.equal(result.wet.executed, 0);
    assert.deepEqual(result.afterWater, result.initial);
    assert.equal(result.dry.executed, 2);
    assert.equal(result.dry.skipped, 2);
    assert.deepEqual(result.final, {
      gold: result.initial.gold - result.cost.gold, wood: result.initial.wood - result.cost.wood,
      status: 'camp', timer: result.turns,
    });
    console.log('PASS AI camps only on land, pays once, and cannot move while breaking camp');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
