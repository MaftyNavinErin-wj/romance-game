'use strict';
// Hold the random stream constant each turn, independently of draws made during load.
const {launchGame}=require('../../visual_common');
const {pick,captureState}=require('../../smoke');
const {compareSave}=require('../../stress');
const assert=require('node:assert/strict');

(async()=>{
  const {browser,page,context}=await launchGame('r19-reload-continuity',async ctx=>{
    await ctx.route(/^https?:/,route=>route.abort());
    await ctx.addInitScript({content:'window.__SMOKE_TEST__=true;'+pick.toString()+';'+captureState.toString()+';window.__capture=captureState;'});
  });
  try{
    async function run(scenario,reload){
      const p=await context.newPage();
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.goto(page.url(),{waitUntil:'load'});
      const result=await p.evaluate(async({scenario,reload})=>{
        if(scenario==='190') G.playerFac='caocao';
        initGame(scenario);
        _fastForward=true;
        const snapshots=[];
        for(let i=1;i<=24;i++){
          let seed=i*121;
          Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
          await nextTurn();
          if(reload&&i===12){ _deserializeG(_serializeG()); _fastForward=true; }
          snapshots.push(window.__capture(G));
        }
        return JSON.parse(JSON.stringify(snapshots));
      },{scenario,reload});
      await p.close();
      assert.deepEqual(errors,[]);
      return result;
    }
    for(const scenario of ['190','214']){
      const direct=await run(scenario,false), restored=await run(scenario,true);
      for(let i=0;i<24;i++)compareSave(direct[i],restored[i],scenario+' tick '+(i+1));
      console.log('matched',scenario,24);
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
