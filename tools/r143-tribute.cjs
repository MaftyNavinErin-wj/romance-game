'use strict';
// Characterize the current debit, including the missing recipient. This is not a design baseline.
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
async function run(launch){
  for(const [stage,spare] of [['regional',true],['warlord',false],['regional',false],['regime',false]]){
    await battleCase('r143-tribute-'+stage+'-'+spare,async page=>{
      const result=await page.evaluate(async ({stage,spare})=>{
        const check=(ok,msg)=>{if(!ok)throw Error(msg);};
        const {army,at}=battleFixture;
        G.playerFac=G.selFac='shu';
        const city=G.cities.jianye,{q,r}=CITY_MAP[city.id];
        const gate=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
        const owned=()=>Object.values(G.cities).filter(c=>c.fac==='wu');
        const rest=owned().filter(c=>c.id!==city.id);
        check(city.fac==='wu'&&rest.length>1,'wrong scenario');
        for(const c of rest.slice(spare?1:0)){c.fac='wei';c.prefect=null;}
        setFactionIdentity('wu','stage',stage);
        _setVassalStatus('shu','wu');
        G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='enemy';
        city.garrison=50;
        const survivor=army('wu','吕蒙',2000);
        const lead=army('wei','张辽',9000,{pos:gate,status:'siege',siegeTarget:city.id});
        battleFixture.stage(lead,survivor);
        const rng=Math.random;
        let report;
        try{
          Math.random=()=>.47;
          report=resolveSiegeBattle([lead],[],city,city.name);
        }finally{Math.random=rng;}
        check(report?.atkWins&&city.fac==='wei'&&owned().length===Number(spare),'last capture');
        checkElimination('wu');
        check(!G.factions.wu._eliminated&&getSuzerain('shu')==='wu','relation after loss');
        const settle=processFacEconomy,turn=G.turn,rows=[];
        const food=f=>Object.values(G.cities).reduce((n,c)=>n+(!f||c.fac===f?c.storage||0:0),0);
        processFacEconomy=function(){
          const before=food(),v=food('shu'),s=food('wu'),rate=getTributeRates('wu').food;
          check(getSuzerain('shu')==='wu'&&!G.factions.wu._eliminated,'relation at settlement');
          const ret=settle();
          rows.push({rate,due:Math.floor(v*rate),paid:v-food('shu'),received:food('wu')-s,loss:before-food()});
          return ret;
        };
        try{await fastForwardTurns(1);}finally{processFacEconomy=settle;}
        check(G.turn===turn+1&&rows.length===1,'turn '+G.turn+' rows '+rows.length);
        const [x]=rows;
        const close=(a,b)=>Math.abs(a-b)<1e-7;
        check(x.rate===TRIBUTE_RATES[stage].food&&close(x.paid,x.due)&&close(x.loss,x.paid-x.received),'accounting '+JSON.stringify(x));
        check(close(x.received,spare?x.due:0)&&(!x.rate||x.due>0),'receipt');
        return x;
      },{stage,spare});
      console.log(stage,spare,result);
    })(launch);
  }
}
module.exports={run};
