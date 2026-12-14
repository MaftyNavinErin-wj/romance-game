'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-intel-loss', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    // Force only the position change; the actual fog and renderer decide
    // what remains visible in the map and the selected-unit panel.
    const id=await page.evaluate(()=>{
      const pos = CITY_MAP.nanyang;
      const neighbor = hexNeighbors(pos.q,pos.r).find(p=>!isWaterHex(p.col,p.row) && !HEX_CITY[hkey(p.col,p.row)]);
      function make(fac,name,troops){
        return createUnit({fac,spawnCityId:'nanyang',squads:[{genName:name,type:'heavy',troops,maxTroops:troops,morale:80}]});
      }
      const enemy=make('wei','许褚',2200), scout=make('shu','诸葛亮',1000);
      Object.assign(scout,{hq:neighbor.col,hr:neighbor.row,status:'halt'});
      Object.assign(enemy,{hq:pos.q,hr:pos.r,status:'garrison'});
      G.units=[scout,enemy];
      G.diplo['shu-wei'].status=G.diplo['wei-shu'].status='enemy';
      G.selUnitId=null;
      updateFog('shu');
      renderAll();
      return enemy.id;
    });
    const flag=page.locator("#unitsLayer g[onclick*=\"'"+id+"'\"]");
    await flag.dispatchEvent('click');
    const panel=page.locator('#rightContent');
    const before=await panel.innerText();
    assert.match(before,/南阳/);
    assert.match(before,/驻扎/);
    assert.match(before,/许褚/);
    assert.match(before,/2,200/);
    const lost=await page.evaluate(id=>{
      const enemy=G.units.find(u=>u.id===id);
      const dest=Object.values(G.cities).find(c=>c.fac==='wei' && getCityFogLevel('shu',c.id)!==FOG_VISIBLE);
      const {q,r}=CITY_MAP[dest.id];
      Object.assign(enemy,{hq:q,hr:r});
      updateFog('shu');
      renderAll();
      return {dest:dest.name,visible:getCityFogLevel('shu',dest.id)===FOG_VISIBLE,selected:G.selUnitId};
    },id);
    assert.equal(lost.visible,false);
    assert.equal(await flag.count(),0);
    console.log('After lost sight',JSON.stringify(lost),(await panel.innerText()).slice(0,140));
    assert.equal(await panel.locator('.ud-attr').count(),0);
    consoleCollector.assertClean();
    console.log('PASS r32-intel-loss');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
