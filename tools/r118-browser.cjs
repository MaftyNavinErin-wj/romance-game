'use strict';
// node tools/r118-browser.cjs --plan | --run
// Single test: node -r ./tools/r118-browser.cjs tests/audit/full/r42-siege-coastal.cjs
// Serve only game entry assets in ephemeral headless Chrome.
// No HTTP server, existing profile, debugging port or remote assets.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const visual = require('../tests/visual_common');
const { chromium } = require('playwright-core');
const root = path.resolve(__dirname,'..');
const origin = 'https://romance.invalid';
const entry = '/project_romance_v181.html';
const html = fs.readFileSync(path.join(root,entry),'utf8');
const files = new Map([[entry,html]]);
for (const [,src] of html.matchAll(/<script src="(src\/[\w/-]+\.js)"/g)) {
  files.set('/'+src,fs.readFileSync(path.join(root,src),'utf8'));
}
assert.equal(files.size - 1, (html.match(/<script src=/g)||[]).length);
const scriptCount = files.size-1;
const types = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.png':'image/png'};
const styles = [...html.matchAll(/<link\b[^>]*href="(src\/[\w/-]+\.css)"/g)].map(m=>m[1]);
const maps = [...files.get('/src/render/render_cache.js').matchAll(
  /const MAP_\w+_ASSET\s*=\s*'(assets\/maps\/[\w-]+\.png)'/g)].map(m=>m[1]);
assert.ok(styles.includes('src/dev/debug.css') && maps.length===2, 'Check game asset declarations');
for(const file of [...styles,...maps]){
  const body=fs.readFileSync(path.join(root,file));
  assert.ok(body.length,file);
  if(file.endsWith('.png'))assert.equal(body.subarray(0,8).toString('hex'),'89504e470d0a1a0a',file);
  files.set('/'+file,body);
}
require('node:net').Socket.prototype.connect = () => { throw Error('No network in offline tests'); };

