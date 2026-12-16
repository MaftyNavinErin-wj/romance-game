'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

// A point order must never silently attack the camp instead of the selected unit.
// Follow the existing named-event rule tested in r32-siege-engagement.
const run = battleCase('r49-camp-target', async page => {
  const results = await page.evaluate(() => {
    const { field, army, stage, roll } = battleFixture;
    const neighbors = hexNeighbors(field.col,field.row);
    const front = neighbors[0];
    const flankAt = d => neighbors.find(p => hexDist(front.col,front.row,p.col,p.row) === d);
    const rows = [];
    roll(0.99);
    for (const origin of ['event','flag','arrival']) for(const reversed of [true,false]){
      for (const kind of ['camp','ordinary','mixed','flank','automatic']){
        if(origin === 'event' && kind === 'automatic') continue;
        _pendingBattleConfirms.length = 0;
        _fastForward = origin === 'event';
        _aiBattleProcessedThisTurn.clear();
        const lead = army('wei','张辽',4000,{_apRemaining:3});
        const fieldGuard = army('shu','魏延',3000,{pos:front});
        const fort = army('shu','关羽',5000,{pos:flankAt(kind==='mixed'?1:2),status:'camp'});
        const guards = kind === 'ordinary' ? [fieldGuard] : reversed ? [fort,fieldGuard] : [fieldGuard,fort];
        stage(lead,...guards);
        const selected = kind === 'camp' ? fort : fieldGuard;
        if(origin === 'event') aiInitiateBattle(lead, selected);
        else if(origin === 'flag' && kind !== 'automatic'){
          G.selUnitId = lead.id;
          onUnitLeftClick(selected.id);
        } else if(origin === 'flag') issueUnitMove(lead, selected.hq, selected.hr, null,true);
        else _checkInstantBattleTrigger(lead, kind === 'automatic' ? null : selected.id);
        const queued = _pendingBattleConfirms.shift();
        rows.push({origin,reversed,kind,enemy:queued?.enemySide.map(u=>u.squads[0].genName) || [],
          camp:!!queued?.campBattle, reports:_battleReports.length, ap:lead._apRemaining});
      }
    }
    _fastForward = false;
    return rows;
  });
  console.log(JSON.stringify(results));
  for (const row of results) {
    const fort = ['camp','automatic'].includes(row.kind);
    const expected = fort ? ['关羽'] : row.kind === 'mixed' ? [] : ['魏延'];
    assert.deepEqual([row.enemy,row.camp,row.reports,row.ap],[expected,fort,0,3],JSON.stringify(row));
  }
});
module.exports={run};
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1;});
