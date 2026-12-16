'use strict';

const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r79-retreat-threshold', async page => {
  const rows = await page.evaluate(async () => {
    const { at, army, stage, roll } = battleFixture;
    const click = u => {
      const marker = [...document.querySelectorAll('#unitsLayer g[onclick]')].find(el =>
        el.getAttribute('onclick').startsWith("onUnitLeftClick('" + u.id + "',"));
      if (!marker) throw Error('Missing map unit ' + u.id);
      marker.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    };

    _playBattleCollisionAnim = _playNavalBattleAnim = _playDuelPreludeAnim = async () => {};
    const result = [];
    for (const [terrain, a, b, c, d] of [
      ['land', [5,9],[4,9],[6,10],[7,9]],
      ['coastal-wing', [75,57],[76,57],[74,57],[73,56]],
      ['coastal-lead', [76,59],[76,60],[75,58],[74,58]],
    ]) {
      const point = ([col,row]) => ({col,row});
      const h = {lead:point(a), wing:point(b), enemy:point(c), reserve:point(d)};
      const die = 0.50;
      for (const ownAttack of [true, false]) for (const wingFirst of [false, true]) {
        G.playerFac = G.selFac = 'wei';
        initGame('214');
        _fastForward = false;
        _currentBattleConfirm = _currentBattleReport = null;
        _pendingBattleConfirms.length = 0;
        _aiBattleProcessedThisTurn.clear();
        G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';

        const makeLead = () => army('wei', '张辽', 1200, { pos: h.lead, type: 'cavalry', _apRemaining: 0 });
        const makeWing = () => army('wei', '曹仁', 600, { pos: h.wing, type: 'light', _apRemaining: 0 });
        const own = wingFirst ? [makeWing(), makeLead()] : [makeLead(), makeWing()];
        const [lead, wing] = wingFirst ? own.slice().reverse() : own;
        const enemy = army('shu', '魏延', 3500, { pos: h.enemy, type:'archer', _apRemaining: 0 });
        const reserve = army('shu', '伊籍', 1800, { pos: h.reserve, type:'archer', _apRemaining: 0 });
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
          hint:document.getElementById('bcRetreatHint').textContent, choice: G._pendingRetreatResult.retreatResult,
          before: [lead, wing, enemy, reserve].map(read),
        };

        if(!row.choice){result.push(row);continue;}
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
  for (const row of rows) {
    assert.equal(row.choice, row.terrain === 'coastal-lead' ? null : 'partial');
    if (row.choice) {
      assert.ok(row.after.slice(0,2).every((s,i) => s[2] < row.before[i][2] && s[3]));
      assert.deepEqual([row.pending, row.reports], [false, 0]);
    }
  }
  for(let i=0;i<rows.length;i+=2){
    const a=rows[i], b=rows[i+1];
    assert.deepEqual([a.choice,a.hint,a.after?.slice(0,2).map(s=>s[2])],
      [b.choice,b.hint,b.after?.slice(0,2).map(s=>s[2])],JSON.stringify([a,b]));
  }
});
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
