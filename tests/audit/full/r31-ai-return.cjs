'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

// Only the network boundary is replaced. Real decision cadence, command
// execution, rule fallback and slot loading run in an isolated browser.
(async()=>{
  const {browser,page}=await launchGame('r31-ai-return');
  try{
    await start214ShuDirect(page);
    const issues=[];
    page.on('pageerror',e=>issues.push(e.message));
    page.on('console',m=>{if(m.type()==='error')issues.push(m.text());});
    const result=await page.evaluate(async()=>{
      const saved={callClaudeAPI,aiDoDisband,enabled:_claudeAI.enabled};
      const restore=async()=>{if(!await loadFromSlot(2))throw Error('failed to restore slot');};
      try{
        for(const f of getScenarioFactions())if(!['shu','wei'].includes(f))G.factions[f]._eliminated=true;
        G.turn=2;
        _claudeAI._strategyMemory.wei={strategy_intent:'test',recent_actions:[],war_journal:[]};
        _claudeAI._lastStrategicTurn.wei=1;
        if(!await saveToSlot(2))throw Error('missing isolated save');
        const start=G.factions.wei.taxId;
        const target=TAX.find(t=>t.id!==start).id;
        const success={actions:[{type:'set_tax',level:target}]};
        const calls=[],fallback=[];
        aiDoDisband=fid=>{fallback.push(fid);return saved.aiDoDisband(fid);};
        _claudeAI.enabled=true;
        callClaudeAPI=async fid=>{calls.push([fid,_isStrategicTurn(fid)]);return success;};
        const read=()=>[G.factions.wei.taxId===target,_claudeAI._lastStrategicTurn.wei,fallback.length];
        await runAI();
        const tactical=read();
        G.turn=7;
        G.factions.wei.taxId=start;
        await runAI();
        const strategic=read();
        await restore();
        const stale=[];
        for(const fail of [false,true]){
          let deliver;
          callClaudeAPI=()=>new Promise((resolve,reject)=>{
            deliver=()=>fail?reject(Error('old request')):resolve(success);
          });
          const pending=runAI();
          if(!deliver)throw Error('no request started');
          await restore();
          const resources=JSON.stringify(G.factions.wei.res);
          deliver();
          await pending;
          stale.push([...read(),G.factions.wei.taxId===start,JSON.stringify(G.factions.wei.res)===resources]);
        }
        callClaudeAPI=async()=>({actions:[]});
        await runAI();
        return {tactical,strategic,calls,stale,fallback};
      }finally{
        callClaudeAPI=saved.callClaudeAPI;aiDoDisband=saved.aiDoDisband;_claudeAI.enabled=saved.enabled;
      }
    });
    assert.deepEqual(result.calls,[['wei',false],['wei',true]]);
    assert.deepEqual(result.tactical,[true,1,0]);
    assert.deepEqual(result.strategic,[true,7,0]);
    assert.deepEqual(result.stale,[[false,1,0,true,true],[false,1,0,true,true]]);
    assert.deepEqual(result.fallback,['wei']);
    assert.deepEqual(issues,[]);
    console.log('PASS r31-ai-return',JSON.stringify(result));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
