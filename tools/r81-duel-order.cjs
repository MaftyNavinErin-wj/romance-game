'use strict';
// Offline counterpart of the R64 browser-only probe. Run its assertions unchanged.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {Session, url} = require('node:inspector');
const {createRequire} = require('node:module');
assert(process.permission && !process.permission.has('child') && !process.permission.has('fs.write','src'));
assert.equal(url(),undefined);
require('node:net').Socket.prototype.connect=()=>{throw Error('offline');};
const {isolated} = require('./local-dom.cjs');
async function launchGame(name) {
  const session = await isolated(name);
  await session.page.evaluate(()=>{
    if(!SVGElement.prototype.click) SVGElement.prototype.click = function(){
      this.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
    };
  });
  return session;
}
async function main(){
  const fixture = path.resolve(__dirname,'r64-duel-order.cjs');
  const localRequire = createRequire(fixture);
  const source = fs.readFileSync(fixture,'utf8');
  const inspector = new Session();
  const post = (cmd,opts={})=>new Promise((resolve,reject)=>inspector.post(cmd,opts,(err,res)=>err?reject(err):resolve(res)));
  inspector.connect();
  try {
    await post('Profiler.enable');
    await post('Profiler.startPreciseCoverage',{callCount:true,detailed:false});
    // The fixture invokes run() on load. Await that invocation instead of starting it twice.
    const start = source.lastIndexOf('\nrun().catch(');
    assert(start>0);
    const invoke = vm.compileFunction(source.slice(0,start)+'\nreturn run();',['require'],{filename:fixture});
    await invoke(id=>id==='../tests/visual_common'?{launchGame}:localRequire(id));
    const {result} = await post('Profiler.takePreciseCoverage');
    const file='src/render/battle_modals.js';
    const entries=result.filter(r=>r.url==='https://romance.invalid/'+file).map(r=>({file,functions:r.functions}));
    assert(entries.length>0);
    fs.writeFileSync(path.join(process.argv[2],'local-dom.json'),JSON.stringify({entries}));
  } finally { inspector.disconnect(); }
}
main().catch(e=>{ console.error(e);process.exitCode=1; });
