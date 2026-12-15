'use strict';
// Run from the game root: node --expose-internals tools/r39-coverage.cjs <r33 tree> <output prefix> <report dirs...>
// --round43 uses R39 as the reference for R43. --round46 uses R43 for R46. --round50 uses R46 for R50.
// --round50b rechecks the extra defender fix against the frozen R50 build.
// --round50c adds boundary cases on the same game source with its own test fingerprint.
// The prior round is a signed cumulative checkpoint. Invalidate modified functions, including nested callbacks.
// Never merge captures from a different fingerprint or from unsuccessful cases.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { deflateSync, inflateSync } = require('node:zlib');
const assert = require('node:assert/strict');
const { parse } = require('internal/deps/acorn/acorn/dist/acorn');
const { JSDOM } = require('jsdom');
const { instrument } = require('../tests/flow-instrument.cjs');
const { versionFingerprint } = require('../tests/measure-source-coverage.cjs');
const rounds = {
  '--round43': ['r39','r43','680dd65',4301],
  '--round46': ['r43','r46','93d658b',4308],
  '--round50': ['r46','r50','f02d324',4308],
  '--round50b': ['r50','r50b','4546880',4313],
  '--round50c': ['r50b','r50c','4546880',4313],
  '--round53': ['r50c','r53','8eccc71',4313],
  '--round56': ['r53','r56','e65d1d7',4316],
  '--round56b': ['r56','r56b','e1ffd7c',4317],
  '--round57': ['r56b','r57','e1ffd7c',4316],
  '--round64': ['r57','r64','5218c25',4316],
  '--round71': ['r64','r71','198a7ea',4315],
  '--round72': ['r71','r72','470d435',4316],
  '--round76': ['r71','r76','5c06568',4316],
  '--round76dom': ['r71','r76dom','5c06568',4316],
  '--round78dom': ['r76dom','r78dom','9df4a61',4332],
  '--round78bdom': ['r78dom','r78bdom','9df4a61',4331],
  '--round81dom': ['r78bdom','r81dom','43b4adc',4331],
  '--round82dom': ['r81dom','r82dom','43b4adc',4335],
  '--round88dom': ['r82dom','r88dom','edb4155',4335],
  '--round89dom': ['r88dom','r89dom','edb4155',4337],
  '--round96dom': ['r89dom','r96dom','be46eb0',4337],
  '--round105dom': ['r96dom','r105dom','589f76e',4337],
  '--round108dom': ['r105dom','r108dom','589f76e',4337],
  '--round109dom': ['r108dom','r109dom','589f76e',4337],
  '--round110dom': ['r109dom','r110dom','589f76e',4337],
  '--round116dom': ['r110dom','r116dom','07ce86d',4337],
  '--round117dom': ['r116dom','r117dom','07ce86d',4337],
  '--round124dom': ['r117dom','r124dom','a8a1dd4',4337],
  '--round128dom': ['r124dom','r128dom','0f788ae',4341],
};
const checkpointArgs = Object.hasOwn(rounds, process.argv[2]) ? rounds[process.argv[2]] : null;
const [from, to, gameCommit, expectedFunctions] = checkpointArgs || ['r33','r39','2ddc62e',4295];
const [oldRoot, prefix, ...runs] = process.argv.slice(checkpointArgs ? 3 : 2);
const checkpointPath = round => ['r124dom','r128dom'].includes(round) ? 'docs/memory/2026-12-16-'+round : 'docs/memory/' + (['r53','r56','r56b','r57','r64','r71','r72','r76','r76dom','r78dom','r78bdom','r81dom','r82dom','r88dom','r89dom','r96dom','r105dom','r108dom','r109dom','r110dom','r116dom','r117dom'].includes(round) ? '2026-12-15-' : '2026-12-14-') + round;
const domRound = to.endsWith('dom') ? to.slice(0,-3) : null;
const base = checkpointPath(from);
const current = checkpointPath(to);
const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const sha = value => createHash('sha256').update(value).digest('hex');
const prior = JSON.parse(read(base+'-coverage.json'));
const entry = 'project_romance_v181.html';
const core = f => /^src\/(chains\/\w+|data\/events|core\/(claude_ai|hubs|main|persist|scenario_accessors|tick))\.js$/.test(f);
const fingerprint = versionFingerprint();
assert.equal(prior.instrument, sha(read('tests/flow-instrument.cjs')));
assert.equal(prior.node, process.version);
const git = require('node:child_process').execFileSync;
function verifySource(root,revision){
  const paths = ['src',entry];
  const args=['-c','safe.directory='+path.resolve(root).replaceAll('\\','/'),'-C',root];
  git('git',[...args,'diff','--quiet',revision,'--',...paths]);
}
// Read a pinned prior source tree directly from Git when no checkout is available.
const priorFromGit = oldRoot === 'git:'+prior.commit;
if (!priorFromGit) verifySource(oldRoot,prior.commit);
verifySource('.',gameCommit);
const input = (dir,file) => priorFromGit && dir===oldRoot
  ? git('git',['-c','safe.directory='+process.cwd().replaceAll('\\','/'),'show',prior.commit+':'+file],
      {encoding:'utf8',maxBuffer:16*1024*1024}).replace(/\r\n/g,'\n')
  : read(path.join(dir,file));
