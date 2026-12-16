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


await beat('basin-huai');
for(let [width,height] of [[1280,720],[390,844],[1600,900]]){
 await p.setViewportSize({width,height});await p.waitForTimeout(200);await idle();
 await beat('basin-huai');
 for(const id of ['hefei','shouchun']){
  const pt=await p.evaluate(id=>{const h=Q.hits.find(t=>t.id===id&&t.d===13);return h&&[h.x,h.y+area.offsetTop]},id);assert.ok(pt, id+width);
  await p.mouse.click(...pt);await idle();assert.equal(await ev(()=>Q.selected),id);await beat('basin-huai');
 }
 console.log(width,'pair OK')
}
const a=await ev(()=>az);await p.mouse.move(660,364);await p.mouse.down({button:'right'});await p.mouse.move(740,380,{steps:5});await p.mouse.up({button:'right'});await idle();assert.notEqual(await ev(()=>az),a);
await p.keyboard.press('Escape');await idle();assert.equal(await ev(()=>!!Q.zone),false);
const centerH=await ev(()=>{const h=P.hits.find(t=>t.id==='hefei'&&t.label);return [h.x,area.offsetTop+h.y]});
await p.mouse.move(...centerH);await p.mouse.wheel(0,-175);await p.waitForTimeout(250);await idle();assert.equal(await ev(()=>Q.selected),'hefei');await beat('qBack');assert.deepEqual(err,[]);console.log('turn, esc, wheel OK')}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})
