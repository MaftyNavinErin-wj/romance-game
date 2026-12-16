const {chromium}=require('playwright-core'),path=require('path'),{pathToFileURL}=require('url'),fs=require('fs'),assert=require('node:assert/strict');
process.chdir(__dirname);
(async()=>{const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync','--disable-breakpad','--disable-crash-reporter','--disable-component-extensions-with-background-pages','--no-default-browser-check','--disable-domain-reliability','--metrics-recording-only','--no-first-run']});
try{
const p=await b.newPage({offline:true,serviceWorkers:'block',viewport:{width:1440,height:900}}),err=[],results=[];
p.on('pageerror',e=>{err.push(e.stack);console.log(e.stack)});p.setDefaultTimeout(35000);p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))console.log(m.text().slice(0,400))});
const ev=f=>p.evaluate(f),click=s=>p.click(s),idle=()=>p.waitForFunction(()=>!play&&!anim&&!frame&&!Q.busy),snap=async n=>{await idle();await p.screenshot({path:'q-reg-'+n+'.jpg',quality:92})};
const t0=Date.now();
await p.route(/^https?:/,r=>r.abort());await p.goto(pathToFileURL(path.resolve('../map-playtest-build/tianxia-q.html')).href,{waitUntil:'domcontentloaded'});
await p.waitForSelector('[data-world=ready]',{timeout:35000});await idle();

const beat=async(id)=>{await p.locator('#o [data-o="'+id+'"]:visible').first().click();await idle()};
const coord=async name=>{await idle();return p.evaluate(name=>{const h=hot.find(v=>v.label&&(v.t?.name===name||v.a?.name===name));if(!h)throw Error('missing '+name);if(document.elementFromPoint(h.x+area.offsetLeft,h.y+area.offsetTop)!==ink)throw Error('covered '+name);return [h.x+area.offsetLeft,h.y+area.offsetTop]},name)};
const hit=async name=>{await p.mouse.click(...await coord(name));await idle()};
const state=()=>ev(()=>[turn,fmt(armies[1]),armies[1].left,armies[1].pending?.steps.length||0]);
const rhs=async()=>{await p.mouse.click(600,328,{button:'right'});await idle()};
const begin=async()=>{await p.mouse.click(...await coord('江陵'));await p.waitForFunction(()=>play&&play.a.xy)};

const locationOf=async id=>p.evaluate(id=>{const h=P.hits.find(t=>t.label&&t.id===id)||P.hits.find(t=>!t.army&&t.id===id);return[h.x+area.offsetLeft,h.y+area.offsetTop]},id);
assert.equal(await ev(()=>P.hits.filter(v=>!v.label&&!v.army).length),55);
await beat('pIndex');assert.equal(await p.locator('#resultsP button').count(),55);
await p.fill('#findP','成都');await beat('gotoP-chengdu');await snap('chengdu');assert.equal(await ev(()=>Q.selected),'chengdu');await beat('qBack');
await beat('pReset');await beat('realmP-wei');assert.equal(await ev(()=>P.filter),'wei');await beat('pReset');
await beat('pFlag');assert.equal(await ev(()=>P.hits.filter(v=>v.army).length),0);await beat('pFlag');
await p.mouse.click(...await locationOf('xiangyang'));await idle();assert.equal(await ev(()=>O.city?.id),'xiangyang');assert.equal(await ev(()=>P.wide),false);
console.log('index, flags, filter, city entry OK');
await beat('tab1');assert.match(await ev(()=>$('panelO').innerText),/宜城/);await beat('tab2');await beat('city3');assert.match(await ev(()=>$('panelO').innerText),/江陵/);
await beat('home');await hit('关羽');await beat('all');await p.mouse.move(...await coord('江陵'));await p.waitForFunction(()=>hover?.steps?.length>0);await snap('preview');
await begin();await p.waitForFunction(()=>play?.n===1);await rhs();assert.deepEqual(await state(),[1,'45,33',3,0]);console.log('rollback OK');
await hit('江陵');console.log(await state());assert.deepEqual(await state(),[1,'46,37',0,4]);await snap('stage');
await beat('tab1');await snap('pending');
const arrival=await state();await beat('world');assert.equal(await ev(()=>P.wide),true);await snap('world-pending');await beat('basin-huai');await beat('spot-hefei');assert.equal(await ev(()=>Q.selected),'hefei');await p.mouse.click(520,330,{button:'right'});await idle();assert.equal(await ev(()=>!!Q.zone),false);await beat('pEnter');assert.deepEqual(await state(),arrival);console.log('pending survives P OK');
await beat('drill');await p.mouse.click(...await ev(()=>{let m=N.hits.find(k=>k.flag&&k.i===1);return [m.x,m.y]}));
await p.waitForFunction(()=>N.run&&laneN(0).ap===1);await rhs();assert.deepEqual(await ev(()=>[laneN(0).ap,laneN(2).ap,N.t]),[2,2,0]);
await click('#playN');await p.waitForFunction(()=>N.run&&beforeN());await click('#playN');await idle();await beat('leave');assert.deepEqual(await state(),arrival);
console.log('battle and return OK');await beat('turn');assert.deepEqual(await state(),[2,'47,40',1,0]);await snap('arrived');
await rhs();await hit('江陵');assert.match(await ev(()=>$('panelO').innerText),/关羽/);
await beat('log');await snap('messages');await beat('dismiss');await beat('grid');await beat('roads');await beat('hide');await beat('hide');await beat('menu');await beat('examples');await click('#sheetO [data-o=case4]');await p.waitForFunction(()=>N.run&&N.scene===4);await beat('leave');await beat('menu');await beat('confirm');await beat('reset');assert.deepEqual(await state(),[1,'45,33',3,0]);console.log('reset OK');
assert.deepEqual(err,[]);console.log('OK')}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})


