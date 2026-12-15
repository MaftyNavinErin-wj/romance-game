'use strict';
// Same future draws in a running game and a separate VM restored from its midgame save.
const assert = require('node:assert/strict');
const {ResourceLoader}=require('jsdom');
const {bootGame}=require('../tests/smoke');
const {inspect,saveProjection,compareSave}=require('../tests/stress');
class Files extends ResourceLoader {
  fetch(url,opts){return url.startsWith('file:')?super.fetch(url,opts):null;}
}
async function main(){
  assert(process.permission && !process.permission.has('child') && !process.permission.has('fs.write'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('offline');};
  const [scenario,index='0',step='12',span='120']=process.argv.slice(2);
  assert(['190','214'].includes(scenario));
  assert([step,span].every(v=>Number.isSafeInteger(+v)&&+v>0&&+v<=300));
  const seed='project_romance_stress_'+index,errors=[];
  const boot=(id,s)=>bootGame(id,s,{resources:new Files(),onError:e=>errors.push(String(e))});
  const a=await boot(scenario,seed);
  let b,turns=0,loads=0;
  const check=()=>{
    assert.deepEqual(errors,[]);
    for(const game of [a,b])inspect(game.window,game.G);
    compareSave(saveProjection(a.window,a.G),saveProjection(b.window,b.G),'turn '+a.G.turn);
  };
  try{
    b=await boot(scenario==='190'?'214':'190',seed+'-other');
    const draw=a.window.Math.random;
    while(turns<+span){
      if(!(turns%+step)){
        b.window._deserializeG(a.window._serializeG());
        b.window.__setFF__(true);
        loads++;
        check();
      }
      const values=[];
      let cursor=0;
      a.window.Math.random=()=>{const x=draw();values.push(x);return x;};
      b.window.Math.random=()=>{assert.ok(cursor<values.length,'extra random draw at '+b.G.turn);return values[cursor++];};
      await a.window.nextTurn();
      await b.window.nextTurn();
      turns++;
      assert.equal(a.G.turn,turns+1);
      check();
      assert.equal(cursor,values.length,'draw count at '+a.G.turn);
    }
    console.log(JSON.stringify({scenario,index,loads,turns,result:'pass'}));
  }finally{a.window.close();b?.window.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
