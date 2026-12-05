const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

const project = path.resolve(__dirname, '../../..');
const plan = 'docs/map_design/work/tile_plan/tile_index_v2_final_candidate.md';
const outputDirectory = process.argv[2];
if (!outputDirectory) throw Error('Usage: node export-atlas.cjs OUTPUT_DIRECTORY');
fs.mkdirSync(outputDirectory, {recursive:true});
const out = path.join(outputDirectory, 'atlas-input.json');
const planPath = path.join(project, plan);
// Sparse art checkouts may omit the approved tile plan from the working tree.
const planText = fs.existsSync(planPath) ? fs.readFileSync(planPath,'utf8') :
  require('node:child_process').execFileSync('git', ['-c','safe.directory='+project.replaceAll('\\','/'),'-C',project,'show','HEAD:'+plan], {encoding:'utf8'});

const X = 960/1672, Y = 740/941;
const round = x => Math.round(x*1000)/1000;
const native = r => ({x:round(r.x*X),y:round(r.y*Y),w:round(r.w*X),h:round(r.h*Y)});
const fullRects = [...planText.matchAll(/^\| `(T\d\d_[A-Z_]+)` \| [^|]+ \| `(\d+),(\d+),(\d+),(\d+)` \|/gm)]
  .map(([,id,x,y,w,h])=>({id,x:+x,y:+y,w:+w,h:+h}));
assert.equal(fullRects.length,12);
function deriveSeams(starts, sizes, end){
  return [0,...starts.slice(1).map((near,i)=>(near+starts[i]+sizes[i])/2), end];
}
const colRects=fullRects.slice(0,4),rowRects=fullRects.filter((r,i)=>!(i%4));
const edgesX=deriveSeams(colRects.map(r=>r.x),colRects.map(r=>r.w),1672);
const edgesY=deriveSeams(rowRects.map(r=>r.y),rowRects.map(r=>r.h),941);
const tiles=fullRects.map(({id,...conceptCrop},i)=>{
  const col=i%4,row=Math.floor(i/4);
  const conceptCore={x:edgesX[col],y:edgesY[row],w:edgesX[col+1]-edgesX[col],h:edgesY[row+1]-edgesY[row]};
  return {id,col,row,conceptCrop,conceptCore,crop:native(conceptCrop),core:native(conceptCore)};
});
const overlaps=[];
for(let i=0;i<tiles.length;i++)for(let j=i+1;j<tiles.length;j++){
  const a=tiles[i],b=tiles[j];
  if(Math.abs(a.col-b.col)+Math.abs(a.row-b.row)!==1)continue;
  const r=a.conceptCrop,s=b.conceptCrop, x=Math.max(r.x,s.x), y=Math.max(r.y,s.y);
  const crop={x,y,w:Math.min(r.x+r.w,s.x+s.w)-x,h:Math.min(r.y+r.h,s.y+s.h)-y};
  const axis=a.row===b.row?'x':'y';
  overlaps.push({a:a.id,b:b.id,axis,mid:round(axis==='x'?(x+crop.w/2)*X:(y+crop.h/2)*Y),rect:native(crop),conceptRect:crop});
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {channel:'chrome'})});
  try{
    const page=await browser.newPage();
    await page.route(/^https?:\/\//, request => request.abort());
    await page.goto(pathToFileURL(path.resolve(project,'project_romance_v181.html')).href, {waitUntil:'domcontentloaded'});
    const game=await page.evaluate(()=>{
      startAs('liubiao','190');
      function point(col,row){const {x,y}=hexToPixel(col,row);return {col,row,x:+x.toFixed(3),y:+y.toFixed(3)}}
      const cities=Object.entries(CITY_MAP).map(([id,c])=>({id,name:c.name,size:c.size,...point(c.q,c.r)}));
      const roads=ROADS.map(([a,b])=>({
        a,b,points:roadHexPath(a,b).map(c=>({...point(c.col,c.row),road:!!HEX_ROAD[hkey(c.col,c.row)]})),
        waypoints:(ROAD_WAYPOINTS[[a,b].sort().join('-')]||[]).map(([c,r])=>point(c,r))}));
      const names=['黄河','渭水','汉水','长江','赣江','钱塘江','湘水','淮河','岷江／嘉陵江','珠江／西江','滇南水道'];
      if(names.length!==RIVERS.length)throw Error('river names require review');
      const rivers=RIVERS.map((d,i)=>({name:names[i],d}));
      const riverHexes=Object.entries(HEX_TERRAIN).filter(([,t])=>t==='river').map(([k])=>{const p=hparse(k);return point(p.col,p.row)});
      return {terrain:HEX_TERRAIN,cities,roads,rivers,riverHexes,grid:{cols:HEX_COLS,rows:HEX_ROWS}};
    });
    const atlas={space:{width:960,height:740,conceptWidth:1672,conceptHeight:941,productionScale:4},
      sources:{tiles:plan,transform:'control_master_v1.html and its manifest; linear planning approximation',core:'Midpoints of intersections of adjacent approved crops; diagnostic partition, not approved paint cuts',road:'ROADS and roadHexPath, road flags from HEX_ROAD. Registered routes, not A* unit orders.',river:'RIVERS source drawing curves; final river hexes are exported separately from HEX_TERRAIN after overrides.'},
      ...game,tiles,overlaps,seams:{x:edgesX.slice(1,-1).map(x=>round(x*X)),y:edgesY.slice(1,-1).map(y=>round(y*Y))}};
    assert.equal(Object.keys(atlas.terrain).length,atlas.grid.cols*atlas.grid.rows);
    assert.equal(atlas.overlaps.length,17);
    assert.equal(atlas.cities.filter(c=>c.x<0||c.y<0||c.x>=960||c.y>=740).length,0);
    for(const c of atlas.cities){
      const owners=tiles.filter(t=>c.x>=t.core.x&&c.x<t.core.x+t.core.w&&c.y>=t.core.y&&c.y<t.core.y+t.core.h);
      assert.equal(owners.length,1);
      c.coreTile=owners[0].id;
      c.cropTiles=tiles.filter(t=>c.x>=t.crop.x&&c.x<t.crop.x+t.crop.w&&c.y>=t.crop.y&&c.y<t.crop.y+t.crop.h).map(t=>t.id);
    }
    fs.writeFileSync(out,JSON.stringify(atlas));
    console.log(JSON.stringify({counts:[game.cities.length,game.roads.length,game.rivers.length,game.riverHexes.length],grid:game.grid,seams:atlas.seams,missingRoadFlags:game.roads.flatMap(x=>x.points).filter(p=>!p.road).length,
      samples:game.cities.filter(c=>['changan','hanzhong'].includes(c.id))}));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
