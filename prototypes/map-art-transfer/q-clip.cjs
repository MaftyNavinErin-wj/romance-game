const {chromium}=require('playwright-core'),path=require('path'),{pathToFileURL}=require('url'),fs=require('fs'),assert=require('node:assert/strict');
process.chdir(__dirname);
(async()=>{const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync','--disable-breakpad','--disable-crash-reporter','--disable-component-extensions-with-background-pages','--no-default-browser-check','--disable-domain-reliability','--metrics-recording-only','--no-first-run']});
try{
const p=await b.newPage({offline:true,serviceWorkers:'block',viewport:{width:1280,height:720}}),err=[],results=[];
p.on('pageerror',e=>{err.push(e.stack);console.log(e.stack)});p.setDefaultTimeout(35000);p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('ERR_FAILED'))console.log(m.text().slice(0,400))});
const ev=f=>p.evaluate(f),click=s=>p.click(s),idle=()=>p.waitForFunction(()=>!play&&!anim&&!frame&&!Q.busy),snap=async n=>{await idle();await p.screenshot({path:'q-'+n+'.jpg',quality:92})};
const t0=Date.now();
await p.route(/^https?:/,r=>r.abort());await p.goto(pathToFileURL(path.resolve('../map-playtest-build/tianxia-q.html')).href,{waitUntil:'domcontentloaded'});
await p.waitForSelector('[data-world=ready]',{timeout:35000});await idle();

const beat=async(id)=>{await p.locator('#o [data-o="'+id+'"]:visible').first().click();await idle()};

await ev(()=>{ const w0=1280,h0=720,cv=document.createElement('canvas'),ctx=cv.getContext('2d',{alpha:false});cv.width=w0;cv.height=h0;
 const config={codec:'avc1.42001f',width:w0,height:h0,framerate:30,bitrate:6200000,latencyMode:'realtime',avc:{format:'avc'}};
 const frames=[],b64=ar=>{let s='';ar=new Uint8Array(ar);for(let j=0;j<ar.length;j+=16384)s+=String.fromCharCode(...ar.subarray(j,j+16384));return btoa(s)};
 let avcc,snap,issue;
 const enc=new VideoEncoder({error:e=>issue=e.message,output:(chunk,meta)=>{if(meta.decoderConfig?.description)avcc=b64(meta.decoderConfig.description);const b=new Uint8Array(chunk.byteLength);chunk.copyTo(b);frames.push([chunk.type,chunk.timestamp,b64(b)])}});
 enc.configure(config);
 

 window.recordO=async(data,first,n)=>{
 let b=atob(data),arr=new Uint8Array(b.length);for(let i=0;i<b.length;i++)arr[i]=b.charCodeAt(i);
 let img=await createImageBitmap(new Blob([arr],{type:'image/jpeg'}));
 ctx.drawImage(img,0,0);img.close();
 for(let j=first;j<first+n;j++){const f=new VideoFrame(cv,{timestamp:Math.round(j*1e6/30),duration:33333});enc.encode(f,{keyFrame:j%15===0});f.close();if(issue)throw Error(issue)}
 if(enc.encodeQueueSize>4)await enc.flush()
 };
 window.finishO=async()=>{await enc.flush();enc.close();return {frames,avcc}}
});


for(const [i,id] of ['guan','huai','shu'].entries()){
 await beat('basin-'+id);
 assert.equal(await ev(()=>Q.zone.id),id);
 await ev(()=>{
  const f=viewQ(),[ox,oy]=Q.cache.origin,z=Q.zone.id;
  let t=z==='guan'?[ox+103,oy+669,2.12,.779,-.33]:z==='huai'?[ox+330,oy+334,2.54,.667,.145]:[ox+636,oy+149,2.34,.823,-.258];
  window.shotQ=n=>{
   const u=ramp(40,112,n);
   const k=Math.exp(mix(Math.log(f[2]),Math.log(t[2]),u)),a=(1/k-1/f[2])/(1/t[2]-1/f[2]);
   cx=mix(f[0],t[0],a);cy=mix(f[1],t[1],a);zoom=k;el=mix(f[3],t[3],u);az=mix(f[4],t[4],u);
   Q.quiet=n>=148;syncQ();render(n*1000/30)
  }
 });
 for(let j=0;j<180;){
  const n=({0:40,112:36,148:32})[j]||1;
  await p.evaluate(n=>shotQ(n),j);
  const jpg=await p.screenshot({type:'jpeg',quality:93,timeout:18000});
  if([0,112,148].includes(j))fs.writeFileSync('q-film-'+id+j+'.jpg',jpg);
  await p.evaluate(([data,j,n])=>recordO(data,j,n),[jpg.toString('base64'),j+i*180,n]);
  j+=n
 }
 console.log(id,Date.now()-t0);
}
const result=await ev(()=>finishO());console.log(result.frames.length);fs.writeFileSync('q-h264.json',JSON.stringify(result));assert.deepEqual(err,[]);console.log('OK')}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})


