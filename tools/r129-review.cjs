'use strict';
// Provisional only. Invalidate both edited functions. No signed checkpoint is produced.
// node --expose-internals tools/r129-review.cjs <R128 extended diagnostic> <paired dirs ...>
const fs=require('node:fs'), assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {parse}=require('internal/deps/acorn/acorn/dist/acorn');
const {instrument}=require('../tests/flow-instrument.cjs');
const {versionFingerprint}=require('../tests/measure-source-coverage.cjs');
const {driverHash}=require('./r76-local-coverage.cjs');
const read=f=>fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n');
const sha=s=>createHash('sha256').update(s).digest('hex');
const git=(...args)=>require('node:child_process').execFileSync('git',
  ['-c','safe.directory='+process.cwd().replaceAll('\\','/'),...args],{encoding:'utf8',maxBuffer:16*1024*1024}).replace(/\r\n/g,'\n');
const [base,...dirs]=process.argv.slice(2);
const more=dirs[0]==='--supplement';
if(more)dirs.shift();
const prev=JSON.parse(read(base)), fingerprint=versionFingerprint();
assert.equal(prev.gameCommit,'0f788ae');
assert.equal(prev.cases.length,67);
assert.deepEqual(prev.outstanding,[]);
assert.equal(sha(read('tests/flow-instrument.cjs')),prev.instrument);
assert.equal(sha(read('project_romance_v181.html')),prev.html);
git('diff','--quiet','6d66f26','--','src','project_romance_v181.html');
const military='src/chains/military.js',tick='src/core/tick.js';
const invalidate={[military]:'checkAmbushTriggers',[tick]:'fastForwardTurns'};
const original=[],points=[],ranges={},oldRanges={};
function region(source,name){
  const fn=parse(source,{ecmaVersion:'latest',locations:true}).body.find(n=>n.id?.name===name);
  assert(fn);
  return {from:fn.loc.start.line,to:fn.loc.end.line,rest:source.slice(0,fn.start)+source.slice(fn.end)};
}
for(const [file,digest] of prev.inputs){
  const now=read(file), old=invalidate[file]?git('show',prev.gameCommit+':'+file):now;
  assert.equal(sha(old),digest,file);
  if(invalidate[file]){
    ranges[file]=region(now,invalidate[file]);
    oldRanges[file]=region(old,invalidate[file]);
    assert.equal(sha(ranges[file].rest),sha(oldRanges[file].rest));
  }
  instrument(old,file,original);instrument(now,file,points);
}
assert.equal(sha(JSON.stringify(original)),prev.pointHash);
const previous=require('node:zlib').inflateSync(Buffer.from(prev.hitsDeflateBase64,'base64'));
assert.equal(previous.length,original.length);
function stable(file,line,range){
  const r=range[file];
  return !r||line<r.from?line:line>r.to?line-r.to+r.from:null;
}
const unchanged=(p,range)=>stable(p.file,p.line,range)!==null;
const key=(p,range)=>JSON.stringify([p.file,stable(p.file,p.line,range),p.column,p.kind,p.detail]);
const kept=original.map((p,i)=>[p,i]).filter(([p])=>unchanged(p,oldRanges));
let cursor=0;
const hits=Buffer.from(points.map(p=>{
  if(!unchanged(p,ranges))return 0;
  const [old,i]=kept[cursor++];
  assert.equal(key(old,oldRanges),key(p,ranges));
  return previous[i];
}));
assert.equal(cursor,kept.length);
const missing=new Set([...prev.evidence.external.missing,...prev.evidence.inline.missing]);
const labels=new Set(), reached=new Set(),current=new Set();
const rounds=more?['r78','r81','r88','r96','r105','r116','r124','r128']:['r78','r128'];
const manifests=new Map(rounds.map(id=>[driverHash(id),new Set(read('docs/memory/2026-12-'+
  (['r124','r128'].includes(id)?'16':'15')+'-'+id+'dom-cases.txt').trim().split('\n'))]));
