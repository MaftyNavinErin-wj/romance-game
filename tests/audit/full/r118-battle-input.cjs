'use strict';
const assert = require('node:assert/strict');
const {launchGame} = require('../../visual_common');
const {setup} = require('./r4-battles.cjs');
const {stage} = require('./r42-siege-coastal.cjs');

const cases = ['field','naval','camp-assault','camp-raid','camp-raid-normal','camp-raid-steady',
  'intercept-water','intercept-land'];
const flag = id => '#unitsLayer g[onclick^="onUnitLeftClick(\''+id+'\',"]';
const close = '#battleModal button[onclick="closeBattleModal()"]';

async function ledger(page) {
  return page.evaluate(()=>{
    const s = window.inputAudit;
    const {gold,wood} = G.factions[G.playerFac].res;
    return {turn:G.turn,gold,wood,owner:s.city?.fac,
      units:s.units.map(u=>[getUnitTroops(u),u.hq,u.hr,u.status,u._apRemaining]),
      battles:s.battles,awards:s.awards,queue:_battleReports.length,contacts:_pendingBattleConfirms.length,
      confirm:!!_currentBattleConfirm,report:!!_currentBattleReport};
  });
}

async function test(page,kind,twice,native) {
  const shore = kind.startsWith('intercept');
  const naval = kind==='naval'||kind==='intercept-water';
  const camp = kind.startsWith('camp');
  const initial=await setup(page,shore?'field':kind);
  const ids=shore?await stage(page,kind):{attacker:initial.playerId,defender:initial.enemyId};
  const before = await page.evaluate(({shore,kind})=>{
    const units=shore?[coastalAudit.attacker,coastalAudit.defender]:[battleAudit.player,battleAudit.enemy];
    if(kind==='camp-raid-steady'){
      units[1].squads[0].genName='赵云';
      renderAll();
    }
    const s=window.inputAudit={units,city:shore?coastalAudit.city:null,battles:0,awards:0,frames:0,clicks:[]};
    if(kind.startsWith('camp-raid-')){
      const battle=resolveBattle;
      const defender=units[1].squads[0];
      const morale=defender.morale;
      resolveBattle=(...args)=>{
        s.penalty=morale-defender.morale;
        return battle(...args);
      };
    }
    const pursuit=calcPursuitLoss;
    s.chase=[0,0];
    calcPursuitLoss=(side,...args)=>{
      const lost=pursuit(side,...args);
      s.chase[units.indexOf(side[0])]+=lost;
      return lost;
    };
    const apply=applyBattleExp;
    applyBattleExp=(...args)=>{s.awards++;return apply(...args);};
    const show=showNextBattleReport;
    showNextBattleReport=(...args)=>{
      if(_battleReports.length&&!_currentBattleReport&&!_battleAnimating) s.battles++;
      return show(...args);
    };
    document.addEventListener('click',e=>s.clicks.push([e.target.closest('button')?.id,e.isTrusted]),true);
    Math.random=()=>kind.startsWith('camp-raid-') ? .01 : .55;
    return {water:units.map(u=>isUnitOnWater(u)),cost:getFireCost(G.playerFac)};
  },{shore,kind});
  assert.deepEqual(before.water,[kind==='naval'||kind==='intercept-land',naval]);
  await page.locator(flag(ids.attacker)).click();
  await page.locator(flag(ids.defender)).click();
  await page.locator('#battleConfirmModal').waitFor();
  const choice=kind.startsWith('camp-raid')?'#bcBtnRetreat':'#bcBtnFight';
  const preview=await page.locator('#battleConfirmModal').innerText();
  if(kind==='naval')await page.locator('#bcNavalFireCheck').check();
  const ready=await ledger(page);
  assert.ok(ready.confirm && !ready.report);
  if(native){
    // A click away from the dialog must hit its mask instead of a map flag.
    const point=await page.evaluate(()=>{
      const m=document.getElementById('battleConfirmModal');
      const rect=document.getElementById('mapSvg').getBoundingClientRect();
      for(let x=rect.left+12;x<rect.right;x+=32)
        for(let y=rect.top+12;y<rect.bottom;y+=32)
          if(document.elementFromPoint(x,y)===m)return {x,y};
      return null;
    });
    assert.ok(point,'no exposed battle mask over map');
    await page.mouse.click(point.x,point.y);
    assert.deepEqual(await ledger(page),ready);
    await page.locator('#battleConfirmModal').waitFor();
  }
  await page.evaluate(()=>{
    const s=inputAudit;
    function frame(){
      if(_battleAnimating) {
        s.frames++;
        if(s.frames===1)document.getElementById('btnTurn').click();
      }
      if(!s.done)requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
  async function submit(selector){
    if(!twice)return page.locator(selector).click();
    if(native)return page.locator(selector).dblclick();
    await page.evaluate(selector=>{
      const button=document.querySelector(selector);
      button.click();
      button.click();
    },selector);
  }
  await submit(choice);
  await page.locator(close).waitFor({timeout:25000});
  const after=await ledger(page);
  const obs=await page.evaluate(()=>{
    const s=inputAudit;
    s.done=true;
    return {frames:s.frames,layers:battleAudit.layers,locked:_battleAnimating,
      stale:document.querySelectorAll('[class$="-anim-layer"],.duel-prelude-layer,#unitsLayer g[style*="visibility: hidden"]').length,
      naval:!!_currentBattleReport.isNaval,mode:_currentBattleReport.mode,clicks:s.clicks,
      chase:s.chase,raid:_currentBattleReport.raidSuccess,
      lost:[_currentBattleReport.atkLost,_currentBattleReport.defLost]};
  });
  const layer=naval?'naval':camp?'camp':'battle';
  assert.ok(obs.frames>0 && obs.layers.includes(layer+'-anim-layer'),JSON.stringify(obs));
  if(native)assert.ok(obs.clicks.some(([id,trusted])=>trusted&&'#'+id===choice));
  assert.deepEqual([obs.locked,obs.stale,obs.naval],[false,0,naval]);
  if(camp){
    assert.equal(obs.mode,kind.split('-')[1]);
    const body=await page.locator('#brBody').innerText();
    const textPenalty=body.match(/士气-(\d+)，战力加成失效/)?.[1];
    const previewPenalty=preview.match(/守方士气-(\d+)/)?.[1];
    if(obs.chase.some(Boolean)&&!body.includes('追击'))
      console.log('REVIEW',kind,'pursuit not shown',obs.chase);
    if(kind.startsWith('camp-raid-')){
      assert.equal(obs.raid,true);
      const penalty=await page.evaluate(()=>inputAudit.penalty);
      assert.equal(penalty,kind==='camp-raid-steady'?25:30);
      console.log('raid penalty',JSON.stringify({previewPenalty,textPenalty,penalty}));
      if([previewPenalty,textPenalty].some(n=>Number(n)!==penalty))
        console.log('REVIEW',kind,'inconsistent morale preview/report');
    }else if(kind==='camp-raid')assert.equal(obs.raid,false);
  }
  assert.deepEqual([after.turn,after.battles,after.queue,after.contacts,after.confirm,after.report],
    [ready.turn,1,0,0,false,true]);
  assert.deepEqual([ready.gold-after.gold,ready.wood-after.wood],
    kind==='naval'?[before.cost.gold,before.cost.wood]:[0,0]);
  const repelled=kind==='camp-raid'&&obs.raid===false;
  const battleLoss=repelled?[0,0]:obs.lost;
  assert.ok(battleLoss.every(Number.isInteger));
  assert.deepEqual(after.units.map((u,i)=>ready.units[i][0]-u[0]),battleLoss.map((n,i)=>n+obs.chase[i]));
  await submit(close);
  await page.locator('#battleModal').waitFor({state:'hidden'});
  const closed=await ledger(page);
  assert.deepEqual(closed,{...after,report:false,awards:1});
  console.log(kind,twice?'double':'single',native?'browser':'DOM',obs.frames,battleLoss,obs.chase,closed.units);
  return closed;
}

async function run(launch=launchGame,only) {
  if(only)assert.ok(cases.includes(only));
  for(const kind of only?[only]:cases){
    let control;
    for(const twice of [false,true]){
      const {browser,page,consoleCollector}=await launch('r118-battle-input');
      try{
        const result=await test(page,kind,twice,!!page.mouse);
        consoleCollector.assertClean();
        if(twice)assert.deepEqual(result,control,kind+' repeated input diverged');
        else control=result;
      } finally {await browser.close();}
    }
  }
}
module.exports={run};
if(require.main===module)run(launchGame,process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
