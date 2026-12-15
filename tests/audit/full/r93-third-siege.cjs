'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

const run=battleCase('r93-third-siege',async page=>{
  for (const relation of ['enemy','neutral','ally']) {
    const setup=await page.evaluate(relation=>{
      G.playerFac=G.selFac='wei';
      initGame('214');
      const {army,stage,at,roll}=battleFixture;
      const city=Object.assign(G.cities.shangyong,{fac:'shu',garrison:50,morale:80,siegeDecay:0});
      for(const [a,b,r] of [['wei','shu','enemy'],['wu','shu','enemy'],['wei','wu',relation]])
        G.diplo[a+'-'+b].status=G.diplo[b+'-'+a].status=r;
      const {q,r}=CITY_MAP[city.id];
      const spots=hexNeighbors(q,r).filter(p=>!HEX_CITY[hkey(...at(p))]&&!isWaterHex(...at(p))&&getHexMoveCost(...at(p),'heavy')<999);
      const front=(i)=>({pos:spots[i],status:'siege',siegeTarget:city.id,_siegeTurnCount:3});
      const a=army('wei','张辽',6600,front(0));
      const b=army('wu','甘宁',3800,{...front(1),_aiRole:'attack',_aiTarget:city.id});
      const reserve=army('wu','吕蒙',2600,{pos:{col:CITY_MAP.jianye.q,row:CITY_MAP.jianye.r},
        status:'garrison',_aiRole:'attack',_aiTarget:'hanzhong'});
      stage(a,b,reserve);
      G.selUnitId=a.id;
      _playSiegeBattleAnim=async()=>{};
      roll(.99);
      switchTab('mil');
      const btn=document.querySelector('[onclick="launchSiegeAttack(\''+a.id+'\')"]');
      btn.click();
      return [a.id,b.id,reserve.id,_currentBattleConfirm.playerSide.map(u=>u.id)];
    },relation);
    assert.deepEqual(setup[3],[setup[0]]);
    await page.locator('#bcBtnFight').click();
    const close=page.locator('#battleModal button[onclick="closeBattleModal()"]');
    await close.waitFor({timeout:10000});
    await close.click();
    await page.locator("#genericModal button[onclick=\"_onSiegeAftermath('shangyong','wei','pacify')\"]").click();
    const result=await page.evaluate(async ([a,b,r])=>{
      const read=()=>{
        const other=G.units.find(u=>u.id===b);
        updateFog(G.playerFac);
        selCity('shangyong');
        const btn=document.querySelector('button[onclick^="sortieFromCity"]');
        return [G.cities.shangyong.fac,G.units.find(u=>u.id===a).status,other.status,other.siegeTarget,
          other._siegeTurnCount,other._aiRole,other._aiTarget,getUnitTroops(other),!!btn,
          G.units.find(u=>u.id===r)._aiTarget];
      };
      const first=read();
      if(!await saveToSlot(1)||!await loadFromSlot(1))throw Error('save/load');
      const replay=read();
      processSiegeDecay();
      return {first,replay,decay:G.cities.shangyong.siegeDecay};
    },setup);
    console.log(relation,JSON.stringify(result));
    assert.deepEqual(result.first,result.replay);
    const hostile=relation==='enemy';
    assert.deepEqual(result.first,['wei','garrison',...(hostile?['siege','shangyong',3,'attack','shangyong']:
      ['halt',null,0,'idle',null]),3800,hostile,'hanzhong']);
    assert.equal(result.decay>0,hostile);
  }
});
module.exports={run};
