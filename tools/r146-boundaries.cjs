'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r146-boundaries',async page=>{
  await page.evaluate(()=>{
    const {stage,army,roll}=battleFixture;
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const baseline=_serializeG();
    const lose=fid=>{
      for(const city of Object.values(G.cities))if(city.fac===fid)city.fac='wei';
    };
    const bond=()=>{
      _deserializeG(baseline);
      G.playerFac=G.selFac='wu';
      stage(army('wu','吕蒙',1200),army('shu','魏延',2400));
      setFactionIdentity('wu','stage','regime');
      _setVassalStatus('shu','wu');
      G.factions.shu.res.gold=100000;
      G.factions.wu.cityCount=999;
      check(getSuzerain('shu')==='wu','landed lord');
    };
    bond();
    const due=getGoldTributeForecast();
    check(due.paid.shu>0&&due.paid.shu===due.received.wu,'forecast before loss');
    updateFog('wu');
    const {q,r}=CITY_MAP.chengdu;
    const key=hkey(q,r);
    check(G.fog.wu[key]===FOG_VISIBLE&&canSeeFactionData('wu','shu'),'subject sight');
    lose('wu');
    const before=_serializeG();
    const beforeState=JSON.stringify(G);
    const none=getGoldTributeForecast();
    check(!none.paid.shu&&!none.received.wu&&beforeState===JSON.stringify(G),'forecast should be zero and read-only');
    const panel=document.createElement('div');
    renderDipTab(panel);
    check(panel.textContent.includes('若仍无城')&&!panel.textContent.includes('纳贡中'),'pending diplomacy note');
    _deserializeG(before);
    check(getSuzerain('shu')==='wu','save during grace period');
    const rel=G.diplo['shu-wu'].rel,rep=JSON.stringify(G.reputation);
    const settle=()=>{
      processFacEconomy();
      check(!getSuzerain('shu')&&!G.factions.shu._tributePaid,'no tribute');
      for(const k of ['shu-wu','wu-shu']){
        const d=G.diplo[k];
        check(d.status==='neutral'&&!('suzerain' in d)&&d.rel===rel,'neutral without bonus or penalty '+k);
      }
      check(JSON.stringify(G.reputation)===rep,'reputation');
      check(!canSeeFactionData('wu','shu')&&G.fog.wu[key]!==FOG_VISIBLE,'no shared sight before AI');
      check(G.logs.filter(l=>l.msg.includes('已无城池')).length===1,'exactly one release');
    };
    settle();
    _deserializeG(_serializeG());
    settle();
    bond();
    lose('wu');lose('shu');
    processFacEconomy();
    check(!isVassal('shu')&&!isSuzerain('wu','shu'),'both landless');
    bond();
    lose('wu');
    G.cities.jianye.fac='wu'; G.factions.wu.cityCount=0;
    const restored=getGoldTributeForecast();
    processFacEconomy();
    check(getSuzerain('shu')==='wu'&&restored.paid.shu>0&&G.factions.shu._tributePaid===restored.paid.shu,'live city beats stale counts');

    // A large treasury makes an army without a city strong enough to attract an offer.
    for(const fast of [true,false])for(const landed of [false,true]){
      _deserializeG(baseline);
      G.playerFac=G.selFac='shu';
      G.turn=20;_fastForward=fast;
      G.fog=null;
      if(!landed)lose('shu');
      for(const other of getScenarioFactions().filter(f=>f!=='wu')){
        for(const key of ['wu-'+other,other+'-wu'])G.diplo[key]={status:'neutral',rel:62};
        G['_diploCD_wu_'+other]=other==='shu'?0:1;
        G['_diploCD_'+other+'_wu']=0;
      }
      G.factions.shu.res.gold=500*100*powerIndex('wu');
      roll(0);
      aiDoDiplo('wu');
      check((getSuzerain('wu')==='shu')===(landed&&fast),'automatic AI '+landed+'/'+fast);
      check((_pendingVassalOffer?.suzerain==='shu')===(landed&&!fast),'interactive AI '+landed+'/'+fast);
      if(!landed){
        check(!G._diploCD_wu_shu&&!G._diploCD_shu_wu,'invalid cooldown');
        check(_setVassalStatus('wu','shu')===false&&G.diplo['wu-shu'].status==='neutral','direct mutation');
      }
    }
    _fastForward=false;
  });
});
module.exports={run};
