'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r141-numbers',async page=>{
  await page.evaluate(()=>{
    const log=console.log,alert=window.alert;
    try{
      console.log=window.alert=()=>{};
      const city=G.cities.xuchang,eth=G.factions.wei.ethos;
      const check=(group,bad)=>{
        const problems=runIntegrityAudit().errors.filter(e=>e.group===group);
        if(!!problems.length!==bad)throw Error(group+' '+JSON.stringify(problems));
      };
      for(const v of [NaN,Infinity,-Infinity,undefined,null,'20',101,-101,-100,0,100]){
        eth.civil=v;
        check('价值观',![0,-100,100].includes(v));
      }
      const county=city.counties[0];
      for(const v of [NaN,Infinity,-Infinity,undefined,null,'1',.98,.99,1,1.01,1.02]){
        city.counties=[{...county,popShare:v}];
        check('属县',![.99,1,1.01].includes(v));
      }
      city.counties=[{...county,popShare:null},{...county,popShare:1}];
      check('属县',true);
      city.counties=[{...county,popShare:.4},{...county,popShare:.6}];
      check('属县',false);
    }finally{console.log=log;window.alert=alert;}
  });
});
module.exports={run};
