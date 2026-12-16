'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r140-title',async page=>{
  // Two controlled saves, followed by the actual title screen and its load controls.
  await page.evaluate(async()=>{
    const {army,stage}=battleFixture;
    const pos={col:CITY_MAP.xuchang.q,row:CITY_MAP.xuchang.r};
    const u=army('wei','张辽',1000,{pos,status:'garrison'});
    stage(u);G.factions.wei.res.gold=10000;
    if(!await saveToSlot(2))throw Error('slot');
    G.factions.wei.res.gold=5000;
    openExpandModal(u.id,0);
    window.confirm=()=>true;
    window.oldExpand=document.querySelector('#expandModal [onclick="confirmExpand()"]');
    if(!oldExpand||oldExpand.disabled)throw Error('missing confirmation');
  });
  const menu='button[title="返回主菜单"]';
  let keyboard=false;
  if(page.keyboard){
    // Do not assume a button behind the overlay is reachable through keyboard navigation.
    for(let step=0;step<80;step++){
      await page.keyboard.press('Tab');
      if(await page.evaluate(selector=>document.activeElement.matches(selector),menu)){
        keyboard=true;break;
      }
    }
    if(keyboard)await page.keyboard.press('Enter');
    else console.log('REVIEW title button not reached in 80 Tab presses, testing handler only');
  }
  if(!keyboard)await page.evaluate(selector=>document.querySelector(selector).click(),menu);
  await page.waitForFunction(()=>document.getElementById('tsLoadBtn')?.disabled===false);
  assert.equal(await page.locator('#expandModal').isVisible(),false);
  await page.locator('#tsLoadBtn').click();
  await page.locator('.save-slot[data-slot="2"] .slot-fac').waitFor({state:'visible'});
  await page.locator('.save-slot[data-slot="2"]').click();
  await page.locator('#spBtnAction').click();
  await page.waitForFunction(()=>!document.getElementById('saveOverlay')&&G.factions.wei.res.gold===10000);
  const row=await page.evaluate(()=>{
    oldExpand.click();confirmExpand();
    return [G.factions.wei.res.gold,G.units[0].squads[0].maxTroops,document.getElementById('expandModal').style.display];
  });
  assert.deepEqual(row,[10000,1000,'none']);
  console.log('TITLE',keyboard?'keyboard':'handler');
});
module.exports={run};
