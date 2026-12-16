'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-legacy-identity');
  try {
    await start214ShuDirect(page);
    for(const year of [190,214]){
      const info=await page.evaluate(year=>{
        G.playerFac=year===190?'caocao':'shu';
        initGame(String(year));
        const data=JSON.parse(_serializeG()),fid=G.playerFac;
        delete data.scenarioId;
        delete data.facIdentity;
        delete data._wildGenDefs;
        delete data.__meta._unitIdCounter;
        data.startYear=year;
        data.__meta.facIdentity={ [fid]:{stage:'regime',anchorState:'jingzhou',type:'fixture'}, unknown:{type:'no'} };
        const other=year===190?'dongzhuo':'wei';
        data.__meta.facIdentity[other]={};
        data.units[0].id=700;
        _deserializeG(JSON.stringify(data));
        return [G.scenarioId, getFactionIdentity(fid).stage,getFactionIdentity(fid).anchorState,
          getFactionIdentity(fid).type,getFactionIdentity('unknown'),getPlayableFactions().includes(fid),
          getAllWildGenDefs().length>0,_unitIdCounter>700];
      },year);
      assert.deepEqual(info,[String(year),'regime','jingzhou','fixture',null,true,true,true]);
    }
    console.log('PASS r27-legacy-identity');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
