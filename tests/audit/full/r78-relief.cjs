'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');
const run=battleCase('r78-relief',async page=>{
  const result=await page.evaluate(()=>{
    const {army,stage,roll,field,at}=battleFixture;
    const ring=hexNeighbors(...at(field));
    const raids=['陆逊','甘宁'].map(name=>{
      const guard=army('shu','魏延',4700,{status:'camp'});
      const attacker=army('wu',name,2200,{pos:ring[0]});
      stage(guard,attacker);
      roll(.999);
      const r=resolveCampBattle([attacker],[guard],'raid','守营',false);
      return [r.raidSuccess,guard.squads[0].morale,guard.status,guard.hq===field.col&&guard.hr===field.row];
    });
    const attacks=[];
    for(const reverse of [false,true]) for(const die of [.1,.5,.99]){
      const lead=army('shu','赵云',1200,{pos:{col:75,row:57},type:'cavalry',
        status:'siege',siegeTarget:'xuchang',_siegeTurnCount:3,_apRemaining:0});
      const wing=army('shu','马谡',600,{pos:{col:76,row:57},_apRemaining:0});
      const relief=army('wei','张辽',7800,{pos:{col:74,row:57},_apRemaining:0});
      const sides=reverse?[wing,lead]:[lead,wing];
      stage(relief,...sides);
      roll(die);
      _resolveBattleEngagement([relief],sides,'解围',null,false,{attacker:relief,target:lead});
      attacks.push({reverse,die,left:!!lead._retreatedThisTurn,
        report:_battleReports[0]?.type??null,remaining:sides.reduce((s,u)=>s+getUnitTroops(u),0),
        status:lead.status,target:lead.siegeTarget??null});
    }
    // Isolate the two chronicle entries from duel odds and from the battle winner.
    const stories=[];
    for(const outcome of ['atkWin','defWin','draw']){
      const a=army('wei','张辽',4000), d=army('shu','魏延',3500,{pos:ring[0],_retreatedThisTurn:true});
      stage(a,d);
      roll(.99);
      const old=['张辽','魏延'].map(n=>G.genChronicle[n]?.length??0);
      _resolveBattleEngagement([a],[d],'解围',{mode:'active',accepted:true,outcome,atkName:'张辽',defName:'魏延'});
      stories.push(['张辽','魏延'].map((n,i)=>G.genChronicle[n].slice(old[i]).find(e=>e.text.includes('战前叫阵'))?.text));
    }
    return {raids,attacks,stories};
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.raids,[[false,75,'camp',true],[false,80,'camp',true]]);
  for(const [i,[one,two]] of [[/力挫魏延/,/败于张辽/],[/不敌而退/,/力退张辽/],[/不分胜负/,/平分秋色/]].entries()){
    assert.match(result.stories[i][0],one);
    assert.match(result.stories[i][1],two);
  }
  for(const a of result.attacks){
    assert.equal(a.report,a.die===.99?'battle':null);
    if(a.die!==.99)assert.deepEqual([a.left,a.remaining,a.status,a.target],[true,1800,'halt',null]);
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
