'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-legacy-defaults');
  try {
    await start214ShuDirect(page);
    const state=await page.evaluate(()=>{
      const old=JSON.parse(_serializeG());
      old._eventFired='old';
      old.factions.wei._tech={...old.factions.wei._tech,researched:['fixture']};
      for(const key of ['_tradeCD','_tradeAgreements','_migratedThisTurn','genNaturalDeathTurn']) delete old[key];
      delete old.strategyCD.shu.envoy;
      delete old.factions.shu.ethos;
      for(const id of ['nanman','wei']) delete old.facIdentity[id].stage;
      old.genRetainers={'关羽':144};
      old.generals.shu.push({name:'测试无生年',role:'general'});
      old.turn=2500;
      _deserializeG(JSON.stringify(old));
      const read=()=>[G.turn,G._eventFired,G.factions.wei._tech.researched.has('fixture'),
        G._tradeCD,G._tradeAgreements,G._migratedThisTurn,G.strategyCD.shu.envoy,
        getFactionIdentity('nanman').stage,getFactionIdentity('wei').stage,
        G.genRetainers['关羽'].count,G.genNaturalDeathTurn['测试无生年']??null,
        G.genNaturalDeathTurn['刘备']>2500&&G.genNaturalDeathTurn['刘备']<=2536,
        G.factions.shu.ethos.mandate===getEthos('shu').mandate];
      const first=read();
      delete G.genRetainers;
      _deserializeG(_serializeG());
      return first;
    });
    assert.deepEqual(state,[2500,{},true,{},[],false,0,'warlord','regime',144,null,true,true]);
    console.log('PASS r27-legacy-defaults');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
