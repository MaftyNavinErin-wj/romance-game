'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r89-forecast', async page => {
  const rows = await page.evaluate(() => {
    const {army,stage,field,at} = battleFixture;
    const names = G.generals.wei.map(g=>g.name);
    const rng = Math.random;
    try {
      return [[90,200],[75,90],[60,75],[0,60]].map(([low,high])=>{
        const name = names.find(n=>GEN_MAP[n].int>=low && GEN_MAP[n].int<high);
        if (!name) throw Error('missing active Wei general in band '+low);
        const lead = army('wei',name,3800);
        const enemy = army('shu','魏延',3800,{pos:hexNeighbors(...at(field))[0]});
        stage(lead,enemy);
        const read = ()=>[lead,enemy].map(u=>[u.id,u.hq,u.hr,u.status,u._apRemaining,getUnitTroops(u)]);
        const before = read();
        // Same 80 pairs in the analytic estimate and the AI view. Only vary the final noise draw.
        function choose(noise) {
          let i=0;
          Math.random=()=>i++<160 ? ((i*37)%101)/101 : noise;
        }
        choose(.5);
        const exact=estimateWinRate([lead],[enemy]);
        const approx=[0,.5,.99].map(value=>{
          choose(value);
          return fuzzyEstimateWinRate([lead],[enemy],'wei');
        });
        return {name,int:GEN_MAP[name].int,exact,approx,before,after:read()};
      });
    } finally { Math.random=rng; }
  });
  console.log(JSON.stringify(rows));
  for(const [idx,row] of rows.entries()) {
    assert.deepEqual(row.before,row.after);
    const margin=[.1,.2,.3,.4][idx];
    assert.deepEqual(row.approx,[Math.max(0,row.exact-margin),row.exact,Math.min(1,row.exact+.98*margin)]);
  }
});
module.exports = {run};
