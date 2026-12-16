'use strict';
// Isolated white-box verification only. The old local calcCP has no game caller.
// Never call it in the probe run or credit it as player-path evidence.
const {Session,url}=require('node:inspector');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r130-calc',async page=>{
  const check=!(await page.evaluate(()=>!!window.__romHits));
  const session=new Session(),checks=[];
  const post=(m,p={})=>new Promise((ok,bad)=>session.post(m,p,(err,r)=>err?bad(err):ok(r)));
  if(check){
    assert.equal(url(),undefined);
    session.connect();
    await post('Debugger.enable');
    const file='src/chains/military.js';
    const code=fs.readFileSync(file,'utf8');
    const start=code.indexOf('const calcCP = (units, enemyUnits)');
    const pos=code.indexOf('const atkTroops = attackers.reduce',start);
    assert(start>0&&pos>start);
    const {breakpointId}=await post('Debugger.setBreakpointByUrl',{
      url:'https://romance.invalid/'+file,lineNumber:code.slice(0,pos).split('\n').length-1});
    session.on('Debugger.paused',({params:{callFrames,hitBreakpoints}})=>{
      const frame=callFrames[0];
      if(frame.functionName==='resolveBattle'&&hitBreakpoints.includes(breakpointId)){
        session.post('Debugger.evaluateOnCallFrame',{callFrameId:frame.callFrameId,returnByValue:true,
          expression:'calcCP([], defenders)===0 && calcCP(attackers, defenders)===calcUnitATK(attackers[0],defenders,ter)+calcUnitATK(attackers[1],defenders,ter)'},
          (err,r)=>checks.push(!err&&r.result.value===true));
      }
      session.post('Debugger.resume');
    });
  }
  try{
    const rows=await page.evaluate(()=>{
      const {army,stage,roll,at,field}=battleFixture;
      return ['plain','forest','hill'].map(terrain=>{
        const atks=[army('wei','张辽',3500),army('wei','曹仁',1700)];
        const defs=[army('shu','魏延',3200,{pos:hexNeighbors(...at(field))[0]})];
        stage(...atks,...defs);
        roll(.85);
        const report=resolveBattle(atks,defs,terrain);
        return [report.atkLost,report.defLost,5200-atks.reduce((s,u)=>s+getUnitTroops(u),0),3200-getUnitTroops(defs[0])];
      });
    });
    for(const [a,b,c,d] of rows)assert.deepEqual([a,b],[c,d]);
    if(check)assert.deepEqual(checks,[true,true,true]);
    console.log('power consistency',check,checks);
  }finally{if(check)session.disconnect();}
});
module.exports={run};
