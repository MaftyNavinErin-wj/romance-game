'use strict';
const assert = require('node:assert/strict');
const { launchGame } = require('../visual_common');

(async () => {
  const {browser,page,consoleCollector} = await launchGame('r33-compensation', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({body:''})));
  try {
    const rows = [];
    for (const gold of [200,199,0]) {
      await page.reload();
      const who = await page.evaluate(gold => {
        G.playerFac='wei';
        initGame('214');
        _fastForward=false;
        G._eventCooldown=Object.fromEntries(EVENT_DEFS.filter(d=>d.id!=='reckless_trouble').map(d=>[d.id,100]));
        G._eventCatCooldown={};
        for (const fid of getScenarioFactions()) G.factions[fid]._eliminated=fid!=='wei';
        Math.random=()=>0;
        const name=G.generals.wei.find(g=>g.role!=='ruler' && GEN_TAGS[g.name]?.temperament==='reckless').name;
        G.units=[];
        for(const c of Object.values(G.cities)) c.prefect=null;
        Object.assign(G.cities.ye,{prefect:name,morale:50});
        G.genLoyalty[name]=G.loyaltyAccum[name]=60;
        G.factions.wei.res.gold=gold;
        rollEventsV2();
        if(G._pendingEvent?.def.id!=='reckless_trouble')throw Error('missing event');
        document.getElementById('titleScreen').style.display='none';
        return name;
      },gold);
      const modal=page.locator('#eventModal');
      const preview=await modal.innerText();
      assert.match(preview,/严惩赔偿/);
      const option=modal.locator('[onclick="resolveEventChoice(0)"]');
      if(await option.count() && await option.isEnabled()) await option.click({timeout:3000});
      const after=await page.evaluate(name=>[G.factions.wei.res.gold,G.cities.ye.morale,
        G.genLoyalty[name],G.loyaltyAccum[name],G._eventCooldown.reckless_trouble??null],who);
      rows.push({who,gold,quoted:preview.includes('金-200'),after});
    }
    consoleCollector.assertClean();
    console.log(rows);
    assert.deepEqual(rows[0].after,[0,53,55,55,18]);
    for(const r of rows.slice(1)){
      if(r.quoted) assert.deepEqual(r.after,[r.gold,50,60,60,null],
        'An advertised 200 gold settlement cannot grant full effects with insufficient funds');
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
