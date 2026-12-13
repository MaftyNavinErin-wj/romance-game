'use strict';
const assert = require('node:assert/strict');
const {launchGame, start214ShuDirect} = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r9-reinforce');
  try {
    await start214ShuDirect(page);
    const samples = await page.evaluate(() => {
      const city = Object.values(G.cities).find(c=>c.fac==='wei' && isQingxu(c.id));
      const fac = G.factions.wei;
      const {q, r} = CITY_MAP[city.id];
      const pair = G.units.filter(u=>u.fac==='wei').slice(0, 2);
      G.units = pair;
      for (const [i,u] of pair.entries()) {
        Object.assign(u, {hq:q, hr:r, status:'garrison', squads:[
          {genName:i?'臧霸':'张辽', type:'light', troops:1000, maxTroops:6000, morale:80}
        ]});
      }
      // Fix local consumption so the actual city stock determines the threshold.
      city.garrison = 200000;
      const deficit = -getCityFoodNet(city);
      if (deficit <= 0) throw Error('fixture requires a food deficit');
      const run = (turns, gold, debt) => {
        city.storage = deficit * turns;
        fac.res.gold = gold;
        fac._salaryDebt = debt;
        pair.forEach(u=>{u.squads[0].troops=1000;});
        const before = JSON.stringify([pair,fac.res]);
        const preview = pair.map(u=>getReinforcementPreview(u).squads[0].recover);
        const untouched = before === JSON.stringify([pair,fac.res]);
        processReinforcement();
        return {preview,untouched,actual:pair.map(u=>u.squads[0].troops-1000), spent:gold-fac.res.gold};
      };
      const full = run(6,5000,0.5);
      return [full,run(1,5000,0),run(2,5000,0),run(6,5000,0.51),
        run(6,full.actual[0]*0.05+1,0)];
    });
    for(const {preview,actual,spent,untouched} of samples){
      assert.equal(untouched,true);
      assert.deepEqual(preview,actual);
      assert.ok(Math.abs(spent-(actual[0]+actual[1])*0.05)<1e-8);
    }
    const [full,none,half,debt,limited] = samples.map(s=>s.actual);
    // Fixed 214 fixture. Preview and settlement share the same base, so check the absolute amount too.
    assert.deepEqual(full,[686,1372]);
    assert.equal(full[1],full[0]*2);
    assert.deepEqual(none,[0,0]);
    assert.deepEqual(half,[Math.floor(full[0]/2),full[0]]);
    assert.deepEqual(debt,[0,0]);
    assert.deepEqual(limited,[full[0],20]);
    console.log('PASS Qingxu, salary, food, shared treasury:', {full,none,half,debt,limited});
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
