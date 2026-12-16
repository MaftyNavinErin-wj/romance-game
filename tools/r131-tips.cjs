'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r131-tips',async page=>{
  const result=await page.evaluate(()=>{
    const {army,stage,field}=battleFixture;
    G.playerFac=G.selFac='wei';
    initGame('214');
    const tip=(unit,type)=>{
      showUnitBreakdown(new MouseEvent('click',{clientX:90,clientY:100}),type,unit.id);
      return document.getElementById('bdTip').textContent;
    };
    const names=['关羽','张飞','诸葛亮','张辽','赵云','吕蒙','陆逊'];
    const hints=names.map((name,index)=>{
      const u=army(index>4?'wu':index===3?'wei':'shu',name,1000);
      stage(u);
      const before=JSON.stringify(u),text=tip(u,'combat');
      if(before!==JSON.stringify(u))throw Error('preview mutated unit');
      return [name,getGenMeta(name).skills[0].name,text.split('🏷 ').at(-1).split('合计攻击')[0]];
    });
    const wing=army('shu','马超',1000);
    wing.squads.push({...wing.squads[0],genName:'张飞'});
    stage(wing);
    const both=tip(wing,'combat');
    if(!both.includes('马超·锦马')||!both.includes('张飞·喝阵'))throw Error('missing joint skill hints');
    const home=G.cities.xuchang,fac=G.factions.wei;
    const {q,r}=CITY_MAP.xuchang;
    const u=army('wei','张辽',1000,{pos:{col:q,row:r},status:'garrison'});
    stage(u);
    home.base.food=0;home.pop=300000;
    const deficit=-getCityFoodNet(home);
    if(!(deficit>0))throw Error('food deficit required');
    const sq=u.squads[0];
    sq.maxTroops=4000;
    const rows=[];
    for(const [turns,gold,debt] of [[0,2000,0],[1,2000,0],[2,2000,0],[4,2000,0],[5,2000,0],[5,1,0],[5,2000,1]]){
      sq.troops=1000;home.storage=deficit*turns;fac.res.gold=gold;fac._salaryDebt=debt;
      const preview=getReinforcementPreview(u).squads[0];
      const text=tip(u,'reinforce');
      const rendered=text.includes('+'+fmt(preview.recover)+'兵（耗金'+Number(preview.goldCost.toFixed(2))+'）');
      const label=text.includes(turns<2?'危机（停止补员）':turns<5?'偏紧（减半）':'5旬余粮');
      processReinforcement();
      rows.push([turns,preview.recover,sq.troops-1000,Number((gold-fac.res.gold).toFixed(2)),rendered,label]);
    }
    const outside=army('wei','曹仁',1000,{pos:{col:CITY_MAP.chengdu.q,row:CITY_MAP.chengdu.r}});
    stage(outside);
    const none=tip(outside,'reinforce').includes('本旬不补员');
    stage(u);
    u.squads.push({...sq,genName:'曹仁',_musterTarget:2000,_mustered:1200});
    fac._salaryDebt=0;
    fac._postBuffs={...fac._postBuffs,reinforce:.1};
    home.base.food=100000;
    const rich=tip(u,'reinforce');
    for(const token of ['充裕','已集结上限','官职加成','副将·曹仁'])if(!rich.includes(token))throw Error(token);
    return {hints,rows,none};
  });
  console.log(JSON.stringify(result));
  for(const [,n,actual,cost,rendered,label] of result.rows){
    assert.deepEqual([actual,cost,rendered,label],[n,Number((n*.05).toFixed(2)),true,true]);
  }
  const gains=result.rows.map(row=>row[1]);
  assert(gains[4]>0);
  assert.deepEqual(gains,[0,0,Math.floor(gains[4]/2),Math.floor(gains[4]/2),gains[4],20,0]);
  assert(result.none);
  const checks=[/单挑.*敌方士气.*10/,/敌方.*15/,/任官.*伏击.*劫营/,/以少敌多/,/单挑.*15/,/围城.*豪族.*3/,/攻营.*防御.*士气.*5/];
  result.hints.forEach(([name,skill,tip],i)=>{
    assert(tip.startsWith(name+'·'+skill),tip);
    assert.match(tip,checks[i]);
    assert.doesNotMatch(tip,/势力资源|撤退损失|火攻成功率|军团士气/);
  });
});
module.exports={run};
