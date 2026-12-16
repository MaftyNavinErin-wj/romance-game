'use strict';
// Reuse R43's battle setup and assertions. DOM has no physical SVG hit test.
// Supply map-space coordinates only for the hex input, leaving the game handler intact.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {isolated}=require('./local-dom.cjs');
assert(process.permission&&!process.permission.has('child')&&!process.permission.has('fs.write'));
require('node:net').Socket.prototype.connect=()=>{throw Error('offline');};
const file=require.resolve('../tests/audit/full/r43-terrain-reinforcement.cjs');
const original=fs.readFileSync(file,'utf8');
const start=original.indexOf('const point = await page.evaluate(');
const end=original.indexOf('await page.mouse.click(point.x, point.y);',start);
assert(start>0&&end>start);
const adapted=original.slice(0,start)+`
  await page.evaluate(({col,row})=>{
    const {x,y}=hexToPixel(col,row);
    const convert=svgEventCoords;
    try{
      svgEventCoords=()=>({mx:x+3,my:y+2});
      handleMapClick({target:document.getElementById('mapSvg')});
    }finally{svgEventCoords=convert;}
  },seed.end);
`+original.slice(end+'await page.mouse.click(point.x, point.y);'.length);
const fixture={exports:{}};
require('node:vm').compileFunction(adapted,['require','module'],{filename:file})(
  require('node:module').createRequire(file),fixture);
fixture.exports.run(isolated).then(()=>console.log('PASS R125 DOM terrain and roster order only'))
  .catch(e=>{console.error(e);process.exitCode=1;});
