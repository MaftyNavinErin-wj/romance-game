'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-modal-preview-text');
  try {
    await start214ShuDirect(page);
    const results=await page.evaluate(()=>{
      const mark="路<远> & '春' · "+String.fromCharCode(34)+"秋";
      const c=G.cities.chengdu;
      const prior=[c.prefect,G.genPost['关羽'],G.genLoyalty['关羽']];
      c.name=mark;
      confirmSetPrefect(c.id,'关羽');
      const prefect=document.body.textContent.includes('关羽任'+mark+'太守');
      showPostAppointmentTip(new MouseEvent('mousemove',{clientX:250,clientY:120}),'关羽',mark,'shu');
      const post=document.getElementById('_tip').textContent.includes('关羽任'+mark);
      return [prefect,post,prior,[c.prefect,G.genPost['关羽'],G.genLoyalty['关羽']]];
    });
    assert.deepEqual(results.slice(0,2),[true,true]);
    assert.deepEqual(results[2],results[3]);
    console.log('PASS r28-modal-preview-text');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
