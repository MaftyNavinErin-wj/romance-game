'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-final-turn');
  try {
    await start214ShuDirect(page);
    const evidence = await page.evaluate(async()=>{
      if(!await saveToSlot(3)) throw Error('cannot save');
      const results=[];
      for(const [win,fast] of [['shu',true],['wei',true],[null,true],['wei',false],['shu',false]]){
        if(!await loadFromSlot(3))throw Error('cannot reload');
        // Set up the last transfer at the AI boundary. Keep elimination, UI and the turn loop live.
        runAI=async()=>{
          G.units=[];
          for(const city of Object.values(G.cities)){
            if(win || city.fac==='shu'){city.fac=win||'wei';city.prefect=null;}
          }
        };
        const scheduled=[];
        const real=scheduleGameEndOverlay;
        scheduleGameEndOverlay=(delay,won,winner)=>{scheduled.push([won,winner||null]);showGameEndOverlay(won,winner);};
        if(fast)await fastForwardTurns(3);
        else await nextTurn();
        scheduleGameEndOverlay=real;
        const overlays=[...document.querySelectorAll('#gameEndOverlay')];
        results.push([G.turn,scheduled,overlays.length,overlays[0]?.textContent.includes(win==='shu'?'天下一统':win?'横扫天下':'城池尽失')||false]);
        overlays.forEach(el=>el.remove());
      }
      return results;
    });
    console.log(JSON.stringify(evidence));
    const victory=[2,[[true,null]],1,true],defeat=[2,[[false,'wei']],1,true];
    assert.deepEqual(evidence,[victory,defeat,[2,[[false,null]],1,true],defeat,victory]);
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
