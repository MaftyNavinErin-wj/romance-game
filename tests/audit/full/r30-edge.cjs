'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r30-edge');
  try {
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await start214ShuDirect(page);
    // Offline snapshot only. _log is not the active game log.
    const logs=await page.evaluate(()=>{
      const before=JSON.stringify(G.logs), original=G._log;
      try{
        G._log=['old',{text:'A'},'B',42,{text:'C'},{}];
        const tail=getGameState('shu').log;
        G._log=[];
        return [tail,getGameState('shu').log===undefined,JSON.stringify(G.logs)===before];
      }finally{if(original===undefined)delete G._log;else G._log=original;}
    });
    assert.deepEqual(logs,[['A','B','C'],true,true]);

    // Fail only the animation consumer. Check the real turn and its next control turn.
    const tick=await page.evaluate(async()=>{
      const roll=rollEventsV2, savedAI=runAI, drain=_drainPendingBattleAnimations, start=G.turn;
      const sentinel=new Error('r30-animation-rejection'), originalError=console.error;
      let caught=0,calls=0;
      try {
        rollEventsV2=()=>{}; // isolate the second turn from random player choices
        runAI=async()=>{if(G.turn===start+1)_pendingBattleAnimations.push(sentinel);};
        _drainPendingBattleAnimations=async()=>{
          calls++;
          if(_pendingBattleAnimations.pop()!==sentinel)throw new Error('unexpected queue');
          throw sentinel;
        };
        console.error=(tag,...args)=>{
          if(tag==='[drainAnim] fatal:'&&args[0]===sentinel)caught++;
          else originalError(tag,...args);
        };
        const state=()=>[G.turn-start,calls,caught,document.getElementById('btnTurn').disabled];
        await nextTurn();
        const first=state();
        _drainPendingBattleAnimations=drain;
        await nextTurn();
        return [first,state()];
      }finally{rollEventsV2=roll;runAI=savedAI;_drainPendingBattleAnimations=drain;console.error=originalError;}
    });
    assert.deepEqual(tick,[[1,1,1,false],[2,1,1,false]]);
    await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
    await page.reload({waitUntil:'domcontentloaded'});
    await start214ShuDirect(page);

    // surrenderGen filters ALL rosters before the fallback. Only an injected
    // stale roster between cleanup and lookup can expose the inner predicate.
    const roles=await page.evaluate(()=>{
      const donors=G.generals.wei.filter(g=>g.name!=='�ܲ�' && !G.units.some(u=>u.squads.some(s=>s.genName===g.name)));
      const run=(gen,inject)=>{
        const name=gen.name, role=gen.role||'general', cleanup=removePrisonerSquads;
        delete G.genOrigRole[name];
        delete G.genOrigFac[name];
        let removed=false;
        try{
          removePrisonerSquads=(...args)=>{
            const result=cleanup(...args);
            removed=!Object.values(G.generals).some(gs=>gs.some(g=>g.name===name));
            if(inject)G.generals.wei.push({...gen,role});
            return result;
          };
          surrenderGen(name,'shu');
          return {removed,joined:G.generals.shu.filter(g=>g.name===name).length,
            recovered:G.genOrigRole[name]===role && G.genOrigFac[name]==='wei'};
        }finally{
          removePrisonerSquads=cleanup;
          G.generals.wei=G.generals.wei.filter(g=>g.name!==name);
        }
      };
      return [run(donors[0],false),run(donors[1],true)];
    });
    assert.ok(roles[0].removed && roles[0].joined===1);
    assert.deepEqual(roles[1],{removed:true,joined:1,recovered:true});
    assert.deepEqual(errors,[]);
    console.log('PASS r30-edge',JSON.stringify({logs,tick,roles}));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
