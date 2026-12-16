'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r30-debug-inland');
  try{
    await page.goto(page.url()+'#debug');
    await page.reload({waitUntil:'domcontentloaded'});
    await start214ShuDirect(page);
    await page.waitForFunction(()=>window._debug?.ready);
    const dialogs=[],errors=[],fatal=[];
    page.on('dialog',d=>{dialogs.push(d.message());return d.accept();});
    page.on('pageerror',e=>fatal.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const state=()=>page.evaluate(()=>({
      playerFac:G.playerFac,
      units:G.units.map(u=>({
        id:u.id, q:u.hq, r:u.hr, troops:getUnitTroops(u), status:u.status,
        ap:u._apRemaining, hexPath:u.hexPath, movePath:u.movePath, mobilizingTurns:u.mobilizingTurns,
      })),
      resources:Object.fromEntries(Object.entries(G.factions).map(([id,fac])=>[id,fac.res])),
      currentReport:!!_currentBattleReport,
      reportCount:_battleReports.length,
    }));
    const ids=await page.evaluate(()=>{
      const inland=u=>{
        for(let q=u.hq-12;q<=u.hq+12;q++)for(let r=u.hr-12;r<=u.hr+12;r++)
          if(isWaterHex(q,r))return false;
        return true;
      };
      const a=G.units.find(u=>u.fac==='wei' && inland(u)),d=G.units.find(u=>u.fac==='shu');
      if(!a||!d)throw new Error('no inland pair');
      a.hexPath=[{col:a.hq+1,row:a.hr}];
      d.mobilizingTurns=1;
      const resources=G.factions[a.fac].res;
      resources.gold=0;
      resources.wood=0;
      const get=id=>document.getElementById('_dbg_fb_'+id);
      get('atk').value=a.id;get('def').value=d.id;
      get('kind').value='naval';
      get('kind').dispatchEvent(new Event('change'));
      get('fire').checked=true;
      return [a.id,d.id];
    });
    const before=await state();
    await page.evaluate(()=>document.getElementById('_dbg_fb_go').click());
    const msg='攻方附近12格无水域，无法水战';
    await page.waitForFunction(m=>document.getElementById('_dbg_toast')?.textContent.includes(m),msg,{timeout:5000});
    assert.deepEqual(await state(),before);
    assert.equal(dialogs.length,1);
    assert.match(dialogs[0],/水战/);
    assert.deepEqual(fatal,[]);
    assert.equal(errors.length,1);
    assert.ok(errors[0].startsWith('[Debug] forceBattle:')&&errors[0].includes(msg),errors[0]);
    console.log('PASS r30-debug-inland',ids,msg);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
