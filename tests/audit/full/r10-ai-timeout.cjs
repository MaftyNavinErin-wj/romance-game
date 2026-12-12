'use strict';
const assert = require('node:assert/strict');
const {launchGame, start214ShuDirect} = require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r10-ai-timeout');
  try {
    await start214ShuDirect(page);
    const evidence = await page.evaluate(async()=>{
      for(const id of getScenarioFactions()) if(!['shu','wei'].includes(id)) G.factions[id]._eliminated=true;
      const native=window.setTimeout;
      const nativeClear=window.clearTimeout;
      const timers=new Map();
      let pendingSignal, finish, fallback=0, timerId=0;
      const budget=_aiCalcBudget;
      _aiCalcBudget=fid=>{if(fid==='wei')fallback++;return budget(fid);};
      enableClaudeAI();
      Object.assign(_claudeAI,{apiFormat:'openai',apiKey:'offline-fixture',endpoint:'https://fixture.invalid',proxyUrl:''});
      const response=(label, artifact=false)=>{
        const content=JSON.stringify({
          strategy_intent:label,thinking:label,actions:[{type:'set_corvee',level:'mid'}]
        });
        return {ok:true,json:async()=>artifact ? {content:[{text:content}]} : {choices:[{message:{content}}]}};
      };
      window.fetch=(_url,{signal})=>new Promise(resolve=>{pendingSignal=signal;finish=resolve;});
      window.setTimeout=(fn,ms,...args)=>{
        if(ms===30000||ms===15000){
          const id=--timerId;
          timers.set(id,fn);
          return id;
        }
        return native(fn,ms,...args);
      };
      window.clearTimeout=id=>{if(id<0)timers.delete(id);else nativeClear(id);};
      const stalled=runAI();
      timers.get(-1)();
      await stalled;
      const timedOut=pendingSignal?.aborted;
      G.turn++;
      window.fetch=async()=>response('new');
      await runAI();
      const read=()=>[
        _claudeAI._strategyMemory.wei?.strategy_intent,_claudeAI._lastThinking.wei,_claudeAI._callCount,
      ];
      const before=read();
      finish(response('old'));
      await new Promise(resolve=>native(resolve,0));
      const after=read();

      // The Artifact response body can already be pending when the caller cancels.
      const artifactController=new AbortController();
      let artifactSignal, finishBody;
      window.fetch=async(_url,{signal})=>{
        artifactSignal=signal;
        return {ok:true,json:()=>new Promise(resolve=>{finishBody=resolve;})};
      };
      const artifact=callClaudeArtifact('wei',artifactController.signal);
      await Promise.resolve();
      artifactController.abort();
      finishBody(await response('old-artifact',true).json());
      const artifactResult=await artifact;
      const afterArtifact=read();
      window.fetch=async()=>response('new-artifact',true);
      const validArtifact=await callClaudeArtifact('wei');
      const final=read();

      window.setTimeout=native;
      window.clearTimeout=nativeClear;
      disableClaudeAI();
      return {
        before,after,fallback,timedOut,timers:timers.size,artifactAborted:artifactSignal?.aborted,
        artifactResult,afterArtifact,validArtifact:validArtifact?.thinking,final,
      };
    });
    console.log(evidence);
    assert.equal(evidence.fallback,1);
    assert.equal(evidence.timedOut,true);
    assert.equal(evidence.timers,0);
    assert.deepEqual(evidence.before,['new','new',1]);
    assert.deepEqual(evidence.after,evidence.before);
    assert.equal(evidence.artifactAborted,true);
    assert.equal(evidence.artifactResult,null);
    assert.deepEqual(evidence.afterArtifact,evidence.before);
    assert.equal(evidence.validArtifact,'new-artifact');
    assert.deepEqual(evidence.final,['new-artifact','new-artifact',2]);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
