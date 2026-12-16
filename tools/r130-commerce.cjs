'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r130-commerce',async page=>{
  const result=await page.evaluate(()=>{
    G.playerFac=G.selFac='shu';
    initGame('214');
    const def=EVENT_DEFS.find(e=>e.id==='horse_trader');
    const narr=['wu','shu','wei'].map(fid=>def.narrative({fid}));
    const stock=G.factions.shu.res;
    const deals=[399,400,799,800,1499,1500].map(gold=>{
      Object.assign(stock,{gold,horses:199});
      const ctx={fid:'shu'};
      const choice=def.aiChoose(ctx,{});
      const options=def.choices(ctx);
      if(options[choice].disabled)throw Error('AI chose disabled purchase');
      options[choice].effect();
      return [gold,choice,stock.gold,stock.horses,options.slice(0,2).map(o=>o.disabled)];
    });
    const state=_serializeG();
    const trades=[-1,0,1,4].map(offset=>{
      _deserializeG(state);
      for(const id of ['shu-wu','wu-shu'])G.diplo[id]={status:'neutral',rel:50};
      const res=G.factions.shu.res;
      res.wood=99999;res.gold=2000;
      const offer=_getTradeOffers('wu').find(o=>o.res==='wood');
      const id=_findTradeCity('wu',offer.cityTag).id;
      G.scoutReveals=[{fid:'wei',cityId:id,expiresAt:G.turn+9},{fid:'shu',cityId:id,expiresAt:G.turn+offset}];
      setFactionIdentity('shu','type','emperor');
      const claims=getAvailableClaims('shu','wu');
      const best=claims.find(c=>c.prepTime===0)||claims[0];
      switchTab('dip');
      const claimButton=[...document.querySelectorAll('button')].find(b=>b.getAttribute('onclick')?.includes("('wu','"+best.id+"')"));
      if(!claimButton || !claimButton.textContent.includes(best.label))throw Error('missing emperor claim '+best.id);
      const button=document.querySelector(`button[onclick="diploTrade('wu','wood')"]`);
      button.click();button.click();
      const check=()=>G.scoutReveals.filter(r=>r.fid==='shu'&&r.cityId===id&&r.expiresAt>G.turn).map(r=>r.expiresAt-G.turn);
      const row=[res.gold,res.wood,check()];
      _deserializeG(_serializeG());
      return [...row,check()];
    });
    return {narr,deals,trades};
  });
  [/江东/,/入蜀/,/草原/].forEach((pattern,i)=>assert.match(result.narr[i],pattern));
  assert.deepEqual(result.deals,[
    [399,2,399,199,[true,true]],[400,2,400,199,[true,false]],
    [799,2,799,199,[true,false]],[800,1,400,269,[false,false]],
    [1499,1,1099,269,[false,false]],[1500,0,700,349,[false,false]]
  ]);
  assert.deepEqual(result.trades,[3,3,1,4].map(days=>[1500,100349,[days],[days]]));
});
module.exports={run};
