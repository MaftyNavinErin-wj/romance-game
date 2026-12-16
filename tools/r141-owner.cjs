'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r141-owner',async page=>{
  await page.evaluate(()=>{
    const {army,stage}=battleFixture;
    const log=console.log,alert=window.alert;
    try{
      console.log=window.alert=()=>{};
      const city=G.cities.xuchang;
      const unit=army('wei','张辽',1000);
      stage(unit);
      const inspect=()=>runIntegrityAudit().errors.map(e=>e.msg);
      const badCity=()=>inspect().some(m=>m.includes('city[xuchang].fac'));
      for(const [owner,bad] of [['wei',false],['rebel',false],['none',false],['typo',true],[null,true]]){
        city.prefect=null;city.fac=owner;
        if(badCity()!==bad)throw Error('unexpected ownership verdict '+owner);
      }
      city.fac='none';city.prefect='张辽';unit.fac='none';
      const errors=inspect();
      if(!errors.some(m=>m.includes('prefect=')&&m.includes('张辽'))||
         !errors.some(m=>m.includes('unit[')&&m.includes("fac='none'")))throw Error('owner exception leaked');
      city.fac='rebel';unit.fac='rebel';
      if(badCity())throw Error('rebel city');
      city.fac='wei';city.prefect=null;unit.fac='wei';
      G.generals.wei=[];
      _fastForward=true;
      eliminateRulerlessFaction('wei','曹操');
      if(city.fac!=='none'||badCity())throw Error('abandoned city');
    }finally{console.log=log;window.alert=alert;_fastForward=false;}
  });
});
module.exports={run};
