'use strict';
// R130 driver variant for the isolated #debug fixtures. Preserve each fixture's pre-load setup.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {Session,url}=require('node:inspector');
const {bootstrap,instrument}=require('../tests/flow-instrument.cjs');
const {readEntryScripts,versionFingerprint,report}=require('../tests/measure-source-coverage.cjs');
const {isolated}=require('./local-dom.cjs');
function digest(label){
  assert.match(label,/^tools\/r139-debug-(controls|battle)\.cjs$/);
  const h=createHash('sha256');
  for(const f of [__filename,require.resolve('./local-dom.cjs'),label])h.update(fs.readFileSync(f));
  return h.digest('hex');
}
module.exports={digest};
async function run(label){
  assert(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write','src'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('offline')};
  assert.equal(url(),undefined);
  const meta={environment:'local-dom',driver:digest(label),fingerprint:versionFingerprint()};
  const test=require(path.resolve(label));
  const root=fs.mkdtempSync('tests/artifacts/accept130/paired-');
  const flow=root+'/flow/case-0',v8=root+'/v8';
  fs.mkdirSync(flow,{recursive:true});fs.mkdirSync(v8);
  const rel=s=>path.relative(process.cwd(),s.file).replaceAll('\\','/');
  const scripts=readEntryScripts(),points=[],sources=new Map();
  for(const s of scripts)if(!s.inline)sources.set(rel(s),Buffer.from(instrument(s.source,rel(s),points)));
  let captures=0;
  await test.run((name,opts)=>isolated(name,{...opts,sources,bootstrap:bootstrap(points.length)+'\n'+(opts?.bootstrap||''),capture(w){
    const hits=Buffer.from(w.__romHits);
    assert.equal(hits.length,points.length);
    fs.writeFileSync(flow+'/'+(captures++)+'.hits',hits);
  }}));
  assert(captures>0);
  const session=new Session();
  const post=(method,params={})=>new Promise((ok,fail)=>session.post(method,params,(err,res)=>err?fail(err):ok(res)));
  session.connect();
  const entries=[];
  try{
    await post('Profiler.enable');
    await post('Profiler.startPreciseCoverage',{callCount:true,detailed:false});
    await test.run(isolated);
    const {result}=await post('Profiler.takePreciseCoverage');
    await post('Profiler.stopPreciseCoverage');
    for(const item of result){
      if(!item.url.startsWith('https://romance.invalid/'))continue;
      const file=new URL(item.url).pathname.slice(1)||'project_romance_v181.html';
      const range=item.functions[0]?.ranges[0];
      if(range?.count&&scripts.some(s=>rel(s)===file&&s.source.length===range.endOffset))entries.push({file,functions:item.functions});
    }
  }finally{session.disconnect();}
  assert(!process.exitCode);
  assert([...sources.keys()].every(f=>entries.some(e=>e.file===f)));
  assert.equal(digest(label),meta.driver);
  assert.equal(versionFingerprint(),meta.fingerprint);
  const resultPath=v8+'/case-0.json';
  fs.writeFileSync(resultPath,JSON.stringify({label,...meta,entries}));
  const mapped=report(scripts,[{label,resultPath,group:'local-dom',status:'passed'}],meta.fingerprint);
  fs.writeFileSync(v8+'/report.json',JSON.stringify({...mapped,...meta}));
  fs.writeFileSync(root+'/flow/report.json',JSON.stringify({results:[{label,passed:true,captures,code:0}],...meta}));
  console.log('COMPLETE',root,label,captures);
}
if(require.main===module)run(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
