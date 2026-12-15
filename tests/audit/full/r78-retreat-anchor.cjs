'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r78-retreat-anchor', async page => {
  const rows = await page.evaluate(async () => {
    const { at, army, stage, roll } = battleFixture;
    const key = p => hkey(...at(p));
    const distance = (a, b) => hexDist(...at(a), ...at(b));
    const is = (p, type) => !HEX_CITY[key(p)] && getTerrainAt(...at(p)) === type;
    const neighbors = p => hexNeighbors(...at(p));
    const map = Object.keys(HEX_TERRAIN).map(hparse);
    const click = u => {
      const marker = [...document.querySelectorAll('#unitsLayer g[onclick]')].find(el =>
        el.getAttribute('onclick').startsWith("onUnitLeftClick('" + u.id + "',"));
      if (!marker) throw Error('Missing map unit ' + u.id);
      marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    };

    function findFormation(leadType, wingType) {
      const dry = leadType === wingType;
      for (const lead of map.filter(p => is(p, leadType))) {
        for (const enemy of neighbors(lead).filter(p => is(p, 'plain'))) {
          for (const wing of neighbors(lead).filter(p => is(p, wingType) && distance(p, enemy) > 1)) {
            const reserve = neighbors(enemy).find(p => is(p, 'plain') &&
              distance(p, lead) > 1 && distance(p, wing) > 1);
            if (!reserve) continue;
            const line = { lead, wing, enemy, reserve };
            const usable = Object.values(line).every(p => dry
              ? neighbors(p).every(q => is(q, 'plain'))
              : neighbors(p).some(q => is(q, getTerrainAt(...at(p))) &&
                Object.values(line).every(v => distance(v, q) > 0)));
            if (usable) return line;
          }
        }
      }
      throw Error('Missing natural terrain formation');
    }

    _playBattleCollisionAnim = _playNavalBattleAnim = _playDuelPreludeAnim = async () => {};
    const result = [];
    for (const { terrain, leadType, wingType, die } of [
      { terrain: 'land', leadType: 'plain', wingType: 'plain', die: 0.50 },
      { terrain: 'coastal-wing', leadType: 'plain', wingType: 'water', die: 0.50 },
      { terrain: 'coastal-lead', leadType: 'water', wingType: 'plain', die: 0.25 },
    ]) {
      const h = findFormation(leadType, wingType);
      for (const ownAttack of [true, false]) for (const wingFirst of [false, true]) {
        G.playerFac = G.selFac = 'wei';
        initGame('214');
        _fastForward = false;
        _currentBattleConfirm = _currentBattleReport = null;
        _pendingBattleConfirms.length = 0;
        _aiBattleProcessedThisTurn.clear();
        G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';

        const makeLead = () => army('wei', '张辽', 1200, { pos: h.lead, type: 'cavalry', _apRemaining: 0 });
        const makeWing = () => army('wei', '曹仁', 600, { pos: h.wing, _apRemaining: 0 });
        const own = wingFirst ? [makeWing(), makeLead()] : [makeLead(), makeWing()];
        const [lead, wing] = wingFirst ? own.slice().reverse() : own;
        const enemy = army('shu', '魏延', 7000, { pos: h.enemy, _apRemaining: 0 });
        const reserve = army('shu', '伊籍', 5300, { pos: h.reserve, _apRemaining: 0 });
        stage(...own, enemy, reserve);
        updateFog('wei');
        renderAll();

        roll(die);
        if (ownAttack) {
          click(lead);
          if (G.selUnitId !== lead.id) throw Error('Lead map unit did not select');
          click(enemy);
          await new Promise(resolve => setTimeout(resolve, 160));
        } else if (!aiInitiateBattle(enemy, lead)) throw Error('AI contact refused');

        const conf = _currentBattleConfirm;
        if (!conf) throw Error('Missing confirmation ' + JSON.stringify({ terrain, ownAttack, wingFirst }));
        const read = u => [u.hq, u.hr, getUnitTroops(u), !!u._retreatedThisTurn];
        const row = { terrain, ownAttack, wingFirst, die,
          own: conf.playerSide.map(u => u.squads[0].genName),
          foe: conf.enemySide.map(u => u.squads[0].genName),
          choice: G._pendingRetreatResult.retreatResult,
          before: [lead, wing, enemy, reserve].map(read),
        };

        roll(0.99);
        document.getElementById('bcBtnRetreat').click();
        await new Promise(resolve => setTimeout(resolve, 0));
        row.after = [lead, wing, enemy, reserve].map(read);
        row.pending = !!_currentBattleConfirm || _pendingBattleConfirms.length > 0;
        row.reports = _battleReports.length + Number(!!_currentBattleReport);
        result.push(row);
      }
    }
    return result;
  });

  assert.equal(rows.length, 12);
  for (const row of rows) console.log(JSON.stringify(row));
  for (const row of rows) {
    const info = JSON.stringify(row);
    assert.deepEqual(row.own, row.wingFirst ? ['曹仁', '张辽'] : ['张辽', '曹仁'], info);
    assert.deepEqual(row.foe, ['魏延', '伊籍'], info);
    const partial = row.terrain === 'coastal-lead';
    assert.equal(row.choice, partial ? 'partial' : 'full', info);
    assert.deepEqual(row.after.map(s => s[3]), [true, true, false, false], info);
    assert.deepEqual(row.after.slice(2).map(s => s[2]), [7000, 5300], info);
    assert.deepEqual([row.pending, row.reports], [false, 0], info);
    const losses = row.before.slice(0, 2).map((s, i) => s[2] - row.after[i][2]);
    assert.deepEqual(losses, partial ? [172,150] : [0,0], info);
  }
});

module.exports = { run };
if(require.main===module) run().catch(e=>{console.error(e);process.exitCode=1;});
