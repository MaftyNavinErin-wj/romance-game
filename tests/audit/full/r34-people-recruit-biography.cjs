'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r34-people-recruit-biography', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const fid = 'wei';
      const name = '审核测试武将';
      const definition = {name, role:'general', com:60, war:60, int:60, pol:60, cha:60};
      addWildGenDef(definition);
      G.wildPool.push(name);
      G.factions[fid].res.gold = 1500;
      G.generals[fid].find(g => g.role === 'ruler').role = 'general';
      const chance = getWildRecruitChance(name, fid).rate;
      delete G.loyaltyAccum;
      const random = Math.random;
      Math.random = () => 0;
      try {
        const action = executeClaudeActions(fid, [{type:'recruit_wild', general:name}]);
        const member = G.generals[fid].find(g => g.name === name);
        return {
          executed: action.executed, chance, gold: G.factions[fid].res.gold,
          inPool: G.wildPool.includes(name), mapped: GEN_MAP[name] === member,
          apt: member.apt ?? null, loyalty: G.genLoyalty[name],
          chronicle: G.genChronicle[name][0].text,
        };
      } finally {
        Math.random = random;
      }
    });
    assert.deepEqual(result, {
      executed:1, chance:0.75, gold:0, inPool:false, mapped:true,
      apt:null, loyalty:70, chronicle:'应魏之邀出仕。',
    });
    consoleCollector.assertClean();
    console.log('PASS recruit-biography', JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
