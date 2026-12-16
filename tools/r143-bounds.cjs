'use strict';
const assert=require('node:assert/strict');
const {ResourceLoader}=require('jsdom');
const {bootGame}=require('../tests/smoke');
class Files extends ResourceLoader{
  fetch(url,opts){return url.startsWith('file:')?super.fetch(url,opts):null;}
}
async function main(scenario){
  assert(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('offline');};
  assert(['190','214'].includes(scenario));
  const errors=[],game=await bootGame(scenario,'project_romance_stress_96',{resources:new Files(),onError:e=>errors.push(String(e))});
  const {window:w,G}=game,counts={};
  try{
    const ids=[...w.getScenarioFactions()];
    const active=fid=>assert(ids.includes(fid)&&w.getFactionDef(fid),'unmapped '+fid+' turn '+G.turn);
    const unit=u=>{
      if(u.fac!=='rebel')active(u.fac);
      for(const s of u.squads)assert(s.genName,'unnamed squad '+u.id+' turn '+G.turn);
    };
    for(const [key,verify] of Object.entries({
      doEnthrone:active,aiConsiderEnthrone:active,_doRecruitWild:(name,fid)=>active(fid),
      _resolveBattleEngagement:attackers=>attackers.forEach(unit),
      resolveSiegeBattle:attackers=>attackers.forEach(unit)
    })){
      const real=w[key];
      assert.equal(typeof real,'function',key);
      counts[key]=0;
      w[key]=function(...args){counts[key]++;verify(...args);return real.apply(this,args);};
    }
    let squads=0;
    for(let i=0;i<=300;i++){
      assert.equal(G.turn,i+1);
      assert.deepEqual(errors,[]);
      assert.deepEqual([...w.getScenarioFactions()],ids);
      for(const fid of w.getPlayableFactions())active(fid);
      for(const fid of Object.keys(G.factions))if(fid!=='rebel')active(fid);
      for(const u of G.units){unit(u);squads+=u.squads.length;}
      if(i<300)await w.nextTurn();
    }
    console.log(JSON.stringify({scenario,turns:300,squads,counts,result:'pass'}));
  }finally{w.close();}
}
main(process.argv[2]).catch(e=>{console.error(e.stack);process.exitCode=1;});
