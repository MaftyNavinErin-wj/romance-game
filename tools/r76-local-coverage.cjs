'use strict';
// Offline fallback. Reuse the game's probe layout and exact V8 range matcher.
// A DOM checkpoint cannot stand in for the Chrome checkpoint.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { instrument, bootstrap } = require('../tests/flow-instrument.cjs');
const { readEntryScripts, report, versionFingerprint, options, selectCases } = require('../tests/measure-source-coverage.cjs');
const root = path.resolve(__dirname,'..');
const manifestFor = round => 'docs/memory/'+(['r124','r128'].includes(round)?'2026-12-16-':'2026-12-15-')+round+'dom-cases.txt';
const rel = file => path.relative(root,file).split(path.sep).join('/');
function driverHash(round='r76'){
  const manifest=manifestFor(round);
  const hash = createHash('sha256');
  for (const file of [__filename,require.resolve('./local-dom.cjs'),manifest,'docs/memory/2026-12-15-r75-cases.txt'])
    hash.update(fs.readFileSync(file));
  return hash.digest('hex');
}
module.exports = {driverHash};

async function run(){
  const round=({'--round78':'r78','--round78b':'r78b','--round81':'r81','--round82':'r82','--round88':'r88','--round89':'r89','--round96':'r96','--round105':'r105','--round108':'r108','--round109':'r109','--round110':'r110','--round116':'r116','--round117':'r117','--round124':'r124','--round128':'r128'})[process.argv[2]] || 'r76';
  const manifest=manifestFor(round);
  assert(process.permission && !process.permission.has('child') && !process.permission.has('fs.write','src'));
  require('node:net').Socket.prototype.connect=()=>{throw Error('Offline capture');};
  const {isolated} = require('./local-dom.cjs');
  const {Session,url} = require('node:inspector');
  assert.equal(url(),undefined); // Process-local session, no debugging port.
  const session = new Session();
  const post = (command,params={}) => new Promise((resolve,reject)=>
    session.post(command,params,(err,data)=>err?reject(err):resolve(data)));
  const labels = fs.readFileSync(manifest,'utf8').trim().split(/\r?\n/);
  const cases = selectCases(options(labels.flatMap(s=>['--include',s])));
  assert.deepEqual(cases.map(t=>t.label).sort(),[...labels].sort());
  const [start=0,end=labels.length] = process.argv.slice(round==='r76'?2:3).map(Number);
  assert(Number.isInteger(start) && Number.isInteger(end) && start>=0 && start<end && end<=labels.length);
  const meta = {environment:'local-dom',driver:driverHash(round),fingerprint:versionFingerprint()};
  const scripts=readEntryScripts(), points=[], sources=new Map();
  for(const s of scripts) if(!s.inline) {
    const file=rel(s.file);
    sources.set(file,Buffer.from(instrument(s.source,file,points)));
  }
  const out=fs.mkdtempSync('tests/artifacts/accept'+round.slice(1)+'/paired-');
  console.log('OUTPUT',out);
  const flow=path.join(out,'flow'), v8=path.join(out,'v8');
  fs.mkdirSync(flow); fs.mkdirSync(v8);
  const results=[],raw=[],hits=Buffer.alloc(points.length);
  const templateCases=new Set(fs.readFileSync('docs/memory/2026-12-15-r75-cases.txt','utf8')
    .split(/\r?\n/).filter(l=>l.startsWith('--template-events')).flatMap(l=>l.split(' ').slice(1)));
  if(round === 'r81'){
    templateCases.add('tests/audit/full/r10-formation.cjs');
    templateCases.add('tests/audit/full/r21-player-elite-squad.cjs');
  }
  async function execute(label,hooks){
    const saved=process.argv;
    process.argv=[process.execPath,path.resolve(label)];
    try {
      const launch = (name,opts={})=>isolated(name,{...opts,...hooks,templateEvents:templateCases.has(label)||!!opts.templateEvents});
      if (/^tests\/audit\/full\/(r27-(fast-forward-(guards|load)|legacy-(defaults|identity)|county-migration|pending-recruit-restore)|r28-(fast-forward-event-recovery|final-turn)|r34-core-tick-fallbacks)\.cjs$/.test(label)) {
        // These older tests launch an async IIFE. Await its completion and bind only the game launcher.
        const source = fs.readFileSync(label,'utf8');
        const start = source.indexOf('(async');
        assert(start > 0);
        const localRequire = require('node:module').createRequire(path.resolve(label));
        const test = require('node:vm').compileFunction(source.slice(0,start)+'return '+source.slice(start),['require'],{filename:label});
        // The timeout fixture deliberately advances the clock by 11 s. Require exactly its diagnostic.
        const launchGame = label.endsWith('/r27-fast-forward-guards.cjs')
          ? name => launch(name,{expectedErrors:['❌ Turn 2 exceeded 10s, aborting fast-forward']})
          : launch;
        await test(id=>id==='../../visual_common' ? {...localRequire(id), launchGame} : localRequire(id));
        assert(!process.exitCode, label);
      } else await require(path.resolve(label)).run(launch);
    } finally { process.argv=saved; }
  }
  session.connect();
  try {
    await post('Profiler.enable');
    for(const label of labels.slice(start,end)){
      const index=results.length;
      const dir=path.join(flow,'case-'+index);
      fs.mkdirSync(dir);
      let captures=0;
      console.log('BEGIN',label);
      await execute(label,{sources,bootstrap:bootstrap(points.length),capture(w){
        const bytes=Buffer.from(w.__romHits);
        assert.equal(bytes.length,hits.length);
        fs.writeFileSync(path.join(dir,(captures++)+'.hits'),bytes);
        for(let i=0;i<hits.length;i++)hits[i]|=bytes[i];
      }});
      assert(captures>0);
      results.push({label,passed:true,captures,code:0});
      await post('Profiler.startPreciseCoverage',{callCount:true,detailed:false});
      await execute(label,{});
      const {result}=await post('Profiler.takePreciseCoverage');
      await post('Profiler.stopPreciseCoverage');
      const entries=[];
      for(const item of result){
        if(!item.url.startsWith('https://romance.invalid/')) continue;
        const file=new URL(item.url).pathname.slice(1)||'project_romance_v181.html';
        const range=item.functions[0]?.ranges[0];
        if(!range?.count || !scripts.some(s=>rel(s.file)===file && s.source.length===range.endOffset)) continue;
        entries.push({file,functions:item.functions});
      }
      assert([...sources.keys()].every(file=>entries.some(e=>e.file===file)),'incomplete V8 capture '+label);
      const resultPath=path.join(v8,'case-'+index+'.json');
      fs.writeFileSync(resultPath,JSON.stringify({label,...meta,entries}));
      raw.push({label,group:'local-dom',resultPath,status:'passed'});
      console.log('PAIRED',label);
    }
  } finally {session.disconnect();}
  const summary={};
  points.forEach(({kind},i)=>{
    const metric=summary[kind]??={hit:0,total:0};
    metric.total+=['line','caseEntry'].includes(kind)?1:2;
    metric.hit+=(hits[i]&1)+((hits[i]>>1)&1);
  });
  const measured=report(scripts,raw,meta.fingerprint);
  assert.equal(meta.fingerprint,versionFingerprint());
  assert.equal(meta.driver,driverHash(round));
  fs.writeFileSync(path.join(v8,'report.json'),JSON.stringify({...measured,...meta}));
  fs.writeFileSync(path.join(flow,'report.json'),JSON.stringify({results,summary,...meta}));
  console.log('COMPLETE',out,raw.length,measured.summary.externalJS.union,measured.summary.htmlInline.union);
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
