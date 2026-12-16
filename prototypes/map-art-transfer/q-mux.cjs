const fs=require('fs'),path=require('path');process.chdir(__dirname);const {frames,avcc}=require('./q-h264.json');
const B=Buffer,cat=(...xs)=>B.concat(xs),txt=s=>B.from(s,'latin1'),z=n=>B.alloc(n),u=(...a)=>cat(...a.map(i=>{let t=z(4);t.writeUInt32BE(i>>>0);return t})),s=(...a)=>cat(...a.map(i=>{let t=z(2);t.writeUInt16BE(i);return t})),box=(key,...a)=>{let b=cat(...a);return cat(u(b.length+8),txt(key),b)},full=(key,...a)=>box(key,u(0),...a);
if(frames.length!==540||frames.some(([k,t],j)=>Math.abs(t-j*1e6/30)>1))throw Error('time');
const W=1280,H=720,N=frames.length,secs=N*1000,mat=u(65536,0,0,0,65536,0,0,0,1073741824),ftyp=box('ftyp',txt('isom'),u(512),txt('isomiso2avc1mp41')),samples=frames.map(a=>B.from(a[2],'base64')),keys=frames.flatMap(([k],i)=>k==='key'?[i+1]:[]);
const mvhd=full('mvhd',u(0,0,30000,secs,65536),s(256,0),z(8),mat,z(24),u(2)),tk=box('tkhd',u(7,0,0,1,0,secs),z(16),mat,u(W<<16,H<<16)),mdhd=full('mdhd',u(0,0,30000,secs),s(21956,0)),hdlr=full('hdlr',u(0),txt('vide'),z(12),txt('VideoHandler\0'));
const avc=box('avc1',z(6),s(1),z(16),s(W,H),u(4718592,4718592,0),s(1),z(32),s(24,65535),box('avcC',B.from(avcc,'base64')));
function moov(off){
 const stbl=box('stbl',full('stsd',u(1),avc),full('stts',u(1,N,1000)),full('stss',u(keys.length,...keys)),full('stsc',u(1,1,N,1)),full('stsz',u(0,N,...samples.map(b=>b.length))),full('stco',u(1,off)));
 const minf=box('minf',box('vmhd',u(1,0,0)),box('dinf',full('dref',u(1),box('url ',u(1)))),stbl);
 return box('moov',mvhd,box('trak',tk,box('mdia',mdhd,hdlr,minf)))}
const out=cat(ftyp,moov(ftyp.length+moov(0).length+8),box('mdat',...samples));fs.writeFileSync('../map-playtest-build/tianxia-q.mp4',out);console.log(out.length);
const {chromium}=require("playwright-core");(async()=>{const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync','--disable-breakpad','--disable-crash-reporter','--disable-component-extensions-with-background-pages','--no-default-browser-check','--disable-domain-reliability','--metrics-recording-only','--no-first-run']});try{const p=await b.newPage({offline:true,serviceWorkers:'block',viewport:{width:1440,height:900}});p.on('pageerror',e=>console.log('ERROR',e.stack));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(0,160))});p.setDefaultTimeout(35000);const ev=f=>p.evaluate(f),sleep=n=>p.waitForTimeout(n),snap=async n=>{await sleep(620);await p.screenshot({path:path.join(__dirname,'h-'+n+'.jpg'),quality:92})},click=s=>p.click('#'+s);

const checked=await p.evaluate(async data=>{
 let v=document.createElement("video");v.muted=true;v.src="data:video/mp4;base64,"+data;await new Promise((r,j)=>{v.onloadeddata=r;v.onerror=()=>j(Error(v.error.message))});
 const c=document.createElement('canvas');c.width=960;c.height=180;let ctx=c.getContext('2d');
 for(const [i,t] of [1.1,6.85,16.21].entries()){v.currentTime=t;await new Promise(r=>v.onseeked=r);ctx.drawImage(v,i*320,0,320,180)}
 return [v.duration,v.videoWidth,v.videoHeight,c.toDataURL().split(',')[1]]
},out.toString('base64'));fs.writeFileSync('q-film.png',B.from(checked.pop(),'base64'));console.log(checked)
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})


