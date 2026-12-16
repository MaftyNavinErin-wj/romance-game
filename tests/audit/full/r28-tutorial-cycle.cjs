'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r28-tutorial-cycle');
  try {
    await start214ShuDirect(page);
    const result=await page.evaluate(()=>{
      const read=()=>[G.turn,G.factions.shu.res.gold,G.units.length,G.generals.shu.length];
      const initial=read();
      showTutorial();
      const n=document.querySelectorAll('.tut-dot').length;
      const details=[];
      const active=()=>document.querySelectorAll('.tut-highlight').length;
      let invalid=0,prev=0;
      for(let i=0;i<n;i++){
        document.querySelectorAll('.tut-dot')[i].click();
        if(!document.querySelectorAll('.tut-dot')[i].classList.contains('active'))invalid++;
        if(i===1)prev=active();
        for(const btn of document.querySelectorAll('#tutCard .tut-detail-btn')){
          btn.click();
          details.push(btn.classList.contains('open')&&btn.nextElementSibling.textContent.length>0);
          btn.click();
          if(btn.classList.contains('open'))invalid++;
        }
      }
      document.querySelector('#tutCard .primary').click();
      return [n,details.length,details.every(Boolean),prev,invalid,G.tutorialDone,active(),document.querySelectorAll('.tut-section-dim').length,JSON.stringify(initial)===JSON.stringify(read())];
    });
    assert.ok(result[0]>=9&&result[1]>10);
    assert.deepEqual(result.slice(2),[true,1,0,true,0,0,true]);
    console.log('PASS r28-tutorial-cycle');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
