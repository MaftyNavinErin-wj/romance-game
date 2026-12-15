'use strict';
const {auditEvent}=require('../event-branches.cjs');
function run(launch){
  return auditEvent('r105-boundaries',launch,()=>{
    const {init,assert,def}=eventAudit;
    const army=(fac,name,cityId,troops)=>Object.assign(createUnit({fac,spawnCityId:cityId,
      squads:[{genName:name,troops,maxTroops:3000,morale:80,type:'heavy'}]}),
      {hq:CITY_MAP[cityId].q,hr:CITY_MAP[cityId].r,status:'garrison',mobilizingTurns:0});
    for(const count of [199,200]){
      init();
      const guard=army('wei','张辽','xuchang',count);
      G.units=[guard];
      delete G._cityChangeLog;
      _triggerGentryBetray('xuchang','shu');
      assert([getUnitTroops(guard),G.cities.xuchang.fac,G._cityChangeLog.length],
        [count===199?0:140,'shu',1],'surrender troop boundary '+count);
      if(count===200)assert(guard.squads[0].morale,20,'morale after rout');
    }
    init();
    const e=def('enemy_starving'),a=army('wei','张辽','xuchang',3000),b=army('shu','马谡','chengdu',3000);
    G.units=[a,b];
    G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
    b._noSupplyTurns=1;
    const k=hkey(b.hq,b.hr);
    G.fog.wei[k]=FOG_VISIBLE;
    assert(e.condition('wei'),false,'advisor on home territory');
    const p=hexNeighbors(b.hq,b.hr).find(p=>_buildTerritoryMap()[hkey(p.col,p.row)]?.fac==='shu');
    a.hq=p.col;
    a.hr=p.row;
    a.squads.push({...a.squads[0],genName:'许褚'});
    Math.random=()=>.20;
    assert(e.condition('wei'),false,'roll at threshold');
    Math.random=()=>.199;
    G.fog.wei[k]=0;
    assert(e.condition('wei'),false,'outside sight');
    G.fog.wei[k]=FOG_VISIBLE;
    b._noSupplyTurns=0;
    assert(e.condition('wei'),false,'still supplied');
    b._noSupplyTurns=1;
    G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='neutral';
    assert(e.condition('wei'),false,'peace');
    G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
    const ctx=e.condition('wei');
    assert([ctx.advisorName,ctx.enemyGen],['张辽','马谡'],'visible target and best advisor');
    assert([.6,.61].map(diploAggro=>e.aiChoose(ctx,{diploAggro})),[0,1],'choice threshold');
    init();
    const guard=army('wei','张辽','xuchang',500);
    G.units=[guard];
    G.genLoyalty['张辽']=75;
    delete G.loyaltyAccum['张辽'];
    delete G._cityChangeLog;
    const route=hexAstar;
    // Force a failed route to exercise the garrison fallback without changing map data.
    hexAstar=()=>null;
    try{_triggerMajorRebellion(G.cities.xuchang);}finally{hexAstar=route;}
    assert([G._cityChangeLog.length,guard.status,G.loyaltyAccum['张辽']],[1,'halt',72],'blocked evacuation');
  });
}
module.exports={run};
