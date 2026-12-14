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
    const state=()=>page.evaluate(()=>[G.playerFac,G.units.map(u=>[u.id,u.hq,u.hr,getUnitTroops(u)]),!!_currentBattleReport,_battleReports.length]);
    const orders=()=>page.evaluate(()=>G.units.map(u=>[u.id,u._apRemaining,u.hexPath?.length,u.movePath?.length,u.mobilizingTurns]));
    const ordersBefore=await orders();
    const before=await state();
    const ids=await page.evaluate(()=>{
      const inland=u=>{
        for(let q=u.hq-12;q<=u.hq+12;q++)for(let r=u.hr-12;r<=u.hr+12;r++)
          if(isWaterHex(q,r))return false;
        return true;
      };
      const a=G.units.find(u=>u.fac==='wei' && inland(u)),d=G.units.find(u=>u.fac==='shu');
      if(!a||!d)throw new Error('no inland pair');
      const get=id=>document.getElementById('_dbg_fb_'+id);
      get('atk').value=a.id;get('def').value=d.id;
      get('kind').value='naval';
      get('kind').dispatchEvent(new Event('change'));
      get('fire').checked=false;
      get('go').click();
      return [a.id,d.id];
    });
    const msg='攻方附近12格无水域，无法水战';
    await page.waitForFunction(m=>document.getElementById('_dbg_toast')?.textContent.includes(m),msg,{timeout:5000});
    assert.deepEqual(await state(),before); // position and troops only, not AP or orders
    assert.equal(dialogs.length,1);
    assert.match(dialogs[0],/水战/);
    assert.deepEqual(fatal,[]);
    assert.equal(errors.length,1);
    assert.ok(errors[0].startsWith('[Debug] forceBattle:')&&errors[0].includes(msg),errors[0]);
    const pick=rows=>rows.filter(row=>ids.includes(row[0]));
    console.log('Diagnostic: AP and orders before/after',JSON.stringify([pick(ordersBefore),pick(await orders())]));
    console.log('PASS r30-debug-inland',ids,msg);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
