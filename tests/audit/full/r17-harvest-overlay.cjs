'use strict';
const assert = require('node:assert/strict');
const {launchGame,start214ShuDirect} = require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r17-harvest-overlay');
  try{
    await start214ShuDirect(page);
    const checks=await page.evaluate(()=>{
      // The old polygon helper acts as an independent oracle for bounding-box rejection.
      const polys=_getPreparedTerrainPolys({});
      let n=0;
      for(const p of polys){
        const pts=p.coords.map(x=>x.join(',')).join(' ');
        for(const c of CITIES_DEF){
          const {x,y}=hexToPixel(c.q,c.r);
          if(pointInPoly(x,y,pts)!==_pointInPreparedPoly(x,y,p)) throw Error('polygon at '+c.id);
          n++;
        }
      }
      const points=sampleSvgPathPoints('M0 0 6 0 L6 0 6 6',3);
      return {n,points};
    });
    assert.ok(checks.n>0);
    assert.deepEqual(checks.points.map(p=>[p.x,p.y]),[[0,0],[3,0],[6,0],[6,3],[6,6]]);
    const button=page.locator('#ov-btn-foodflow');
    await button.click();
    const result=await page.evaluate(()=>{
      const root=document.getElementById('ovRoot');
      const before=root.innerHTML;
      const old=getCityProd;
      let hidden=0, seen=0;
      getCityProd=c=>{
        if(c.id==='xuchang') {hidden++;return {...old(c),food:1e8};}
        return old(c);
      };
      renderOverlay();
      const noLeak=root.innerHTML===before;
      getCityProd=c=>{
        if(c.id==='chengdu') {seen++;return {...old(c),food:1e8};}
        return old(c);
      };
      renderOverlay();
      const updated=before!==root.innerHTML;
      getCityProd=old;
      return {noLeak,updated,hidden,seen,valid:before.includes('粮食产量')&&!/NaN|Infinity/.test(before)};
    });
    assert.deepEqual(result,{noLeak:true,updated:true,hidden:0,seen:1,valid:true});
    await button.click();
    assert.equal(await page.locator('#ovRoot > g').count(),0);
    console.log(checks.n,result);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
