'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r20-battle-fire-ledger', async page => {
  const out = await page.evaluate(() => {
    const { tile, army, stage, roll } = window.battleFixture;
    const pos = tile('forest');
    const attacker = army('wu', '周瑜', 3200, { pos });
    attacker.squads.push({ ...attacker.squads[0], genName: '陆逊', _classChoice: 'strategist' });
    const victim = army('shu', '魏延', 3100, { squads: [
      { genName: '魏延', troops: 1700, maxTroops: 1700, morale: 80, type: 'rattan' },
      { genName: '王平', troops: 1400, maxTroops: 1400, morale: 80, type: 'heavy' },
    ] });
    stage(attacker, victim);
    const cost = getFireCost('wu');
    const set = (gold, wood) => Object.assign(G.factions.wu.res, { gold, wood });
    const capture = terrain => {
      const fireResult = resolveFireAttack([attacker], [victim], terrain);
      const { gold, wood } = G.factions.wu.res;
      return { fireResult, stock: [gold, wood],
        morale: victim.squads.map(sq => sq.morale), debuff: victim.squads.map(sq => sq._fireDebuff ?? null) };
    };
    roll(0);
    set(cost.gold, cost.wood - 1);
    const shortWood = capture('forest');
    set(cost.gold - 1, cost.wood);
    const shortGold = capture('forest');
    set(cost.gold, cost.wood);
    const ineligible = capture('impassable');
    const eligibleAI = aiDecideFireAttack([attacker], [victim], 'forest', 'wu');
    G.seasonIdx = 1;
    const success = capture('forest');
    const cannotRepeat = capture('forest');
    clearFireDebuff([victim]);
    const clean = victim.squads.every(sq => !Object.hasOwn(sq, '_fireDebuff'));
    victim.squads.forEach(sq => { sq.morale = 80; });
    set(cost.gold, cost.wood);
    roll(0.999);
    const missed = capture('forest');
    return { cost, shortWood, shortGold, ineligible, eligibleAI, success, cannotRepeat, clean, missed };
  });
  const { cost, shortWood, shortGold, ineligible, eligibleAI, success, cannotRepeat, clean, missed } = out;
  assert.deepEqual(shortWood, { fireResult: null, stock: [cost.gold, cost.wood - 1], morale: [80, 80], debuff: [null, null] });
  assert.deepEqual(shortGold, { ...shortWood, stock: [cost.gold - 1, cost.wood] });
  assert.deepEqual(ineligible, { ...shortWood, stock: [cost.gold, cost.wood] });
  assert.equal(eligibleAI, true);
  assert.equal(success.fireResult.success, true);
  assert.deepEqual(success.stock, [0, 0]);
  assert.ok(success.morale[0] < success.morale[1] && success.morale[1] < 80);
  assert.ok(success.debuff[0] < success.debuff[1] && success.debuff[1] < 1);
  assert.deepEqual(cannotRepeat, { ...success, fireResult: null });
  assert.equal(clean, true);
  assert.deepEqual(missed, { fireResult: { success: false, rate: success.fireResult.rate },
    stock: [0, 0], morale: [80, 80], debuff: [null, null] });
});

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