function inventory(root) {
  const dom = new JSDOM(input(root,entry), {includeNodeLocations:true});
  const points = [], inputs = [], sections = new Map(), functions = new Map();
  function index(source, file, offset, label) {
    const pos = node => [node.loc.start.line+offset, node.loc.start.column+1];
    const ast = parse(source,{ecmaVersion:'latest', locations:true});
    // Scope each event independently. Each changed event discards its prior callbacks.
    const parts = ast.body.flatMap(n => n.declarations?.[0]?.id?.name === 'EVENT_DEFS'
      ? n.declarations[0].init.elements : [n]);
    const regions = [];
    function walk(node, parent, owner) {
      if (['ArrowFunctionExpression','FunctionExpression','FunctionDeclaration'].includes(node.type)) {
        const method = parent?.type === 'MethodDefinition' ||
          (parent?.type === 'Property' && (parent.method || parent.kind !== 'init'));
        const [line,col] = pos(method ? parent : node);
        const key = [file,line,col].join(':');
        assert(!functions.has(key), key);
        functions.set(key, {key, inline:file===entry, owner, start:node.start-owner.start, end:node.end-owner.start});
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) { for (const child of value) if(child?.type) walk(child,node,owner); }
        else if (value?.type) walk(value,node,owner);
      }
    }
    const seen = new Map();
    for (const part of parts) {
      const hash = sha(source.slice(part.start,part.end));
      const index = seen.get(hash)||0;
      seen.set(hash,index+1);
      const [line,column] = pos(part);
      const region = {id:label+':'+hash+':'+index, start:part.start, line,column,
        end:part.loc.end.line+offset, last:part.loc.end.column+1};
      regions.push(region);
      walk(part,null,region);
    }
    sections.set(label,regions);
  }
  let inline = 0;
  for (const el of dom.window.document.scripts) {
    const file = el.getAttribute('src');
    if(!file) {
      index(el.textContent,entry,dom.nodeLocation(el).startTag.endLine-1,'inline'+inline++);
    } else if (/^src\/[^:]+\.js$/.test(file)) {
      const source = input(root,file);
      inputs.push([file,sha(source)]);
      instrument(source,file,points);
      index(source,file,0,file);
    }
  }
  dom.window.close();
  const ordinals = new Map();
  function pointKey(p) {
    const r = sections.get(p.file).find(s => (s.line<p.line || s.line===p.line && s.column<=p.column)
      && (p.line<s.end || p.line===s.end && p.column<s.last));
    // The EVENT_DEFS declaration itself is not an individual event.
    if(!r) return null;
    // Chained logical operators can share a start column; preserve instrumentation order.
    const key = [r.id,p.line-r.line,p.column,p.kind,p.detail].join('|');
    const ordinal = ordinals.get(key) || 0;
    ordinals.set(key,ordinal+1);
    return key+'|'+ordinal;
  }
  return {points,inputs,functions,keys:points.map(pointKey)};
}
const priorInv = inventory(oldRoot), now = inventory('.');
assert.deepEqual(priorInv.inputs,prior.inputs);
assert.equal(sha(JSON.stringify(priorInv.points)),prior.pointHash);
assert.equal(priorInv.functions.size,expectedFunctions);
if (checkpointArgs) {
  assert.equal(sha(input(oldRoot,entry)),prior.html);
  assert.deepEqual(prior.evidence.external.missing,[]);
  assert.deepEqual(prior.evidence.inline.missing,[]);
}
assert.deepEqual(now.inputs.map(x=>x[0]),prior.inputs.map(x=>x[0]));
const then = inflateSync(Buffer.from(prior.hitsDeflateBase64,'base64'));
assert.equal(then.length, prior.points);
function summarize(inv,hits) {
  const summary = {}, coreStats = {hit:0,total:0}, missing = ['文件\t行\t列\t判定\t未见结果\t核心'];
  inv.points.forEach(({file,line,column,kind,detail},i) => {
    const metric = summary[kind] ??= {hit:0,total:0};
    const outcomes = ['caseEntry','line'].includes(kind) ? ['entered'] : ['false','true'];
    outcomes.forEach((value,b) => {
      const hit = (hits[i]>>b)&1;
      metric.total++; metric.hit += hit;
      if(kind!=='decision') return;
      if(core(file)) { coreStats.total++; coreStats.hit+=hit; }
      if(!hit) missing.push([file,line,column,detail,value,Number(core(file))].join('\t'));
    });
  });
  return {summary,core:coreStats,missing:missing.join('\n')+'\n'};
}
const check = summarize(priorInv,then);
assert.deepEqual(check.summary,prior.summary);
assert.deepEqual(check.core,prior.core);
assert.equal(check.missing.trim(),read(base+'-remaining.tsv').trim());
const oldKeys = new Map();
priorInv.keys.forEach((k,i)=>{if(k){assert(!oldKeys.has(k),k);oldKeys.set(k,i);}});
const inherited = Buffer.from(now.keys.map(k=>oldKeys.has(k)?then[oldKeys.get(k)]:0));
const fnKey = f => [f.owner.id,f.start,f.end].join(':');
const oldFn = new Set([...priorInv.functions.values()].map(fnKey));
const fresh = Buffer.alloc(now.points.length), entered = new Set(), flow = new Set(), v8 = new Set();
// Optional supplementary R128 diagnosis, never eligible to become a checkpoint.
const extended = to==='r128dom' && process.env.R39_DIAGNOSTIC && process.env.R128_EXTENDED==='1';
const catalogs = new Map();
if(extended)for(const id of ['r78','r96','r105','r128']){
  const driver=require('./r76-local-coverage.cjs').driverHash(id);
  catalogs.set(driver,new Set(read(checkpointPath(id+'dom')+'-cases.txt').trim().split('\n')));
}
for(const dir of runs) {
  const report = JSON.parse(read(path.join(dir,'report.json')));
  assert.equal(report.fingerprint,fingerprint,dir);
  if(domRound) {
    assert.equal(report.environment,'local-dom');
    if(extended)assert(report.results.every(r=>catalogs.get(report.driver)?.has(r.label)));
    else assert.equal(report.driver,require('./r76-local-coverage.cjs').driverHash(domRound));
  }
  if(to==='r76'||domRound) {
    if(to==='r76') assert.equal(report.environment,undefined);
    assert(report.results.length>0 && report.results.every(r=>report.functions ? r.status==='passed' : r.passed));
    const seen=report.functions?v8:flow;
    const labels=report.results.map(r=>r.label);
    assert.equal(new Set(labels).size,labels.length);
    assert(labels.every(label=>!seen.has(label)));
    if(report.functions) {
      assert.deepEqual(report.runs,labels);
      assert.equal(new Set(report.functions.map(f=>[f.file,f.line,f.column].join(':'))).size,now.functions.size);
      assert(report.functions.every(f=>f.counts.length===labels.length));
    } else assert(report.results.every(r=>r.captures>0));
  }
  if(report.functions) {
    assert.equal(report.functions.length,now.functions.size);
    for(const run of report.runs) v8.add(run);
    for(const fn of report.functions) {
      const key = [fn.file,fn.line,fn.column].join(':');
      assert(now.functions.has(key),key);
      if(fn.counts.some(n=>n>0)) entered.add(key);
    }
    continue;
  }
  const batch = Buffer.alloc(fresh.length);
  report.results.forEach((r,i)=>{
    if(!r.passed) return;
    flow.add(r.label);
    const folder=path.join(dir,'case-'+i);
    const captures=fs.readdirSync(folder).filter(f=>f.endsWith('.hits'));
    assert.equal(captures.length,r.captures);
    for(const name of captures) {
      const bytes=fs.readFileSync(path.join(folder,name));
      assert.equal(bytes.length,batch.length);
      for(let j=0;j<bytes.length;j++) batch[j]|=bytes[j];
    }
  });
  assert.deepEqual(summarize(now,batch).summary,report.summary);
  for(let j=0;j<batch.length;j++) fresh[j]|=batch[j];
}
// A supplemental test outside the audit catalog contributes only its two scripts.
let extra;
if(to==='r124dom' && runs.length) {
  const probe='tools/r124-reports.cjs';
  const digest=sha(read(probe));
  const dir=fs.mkdtempSync(path.resolve('tests/artifacts/accept124/reports-'));
  git(process.execPath,['--permission','--allow-fs-read=.','--allow-fs-read=../../node_modules',
    '--allow-fs-write='+dir,'--allow-inspector','--expose-internals',probe,dir,fingerprint],{stdio:'inherit'});
  assert.equal(sha(read(probe)),digest);
  assert.equal(versionFingerprint(),fingerprint);
  const {files,points,hits,entered:observed,whiteBox}=JSON.parse(read(path.join(dir,'extra.json')));
  assert.deepEqual(files,['src/chains/military.js','src/render/battle_modals.js']);
  assert.equal(points.length,hits.length);
  for(const file of files) {
    const indexes=now.points.flatMap((p,i)=>p.file===file?[i]:[]);
    const sampled=points.flatMap((p,i)=>p.file===file?[i]:[]);
    assert.deepEqual(sampled.map(i=>points[i]),indexes.map(i=>now.points[i]));
    indexes.forEach((i,j)=>{fresh[i]|=hits[sampled[j]];});
  }
  assert(!entered.has(whiteBox) && observed.includes(whiteBox));
  extra={probe,digest,whiteBox,additional:observed.filter(k=>!entered.has(k))};
  for(const k of observed){assert(now.functions.has(k));entered.add(k);}
}
// Account for every previous core miss, separately from the new denominator.
const byKey = new Map(now.keys.map((key,i)=>[key,i]));
const reviews = new Map(read(checkpointArgs ? base+'-remaining.tsv' : 'docs/memory/2026-12-14-r34-review.tsv').trimEnd().split('\n').slice(1).map(line=>{
  const fields=line.split('\t');
  return [fields.slice(0,5).join('\t'),fields[5]];
}));
const ledger = ['文件\t原行\t原列\t判定\t未见结果\t现行\t本轮结果\t初审'];
if (checkpointArgs) ledger[0] = ledger[0].replace('\t初审','');
const review = {};
priorInv.points.forEach((p,i)=>{
  if(p.kind!=='decision'||!core(p.file)) return;
  for(const bit of [0,1]) {
    if(then[i]&(1<<bit)) continue;
    const j = byKey.get(priorInv.keys[i]);
    const outcome = j===undefined ? '所在代码已变' : (fresh[j]&(1<<bit)) ? '命中' : '仍未见';
    review[outcome]=(review[outcome]||0)+1;
    const k = [p.file,p.line,p.column,p.detail,Boolean(bit)].join('\t');
    assert(reviews.has(k),k);
    ledger.push([k,now.points[j]?.line??'',outcome,...(checkpointArgs ? [] : [reviews.get(k)])].join('\t'));
  }
});
assert.equal(ledger.length,1+prior.core.total-prior.core.hit);
const combined = inherited.map((value,i)=>value|fresh[i]);
const {summary,core:coreStats,missing} = summarize(now,combined);
// This standalone duel probe lives in tools/, outside the tests/ case catalog.
// Run it here so its own digest and the source fingerprint bind to the actual V8 capture.
// Record it separately. It cannot contribute decisions or satisfy any catalog label.
function measureDuelOrder() {
  const fixture = 'tools/r64-duel-order.cjs', file = 'src/render/battle_modals.js';
  const offline = to==='r81dom' || to==='r124dom';
  const probe = offline ? 'tools/r81-duel-order.cjs' : fixture;
  const hashProbe = () => offline ? sha([probe,fixture,'tools/local-dom.cjs'].map(read).join('\0')) : sha(read(probe));
  const digest = hashProbe();
  const dir = fs.mkdtempSync(path.resolve(offline ? 'tests/artifacts/accept'+domRound.slice(1)+'/duel-' : prefix + '-duel-'));
  const args = offline ? ['--permission','--allow-fs-read=.','--allow-fs-read=../../node_modules',
    '--allow-fs-write='+dir,'--allow-inspector',probe,dir] : ['-r','./tests/browser-source-coverage.cjs',probe];
  require('node:child_process').execFileSync(process.execPath, args, {
    env: {...process.env, PR_COVERAGE_ROOT:process.cwd(), PR_COVERAGE_RAW:dir},
    stdio: ['ignore', 'inherit', 'inherit']
  });
  assert.equal(hashProbe(),digest);
  assert.equal(versionFingerprint(),fingerprint);
  // V8 offsets include CRLF on Windows. Match both ends against the exact browser source.
  const source = fs.readFileSync(file,'utf8');
  const ranges = new Set();
  for (const name of fs.readdirSync(dir).filter(n => offline ? n==='local-dom.json' : /^browser-.*\.json$/.test(n))) {
    for (const entry of JSON.parse(read(path.join(dir,name))).entries) {
      if (entry.file !== file) continue;
      assert.equal(entry.functions[0].ranges[0].endOffset,source.length);
      for (const fn of entry.functions.slice(1)) {
        const {startOffset,endOffset,count} = fn.ranges[0];
        if (count > 0) ranges.add(startOffset+':'+endOffset);
      }
    }
  }
  const additional = [];
  const rawOffset = offset => offset + (readSource.slice(0,offset).match(/\n/g)?.length || 0) * extra;
  const readSource = read(file);
  const extra = source.includes('\r\n') ? 1 : 0;
  assert.equal(rawOffset(readSource.length),source.length);
  for (const fn of now.functions.values()) {
    if (!fn.key.startsWith(file+':') || entered.has(fn.key)) continue;
    const start = rawOffset(fn.owner.start+fn.start), end = rawOffset(fn.owner.start+fn.end);
    if (!ranges.has(start+':'+end)) continue;
    additional.push(fn.key);
    entered.add(fn.key);
  }
  return {probe,digest,additional};
}
const duelOrder = ['r64','r81dom','r124dom'].includes(to) && runs.length ? measureDuelOrder() : null;
const count = inline => {
  const rows = [...now.functions.values()].filter(f=>f.inline===inline);
  return {total:rows.length,fresh:rows.filter(f=>entered.has(f.key)).length,
    missing:rows.filter(f=>!oldFn.has(fnKey(f))&&!entered.has(f.key)).map(f=>f.key)};
};
const direct = summarize(now,fresh);
const evidence = {review, fresh:direct.summary, freshCore:direct.core, flow:flow.size,v8:v8.size, external:count(false),inline:count(true)};
if(duelOrder) evidence.duelOrder = duelOrder;
if(extra) evidence.extra = extra;
if(domRound) {
  evidence.environment='local-dom';
  evidence.driver=require('./r76-local-coverage.cjs').driverHash(domRound);
}
const expected = read(current+'-cases.txt').trim().split('\n');
assert.equal(new Set(expected).size,expected.length);
assert(expected.length>0);
const outstanding = expected.filter(t=>!flow.has(t)||!v8.has(t));
const checkpoint = {version:1,commit:gameCommit,node:process.version,fields:prior.fields,base:prior.commit,fingerprint,
  inputs:now.inputs,html:sha(read(entry)),instrument:prior.instrument,points:now.points.length,
  pointHash:sha(JSON.stringify(now.points)),summary,core:coreStats,evidence,
  hitsDeflateBase64:deflateSync(combined).toString('base64')};
