'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r29-disabled-ai-events');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(()=>{
      // Force a choice to become unaffordable between AI preference and settlement.
      const hits=[];
      const def={id:'insufficient',category:'checks',icon:'',name:'开支',cooldown:2,priority:1,
        condition:fid=>fid==='wei'?{fid}:null,aiChoose:()=>0,
        choices:()=>[{disabled:true,effect:()=>hits.push('invalid')},{effect:()=>hits.push('fallback')}]};
      const defs=EVENT_DEFS.splice(0,EVENT_DEFS.length,def);
      try {
        rollEventsV2();
        const first=[hits.slice(),G._eventCooldown[def.id]];
        G._eventCooldown={};G._eventCatCooldown={};
        def.choices=()=>[{disabled:true,effect:()=>hits.push('invalid')}];
        rollEventsV2();
        return [first,hits,G._eventCooldown[def.id]??null,!!G._pendingEvent];
      }finally{EVENT_DEFS.splice(0,EVENT_DEFS.length,...defs);}
    });
    assert.deepEqual(data,[[['fallback'],2],['fallback'],null,false]);
    console.log('PASS r29-disabled-ai-events');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
