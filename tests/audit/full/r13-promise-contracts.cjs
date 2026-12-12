'use strict';
const assert = require('node:assert/strict');
const {launchGame,start214ShuDirect} = require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r13-promise-contracts');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(async()=>{
      function check(ok,label){ if(!ok) throw Error(label); }
      const fid='shu', name=G.generals[fid].find(g=>g.name!==getFactionRuler(fid)&&!getGenPostDef(g.name)).name;
      const city=G.cities.chengdu;
      G.units=[];
      for(const c of Object.values(G.cities)) if(c.prefect===name) c.prefect=null;
      check(!getGenPostDef(name),'occupied');
      const types=['B1_office','B3_office','C2_office','C3_office','G7_office','G7_deploy'];
      const make=type=>({type,deadline:G.turn+2,penalty:-6,genName:name,fid});
      G._eventPromises=types.map(make);
      G.genLoyalty[name]=G.loyaltyAccum[name]=78;
      checkEventPromises();
      check(G._eventPromises.length===types.length,'missing');
      city.prefect=name;
      checkEventPromises();
      check(G._eventPromises.length===1&&G._eventPromises[0].type==='G7_deploy','prefect');
      const unit={fac:'wei',squads:[{genName:name}]};
      G.units.push(unit);
      checkEventPromises();
      check(G._eventPromises.length===1,'wrong faction');
      unit.fac=fid;
      checkEventPromises();
      check(!G._eventPromises.length&&G.genLoyalty[name]===78,'deploy');
      G.units=[];
      G._eventPromises=[make('G7_deploy')];
      G.turn+=2;
      checkEventPromises();
      check(G._eventPromises.length===1&&G.genLoyalty[name]===78,'inclusive');
      G.turn++;
      checkEventPromises();checkEventPromises();
      check(!G._eventPromises.length&&G.genLoyalty[name]===72&&G.loyaltyAccum[name]===72,'expiry once');
      return {types,loyalty:G.genLoyalty[name]};
    });
    console.log(data);
    assert.ok(data);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