console.log(JSON.stringify({summary,core:coreStats,evidence,outstanding},null,2));
if(process.env.R39_DIAGNOSTIC){
  if(to==='r128dom'){
    // Diagnostic only. The checkpoint below still requires every case and function.
    const file = 'src/chains/military.js';
    const military = {hit:0,total:0}, changed = {}, pending = [];
    const diff = git('git',['-c','safe.directory='+process.cwd().replaceAll('\\','/'),
      'diff','--no-ext-diff','--unified=0',prior.commit,gameCommit,'--','src'],{encoding:'utf8'});
    const edits=new Set(), delta={}, missedEdits=[];
    let pathName;
    for(const line of diff.split(/\r?\n/)){
      if(line.startsWith('+++ b/'))pathName=line.slice(6);
      const hunk=line.match(/^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@/);
      if(hunk)for(let i=0;i<Number(hunk[2]??1);i++)edits.add(pathName+':'+(Number(hunk[1])+i));
    }
    now.points.forEach((p,i)=>{
      if(p.file===file && p.kind==='decision'){
        military.total+=2;
        military.hit+=(combined[i]&1)+((combined[i]>>1)&1);
      }
      if(!['decision','line'].includes(p.kind))return;
      if(edits.has(p.file+':'+p.line)){
        const d=delta[p.kind]??={hit:0,total:0};
        d.total+=p.kind==='decision'?2:1;
        d.hit+=(fresh[i]&1)+((fresh[i]>>1)&1);
        if(fresh[i] !== (p.kind==='line'?1:3))missedEdits.push([p.file,p.line,p.column,p.kind,p.detail,fresh[i]]);
      }
      if(oldKeys.has(now.keys[i]) || !now.keys[i])return;
      const metric=changed[p.kind]??={hit:0,total:0};
      metric.total+=p.kind==='decision'?2:1;
      metric.hit+=(fresh[i]&1)+((fresh[i]>>1)&1);
      if(fresh[i] !== (p.kind==='line'?1:3))pending.push([p.file,p.line,p.column,p.kind,p.detail,fresh[i]]);
    });
    if(extended){
      assert.deepEqual(flow,v8);
      assert.deepEqual(outstanding,[]);
    }
    const partial={gameCommit,fingerprint,summary,core:coreStats,military,changed,delta,missedEdits,evidence,
      cases:[...flow].sort(),outstanding,pending};
    if(extended){
      partial.inputs=now.inputs;
      partial.instrument=checkpoint.instrument;
      partial.html=checkpoint.html;
      partial.pointHash=checkpoint.pointHash;
      partial.hitsDeflateBase64=checkpoint.hitsDeflateBase64;
    }
    fs.writeFileSync(process.env.R39_DIAGNOSTIC+'.json',JSON.stringify(partial,null,2)+'\n');
  }
  const lost = [];
  now.points.forEach((p,i)=>{
    if(!core(p.file)||inherited[i]||!['decision','line'].includes(p.kind))return;
    const priorPoint = oldKeys.get(now.keys[i]);
    if(priorPoint!==undefined || (combined[i] === (p.kind==='line'?1:3)))return;
    lost.push([p.file,p.line,p.kind,p.detail,combined[i],read(p.file).split('\n')[p.line-1]?.trim()].join('\t'));
  });
  fs.writeFileSync(process.env.R39_DIAGNOSTIC,lost.join('\n')+'\n');
}
if (!extended && !outstanding.length && runs.length) {
  assert.equal(flow.size,expected.length);
  assert.equal(v8.size,expected.length);
  assert.deepEqual(evidence.external.missing,[]);
  assert.deepEqual(evidence.inline.missing,[]);
  fs.writeFileSync(prefix+'-coverage.json',JSON.stringify(checkpoint,null,2)+'\n');
  fs.writeFileSync(prefix+'-remaining.tsv',missing);
  fs.writeFileSync(prefix+'-review.tsv',ledger.join('\n')+'\n');
}
