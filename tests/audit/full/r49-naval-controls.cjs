'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r49-naval-controls', async page => {
  const rows = await page.evaluate(async () => {
    const { army, field, stage, at, tile, roll } = battleFixture;
    const shore = tile('plain', p => hexNeighbors(...at(p)).some(q => isWaterHex(...at(q))));
    const water = hexNeighbors(...at(shore)).find(q => isWaterHex(...at(q)));
    const {q:col,r:row} = CITY_MAP.shangyong;
    const approach = hexNeighbors(col,row).find(p => !HEX_CITY[hkey(...at(p))] && !isWaterHex(...at(p)));
    const read = () => [G.factions.wei.res.gold,G.factions.wei.res.wood];
    const result = [];
    _fastForward = false;
    _playNavalBattleAnim = async () => {};
    showNextBattleReport = () => {};
    for (const kind of ['camp','siege','defend','ambush','field','naval']) {
      G.cities.shangyong.fac = 'shu';
      _currentBattleConfirm = null;
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      Object.assign(G.factions.wei.res,{gold:10000,wood:10000});
      const player = army('wei','张辽',8000,{pos:shore});
      const foe = army('shu','魏延',7600,{pos:water});
      stage(player,foe);
      roll(0.99);
      if (!aiInitiateBattle(player,foe)) throw Error('missing naval contact');
      const first = document.getElementById('bcNavalFireCheck');
      if (!first || first.disabled || first.checked) throw Error('naval option not fresh');
      first.click();
      await confirmBattle(true);
      const cost = getFireCost('wei');
      if (!_battleReports[0]?.isNaval || read()[0] !== 10000-cost.gold || read()[1] !== 10000-cost.wood)
        throw Error('first engagement did not pay for a naval attack');
      const before = read();
      const attacking = kind !== 'defend';
      const city = kind === 'siege' || !attacking;
      if (!attacking) G.cities.shangyong.fac = 'wei';
      const lead = army(attacking?'wei':'shu',attacking?'曹仁':'赵云',6000,
        {pos:city?approach:kind==='naval'?shore:field,status:kind==='ambush'?'ambush':city?'siege':'halt',
          siegeTarget:city?'shangyong':null});
      const guard = army(attacking?'shu':'wei',attacking?'关羽':'徐晃',5300,
        {pos:city?{col,row}:kind==='naval'?water:hexNeighbors(...at(field))[0],
          status:kind==='camp'?'camp':city?'garrison':'halt'});
      stage(lead,guard);
      _aiBattleProcessedThisTurn.clear();
      if (kind==='siege') launchSiegeAttack(lead.id);
      else if (kind==='ambush') {
        _pendingBattleConfirms.push({playerSide:[lead],enemySide:[guard],nodeLabel:'伏击',ambushBattle:true,ambushTerrain:'forest'});
        _showNextBattleConfirm();
      } else if (!aiInitiateBattle(lead,guard)) throw Error('second contact '+kind);
      const next = document.getElementById('bcNavalFireCheck');
      const modal = document.getElementById('battleConfirmModal');
      result.push({kind, open: !!_currentBattleConfirm && !!modal.getClientRects().length,
        title:document.getElementById('bcLocation').textContent, naval:!!next, selected:!!next?.checked,
        duplicate:document.querySelectorAll('#bcNavalFireArea').length, before, after:read()});
      document.getElementById('bcFireArea')?.remove();
    }
    return result;
  });
  console.log(JSON.stringify(rows));
  for(const row of rows) {
    const naval = row.kind === 'naval';
    assert.deepEqual([row.open,row.naval,row.selected,row.duplicate],[true,naval,false,+naval],row.kind);
    assert.deepEqual(row.before,row.after);
  }
});
module.exports={run};
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1;});
