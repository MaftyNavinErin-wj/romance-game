'use strict';
const assert=require('node:assert/strict');
const { launchGame, start214ShuDirect }=require('../visual_common');

(async()=>{
  const {browser,page,consoleCollector}=await launchGame('r33-lure',context=>
    context.route('https://fonts.googleapis.com/**',route=>route.fulfill({body:''})));
  try {
    await start214ShuDirect(page);
    const rows=[];
    for(const state of ['march','ambush']){
      const row=await page.evaluate(state=>{
        const id='lure_ambush';
        const tile=Object.keys(HEX_TERRAIN).map(hparse).find(p=>getTerrainAt(p.col,p.row)==='hill'
          && !HEX_CITY[hkey(p.col,p.row)] && hexNeighbors(p.col,p.row)
          .some(q=>!HEX_CITY[hkey(q.col,q.row)]&&getTerrainAt(q.col,q.row)==='plain'));
        const beside=hexNeighbors(tile.col,tile.row).find(q=>!HEX_CITY[hkey(q.col,q.row)]&&getTerrainAt(q.col,q.row)==='plain');
        const unit=(fac,name,pos,status)=>({...createUnit({fac,spawnCityId:fac==='shu'?'chengdu':'xuchang',
          squads:[{genName:name,type:'heavy',troops:2200,maxTroops:2200,morale:70}]}),
          hq:pos.col,hr:pos.row,status,mobilizingTurns:0});
        const enemy=unit('wei','许褚',beside,state);
        G.units=[unit('shu','诸葛亮',tile,'halt'),enemy];
        G.diplo['shu-wei'].status=G.diplo['wei-shu'].status='enemy';
        updateFog('shu'); renderAll();
        G._eventCooldown=Object.fromEntries(EVENT_DEFS.filter(d=>d.id!==id).map(d=>[d.id,100]));
        G._eventCatCooldown={};
        Math.random=()=>0;
        rollEventsV2();
        return {state,tile,beside,visible:G.fog.shu[hkey(enemy.hq,enemy.hr)]===FOG_VISIBLE,
          flag:!!document.querySelector('#unitsLayer g[onclick*="'+enemy.id+'"]'),
          event:G._pendingEvent?.def.id??null};
      },state);
      if(row.event) {
        row.preview=await page.locator('#eventModal').innerText();
        await page.locator('#eventModal [onclick="resolveEventChoice(1)"]').click();
      }
      rows.push(row);
    }
    console.log(rows);
    consoleCollector.assertClean();
    assert.ok(rows.every(r=>r.visible));
    assert.equal(rows[0].flag,true);
    assert.equal(rows[0].event,'lure_ambush');
    assert.match(rows[0].preview,/许褚/);
    assert.equal(rows[1].flag,false);
    assert.equal(rows[1].event,null);
    const result=await page.evaluate(()=>{
      const hidden=G.units[1];
      const seen={...hidden,id:'visible',status:'march',squads:[{...hidden.squads[0],genName:'张辽'}]};
      G.units.push(seen);
      rollEventsV2();
      const selected=G._pendingEvent?.ctx.enemyUnit.id;
      const text=document.querySelector('#eventModal').innerText;
      seen.status='ambush';
      const saved=_serializeG();
      resolveEventChoice(0);
      const stale=[G._pendingEvent,G.units[0].status,G._eventCooldown.lure_ambush??null];
      _deserializeG(saved);
      return {selected,text,stale,restored:G._pendingEvent?.def.id??null};
    });
    assert.equal(result.selected,'visible');
    assert.match(result.text,/张辽/);
    assert.doesNotMatch(result.text,/许褚/);
    assert.deepEqual(result.stale,[null,'halt',null]);
    assert.equal(result.restored,null);
    assert.doesNotMatch(rows[1].preview||'',/许褚/,'An invisible ambush should not identify its commander as an approaching enemy');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
