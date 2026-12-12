// node han-build.cjs output.html [--portable]
const fs=require('node:fs'),path=require('node:path'),read=(s,k='utf8')=>fs.readFileSync(path.join(__dirname,s),k);
const js=['relief.js','fort.js','column.js','groves.js','alluvium.js','hamlets.js','scarps.js','morning.js','han-gl.js','han-view.js'].map(n=>read(n)).join('\n');
const html=read('han.html').replace('@CODE',()=>js).replace('@TERRAIN',()=>read('terrain.webp','base64')).replace('@SPRITES',()=>read('../atlas/qinling-figures.webp','base64'));
fs.writeFileSync(process.argv[2],html);
// Include fixed-angle captures of all scenes for devices without WebGL 2.
async function portable(){
 const {chromium}=require('playwright-core'),{pathToFileURL}=require('node:url');
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const page=await browser.newPage();
  page.on('pageerror',console.error);
  await page.goto(pathToFileURL(path.resolve(process.argv[2])).href);
  await page.waitForSelector('[data-ready=true]',{timeout:60000});
  const images=await page.evaluate(()=>{
   live=false;troops=false;
   const cv=$('land');cv.width=DX;cv.height=DY;
   return [1,3,4].map(m=>{
    paint({cx:X0+DX/2,cy:Y0+DY/2,w:DX,h:DY,zoom:1,az:0,el:baseAngle,breeze:3},m,0,[],0);
    return cv.toDataURL('image/webp',.88);
   })
  });
  if(images.some(i=>i.length<100000))throw Error('Preview capture failed');
  fs.writeFileSync(process.argv[2],html.replace('const backup=null;',()=> 'const backup='+JSON.stringify(images)+';'));
 }finally{await browser.close()}
}
if(process.argv.includes('--portable'))portable().catch(e=>{console.error(e);process.exitCode=1});