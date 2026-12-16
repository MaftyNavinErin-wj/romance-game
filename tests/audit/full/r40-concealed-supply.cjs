'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r40-concealed-supply', async page => {
  const rows = await page.evaluate(() => {
    const {army,stage} = battleFixture;
    return ['own','visible','fog','ambush'].map(mode=>{
      const own = mode==='own';
      const u=army(own?'wei':'shu',own?'张辽':'魏延',3500,{status:mode==='ambush'?'ambush':'halt'});
      stage(u);
      G.fog.wei[hkey(u.hq,u.hr)]=mode==='fog'?FOG_UNEXPLORED:FOG_VISIBLE;
      const visible=isUnitVisibleOnMap(u,G.fog.wei);
      const n=getUnitRationTurns(u);
      const troops=[];
      for(let i=1;i<=n+4;i++){
        applyUnitSupplyStatus(u,false);
        if(i>=n)troops.push(getUnitTroops(u));
      }
      return {mode,visible,n,troops,turns:u._noSupplyTurns,logs:G.logs.map(l=>l.msg)};
    });
  });
  console.log(JSON.stringify(rows));
  for(const row of rows){
    assert.equal(row.visible,['own','visible'].includes(row.mode));
    assert.equal(row.turns,row.n+4);
    assert.deepEqual(row.troops,[3500,3150,2800,2450,0]);
    assert.equal(row.logs.length,row.visible ? 5 : 0,row.mode);
  }
});
module.exports = {run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
