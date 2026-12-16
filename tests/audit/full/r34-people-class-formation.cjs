'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r34-people-class-formation', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const result = await page.evaluate(() => {
      const commander = Object.keys(GEN_CLASS).find(name => GEN_CLASS[name].includes('commander'));
      const strategist = Object.keys(GEN_CLASS).find(name => name !== commander && GEN_CLASS[name].includes('strategist'));
      const second = Object.keys(GEN_CLASS).find(name => name !== commander && name !== strategist && GEN_CLASS[name].includes('commander'));
      const main = {genName:commander,_classChoice:'commander'};
      const adviser = {genName:strategist,_classChoice:'strategist'};
      const sub = {genName:second,_classChoice:'commander'};
      return {
        partial:getUnitClassBuffs({squads:[main, null, adviser]}),
        conflict:getUnitClassBuffs({squads:[main, adviser, sub]}),
        boosted:genClassBuffsHtml(commander,'commander',strategist,'strategist',true,null,null,false),
        normal:genClassBuffsHtml(strategist,'strategist',null,null,false,null,null,false),
      };
    });
    assert.deepEqual(result.partial, {
      morale:5, duelPct:0, tacticPct:0.05, supplyRange:0, cmdConflict:false,
      warriors:0, commanders:1, strategists:1, ministers:0,
    });
    assert.deepEqual(result.conflict, {
      morale:0, duelPct:0, tacticPct:0.03, supplyRange:0, cmdConflict:true,
      warriors:0, commanders:2, strategists:1, ministers:0,
    });
    assert.match(result.boosted, /谋士×1（增幅）：计谋\+5%/);
    assert.match(result.normal, /谋士×1：计谋\+3%/);
    consoleCollector.assertClean();
    console.log('PASS class-formation', JSON.stringify(result));
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
