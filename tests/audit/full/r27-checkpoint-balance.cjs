'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-checkpoint-balance');
  try {
    await start214ShuDirect(page);
    for(const scenario of ['214','190']){
      const states=await page.evaluate(id=>{
        G.playerFac=id==='190'?'caocao':'shu';
        initGame(id);
        const read=()=>({
          turn:G.turn,player:G.playerFac,scenario:G.scenarioId,
          funds:Object.fromEntries(Object.entries(G.factions).map(([f,fac])=>[f,{...fac.res}])),
          stocks:Object.values(G.cities).map(c=>[c.id,c.fac,c.pop,c.storage,c.garrison,c.prefect]),
          forces:G.units.map(u=>[u.id,u.fac,u.status,u.squads.map(s=>[s.genName,s.troops])]),
        });
        const fac=G.factions[G.playerFac];
        fac.res.gold=4356;
        const before=read(), snap=_serializeG();
        fac.res.gold=0;
        G.cities[Object.keys(G.cities)[0]].storage=0;
        _deserializeG(snap);
        const once=read();
        _deserializeG(_serializeG());
        return [before,once,read()];
      },scenario);
      assert.equal(states[0].funds[states[0].player].gold,4356);
      assert.deepEqual(states[1],states[0]);
      assert.deepEqual(states[2],states[0]);
    }
    console.log('PASS cross-scenario ledgers');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
