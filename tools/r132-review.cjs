'use strict';
// Only six tooltip literals changed. Re-measure the entire function and its callbacks.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {inflateSync,deflateSync}=require('node:zlib');
const {parse}=require('internal/deps/acorn/acorn/dist/acorn');
const {instrument}=require('../tests/flow-instrument.cjs');
const {versionFingerprint}=require('../tests/measure-source-coverage.cjs');
const {digest}=require('./r130-paired.cjs');
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const sha=s=>createHash('sha256').update(s).digest('hex');
const git=(...args)=>require('node:child_process').execFileSync('git',
  ['-c','safe.directory='+process.cwd().replaceAll('\\','/'),...args],{encoding:'utf8',maxBuffer:16*1024*1024}).replace(/\r\n/g,'\n');
const prior=require('../docs/memory/2026-12-16-r130-review.json');
const candidate='8f0d8b9', file='src/render/tooltips.js',fingerprint=versionFingerprint();
git('diff','--quiet',candidate,'--','src','project_romance_v181.html');
assert.equal(prior.candidate,'6d66f26');
assert.deepEqual(prior.missing,[]);
assert.equal(sha(read('project_romance_v181.html')),prior.html);
assert.equal(sha(read('tests/flow-instrument.cjs')),prior.instrument);
const old=git('show',prior.candidate+':'+file),now=read(file);
const fn=parse(now,{ecmaVersion:'latest',locations:true}).body.find(n=>n.id?.name==='showUnitBreakdown');
const lines=now.split('\n'),before=old.split('\n');
const changed=lines.flatMap((l,i)=>l===before[i]?[]:[i+1]);
assert.deepEqual(changed,[532,533,534,536,537,538]);
const mask=s=>s.replace(/_inlineHints\.push\('[^']+'\)/g,'_inlineHints.push()');
assert.equal(mask(old),mask(now));
const points=[],inputs=[];
for(const [f,d] of prior.inputs){
  const s=read(f);
  assert.equal(sha(f===file?old:s),d);
  inputs.push([f,sha(s)]);
  instrument(s,f,points);
}
assert.equal(sha(JSON.stringify(points)),prior.pointHash);
const hits=inflateSync(Buffer.from(prior.hitsDeflateBase64,'base64'));
assert.equal(hits.length,points.length);
const reset=p=>p.file===file&&p.line>=fn.loc.start.line&&p.line<=fn.loc.end.line;
points.forEach((p,i)=>{if(reset(p))hits[i]=0;});
const seen=new Set(),rerun=new Set(),drivers={},cases=[];
for(const dir of process.argv.slice(2)){
  const f=JSON.parse(read(dir+'/flow/report.json')),v=JSON.parse(read(dir+'/v8/report.json'));
  assert.equal(f.results.length,1);
  const [t]=f.results;assert(t.passed&&t.captures>0);
  assert(!cases.includes(t.label));cases.push(t.label);
  drivers[t.label]=digest(t.label);
  for(const r of [f,v]){
    assert.equal(r.fingerprint,fingerprint);
    assert.equal(r.driver,drivers[t.label]);
    assert.equal(r.environment,'local-dom');
  }
  assert.deepEqual(v.runs,[t.label]);assert.equal(v.results[0].status,'passed');
  assert.equal(v.functions.length,prior.totals.functions[1]);
  for(const entry of v.functions.filter(reset)){
    const id=[file,entry.line,entry.column].join(':');
    rerun.add(id);
    if(entry.counts[0]>0)seen.add(id);
  }
  const folder=dir+'/flow/case-0/';
  const files=fs.readdirSync(folder).filter(n=>n.endsWith('.hits'));
  assert.equal(files.length,t.captures);
  for(const name of files){
    const b=fs.readFileSync(folder+name);
    assert.equal(b.length,hits.length);
    for(let i=0;i<hits.length;i++)hits[i]|=b[i];
  }
}
assert.equal(rerun.size,9);
assert(cases.includes('tools/r131-tips.cjs'));
const missing=[...rerun].filter(x=>!seen.has(x));
const totals={functions:[4376-missing.length,4376]},remaining=[];
const add=(k,h,n)=>{const t=totals[k]??=[0,0];t[0]+=h;t[1]+=n;};
points.forEach((p,i)=>{
  if(!['line','decision'].includes(p.kind))return;
  const n=p.kind==='line'?1:2,h=(hits[i]&1)+((hits[i]>>1)&1);
  add(p.kind,h,n);
  if(reset(p))add('tips_'+p.kind,h,n);
  if(n===1)return;
  if(/^src\/(chains\/\w+|data\/events|core\/(claude_ai|hubs|main|persist|scenario_accessors|tick))\.js$/.test(p.file))add('core',h,n);
  if(p.file==='src/chains/military.js')add('military',h,n);
  if(h<n)remaining.push([p.file,p.line,p.column,p.detail,hits[i]]);
});
console.log(JSON.stringify({candidate,fingerprint,prior:prior.candidate,cases,drivers,totals,missing,
  inputs,html:prior.html,instrument:prior.instrument,pointHash:prior.pointHash,
  hitsDeflateBase64:deflateSync(hits).toString('base64'),remaining},null,2));
