'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-event-targets');
  try {
    await start214ShuDirect(page);
    const result=await page.evaluate(()=>{
      const def={id:'gentry_offer'}, fid=G.playerFac;
      const call=ctx=>_restoreSavedEvent({def,fid,ctx});
      const gen=G.generals[fid][0], unit=G.units[0],wild=getAllWildGenDefs()[0];
      const ctx=call({unit:{id:unit.id},enemyUnit:{id:G.units[1].id},city:{id:'chengdu'},
        localGentryGens:[{name:gen.name},{name:'gone'}],humbleNoOffice:[{name:gen.name}],
        gen:{name:gen.name},wildGen:{},wildName:wild.name}).ctx;
      return [ctx.unit===unit,ctx.enemyUnit===G.units[1],ctx.city===G.cities.chengdu,ctx.gen===gen,
        ctx.wildGen===wild,ctx.localGentryGens.length===1,ctx.humbleNoOffice[0]===gen,
        ...[call({city:{id:'lost'}}),call({unit:{id:'lost'}}),call({enemyUnit:{id:'lost'}}),
          _restoreSavedEvent({def,fid:'wei',ctx:{}}),_restoreSavedEvent({def:{id:'lost'},fid,ctx:{}})].map(x=>x===null)];
    });
    assert.deepEqual(result,Array(12).fill(true));
    console.log('PASS r27-event-targets');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
