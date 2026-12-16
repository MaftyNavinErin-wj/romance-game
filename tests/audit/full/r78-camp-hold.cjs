'use strict';
const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const run = battleCase('r78-camp-hold', async page => {
  const rows = await page.evaluate(async () => {
    const {field, army, stage, roll, at} = battleFixture;
    const site = hexNeighbors(...at(field))[0];
    const rows = [];
    for (const side of ['attack','defend']) for (const test of ['failed','assault','raid','wiped','break','raidWin']) {
      const defending = side === 'defend';
      G.playerFac=G.selFac='wei';
      initGame('214');
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
      const assault = ['assault','break','wiped'].includes(test);
      const a = army(defending?'shu':'wei', defending?(assault?'张飞':'诸葛亮'):'贾诩',
        test==='wiped'?50:['break','raidWin'].includes(test)?6300:2400,{_apRemaining:8});
      const d = army(defending?'wei':'shu',defending?'许褚':'魏延',['break','raidWin'].includes(test)?3200:5900,
        {pos:site,_apRemaining:8});
      stage(a,d);
      _fastForward=false;
      _aiBattleProcessedThisTurn.clear();
      G.factions[d.fac].res.gold=2000;
      G.factions[d.fac].res.wood=1500;
      setCamp(d.id);
      if(d.status!=='camp') throw Error('camp order');
      G.factions[a.fac].res.wood=0;
      const name = u=>u.squads[0].genName;
      const rewards = u=>[u.exp||0,u.level||1,G.genMerit[name(u)]||0,G.genStatExp[name(u)]?.int||0];
      const pos = u=>[u.hq,u.hr];
      const start = [pos(a),pos(d)];
      roll(.99);
      if(defending){
        _fastForward=true;
        roll(test==='failed'?.99:.01,.71);
        if(!aiInitiateBattle(a,d))throw Error('AI contact');
        _fastForward=false;
      } else {
        _playCampBattleAnim=async()=>{};
        updateFog('wei');
        renderAll();
        const click=u=>document.querySelector('#unitsLayer g[onclick^="onUnitLeftClick(\''+u.id+'\',"]')
          .dispatchEvent(new MouseEvent('click',{bubbles:true}));
        click(a); click(d);
        await new Promise(r=>setTimeout(r,170));
        if(!_currentBattleConfirm?.campBattle)throw Error('camp contact '+test);
        roll(test==='failed'?.99:.01,.71);
        document.getElementById(assault?'bcBtnFight':'bcBtnRetreat').click();
        await new Promise(r=>setTimeout(r,370));
      }
      if(!_currentBattleReport)showNextBattleReport();
      const r = _currentBattleReport;
      if(!r || r.type!=='camp')throw Error('camp report '+test);
      const before=[rewards(a),rewards(d)];
      const story = [a,d].map(u=>G.genChronicle[name(u)].at(-1).text);
      closeBattleModal();
      const after=[rewards(a),rewards(d)];
      closeBattleModal();
      rows.push({side,test,start,mode:r.mode,hit:r.raidSuccess,won:r.atkWins,story,
        end:[pos(a),pos(d)],status:d.status,troops:[a,d].map(getUnitTroops),
        before,after,repeat:[rewards(a),rewards(d)],counts:[_battleReports.length,!!_currentBattleReport]});
    }
    return rows;
  });
  console.log(JSON.stringify(rows));
  for(const row of rows){
    const info=JSON.stringify(row);
    assert.deepEqual([row.mode,row.hit,row.won],
      [['failed','raid','raidWin'].includes(row.test)?'raid':'assault',
       row.test==='failed'?false:row.test.startsWith('raid')?true:undefined,['break','raidWin'].includes(row.test)],info);
    if(row.hit){
      assert.match(row.story[0],row.won?/破营歼敌/:/劫营得手.*落败/,info);
      assert.match(row.story[1],row.won?/营寨被破/:/击退.*保全营垒/,info);
    }
    if(!row.won)assert.deepEqual([row.end[1],row.status],[row.start[1],'camp'],info);
    else assert.notEqual(row.status,'camp',info);
    assert.deepEqual(row.repeat,row.after,info);
    assert.deepEqual(row.counts,[0,false],info);
    for(const i of [0,1]){
      const winner = (i===0)===row.won;
      const [exp,level,merit,int]=row.before[i], end=row.after[i];
      if(!row.troops[i])assert.deepEqual(end,row.before[i],info);
      else {
        // 214 蜀的属性经验有 20% 加成，双方胜方经验含官职加成。
        const shu=(row.side==='defend')===(i===0);
        assert.deepEqual([end[2]-merit,end[3]-int], [winner?8:3,(winner?4:1)*(shu?1.2:1)],info);
        assert.equal(end[0]-exp+15*(end[1]-level),winner?14:2,info);
      }
    }
  }
});
module.exports={run};
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1;});
