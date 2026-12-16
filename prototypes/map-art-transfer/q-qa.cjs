const {chromium}=require('playwright-core'),path=require('path'),{pathToFileURL}=require('url'),fs=require('fs'),assert=require('node:assert/strict');
process.chdir(__dirname);
(async()=>{const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync','--disable-breakpad','--disable-crash-reporter','--disable-component-extensions-with-background-pages','--no-default-browser-check','--disable-domain-reliability','--metrics-recording-only','--no-first-run']});
try{
const p=await b.newPage({offline:true,serviceWorkers:'block',viewport:{width:1440,height:900}}),err=[],results=[];
p.on('pageerror',e=>{err.push(e.stack);console.log(e.stack)});p.setDefaultTimeout(35000);p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))console.log(m.text().slice(0,400))});
const ev=f=>p.evaluate(f),click=s=>p.click(s),idle=()=>p.waitForFunction(()=>!play&&!anim&&!frame&&!Q.busy),snap=async n=>{await idle();await p.screenshot({path:'q-'+n+'.jpg',quality:92})};
const t0=Date.now();
await p.route(/^https?:/,r=>r.abort());await p.goto(pathToFileURL(path.resolve('../map-playtest-build/tianxia-q.html')).href,{waitUntil:'domcontentloaded'});
await p.waitForSelector('[data-world=ready]',{timeout:35000});await idle();

const beat=async(id)=>{await p.locator('#o [data-o="'+id+'"]:visible').first().click();await idle()};

for(let id of ['guan','huai','shu']){
 await beat('basin-'+id);
 console.log(id,Date.now()-t0,await ev(()=>[Q.zone?.id,Q.cache?.bridges.length,Q.hits.length]));
 await snap(id);await beat('qText');assert.equal(await ev(()=>Q.quiet),true);await snap(id+'bare');await beat('qText');console.log('heights',await ev(()=>Q.zone.gates.map(([i,j])=>Q.cache.heightE(...Q.cache.point(i,j)))));await beat('qHome');await snap(id+'all');
 await beat('spot-'+({guan:'changan',huai:'shouchun',shu:'chengdu'})[id]);await snap(id+'near');assert.equal(await ev(()=>Q.cache.canvas.getContext('webgl2').getError()),0);
 console.log('centres',await ev(()=>Q.cache.towns.map(t=>[t.name,Q.cache.heightE(t.u,t.v)])));
 for(const t of await ev(()=>Q.cache.towns.map(t=>t.id))){
  await p.evaluate(id=>{focusQ(id);stepP(anim.start+anim.duration+1);draw()},t);
  await idle();assert.ok(await p.evaluate(id=>Q.hits.some(h=>h.id===id&&h.d===13&&document.elementFromPoint(h.x,h.y+area.offsetTop)===ink),t),t)
 }
}
await beat('qBack');await snap('open');assert.deepEqual(err,[]);console.log('OK')}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})
