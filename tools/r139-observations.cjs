'use strict';
// Review only. Do not add to coverage or assert known display defects as expected behavior.
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r139-observations',async page=>{
  const rows=await page.evaluate(()=>{
    const list=[];
    G.selFac=G.playerFac='wei';
    for(const wounded of [false,true]){
      G.genWounded=wounded?{'夏侯惇':G.turn+1,'张辽':G.turn+1}:{};
      switchTab('gen');
      for(const name of ['夏侯惇','张辽']){
        const row=[...document.querySelectorAll('.gen-item')].find(n=>
          n.getAttribute('onclick')==="openGenProfile('"+name+"','wei')");
        list.push([name,wounded,getEffectiveStat(name,'war'),row.querySelectorAll('.attr')[1].textContent]);
      }
    }
    const alert=window.alert,log=console.log;
    try{
      window.alert=console.log=()=>{};
      const city=G.cities.xuchang;
      const inspect=(label,target,key,value,group)=>{
        const orig=target[key];
        try{
          target[key]=value;
          const rows=runIntegrityAudit().errors.filter(e=>e.group===group);
          list.push([label,rows.length,rows[0]?.msg]);
        }finally{target[key]=orig;}
      };
      inspect('ethos NaN',G.factions.wei.ethos,'civil',NaN,'价值观');
      inspect('county NaN',city.counties[0],'popShare',NaN,'属县');
      city.prefect=null;
      inspect('unowned',city,'fac','none','城市fac');
    }finally{window.alert=alert;console.log=log;}
    return list;
  });
  for(const row of rows)console.log('REVIEW',JSON.stringify(row));
});
module.exports={run};
