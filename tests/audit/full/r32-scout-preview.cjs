'use strict';
const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-scout-preview', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {

    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'190\')"]').click();
    await page.locator('[onclick="startAs(\'caocao\',\'190\')"]').click();
    const controls = await page.evaluate(() => {
      const fid = 'liuyan', base = _serializeG();
      const target = Object.values(G.cities).filter(c => c.fac === fid)
        .flatMap(c => ROAD_ADJ[c.id] || []).find(k => G.cities[k]?.fac !== fid && G.cities[k]?.fac);
      const rows = [], rand = Math.random;
      try {
        Math.random = () => 0;
        for (const [discount,gold] of [[false,799],[false,800],[true,399],[true,399.75],[true,400],[true,799]]) {
          _deserializeG(base);
          if (!discount) clearAllPostsByGen('张松');
          G.factions[fid].res.gold = gold;
          const preview = getGameState(fid).constraints.filter(x => x.includes('侦察'));
          const order = {type:'scheme_scout',city:target};
          const report = executeClaudeActions(fid,[order,order]);
          rows.push({gold,appointed:genHasOffice('张松',fid),preview,spent:gold-G.factions[fid].res.gold,
            ok:report.executed,skipped:report.skipped,revealed:G.scoutReveals.filter(r => r.cityId === target && r.fid === fid).length});
        }
      } finally { Math.random = rand; }
      return rows;
    });
    console.log('Scout preview vs booked cost', JSON.stringify(controls));
    assert.deepEqual(controls.map(r => r.appointed), [false,false,true,true,true,true]);
    for (const row of controls) {
      const cost = row.appointed ? 400 : 800, success = Number(row.gold >= cost);
      assert.deepEqual([row.spent,row.ok,row.skipped,row.revealed], [success*cost,success,2-success,success]);
      assert.deepEqual(row.preview, success ? [] : [`金${row.gold}不足侦察(需${cost})`]);
    }
    consoleCollector.assertClean();
    console.log('PASS r32-scout-preview');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
