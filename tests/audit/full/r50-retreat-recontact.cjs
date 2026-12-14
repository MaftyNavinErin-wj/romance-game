'use strict';

// Re-situate a second enemy after a real retreat, without resetting the player's turn or unit.
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r50-retreat-recontact', async page => {
  const rows = await page.evaluate(async () => {
    const { army, stage, roll } = battleFixture;
    _fastForward = false;
    _playDuelPreludeAnim = _playBattleCollisionAnim = async () => {};
    showNextBattleReport = () => {};
    for (const id of ['wu','shu']) {
      G.diplo['wei-'+id].status = G.diplo[id+'-wei'].status = 'enemy';
    }
    const rows = [];
    for (const die of [0.01,0.3,0.99]) {
      _aiBattleProcessedThisTurn.clear();
      const own = army('wei','张辽',1200,{_apRemaining:0});
      const state = () => [own.hq,own.hr,own.status,getUnitTroops(own),!!own._retreatedThisTurn,
        own.squads[0].morale,G.turn,_battleReports.length];
      const meet = (fac, name) => {
        const pos = hexNeighbors(own.hq,own.hr).find(p => getTerrainAt(p.col,p.row)==='plain' && !HEX_CITY[hkey(p.col,p.row)]);
        const foe = army(fac,name,8000,{pos,_apRemaining:0});
        stage(own,foe);
        const accepted = aiInitiateBattle(foe);
        if (!accepted || !_currentBattleConfirm?.playerSide.includes(own)) throw Error('Missing '+fac+' attack');
        return [G._pendingRetreatResult.retreatResult,document.getElementById('bcBtnRetreat').disabled];
      };
      roll(die);
      const first = meet('shu','魏延');
      const before = state();
      await confirmBattle(false);
      const after = state();
      let second = null;
      if (first[0] !== 'failed') {
        roll(0.01);
        second = meet('wu','周瑜');
        await confirmBattle(false);
      }
      const refused = state();
      const pending = _currentBattleConfirm?.enemySide[0].fac;
      roll(0.99);
      await confirmBattle(true);
      rows.push({first,before,after,second,refused,pending,
        reports:_battleReports.map(r=>[r.type,r.atkFac,r.defFac,r._defUnitIds.includes(own.id)]),
        settled:!_currentBattleConfirm && !_pendingBattleConfirms.length});
    }
    return rows;
  });
  console.log(JSON.stringify(rows));
  assert.deepEqual(rows.map(r=>r.first),[['full',false],['partial',false],['failed',true]]);
  for(const row of rows) {
    const kind = row.first[0];
    if(kind === 'failed') assert.deepEqual(row.after, row.before);
    else {
      assert.notDeepEqual(row.after.slice(0,2),row.before.slice(0,2));
      assert.equal(row.after[2],'halt');
      assert.deepEqual([row.after[3],row.after[5]],kind === 'full' ? [1200,80] : [942,72]);
      assert.equal(row.after[4],true);
      assert.equal(row.after[6],row.before[6]);
      assert.equal(row.after[7],0);
      assert.deepEqual(row.second,[null,true]);
    }
    assert.deepEqual(row.refused,row.after);
    assert.equal(row.pending,kind==='failed'?'shu':'wu');
    assert.deepEqual(row.reports,[['battle',row.pending,'wei',true]]);
    assert.equal(row.settled,true);
  }
});

module.exports = { run };
if (require.main === module) run().catch(error=>{console.error(error);process.exitCode=1;});
