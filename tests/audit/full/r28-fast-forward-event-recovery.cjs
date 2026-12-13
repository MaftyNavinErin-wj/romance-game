'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-fast-forward-event-recovery');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(async()=>{
      // A pending event delivered after the normal roll, before the fast turn drains its queue.
      const records=[];
      runAI=async()=>{};
      const after=checkResupply;
      checkResupply=()=>{
        after();
        const invalid=G.turn===3;
        const def={id:'late',name:'交接',category:'lateCat',icon:'',cooldown:5,oneTime:true,
          choices:()=>[{disabled:true,effect:()=>records.push('wrong')},{disabled:invalid,effect:()=>records.push(G.turn)}]};
        G._pendingEvent={def,ctx:{fid:G.playerFac,city:G.cities.chengdu},fid:G.playerFac};
        G._eventFired=null;
        G._eventCooldown=null;
        G._eventCatCooldown=null;
      };
      await fastForwardTurns(1);
      const first=[records.slice(),G._pendingEvent,G._eventFired.late,G._eventCooldown.late,
        G._eventCatCooldown.lateCat===EVENT_CAT_COOLDOWN];
      await fastForwardTurns(1);
      return [first,records,G._pendingEvent,G.turn];
    });
    assert.deepEqual(data,[[[2],null,2,5,true],[2],null,3]);
    console.log('PASS r28-fast-forward-event-recovery');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
