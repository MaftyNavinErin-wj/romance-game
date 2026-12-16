'use strict';
const assert = require('node:assert/strict');
const {start214ShuDirect} = require('../../visual_common');

async function run(launch) {
  const {browser, page} = await launch('r88-supply-cutoffs');
  try {
    await start214ShuDirect(page);
    const rows = await page.evaluate(() => {
      const donor = G.cities.chengdu;
      const owned = Object.values(G.cities).filter(c => c.fac === 'shu');
      const near = owned.find(c => cityDist(c.id, donor.id) === 1);
      const far = owned.find(c => cityDist(c.id, donor.id) > 2);
      G.units = [];
      for (const gen of ['诸葛亮','李严','蒋琬']) delete G.genPost[gen];
      for (const city of owned) {
        Object.assign(city, {storage:0, pop:100000, popQuality:100, garrison:0, transferCD:1,
          tags:[], base:{...city.base,food:0}, buildings:{}, billetPool:[]});
      }
      const sample = (city, mode) => {
        Object.assign(donor,{storage:mode==='reserve'?240:1000, transferCD:0});
        Object.assign(city,{storage:mode==='enough'?720:0, transferCD:0, pop:mode==='small'?50000:100000});
        G.resupplyOn = mode!=='off';
        G.supplyLines = {[city.id]:{fromId:donor.id}};
        G.transfers = [];
        G.foodAlertCards = [];
        checkResupply();
        city.transferCD = 1;
        return [mode, getCityFoodCost(city).total, donor.storage, donor.transferCD,
          G.transfers.map(t=>[t.amount,t.turnsLeft]), cityDist(city.id,donor.id)];
      };
      return ['off','reserve','small','enough','near'].map(m=>sample(near,m)).concat([sample(far,'far')]);
    });
    console.log(JSON.stringify(rows));
    for (const [mode,cost,stock,cd,shipments,dist] of rows) {
      assert.equal(cost,mode==='small'?20:40);
      if (mode==='near'||mode==='far') {
        assert.deepEqual([stock,cd,shipments],[680,6,[[mode==='near'?304:256, Math.ceil(dist*1.5)]]]);
      } else assert.deepEqual([stock,cd,shipments],[mode==='reserve'?240:1000,0,[]]);
    }
  } finally {await browser.close();}
}
module.exports = {run};
