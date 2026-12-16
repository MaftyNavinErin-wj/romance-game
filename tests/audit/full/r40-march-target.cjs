'use strict';
const assert = require('node:assert/strict');
const {launchGame}=require('../../visual_common');
const {stage,flag,snapshot}=require('./r40-march-contact.cjs');

async function run(launch=launchGame){
  const {browser,page,consoleCollector}=await launch('r40-march-target', context=>
    context.route('https://fonts.googleapis.com/**', route=>route.fulfill({body:''})));
  try {
    const route=await stage(page,{contact:'enemy'});
    const rival=await page.evaluate(({landing,second})=>{
      const {marcher}=marchAudit;
      const near=hexNeighbors(landing.col,landing.row).find(p=>
        !HEX_CITY[hkey(p.col,p.row)] && HEX_TERRAIN[hkey(p.col,p.row)] &&
        !G.units.some(u=>u.hq===p.col && u.hr===p.row) &&
        hexDist(p.col,p.row,second.col,second.row)>1);
      if(!near) throw Error('no adjacent flank');
      HEX_TERRAIN[hkey(near.col,near.row)]='plain';
      const r=Object.assign(createUnit({fac:'wu',spawnCityId:'jianye',
        squads:[{genName:'甘宁',troops:3000,maxTroops:3000,type:'heavy',morale:80}]}),
        {hq:near.col,hr:near.row,status:'halt',mobilizingTurns:0});
      G.diplo['wu-wei'].status=G.diplo['wei-wu'].status='enemy';
      G.units.unshift(r);
      updateFog(marcher.fac);
      renderAll();
      return r.id;
    },route);
    await flag(page,route.playerId).click();
    await flag(page,route.enemyId).click();
    await page.locator('#bcBtnFight').waitFor({timeout:10000});
    const state=await snapshot(page);
    console.log(JSON.stringify({target:route.enemyId,rival,pos:state.pos,confirm:state.confirm}));
    assert.deepEqual(state.pos,[route.landing.col,route.landing.row]);
    assert.deepEqual(state.confirm.enemy,[route.enemyId]);
    await page.evaluate(()=>{_playBattleCollisionAnim=async()=>{};});
    await page.locator('#bcBtnFight').click();
    await page.locator('#battleModal').waitFor({timeout:15000});
    const report=await page.evaluate(()=>_currentBattleReport._defUnitIds);
    assert.deepEqual(report,[route.enemyId]);
    consoleCollector.assertClean();
    console.log('PASS r40-march-target');
  }finally{await browser.close();}
}
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
