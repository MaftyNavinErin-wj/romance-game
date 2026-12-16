'use strict';
// Reuse only points outside the edited function, with an exact match of code and locations.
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
const prior=require('../docs/memory/2026-12-16-r132-review.json');
const candidate='d0e47a2', file='src/chains/military.js',fingerprint=versionFingerprint();
git('diff','--quiet',candidate,'--','src','project_romance_v181.html');
assert.equal(prior.candidate,'8f0d8b9');
assert.deepEqual(prior.missing,[]);
assert.equal(sha(read('project_romance_v181.html')),prior.html);
assert.equal(sha(read('tests/flow-instrument.cjs')),prior.instrument);
const old=git('show',prior.candidate+':'+file),now=read(file);
function region(source){
  const fn=parse(source,{ecmaVersion:'latest',locations:true}).body.find(n=>n.id?.name==='sortieFromCity');
  assert(fn);
  return {from:fn.loc.start.line,to:fn.loc.end.line,rest:source.slice(0,fn.start)+source.slice(fn.end)};
}
const a=region(old),b=region(now);
assert.equal(sha(a.rest),sha(b.rest));
assert.equal(a.from,b.from);
const points=[],original=[],inputs=[];
for(const [f,d] of prior.inputs){
  const s=read(f),before=f===file?old:s;
  assert.equal(sha(before),d,f);
  inputs.push([f,sha(s)]);
  instrument(before,f,original);
  instrument(s,f,points);
}
assert.equal(sha(JSON.stringify(original)),prior.pointHash);
const previous=inflateSync(Buffer.from(prior.hitsDeflateBase64,'base64'));
assert.equal(previous.length,original.length);
const reset=(p,r=b)=>p.file===file&&p.line>=r.from&&p.line<=r.to;
const preserved=original.map((p,i)=>[p,i]).filter(([p])=>!reset(p,a));
let cursor=0,inventory;
const hits=Buffer.from(points.map(p=>{
  if(reset(p))return 0;
  const [q,i]=preserved[cursor++];
  const line=p.file===file&&p.line>b.to?p.line-b.to+a.to:p.line;
  assert.deepEqual([p.file,line,p.column,p.kind,p.detail],[q.file,q.line,q.column,q.kind,q.detail]);
  return previous[i];
}));
assert.equal(cursor,preserved.length);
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
  const index=v.functions.map(e=>[e.file,e.line,e.column,e.name]);
  inventory??=index;
  assert.deepEqual(index,inventory);
  for(const entry of v.functions.filter(p=>reset(p))){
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
assert(rerun.size>0);
const expected=['r133-battles','r133-core','r133-ledgers','r133-military','r133-recruit','r133-sortie',
  'r133-tabs','r134-boot','r134-breakdown','r134-map','r135-orders','r136-legacy'];
assert.deepEqual([...cases].sort(),expected.map(n=>'tools/'+n+'.cjs'));
const missing=[...rerun].filter(x=>!seen.has(x));
const totals={functions:[inventory.length-missing.length,inventory.length]},remaining=[];
const add=(k,h,n)=>{const t=totals[k]??=[0,0];t[0]+=h;t[1]+=n;};
points.forEach((p,i)=>{
  if(!['line','decision'].includes(p.kind))return;
  const n=p.kind==='line'?1:2,h=(hits[i]&1)+((hits[i]>>1)&1);
  add(p.kind,h,n);
  if(reset(p))add('sortie_'+p.kind,h,n);
  if(n===1)return;
  if(/^src\/(chains\/\w+|data\/events|core\/(claude_ai|hubs|main|persist|scenario_accessors|tick))\.js$/.test(p.file))add('core',h,n);
  if(p.file==='src/chains/military.js')add('military',h,n);
  if(h<n)remaining.push([p.file,p.line,p.column,p.detail,hits[i]]);
});
console.log(JSON.stringify({candidate,fingerprint,prior:prior.candidate,cases,drivers,totals,missing,
  inputs,html:prior.html,instrument:prior.instrument,pointHash:sha(JSON.stringify(points)),
  hitsDeflateBase64:deflateSync(hits).toString('base64'),remaining},null,2));
