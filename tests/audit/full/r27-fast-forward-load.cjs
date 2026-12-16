'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r27-fast-forward-load');
  try {
    await start214ShuDirect(page);
    const outcomes=await page.evaluate(async()=>{
      if(!await saveToSlot(3)) throw Error('cannot save');
      const original=runAI, timer=window.setTimeout;
      const states=[];
      for(const phase of ['ai','yield']){
        let release,report;
        const ready=new Promise(resolve=>{report=resolve;});
        if(phase==='ai')runAI=()=>new Promise(resolve=>{release=resolve; report();});
        else {
          runAI=async()=>{};
          window.setTimeout=(fn,ms,...args)=>{
            if(ms===0 && G.turn===6){release=fn;report();return -1;}
            return timer(fn,ms,...args);
          };
        }
        const advancing=fastForwardTurns(7);
        await ready;
        window.setTimeout=timer;
        runAI=original;
        if(!await loadFromSlot(3))throw Error('cannot restore');
        release();
        await advancing;
        states.push([G.turn,document.getElementById('btnTurn').disabled,_fastForward,
          !!document.getElementById('btnFastForward')?.disabled]);
        // If an old loop advanced the restored game, fail on that turn instead of
        // waiting for a second yield whose starting turn would now be wrong.
        if(G.turn!==1) return [states,G.turn];
      }
      await fastForwardTurns(1);
      return [states,G.turn];
    });
    assert.deepEqual(outcomes,[[[1,false,false,false],[1,false,false,false]],2]);
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
