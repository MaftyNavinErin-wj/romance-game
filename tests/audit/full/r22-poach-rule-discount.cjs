'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-poach-rule-discount', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'wei';
      const source = 'shu';
      const faction = G.factions[fid];
      const target = G.generals[source].find(g => g.role !== 'ruler' &&
        Math.max(g.com, g.war, g.int, g.pol, g.cha) >= 90);
      const name = target.name;
      G.turn = 40;
      G.wildPool = [];
      G.genLoyalty[name] = G.loyaltyAccum[name] = 35;
      G.genJoinTurn[name] = 0;
      G.recruitableGens = { [name]: { fid: source, since: 30 } };
      G._poachCooldown = {};
      const account = () => ({
        members: Object.keys(G.generals).filter(f => hasFacGen(f, name)),
        loyalty: G.genLoyalty[name], record: { ...getPoachableRecord(name, fid) },
        relations: [G.diplo['wei-shu'].rel, G.diplo['shu-wei'].rel],
      });
      const before = account();
      const traditional = (researched, talentBudget) => {
        G.turn++;
        faction._tech.researched = new Set(researched ? ['pol7'] : []);
        faction._aiBudget = { military: talentBudget * 4 };
        faction.res.gold = 25000;
        aiDoRecruitTalent(fid);
        return 25000 - faction.res.gold;
      };
      const external = gold => {
        faction.res.gold = gold;
        const { executed } = executeClaudeActions(fid, [{ type: 'poach', general: name }]);
        return [executed, gold - faction.res.gold];
      };
      const player = gold => {
        faction.res.gold = gold;
        G.playerFac = fid;
        poachGen(name);
        return gold - faction.res.gold;
      };
      const random = Math.random;
      try {
        Math.random = () => 0.99;
        const raw = [traditional(false, 2999), traditional(false, 3000)];
        const withTech = [traditional(true, 2399), traditional(true, 2400)];
        const byExternal = [external(2399), external(2400)];
        const byPlayer = [player(2399), player(2400)];
        return { before, final: account(), raw, withTech, byExternal, byPlayer };
      } finally {
        Math.random = random;
      }
    });
    assert.deepEqual(state.before.members, ['shu']);
    assert.deepEqual(state.before.record, { fid: 'shu', since: 30 });
    assert.deepEqual(state.raw, [0, 3000]);
    assert.deepEqual(state.withTech, [0, 2400]);
    assert.deepEqual(state.byExternal, [[0, 0], [1, 2400]]);
    assert.deepEqual(state.byPlayer, [0, 2400]);
    assert.deepEqual(state.final, state.before);
    console.log('PASS rule AI poach checks and charges the same discounted fee as player and external AI');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
