'use strict';
// Hold the two turn transitions at their normal await points, then load
// from an isolated slot. No real-time races or access to player storage.
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r31-turn-load');
  try {
    await start214ShuDirect(page);
    const issues=[];
    page.on('pageerror',e=>issues.push(e.message));
    page.on('console',m=>{if(m.type()==='error')issues.push(m.text());});
    const results=await page.evaluate(async()=>{
      const initial=G.turn, slot=2;
      if(!await saveToSlot(slot))throw Error('initial save failed');
      const restore=async()=>{
        if(!await loadFromSlot(slot)||G.turn!==initial)throw Error('slot not restored');
      };
      const sample=()=>JSON.stringify([G.turn,G.factions.shu.res,G.cities.chengdu.storage,
        G.genMerit,G.units.map(u=>[u.id,u._apRemaining,getUnitTroops(u)]),G.logs,
        document.getElementById('btnTurn').disabled,document.getElementById('turnOv').classList.contains('show')]);
      const saved={sleep,runAI,rollEventsV2,setTimeout};
      const interrupted=[],stale=[],turns=[];
      try {
        rollEventsV2=()=>{};
        runAI=async()=>{};
        for(const pause of [350,250]){
          let release,atPause;
          const blocked=new Promise(r=>{atPause=r;});
          sleep=ms=>ms!==pause?Promise.resolve():new Promise(resolve=>{release=resolve;atPause();});
          const pending=nextTurn();
          await Promise.race([blocked,pending.then(()=>{throw Error('missed turn barrier '+pause);})]);
          const advanced=G.turn===initial+1;
          await restore();
          const start=sample();
          release();
          await pending;
          interrupted.push([pause,advanced,start===sample(),document.getElementById('btnTurn').disabled]);
        }
        sleep=async()=>{};
        // The offer becomes active immediately, with deferred display. Run
        // its actual callback after restoring a save without the offer.
        for(const kind of ['peace','vassal']){
          const ms=kind==='peace'?500:600;
          const waiting=[];
          window.setTimeout=(fn,delay,...args)=>{
            if(delay!==ms)return saved.setTimeout(fn,delay,...args);
            waiting.push(()=>fn(...args));
            return 0;
          };
          const offer={from:'wei',to:'shu'};
          if(kind==='peace')_pendingPeaceOffer=offer;else _pendingVassalOffer=offer;
          await nextTurn();
          window.setTimeout=saved.setTimeout;
          if((kind==='peace'?_activePeaceOffer:_activeVassalOffer)!==offer||!waiting.length)throw Error('offer not staged '+kind);
          await restore();
          const before=sample();
          for(const fn of waiting)fn();
          const modal=document.getElementById('genericModal');
          stale.push([kind,!_activePeaceOffer&&!_activeVassalOffer,!modal.dataset.peaceOffer&&!modal.dataset.vassalOffer,before===sample()]);
        }
        G._activeEnvoyIntel={targetFid:'wei',text:'r31-report'};
        await nextTurn();
        await nextTurn();
        const panels=document.querySelectorAll('#_envoyModal');
        turns.push(G.turn-initial,panels.length,panels[0].textContent.includes('r31-report'));
        panels[0].querySelector('button').click();
        G._victoryShown=true;
        await nextTurn();
        turns.push(G.turn-initial);
        await restore();
        G._pendingSiegeAftermath=['shangyong'];
        _battleReports.push({type:'battle'});
        await nextTurn();
        turns.push(G.turn-initial,G._pendingSiegeAftermath.slice(),_battleReports.length);
        await restore();
        G.selUnitId='no-longer-present';
        await nextTurn();
        turns.push(G.turn-initial,G.selUnitId,!!G._activeEnvoyIntel);
        return {interrupted,stale,turns};
      }finally{
        sleep=saved.sleep;runAI=saved.runAI;rollEventsV2=saved.rollEventsV2;window.setTimeout=saved.setTimeout;
      }
    });
    assert.deepEqual(results.interrupted,[[350,true,true,false],[250,true,true,false]]);
    assert.deepEqual(results.stale,[['peace',true,true,true],['vassal',true,true,true]]);
    assert.deepEqual(results.turns,[0,1,true,0,0,['shangyong'],1,1,null,false]);
    assert.deepEqual(issues,[]);
    console.log('PASS r31-turn-load',JSON.stringify(results));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