visual.launchGame = async function launchGame(name, configure) {
  assert.match(name,/^[\w.-]+$/);
  const batchName=process.env.ROMANCE_TEST_BATCH||'';
  assert.match(batchName,/^(?:batch-[\w-]+)?$/);
  const artifactDir = path.join(root,'tests/artifacts/accept118',batchName,name);
  fs.mkdirSync(artifactDir,{recursive:true});
  const browser = await chromium.launch({
    executablePath: visual.findChromeExecutable(), headless:true, chromiumSandbox:true,
    args:['--disable-background-networking','--disable-component-update','--disable-sync',
      '--disable-breakpad','--disable-crashpad-for-testing','--disable-crash-reporter','--disable-domain-reliability',
      '--metrics-recording-only','--no-pings','--host-resolver-rules=MAP * ~NOTFOUND',
      '--disable-default-apps','--no-first-run','--disable-extensions']
  });
  try {
    const context = await browser.newContext({
      offline:true, serviceWorkers:'block',acceptDownloads:false,
      viewport:{width:1440,height:900}, deviceScaleFactor:1
    });
    const issues = [];
    const pages = new Set();
    const consoleCollector = {issues,assertClean() {
      if (issues.length) throw Error(issues.join('\n'));
    }};
    context.on('page', p => {
      pages.add(p);
      p.on('close',()=>pages.delete(p));
      p.on('pageerror',e=>issues.push('[pageerror] '+(e.stack || String(e))));
      p.on('console',msg=>{if(msg.type()==='error') issues.push('[console.error] '+msg.text());});
    });
    await context.addInitScript(() => {
      let seed = 0x5eed1234;
      Math.random = () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    });
    if (configure) await configure(context,browser);
    await context.route('**/*',route=>{
      const url = new URL(route.request().url());
      const response = localResponse(url);
      if(response)return route.fulfill(response);
      issues.push('Blocked unexpected asset '+url.pathname);
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin+entry,{waitUntil:'domcontentloaded'});
    await page.waitForSelector('#titleScreen',{state:'visible',timeout:10000});
    assert.equal(await page.evaluate(()=>navigator.onLine),false);
    await page.addScriptTag({content:'window.__visualGetG=()=>G;window.__visualSetFF=v=>{_fastForward=!!v;};'});
    console.log('OFFLINE',browser.version(),name);
    // The existing R12 test asserts its own single, intentionally induced error.
    const close = browser.close.bind(browser);
    browser.close = async (...args)=>{
      try {
        for(const tab of pages) {
          await tab.screenshot({path:path.join(artifactDir,'end-'+process.pid+'-'+(++shot)+'.png'),timeout:5000});
        }
      } finally { await close(...args); }
      // A teardown exception would hide an earlier assertion in a test's finally.
      if(name!=='r12-map-animation' && issues.length){
        console.error(issues.join('\n'));
        process.exitCode=1;
      }
    };
    return {browser,context,page,artifactDir,consoleCollector};
  } catch(e) {
    await browser.close();
    throw e;
  }
};

let shot = 0;
function localResponse(url){
  if(url.origin===origin && files.has(url.pathname)){
    return {body:files.get(url.pathname),contentType:types[path.posix.extname(url.pathname)]};
  }
  if(url.origin==='https://fonts.googleapis.com')return {contentType:'text/css',body:''};
  if(url.origin===origin && url.pathname==='/favicon.ico')return {status:204};
  return null;
}
const layout = ['r4-redeploy-duplicate','r8-ui-redeploy','r19-retreat-foreign-city','r42-siege-coastal'];
const interaction = ['r118-battle-input','r10-map-interaction','r13-map-orders','r12-map-animation',
  'r21-fog-march-animation','r21-battle-naval-animation','r29-animation-cleanup',
  'r4-battles','r50-contact-queue','r77-ambush-queue'];
const exportsOnly = ['r104-aftermath','r105-queue','r106-shore','r107-blocked',
  'r114-unit-sequence','r115-arrival','r117-disposition-load'];
// Additional handoff checks. Keep the original R123 suite list reproducible.
const handoff=['r72-sortie-button','r72-shore','r72-billet','r72-last-guard','r72-elite-return',
  'r73-city-event-ownership','r73-event-roster','r73-ceremony-validity','r73-scholar','r73-gentry-vacancy',
  'r74-empty-defenders','r76-defense-awards','r76-contact-guards','r43-terrain-reinforcement',
  'r119-raid-morale','r120-camp-pursuit'];
const rulings=['r128-city','r128-retreat','r128-ambush','r128-shore','r128-march',
  'r128-stock','r128-heir','r128-reports'];
const candidateChecks=['r140-title','r137-slots','r137-confirm','r138-ethos'];
function batch(mode,scope){
  assert.ok(scope===undefined||scope==='--handoff'||scope==='--rulings'||scope==='--candidate'||scope==='--city');
  assert.ok(['--run','--plan'].includes(mode),'Expected --plan or --run');
  for(const [pathname,body] of files){
    const response=localResponse(new URL(origin+pathname));
    assert.equal(response.body,body);
    assert.ok(response.contentType,pathname);
    assert.equal(localResponse(new URL('https://other.invalid'+pathname)),null);
  }
  assert.equal(localResponse(new URL(origin+'/assets/maps/unknown.png')),null);
  assert.equal(localResponse(new URL(origin+'/src/dev/debug.css')).contentType,'text/css; charset=utf-8');
  for(const map of maps)assert.equal(localResponse(new URL(origin+'/'+map)).contentType,'image/png');
  assert.equal(localResponse(new URL(origin+'/docs/PLAN.md')),null);
  assert.equal(localResponse(new URL('https://fonts.googleapis.com/css2')).body,'');
  const list=scope==='--city'?['r128-city']:scope==='--candidate'?[...candidateChecks,...rulings]:
    scope==='--rulings'?rulings:scope==='--handoff'?handoff:[...layout,...interaction,...exportsOnly];
  assert.equal(new Set(list).size,list.length);
  const entries=list.map(name=>{
    const file=(candidateChecks.includes(name)?'./tools/':'./tests/audit/full/')+name+'.cjs';
    const src=fs.readFileSync(path.join(root,file),'utf8');
    new (require('node:vm').Script)(src,{filename:file});
    if(scope||exportsOnly.includes(name)) assert.equal(typeof require(path.join(root,file)).run,'function');
    console.log(scope||exportsOnly.includes(name)?'export':'cli',file);
    return {name,file};
  });
  console.log('PLAN',entries.length,'suites,',scriptCount,'scripts,',styles.length,'stylesheet,',maps.length,'maps');
  if(mode==='--plan')return;
  const dir=path.join(root,'tests/artifacts/accept118');
  fs.mkdirSync(dir,{recursive:true});
  const out=fs.mkdtempSync(path.join(dir,'batch-'));
  console.log('OUTPUT',out);
  const results=[];
  for(const {name,file} of entries){
    const args=scope||exportsOnly.includes(name)?
      ['-e',"require('"+file+"').run(require('./tests/visual_common').launchGame).catch(e=>{console.error(e);process.exitCode=1})"]:
      [file];
    const result=require('node:child_process').spawnSync(process.execPath,['-r',__filename,...args],
      {cwd:root,windowsHide:true,encoding:'utf8',timeout:360000,maxBuffer:8*1024*1024,
        env:{...process.env,ROMANCE_TEST_BATCH:path.basename(out)}});
    const log=[result.stdout,result.stderr,result.error].filter(Boolean).join('\n');
    fs.writeFileSync(path.join(out,name+'.log'),log);
    const opened=/^OFFLINE /m.test(result.stdout||'');
    const pass=opened && result.status===0;
    const review=[...new Set(log.split(/\r?\n/).filter(l=>l.startsWith('REVIEW ')))];
    results.push({name,opened,pass,exit:result.status,review});
    fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({planned:list.length,results},null,2));
    console.log(name,pass?(review.length?'ASSERTIONS PASS / REVIEW':'PASS'):opened?'FAIL':'NOT STARTED');
    if(!pass)process.exitCode=1;
    if(!opened)break;
  }
  console.log(results.filter(r=>r.pass).length+'/'+list.length,'assertions passed,',
    results.filter(r=>r.review.length).length,'need review,',results.length,'attempted');
}
if(require.main===module)batch(process.argv[2],process.argv[3]);
