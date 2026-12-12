'use strict';
// node tests/campaign-series.cjs 10 19 5
// Each round gets a private game tree and a disjoint set of seeds.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname,'..');
const [first=10,last=19,jobs=4] = process.argv.slice(2).map(Number);
if (![first,last,jobs].every(Number.isSafeInteger) || first<10 || last>19 || last<first || jobs<1) throw Error('Usage: node tests/campaign-series.cjs [first round] [last round] [jobs]');
const base = path.join(__dirname,'artifacts','series');
fs.mkdirSync(base,{recursive:true});
const out = fs.mkdtempSync(path.join(base,'campaigns-'));
console.log(out);
const git = (...args) => execFileSync('git',['-c','safe.directory='+root.replaceAll('\\','/'),...args],{cwd:root,encoding:'utf8'}).trim();
const files = ['src','assets','project_romance_v181.html','tests/stress-chrome.cjs','tests/stress.js',
  'tests/smoke.js','tests/visual_common.js','tests/vendor'];
function copy(round){
  const folder=path.join(out,'r'+round);
  fs.mkdirSync(folder);
  const head=git('rev-parse','HEAD');
  if(git('status','--porcelain','--',...files)) throw Error('Uncommitted campaign inputs');
  for(const file of files) fs.cpSync(path.join(root,file),path.join(folder,file),{recursive:true});
  if(git('rev-parse','HEAD')!==head || git('status','--porcelain','--',...files)) throw Error('Campaign inputs changed during copy');
  const hash=createHash('sha256');
  for (const file of git('ls-files','--',...files).split(/\r?\n/).sort()) {
    hash.update(file+'\0').update(fs.readFileSync(path.join(folder,file)));
  }
  const start=(round-10)*50+100;
  const args=['tests/stress-chrome.cjs','both',String(start),'50','1000',String(jobs)];
  const spec={round,head,sha256:hash.digest('hex'),args};
  fs.writeFileSync(path.join(folder,'inputs.json'),JSON.stringify(spec,null,2));
  return {folder,spec};
}
for(let round=first;round<=last;round++){
  const {folder,spec}=copy(round);
  console.log('START',round,spec.head,new Date().toISOString());
  const fd=fs.openSync(path.join(folder,'results.jsonl'),'w');
  const run=spawnSync(process.execPath,spec.args,{cwd:folder,stdio:['ignore',fd,'inherit']});
  fs.closeSync(fd);
  if(run.error) throw run.error;
  const lines=fs.readFileSync(path.join(folder,'results.jsonl'),'utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s));
  const {totals}=lines.pop();
  if(!totals || lines.length!==100) throw Error('Incomplete campaign log for '+round);
  console.log('END',round,totals,new Date().toISOString());
  if(run.status!==0||totals.failed) process.exitCode=1;
}
