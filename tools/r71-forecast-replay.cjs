'use strict';
// Replay the first changed frame from the 190 smoke run with the original deterministic seed.
const assert = require('node:assert/strict');
const {bootGame} = require('../tests/smoke.js');

async function run() {
  const {window:w,G} = await bootGame('190','project_romance_test_seed_001');
  try {
    const transfer = w.aiDoTransfer;
    let check;
    w.aiDoTransfer = fid => {
      if (fid !== 'liuyan' || G.turn !== 31) return transfer(fid);
      const city = G.cities.yizhou_n, donor = G.cities.chengdu;
      const read = () => ({turns:w.getCityFoodTurns(city), bonus:G.factions[fid]._postBuffs.foodProd,
        local:city.storage, donor:donor.storage});
      const actual = read(), current = G.factions[fid]._postBuffs;
      // Compute the old counterfactual without issuing orders or replaying settlement.
      w.refreshPostBuffs(fid,true);
      const includingExpired = read();
      G.factions[fid]._postBuffs = current;
      transfer(fid);
      check = {city:city.name, actual, includingExpired, sent:actual.donor-donor.storage};
    };
    for (let i=0;i<30;i++) await w.nextTurn();
    console.log(JSON.stringify(check));
    assert.equal(check.city,'梓潼');
    assert.ok(check.actual.turns < 9 && check.includingExpired.turns >= 9);
    assert.ok(check.actual.bonus < check.includingExpired.bonus);
    assert.equal(check.sent,342);
  } finally { w.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
