// node field-build.cjs <output.html>  |  Offline visual fixture. Does not start a game.
const fs=require('node:fs'),path=require('node:path');
const read=(f,enc='utf8')=>fs.readFileSync(path.join(__dirname,f),enc);
let html=read('field.html');
// Separate camera-distance test. Keep the original texture budget in normal builds.
if(process.argv.includes('--micro'))html=html.replace('<main>','<main data-micro>').replace('江汉会战 |','微操试距 |');
for(const [tag,value] of Object.entries({TERRAIN:read('terrain.webp','base64'),SPRITES:read('../atlas/qinling-figures.webp','base64'),SAMPLE:read('field.json'),BORDERS:read('borders.js'),TERRITORY:read('field-territory.json')})){
 if(!html.includes('@'+tag))throw Error('Missing '+tag);
 html=html.replace('@'+tag,()=>value);
}
fs.writeFileSync(process.argv[2],html);
