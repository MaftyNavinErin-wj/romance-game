'use strict';
// Independent report checks. These use the real resolvers in an isolated DOM.
const assert = require('node:assert/strict');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r124-reports',async page=>{
  const cases=await page.evaluate(()=>{
    const {army,stage,roll,field,at}=battleFixture;
    const site=hexNeighbors(...at(field))[0];
    const rows=[];
    for(const name of ['陆逊','吕蒙']){
      const {q,r}=CITY_MAP.chengdu;
      const home=name==='吕蒙';
      const a=army('wu',name,1600,{pos:home?hexNeighbors(q,r)[0]:field});
      const d=army('shu','赵云',6500,{pos:home?{col:q,row:r}:site,status:'camp',movePath:[]});
      d.squads.push({...d.squads[0],genName:'马谡',morale:12,troops:500,maxTroops:500});
      stage(a,d);
      roll(.55);
      const morale=()=>d.squads.map(s=>s.morale);
      _showCampBattleConfirm([a],[d],'营寨复验');
      const preview=morale();
      const fire=document.getElementById('bcDuelArea').textContent.includes('火营');
      document.getElementById('battleConfirmModal').style.display='none';
      const battle=resolveBattle;
      let entry,report;
      try{
        resolveBattle=(...args)=>{entry=morale();return battle(...args);};
        report=resolveCampBattle([a],[d],'assault','营寨复验',false);
      }finally{resolveBattle=battle;}
      const exp=()=>d.exp||0;
      const before=exp();
      _battleReports.push(report);
      _fastForward=true;
      try{showNextBattleReport();}finally{_fastForward=false;}
      const after=exp();
      showNextBattleReport();
      rows.push([name,fire,preview,entry,report.atkWins,after>before,after===exp(),_battleReports.length,d.status,d.movePath]);
    }
    for(const intimacy of [74,75]){
      const a=army('wei','张辽',3000);
      a.squads.push({...a.squads[0],genName:'曹仁'});
      const d=army('shu','赵云',5500,{pos:site});
      stage(a,d);
      setIntimacy('张辽','曹仁',intimacy);
      roll(.55);
      const battle=resolveBattle([a],[d],'plain');
      _battleReports.push({...battle,type:'battle',node:'连携复验',atkFac:a.fac,defFac:d.fac,
        atkNames:'张辽部',defNames:'赵云部',_atkUnitIds:[a.id],_defUnitIds:[d.id]});
      showNextBattleReport();
      const lines=_currentBattleReport.synergyLogs||[];
      const text=document.getElementById('brBody').textContent;
      rows.push([intimacy,lines.length,lines.every(line=>text.split(line).length===2),text.includes('✨ 连携')]);
      closeBattleModal();
    }
    return rows;
  });
  console.log(JSON.stringify(cases));
  assert.deepEqual(cases,[
    ['陆逊',true,[80,12],[75,10],false,true,true,0,'camp',[]],
    ['吕蒙',false,[80,12],[80,12],false,true,true,0,'camp',['chengdu']],
    [74,0,true,false],[75,1,true,true]
  ]);
});
module.exports={run};

// Collect only the two changed scripts. Use source ranges from an uninstrumented run.
async function capture(dir) {
  const fs=require('node:fs'), path=require('node:path');
  const {Session,url}=require('node:inspector');
  const {instrument,bootstrap}=require('../tests/flow-instrument.cjs');
  const {readEntryScripts,report}=require('../tests/measure-source-coverage.cjs');
  const {isolated}=require('./local-dom.cjs');
  assert(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write','src'));
  assert.equal(url(),undefined);
  require('node:net').Socket.prototype.connect=()=>{throw Error('offline');};
  const files=['src/chains/military.js','src/render/battle_modals.js'];
  const points=[],sources=new Map();
  for(const f of files)sources.set(f,Buffer.from(instrument(fs.readFileSync(f,'utf8'),f,points)));
  let hits;
  await run(name=>isolated(name,{sources,bootstrap:bootstrap(points.length),
    capture(w){hits=Buffer.from(w.__romHits);}}));
  assert.equal(hits.length,points.length);
  const session=new Session();
  const post=(cmd,opts={})=>new Promise((ok,fail)=>session.post(cmd,opts,(err,data)=>err?fail(err):ok(data)));
  session.connect();
  try{
    await post('Profiler.enable');
    // Repeat R30's private-helper check in this isolated VM only. No flow probes
    // are active. This function has no ordinary caller in the camp modal.
    await post('Debugger.enable');
    const file=files[1], source=fs.readFileSync(file,'utf8');
    const pos=source.indexOf("document.getElementById('bcLocation')",source.indexOf('function _showCampBattleConfirm('));
    assert(pos>0);
    const {breakpointId}=await post('Debugger.setBreakpointByUrl',{
      url:'https://romance.invalid/'+file,lineNumber:source.slice(0,pos).split('\n').length-1});
    const checks=[];
    session.on('Debugger.paused',({params:{callFrames,hitBreakpoints}})=>{
      const frame=callFrames[0];
      if(frame.functionName==='_showCampBattleConfirm'&&hitBreakpoints.includes(breakpointId)){
        session.post('Debugger.evaluateOnCallFrame',{callFrameId:frame.callFrameId,returnByValue:true,
          expression:'facName("shu")===getFactionDef("shu").name && facName("__missing__")==="__missing__"'},
          (error,res)=>checks.push(!error&&res.result.value===true));
      }
      session.post('Debugger.resume');
    });
    await post('Profiler.startPreciseCoverage',{callCount:true,detailed:false});
    await run(isolated);
    const {result}=await post('Profiler.takePreciseCoverage');
    assert.deepEqual(checks,[true,true]);
    await post('Debugger.disable');
    const entries=files.map(file=>{
      const matches=result.filter(r=>r.url==='https://romance.invalid/'+file);
      assert.equal(matches.length,1);
      assert.equal(matches[0].functions[0].ranges[0].endOffset,fs.readFileSync(file,'utf8').length);
      return {file,functions:matches[0].functions};
    });
    const resultPath=path.join(dir,'raw.json');
    fs.writeFileSync(resultPath,JSON.stringify({entries}));
    const scripts=readEntryScripts().filter(s=>!s.inline&&files.includes(path.relative('.',s.file).split(path.sep).join('/')));
    assert.equal(scripts.length,2);
    const data=report(scripts,[{label:'r124-reports',resultPath,status:'passed'}],process.argv[3]);
    const entered=data.functions.filter(f=>f.counts[0]>0).map(f=>[f.file,f.line,f.column].join(':'));
    const whiteBox=file+':402:19';
    assert(entered.includes(whiteBox));
    fs.writeFileSync(path.join(dir,'extra.json'),JSON.stringify({files,points,hits:[...hits],entered,whiteBox}));
  }finally{session.disconnect();}
}
if(require.main===module)capture(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
