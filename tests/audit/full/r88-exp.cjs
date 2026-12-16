'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r88-exp', async page => {
  const result = await page.evaluate(async () => {
    const { stage, roll } = battleFixture;
    _playBattleCollisionAnim = _playNavalBattleAnim = _playDuelPreludeAnim = async () => {};
    const allied = 'dongzhuo';
    const hostile = 'caocao';
    const positions = () => {
      const field = Object.keys(HEX_TERRAIN).map(hparse).find(p => getTerrainAt(p.col, p.row) === 'plain' &&
        !HEX_CITY[hkey(p.col,p.row)] &&
        hexNeighbors(p.col,p.row).every(q => getTerrainAt(q.col,q.row) === 'plain' && !HEX_CITY[hkey(q.col,q.row)]));
      if (!field) throw Error('Missing 190 field site');
      const ring = hexNeighbors(field.col, field.row);
      return [field, ring[0], ring[1], ring[2], {col:CITY_MAP.luoyang.q,row:CITY_MAP.luoyang.r},
        {col:CITY_MAP.chenliu.q,row:CITY_MAP.chenliu.r}];
    };
    const unit = (fac, pos, entries) => Object.assign(
      createUnit({
        fac, spawnCityId: fac === allied ? 'luoyang' : 'chenliu',
        squads: entries.map(([genName, troops]) => ({genName, troops, maxTroops: troops, type:'heavy', morale:80})),
      }),
      {hq:pos.col, hr:pos.row, status:'halt', level:RETAINER_LEVEL, exp:0, _apRemaining:0});
    const measure = ids => Object.fromEntries(Object.entries(ids).map(([label,id]) => {
      const u = G.units.find(x => x.id === id);
      return [label, u ? {
        id, exp:u.exp, level:u.level, pos:[u.hq,u.hr],
        officers: Object.fromEntries(u.squads.map(({genName, troops, type}) => [genName, {
          troops, ret:getRetainers(genName), retType:getRetainerType(genName),
          merit:G.genMerit[genName] ?? 0, com:G.genStatExp[genName]?.com ?? 0,
          int:G.genStatExp[genName]?.int ?? 0, apt:G.genAptExp[genName]?.[type] ?? 0,
          aptGrade:GEN_MAP[genName]?.apt?.[type],
        }])),
      } : null];
    }));
    const waitUntil = async (fn, label) => {
      for(let i=0;i<80;i++){
        if(fn()) return;
        await new Promise(resolve=>setTimeout(resolve,15));
      }
      throw Error('Missing ' + label);
    };
    const clickArmy = uid => {
      const marker = [...document.querySelectorAll('#unitsLayer g[onclick]')].find(el =>
        el.getAttribute('onclick').startsWith("onUnitLeftClick('" + uid + "',"));
      if(!marker) throw Error('Missing army flag ' + uid);
      marker.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    };

    const play = async ({label,wantWin,retainers = {}, save = false, post = false}) => {
      G.playerFac = G.selFac = allied;
      initGame('190');
      document.getElementById('battleModal').style.display='none';
      document.getElementById('battleConfirmModal').style.display='none';
      _currentBattleConfirm = _currentBattleReport = null;
      _pendingBattleConfirms.length = 0;
      _aiBattleProcessedThisTurn.clear();
      _fastForward = false;
      if (!post) for (const [name,job] of Object.entries(G.genPost)) if (job === '大将军') delete G.genPost[name];
      refreshPostBuffs(allied);
      refreshPostBuffs(hostile);
      G.diplo[allied+'-'+hostile].status=G.diplo[hostile+'-'+allied].status='enemy';
      const [a,b,c,d,home,opposingHome] = positions();
      const fixtures = {
        xianzhen:unit(allied,a,[['华雄',wantWin?3000:1500],['高顺',wantWin?3001:1500]]),
        alliedWing:unit(allied,c,[['李傕',wantWin?3200:1750]]),
        enemyLead:unit(hostile,b,[['夏侯惇',wantWin?3500:5500]]),
        enemyWing:unit(hostile,d,[['曹仁',wantWin?2000:2700]]),
        alliedIdle:unit(allied,home,[['张辽',2600]]),
        enemyIdle:unit(hostile,opposingHome,[['夏侯渊',2300]]),
      };
      const ids = Object.fromEntries(Object.entries(fixtures).map(([k,u])=>[k,u.id]));
      stage(...Object.values(fixtures));
      for (const [name,count] of Object.entries(retainers)) setRetainers(name,count,'heavy');
      updateFog(allied);
      renderAll();
      const pre = measure(ids);
      roll(.99);
      clickArmy(ids.xianzhen);
      clickArmy(ids.enemyLead);
      await waitUntil(()=>_currentBattleConfirm,'battle confirmation');
      document.getElementById('bcBtnFight').click();
      await waitUntil(()=>_currentBattleReport && document.getElementById('battleModal').style.display==='flex','battle report');
      const report = {
        type:_currentBattleReport.type, wins:_currentBattleReport.atkWins, annihilated:!!_currentBattleReport.annihilated,
        participants:[_currentBattleReport._atkUnitIds,_currentBattleReport._defUnitIds],
        names:[_currentBattleReport.atkNames,_currentBattleReport.defNames],
        losses:[_currentBattleReport.atkLost,_currentBattleReport.defLost],
      };
      const before = measure(ids);
      const blockedSave = save ? await saveToSlot(3) : null;
      const button = document.querySelector('#battleModal button[onclick="closeBattleModal()"]');
      button.click();
      const after = measure(ids);
      button.click();
      const afterRepeat = measure(ids);
      const reportCleared = !_currentBattleReport && !_battleReports.length &&
        document.getElementById('battleModal').style.display==='none';
      let persistence = null;
      if (save) {
        const saved = await saveToSlot(3);
        const loaded = await loadFromSlot(3);
        const afterLoad = measure(ids);
        closeBattleModal();
        persistence = {saved, loaded, afterLoad, afterLoadClose:measure(ids), empty:!_currentBattleReport && !_battleReports.length};
      }
      return {label, wantWin, ids, report, pre, before, after, afterRepeat, reportCleared,
        blockedSave, persistence, expGain:G.factions[allied]._postBuffs?.expGain ?? 0};
    };

    const officers = (row,key,name) => row[key].xianzhen.officers[name];
    const calibration = await play({label:'calibration',wantWin:true,retainers:{华雄:0,高顺:0,李傕:0}});
    const oldGao = officers(calibration,'pre','高顺').troops;
    const survivingGao = officers(calibration,'before','高顺').troops;
    const high = Math.floor(survivingGao / 2);
    const exact = Array.from({length:oldGao+1},(_,i)=>i).find(count =>
      count-Math.floor((oldGao-survivingGao)*count/oldGao*RETAINER_PROTECT) === high);
    const winner = await play({label:'win-retainer-boundaries',wantWin:true,save:true,
      retainers:{华雄:1500,高顺:exact,李傕:120}});
    const loser = await play({label:'lose',wantWin:false,save:true});
    const officer = await play({label:'win-with-grand-general',wantWin:true,post:true});
    return {high, exact, records:[calibration,winner,loser,officer]};
  });
  console.log(JSON.stringify(result));
  assert.equal(result.records.length,4);
  for(const r of result.records){
    const context = r.label;
    assert.equal(r.report.type,'battle',context);
    assert.equal(r.report.wins,r.wantWin,context);
    assert.equal(r.report.annihilated,false,context);
    assert.deepEqual(r.report.participants.map(side=>side.slice().sort()),
      [[r.ids.xianzhen,r.ids.alliedWing].sort(),[r.ids.enemyLead,r.ids.enemyWing].sort()],context);
    assert.deepEqual(r.afterRepeat,r.after,context);
    assert.equal(r.reportCleared,true,context);
    if(r.persistence){
      assert.equal(r.blockedSave,false,context);
      assert.deepEqual([r.persistence.saved,r.persistence.loaded,r.persistence.empty],[true,true,true],context);
      assert.deepEqual(r.persistence.afterLoad,r.after,context);
      assert.deepEqual(r.persistence.afterLoadClose,r.after,context);
    }
    for(const [label,row] of Object.entries(r.after)){
      const base = r.before[label];
      assert.ok(row && base,context);
      if(label.endsWith('Idle')){
        assert.deepEqual(row,r.pre[label],context);
        continue;
      }
      const isAlly = label === 'xianzhen' || label === 'alliedWing';
      const won = isAlly === r.wantWin;
      const postMult = won && isAlly ? 1 + r.expGain : 1;
      const exp = Math.floor((won?10:4)*postMult*(label==='xianzhen'?1.5:1));
      assert.deepEqual([base.level,base.exp,row.level,row.exp],[10,0,10,exp],context);
      for(const [name,s] of Object.entries(row.officers)){
        const b = base.officers[name];
        assert.equal(s.troops,b.troops,context);
        assert.equal(s.merit-b.merit,won?8:3,context);
        assert.equal(s.com-b.com,won?2:.5,context);
        assert.equal(s.int,b.int,context);
        assert.equal(s.apt-b.apt,b.aptGrade==='S'?0:won?3:1,context);
        if(!won) assert.equal(s.ret,b.ret,context);
      }
    }
  }
  const [calibration,winner,loser,officer] = result.records;
  assert.deepEqual([calibration.after.xianzhen.exp,calibration.after.alliedWing.exp,
    loser.after.xianzhen.exp,loser.after.alliedWing.exp],[15,10,6,4]);
  assert.equal(officer.expGain > 0,true);
  const gao = winner.before.xianzhen.officers['高顺'];
  const hua = winner.before.xianzhen.officers['华雄'];
  assert.equal(gao.ret*2,gao.troops);
  assert.ok(hua.ret>Math.floor(hua.troops/2));
  assert.deepEqual([winner.after.xianzhen.officers['高顺'].ret,winner.after.xianzhen.officers['华雄'].ret],
    [gao.ret,hua.ret]);
  const initial = winner.before.alliedWing.officers['李傕'];
  const promoted = winner.after.alliedWing.officers['李傕'];
  assert.equal(promoted.ret-initial.ret,Math.floor((initial.troops-initial.ret)*.02));
});
module.exports = {run};
