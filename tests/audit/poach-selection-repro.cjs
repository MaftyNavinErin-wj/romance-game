'use strict';
// Standalone red/green reproducer. Only the roster, resources, turn,
// location in Shu sight and roll are staged. The three actions use DOM clicks.
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../visual_common');
(async()=>{
  const {browser,page,consoleCollector}=await launchGame('poach-selection',c=>
    c.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:''})));
  try{
    await start214ShuDirect(page);
    page.setDefaultTimeout(6500);
    const id=await page.evaluate(()=>{
      G.turn=25;
      const name='夏侯惇';
      const pos=Object.keys(HEX_TERRAIN).map(hparse).find(({col:q,row:r})=>{
        if(G.fog.shu[hkey(q,r)]!==FOG_VISIBLE || HEX_CITY[hkey(q,r)] || getTerrainAt(q,r)!=='plain')return false;
        const p=hexToPixel(q,r);
        const {x,y}=new DOMPoint(p.x,p.y).matrixTransform(document.getElementById('unitsLayer').getScreenCTM());
        return x>150&&x<850&&y>215&&y<670&&!G.units.some(u=>u.hq===q&&u.hr===r);
      });
      if(!pos)throw Error('No visible empty field');
      const unit=createUnit({fac:'wei',spawnCityId:'luoyang',squads:[
        {genName:name,troops:260,maxTroops:260,morale:80,type:'heavy'}]});
      Object.assign(unit,{hq:pos.col,hr:pos.row,status:'halt',mobilizingTurns:0});
      G.units.push(unit);
      G.genLoyalty[name]=G.loyaltyAccum[name]=31;
      G.factions.shu.res.gold=9000;
      G.diplo['shu-wei'].rel=G.diplo['wei-shu'].rel=18;
      checkLoyaltyThresholds();
      G.selUnitId=null;G.selFac='shu';
      renderAll();
      return unit.id;
    });
    await page.locator("#unitsLayer .unit-g[onclick*=\"'"+id+"'\"] rect").first().click();
    assert.equal(await page.evaluate(()=>G.selUnitId),id);
    const tab=t=>page.locator(".tab[onclick=\"switchTab('"+t+"')\"]").click();
    await tab('gen');
    await page.evaluate(()=>{Math.random=()=>0;});
    await page.locator("#rightContent button[onclick=\"poachGen('夏侯惇')\"]").click();
    const state=await page.evaluate(id=>[hasFacGen('shu','夏侯惇'),G.units.some(u=>u.id===id),G.selUnitId],id);
    assert.deepEqual(state.slice(0,2),[true,false]);
    console.log({id,state});
    consoleCollector.assertClean();
    await tab('mil');
    await page.evaluate(()=>G.activeTab);
    consoleCollector.assertClean();
    assert.equal(state[2],null);
    assert.match(await page.locator('#rightContent').innerText(),/部队总览/);
    console.log('PASS poaching clears selection and military tab reopens');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
