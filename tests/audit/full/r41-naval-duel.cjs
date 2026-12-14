'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r41-naval-duel', async page => {
  const rows = await page.evaluate(async () => {
    const { tile, at, army, roll, stage } = battleFixture;
    const water = p => isWaterHex(...at(p)) && !HEX_CITY[hkey(...at(p))];
    const plain = p => getTerrainAt(...at(p)) === 'plain' && !HEX_CITY[hkey(...at(p))];
    const shore = tile('plain', p => hexNeighbors(...at(p)).some(water) && hexNeighbors(...at(p)).some(plain));
    const river = hexNeighbors(...at(shore)).find(water);
    const rows = [];
    // Skip timing of presentation only. Keep confirmation, duel, damage and report generation.
    _playDuelPreludeAnim = _playNavalBattleAnim = _playBattleCollisionAnim = async () => {};
    showNextBattleReport = () => {};
    let duels = 0;
    const strength = getStrengthLabel;
    let seen;
    getStrengthLabel = (a,d) => {seen=[a,d];return strength(a,d);};
    const duel = resolveDuel;
    resolveDuel = (...args) => { if (args[2]==='active') duels++; return duel(...args); };
    G.autoDuelMode = 'best';
    for (const playerAttacks of [true, false]) for (const wetAtk of [false, true]) for (const wetDef of [false, true]) {
      const src = wetAtk ? river : shore;
      const dst = wetAtk !== wetDef ? (wetDef ? river : shore) :
        hexNeighbors(...at(src)).find(wetDef ? water : plain);
      if (!dst) throw Error('missing contact hex');
      const own = army('wei','张辽',6000,{pos:playerAttacks ? src : dst});
      const other = army('shu','赵云',6000,{pos:playerAttacks ? dst : src});
      (playerAttacks ? other : own)._retreatedThisTurn=true; // Exercise forced contact, independent of AI withdrawal.
      stage(own,other);
      _aiBattleProcessedThisTurn.clear();
      updateFog('wei');
      roll(0.01);
      const before = duels;
      if (!aiInitiateBattle(playerAttacks ? own : other)) throw Error('contact');
      await new Promise(r => setTimeout(r, 10));
      const title = document.getElementById('bcLocation').textContent;
      const fire = !!document.getElementById('bcNavalFireCheck');
      const shown = seen;
      const asShip = u=>({...u, _isNavalBattle:true, squads:u.squads.map(s=>({...s,type:'light',_navalApt:true}))});
      const expected = [calcUnitATK(asShip(own),[asShip(other)],'water'),calcUnitDEF(asShip(other),'water')];
      const pre = _currentBattleConfirm._aiPreDuel?.challengerName ?? null;
      const list = !!document.getElementById('bcDuelGenList');
      await confirmBattle(true);
      const report = _battleReports[0];
      rows.push({shown,expected,playerAttacks,wetAtk,wetDef,title,fire,pre,list,duels:duels-before,
        naval:!!report?.isNaval, active:!!report?.activeDuel, count:_battleReports.length,
        clean:[own,other].every(u=>!u._isNavalBattle && u.squads.every(s=>!s._navalApt && s.type==='heavy'))});
    }
    return rows;
  });
  console.log(JSON.stringify(rows));
  for (const row of rows) {
    const {wetDef,playerAttacks} = row;
    assert.equal(row.count,1);
    assert.equal(row.naval,wetDef);
    assert.equal(row.title.includes('水战'),wetDef);
    assert.equal(row.fire,wetDef && playerAttacks);
    assert.equal(row.list,!wetDef);
    assert.equal(row.clean,true);
    if(wetDef) assert.deepEqual(row.shown,row.expected);
    assert.deepEqual([row.pre,row.duels,row.active],wetDef ? [null,0,false] : ['赵云',1,true]);
  }
});
module.exports = {run};
if (require.main === module) run().catch(e => { console.error(e); process.exitCode=1; });