const drivers={};
for(const dir of dirs){
  const f=JSON.parse(read(dir+'/flow/report.json')),v=JSON.parse(read(dir+'/v8/report.json'));
  for(const r of [f,v]){
    assert.equal(r.fingerprint,fingerprint);assert.equal(r.environment,'local-dom');
    assert.equal(r.driver,f.driver);
  }
  assert.deepEqual(f.results.map(t=>t.label),v.runs);
  assert.deepEqual(v.results.map(t=>t.label),v.runs);
  assert(v.results.every(t=>t.status==='passed'));
  f.results.forEach((t,i)=>{
    if(more&&t.label.startsWith('tools/')){
      assert.equal(f.driver,require('./r130-paired.cjs').digest(t.label));
      drivers[t.label]=f.driver;
    }else assert(manifests.get(f.driver)?.has(t.label));
    assert(t.passed&&t.captures>0&&!labels.has(t.label),t.label);
    labels.add(t.label);
    const folder=dir+'/flow/case-'+i;
    const files=fs.readdirSync(folder).filter(n=>n.endsWith('.hits'));
    assert.equal(files.length,t.captures);
    for(const name of files){
      const b=fs.readFileSync(folder+'/'+name);assert.equal(b.length,hits.length);
      for(let j=0;j<b.length;j++)hits[j]|=b[j];
    }
  });
  assert.equal(v.functions.length,4376);
  for(const fn of v.functions){
    const id=[fn.file,fn.line,fn.column].join(':');
    current.add(id);
    const r=ranges[fn.file];
    if(unchanged(fn,ranges)){
      const line=r&&fn.line>r.to?fn.line-r.to+oldRanges[fn.file].to:fn.line;
      if(!missing.has([fn.file,line,fn.column].join(':')))reached.add(id);
    }
    if(fn.counts.some(n=>n>0))reached.add(id);
  }
}
assert.equal(current.size,4376);
if(more){
  const signedSource=JSON.parse(read('docs/memory/2026-12-16-r129-review.json'));
  assert.equal(signedSource.fingerprint,fingerprint);
  assert(signedSource.cases.every(label=>labels.has(label)));
  assert(labels.size>signedSource.cases.length);
}else assert.equal(labels.size,10);
let file;
const edits=new Set();
for(const s of git('diff','-U0','a8a1dd4','6d66f26','--','src').split('\n')){
  if(s.startsWith('+++ b/'))file=s.slice(6);
  const match=s.match(/^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@/);
  if(match)for(let i=0;i<Number(match[2]??1);i++)edits.add(file+':'+(Number(match[1])+i));
}
const totals={functions:[reached.size,current.size]},gaps=[];
function add(name,h,n){const t=totals[name]??=[0,0];t[0]+=h;t[1]+=n;}
points.forEach((p,i)=>{
  if(!['line','decision'].includes(p.kind))return;
  const n=p.kind==='line'?1:2,h=(hits[i]&1)+((hits[i]>>1)&1);
  add(p.kind,h,n);
  if(edits.has(p.file+':'+p.line)){
    add('edited_'+p.kind,h,n);
    if(h<n)gaps.push([p.file,p.line,p.column,p.kind,hits[i]]);
  }
  if(p.kind!=='decision')return;
  if(/^src\/(chains\/\w+|data\/events|core\/(claude_ai|hubs|main|persist|scenario_accessors|tick))\.js$/.test(p.file))add('core',h,n);
  if(p.file===military)add('military',h,n);
});
const result={candidate:'6d66f26',fingerprint,prior:prev.gameCommit,priorCases:prev.cases,cases:[...labels].sort(),
  totals,gaps,missing:[...current].filter(id=>!reached.has(id))};
if(more){
  result.drivers=drivers;
  result.inputs=prev.inputs.map(([file])=>[file,sha(read(file))]);
  result.pointHash=sha(JSON.stringify(points));
  result.hitsDeflateBase64=require('node:zlib').deflateSync(hits).toString('base64');
  result.html=prev.html;
  result.instrument=prev.instrument;
  result.remaining=points.flatMap((p,i)=>p.kind==='decision'&&hits[i]!==3?
    [[p.file,p.line,p.column,p.detail,hits[i]]]:[]);
}
console.log(JSON.stringify(result,null,2));
