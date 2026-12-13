'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-card-queue');
  try {
    await start214ShuDirect(page);
    // Compatibility probe only. Current food warnings use renderFoodAlerts instead.
    const rows=await page.evaluate(()=>{
      const calls=[],trace=[];
      const click=selector=>{
        trace.push([...document.querySelectorAll('#alertStack .alert-card-title')].map(el=>el.textContent).join(''));
        document.querySelector('#alertStack '+selector).click();
      };
      for(let i=0;i<4;i++)_pendingCards.push({title:String(i),body:'a\\nb',type:'food',cb:i===2?null:()=>calls.push(i)});
      renderAlertStack();
      click('#acard-1 .no');
      click('#acard-1 .ok');
      click('#acard-0 .ok');
      click('.alert-card-close');
      return [trace,calls,_pendingCards.length,document.querySelectorAll('#alertStack .alert-card').length];
    });
    assert.deepEqual(rows,[['012','023','03','3'],[0],0,0]);
    console.log('PASS r28-card-queue');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
