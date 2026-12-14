'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-siege-panel', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const rows=await page.evaluate(()=>{
      const city=G.cities.nanyang, pos=CITY_MAP.nanyang;
      const {col,row}=hexNeighbors(pos.q,pos.r).find(p=>!isWaterHex(p.col,p.row)&&!HEX_CITY[hkey(p.col,p.row)]);
      const unit=createUnit({fac:'shu',spawnCityId:'chengdu',squads:[
        {genName:'赵云',type:'light',troops:2000,maxTroops:2000,morale:70}]});
      Object.assign(unit,{hq:col,hr:row,status:'siege',mobilizingTurns:0,siegeTarget:city.id,_siegeTurnCount:4});
      G.units=[unit]; G.selUnitId=unit.id;
      const panel=document.getElementById('rightContent');
      const read=()=>{
        switchTab('mil');
        return panel.innerText.replace(/\s+/g,'');
      };
      const levels=[[0,0,-20],[25,0.36,0],[45,0.70,20],[65,0.99,0],[85,1,0]];
      return levels.map(([value,decay,mod])=>{
        for(const c of city.counties)c.loyalty=value;
        city.siegeDecay=decay;
        for(const g of G.generals.shu)G.genFactionMod[g.name]=mod;
        const text=read();
        return {value,decay,mod,def:getSiegeDefMult(city).toFixed(2),gentry:getGentryDefMult(city.id).toFixed(2),
          morale:getFactionMoraleMod('赵云','shu'),text};
      });
    });
    console.log(rows.map(({text,...r})=>[r,text.match(/豪族.{0,12}/)?.[0]]));
    for(const [i,r] of rows.entries()){
      assert.ok(r.text.includes('围攻南阳') && r.text.includes('已围4旬'),r.text);
      assert.ok(r.text.includes('守方城防加成：×'+r.def),r.text);
      const label=['抗拒','不满','松懈',null,'协防'][i];
      if(label) assert.ok(r.text.includes('豪族'+label+'×'+r.gentry),r.text);
      else assert.doesNotMatch(r.text,/豪族/);
      if (r.mod) {
        assert.ok(r.morale*r.mod>0);
        assert.ok(r.text.includes('派系'+(r.morale>0?'+':'')+r.morale),r.text);
      }
    }
    assert.equal(rows.at(-1).def,'1.00');
    assert.match(rows.at(-1).text,/城防已瓦解/);
    consoleCollector.assertClean();
    console.log('PASS r32-siege-panel');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
