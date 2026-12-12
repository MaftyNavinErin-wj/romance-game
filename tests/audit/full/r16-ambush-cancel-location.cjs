'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r16-ambush-cancel-location');
  try {
    await setup(page, 'field');
    const result = await page.evaluate(() => {
      const originalPlayer = G.playerFac;
      const originalRandom = Math.random;
      const fid = 'shu';
      const city = G.cities.shouchun;
      const enemy = 'wu';
      const create = (fac, genName, troops, hq, hr) => Object.assign(createUnit({
        fac, spawnCityId: city.id,
        squads: [{ genName, type: 'heavy', troops, maxTroops: troops, morale: 80 }],
      }), { hq, hr, status: 'halt', _apRemaining: 0 });
      function scenario(owner, retreat) {
        city.fac = owner;
        G.playerFac = fid;
        const unit = create(fid, '魏延', 5000, 63, 27);
        const chaser = create(enemy, '吕蒙', 6000, 63, 26);
        G.units = [unit, chaser];
        if (retreat) doRetreat([unit], [chaser], 'partial');
        const before = getUnitTroops(unit);
        const node = getUnitNodeId(unit);
        setAmbush(unit.id);
        const set = unit.status;
        const saved = structuredClone(unit);
        cancelSpecialStatus(unit.id);
        const player = unit.status;
        // Restore the player's set ambush before exercising the AI command against persisted state.
        Object.assign(unit, saved);
        G.playerFac = 'wei';
        const order = () => executeClaudeActions(fid, [
          { type: 'cancel_special', army_leader: '魏延' },
        ]).executed;
        const accepted = order();
        const ai = unit.status;
        const repeat = order();
        return { node, set, player, ai, accepted, repeat, before, after: getUnitTroops(unit) };
      }
      try {
        Math.random = () => 0.5;
        G.diplo[fid + '-' + enemy].status = G.diplo[enemy + '-' + fid].status = 'enemy';
        return { enemy: scenario(enemy, true), own: scenario(fid, true),
          field: scenario(enemy, false) };
      } finally {
        Math.random = originalRandom;
        G.playerFac = originalPlayer;
      }
    });
    for (const [kind, state] of Object.entries(result)) {
      assert.equal(state.node, kind === 'field' ? null : 'shouchun', kind);
      assert.equal(state.set, 'ambush', kind);
      assert.equal(state.accepted, 1, kind);
      assert.equal(state.repeat, 0, kind);
      const status = kind === 'own' ? 'garrison' : 'halt';
      assert.equal(state.player, status, kind);
      assert.equal(state.ai, status, kind);
      assert.equal(state.after, state.before, kind);
    }
    console.log('PASS player and AI ambush cancellation only garrisons owned cities');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });

