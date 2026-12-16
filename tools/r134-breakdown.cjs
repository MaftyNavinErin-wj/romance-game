'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r134-breakdown',async page=>{
  await page.evaluate(()=>{
    G.playerFac=G.selFac='wei';
    initGame('214');
    const e=new MouseEvent('mouseover',{clientX:80,clientY:70});
    const tip=document.getElementById('bdTip');
    function read(key){
      const s=tip.textContent;
      if(!s.includes(key)||!s||/NaN|undefined|null/.test(s))throw Error(key+' '+s.slice(0,250));
      return s;
    }
    for(const [status,rel,key] of [
      ['ally',84,'+0.15/旬'],['vassal',85,'已达上限'],['enemy',15,'敌对恶化'],
      ['neutral',29,'+0.10/旬'],['neutral',30,'均衡点30'],['neutral',31,'-0.10/旬']]){
      G.diplo={'wei-shu':{status,rel,_feud:rel===15?2:0}};
      showDiploBreakdown(e,'shu');
      read(key);
      G.reputation??={};
      for(const [rep,label] of [[19,'臭名昭著'],[20,'言而无信'],[40,'毁誉参半'],[60,'信义之名'],[80,'名震四海'],[100,'名震四海']]){
        G.reputation.wei=rep;
        showRepBreakdown(e,'wei');
        read(label);
        read(status==='enemy'?'战时减半':'和平期');
        if(G.reputation.wei!==rep||G.diplo['wei-shu'].rel!==rel)throw Error('tooltip changed diplomacy');
      }
    }
    initGame('214');
    const city=G.cities.xuchang,fac=G.factions.wei;
    const keys=['food','storage','cost','gold','gentry','morale','quality','wood','iron'];
    const original=G.generals.wei;
    const local=Object.keys(GEN_TAGS).find(n=>getGenHomeCity(n)===city.id);
    const cases=[null,null,null,'荀彧','典韦','曹操',local,'司马懿'];
    fac._postBuffs={foodProd:.1,goldProd:.1,morale:.1};
    fac._tech={...fac._tech,researched:Object.keys(TECH_TREE)};
    _techEffectCache={};
    for(let i=0;i<cases.length;i++){
      G.generals.wei=i===0?[]:i<3?[{...original[0],pol:i===1?65:55}]:original;
      fac.taxId=TAX[i%TAX.length].id;
      fac.corveeId=CORVEE[i%CORVEE.length].id;
      Object.assign(city,{prefect:cases[i],gentry:[5,19,20,40,60,80,90,100][i],
        occupied:i%2,garrison:i%2?3000:0,buildQueue:[{id:'farm'}],storage:i%3===0?0:100000,
        pop:i%3===2?1000:800000,morale:[10,50,70][i%3]});
      const before=JSON.stringify([city,fac.res]);
      const prod=getCityProd(city),settlement=getCityFoodSettlement(city,prod.food);
      for(const key of keys){
        showBreakdown(e,key,city.id);
        read('');
        if(key==='food')read('= '+fmt(getCityFoodProduction(city,prod.food))+' 石');
        if(key==='storage')read('+'+fmt(settlement.production)+'/旬');
        if(key==='gentry'&&read('').includes('隐匿户口')!==(city.gentry<20))throw Error('county threshold');
        if(key==='iron'||key==='wood')read('= '+fmt(prod[key])+'/旬');
      }
      showPopBreakdown(e,city.id);read('');
      for(let j=0;j<city.counties.length;j++){
        showCountyTip(e,city.id,j);read(city.counties[j].name);read('净变化/旬');
      }
      if(before!==JSON.stringify([city,fac.res]))throw Error('preview changed city or resources');
    }
    G.generals.wei=original;
    for(const c of Object.values(G.cities)){
      if(!c.fac||!c.counties?.length)continue;
      for(let j=0;j<c.counties.length;j++){
        showCountyTip(e,c.id,j);read(c.counties[j].name);
      }
    }
    hideBreakdown();
    showPopBreakdown(e,'gone');showBreakdown(e,'food','gone');showCountyTip(e,'gone',0);
    if(tip.style.display!=='none')throw Error('stale tooltip');
    tip.remove();hideBreakdown();
  });
});
module.exports={run};
