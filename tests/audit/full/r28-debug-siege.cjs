'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-debug-siege');
  try {
    await start214ShuDirect(page);
    await page.goto(page.url()+'#debug');
    await page.reload({waitUntil:'domcontentloaded'});
    await start214ShuDirect(page);
    await page.waitForFunction(()=>window._debug?.ready);
    page.on('dialog',dialog=>dialog.accept());
    const issues=[];
    page.on('pageerror',e=>issues.push(e.message));
    page.on('console',m=>{if(m.type()==='error')issues.push(m.text());});
    const meta=await page.evaluate(kind=>{
      const get=id=>document.getElementById('_dbg_fb_'+id);
      const attack=G.units.find(u=>u.fac==='wei'),defend=G.units.find(u=>u.fac==='shu');
      get('atk').value=attack.id;
      get('def').value=defend.id;
      get('kind').value=kind;
      get('kind').dispatchEvent(new Event('change'));
      const city=Object.values(G.cities).find(c=>c.fac==='shu');
      if(kind==='siege'){
        defend.hq=city.q;defend.hr=city.r;
        get('city').value='';
      }
      get('mode').value='raid';
      get('fire').checked=kind!=='siege';
      get('go').click();
      return {city:city.name};
    },'siege');
    try{
      await page.waitForFunction(()=>!!_currentBattleReport && G.playerFac==='shu',null,{timeout:24000});
    }catch(e){console.error(issues);throw e;}
    const report=await page.evaluate(()=>{
      const r=_currentBattleReport;
      return [r.atkFac,r.defFac,r.node,!!r.isNaval,document.getElementById('battleModal').innerText.length];
    });
    console.log(report,issues);
    assert.deepEqual(report.slice(0,2),['wei','shu']);
    assert.equal(report[2],meta.city);
    assert.equal(report[3],false);
    assert.ok(report[4]>10);
    assert.deepEqual(issues,[]);
    console.log('PASS r28-debug-siege');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
