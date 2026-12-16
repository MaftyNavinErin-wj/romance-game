'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-hidden-arrival', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const setup=await page.evaluate(()=>{
      function unit(fac,genName){
        return createUnit({fac,spawnCityId:'xuchang',squads:[{genName,type:'heavy',troops:2200,maxTroops:2200,morale:80}]});
      }
      const scout=unit('shu','诸葛亮'), enemy=unit('wei','许褚');
      const {q,r}=CITY_MAP.xuchang;
      G.diplo['shu-wei'].status=G.diplo['wei-shu'].status='enemy';
      G.units=[scout,enemy];
      // Scout sees the field beside the city, but not the city itself.
      const from=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(p.col,p.row)]&&!isWaterHex(p.col,p.row));
      Object.assign(enemy,{hq:from.col,hr:from.row,status:'march',mobilizingTurns:0,
        hexPath:[{col:q,row:r}],movePath:['xuchang']});
      let found=false;
      for(const p of Object.keys(HEX_TERRAIN).map(hparse)){
        if(isWaterHex(p.col,p.row)||HEX_CITY[hkey(p.col,p.row)]||hexDist(q,r,p.col,p.row)>10)continue;
        Object.assign(scout,{hq:p.col,hr:p.row,status:'halt'});
        const radius=getUnitVisionRadius(scout);
        if(hexDist(from.col,from.row,scout.hq,scout.hr)<=radius && hexDist(q,r,scout.hq,scout.hr)>radius){
          found=true;break;
        }
      }
      if(!found)throw Error('no vision boundary');
      G.selUnitId=null;
      updateFog('shu');
      renderAll();
      return {id:enemy.id,from,scout:[scout.hq,scout.hr],seen:G.fog.shu[hkey(enemy.hq,enemy.hr)]===FOG_VISIBLE,
        cityVisible:G.fog.shu[hkey(q,r)]===FOG_VISIBLE};
    });
    console.log(setup);
    assert.ok(setup.seen&&!setup.cityVisible);
    const flag=page.locator("#unitsLayer g[onclick*=\"'"+setup.id+"'\"]");
    await flag.dispatchEvent('click');
    const panel=page.locator('#rightContent');
    assert.match(await panel.innerText(),/许褚/);
    const after=await page.evaluate(id=>{
      const oldAI=runAI,oldRoll=rollEventsV2;
      runAI=async()=>{};rollEventsV2=()=>{};
      return nextTurn().then(()=>{
        const u=G.units.find(u=>u.id===id);
        return {loc:getUnitNodeId(u),status:u.status,visible:G.fog.shu[hkey(u.hq,u.hr)]===FOG_VISIBLE,selected:G.selUnitId};
      }).finally(()=>{runAI=oldAI;rollEventsV2=oldRoll;});
    },setup.id);
    console.log(after,await panel.innerText());
    assert.equal(after.loc,'xuchang');
    assert.equal(after.visible,false);
    assert.equal(await flag.count(),0);
    assert.doesNotMatch(await panel.innerText(),/许昌/);
    assert.equal(after.selected,null);
    assert.match(await panel.innerText(),/部队总览/);
    assert.equal(await page.locator('#mapSvg').evaluate(svg=>svg.style.cursor),'default');
    assert.equal(await page.locator('#moveLayer').textContent(),'');

    // The same enemy remains selectable when its hex is visible or fog is disabled.
    await page.evaluate(id=>{
      const enemy=G.units.find(u=>u.id===id);
      G.fog.shu[hkey(enemy.hq,enemy.hr)]=FOG_VISIBLE;
      renderAll();
    },setup.id);
    await flag.dispatchEvent('click');
    assert.match(await panel.innerText(),/许昌/);
    assert.equal(await page.evaluate(()=>G.selUnitId),setup.id);
    await page.evaluate(()=>{
      delete G.fog.shu;
      renderAll();
    });
    assert.equal(await flag.count(),1);
    assert.equal(await page.evaluate(()=>G.selUnitId),setup.id);
    assert.match(await panel.innerText(),/许昌/);

    // Faction data access allows selection even outside ordinary fog visibility.
    await page.evaluate(()=>{
      G.fog.shu={};
      G.diplo['shu-wei'].status='ally';
      renderAll();
    });
    assert.equal(await flag.count(),1);
    assert.equal(await page.evaluate(()=>G.selUnitId),setup.id);
    assert.match(await panel.innerText(),/许昌/);

    const ownId=await page.evaluate(()=>G.units.find(u=>u.fac===G.playerFac).id);
    const ownFlag=page.locator(`#unitsLayer g[onclick*="'${ownId}'"]`);
    await ownFlag.dispatchEvent('click');
    assert.equal(await page.evaluate(()=>G.selUnitId),ownId);
    assert.match(await panel.innerText(),/诸葛亮/);
    consoleCollector.assertClean();
    console.log('PASS r32-hidden-arrival');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
