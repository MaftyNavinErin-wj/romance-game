'use strict';
const assert = require('node:assert/strict');
const {launchGame}=require('../../visual_common');

async function fight(page, cfg) {
  return page.evaluate(async cfg => {
    G.playerFac = G.selFac = 'wei';
    initGame('214');
    document.getElementById('titleScreen')?.remove();
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    const city = Object.assign(G.cities.shangyong, {fac:'shu', garrison:cfg.garrison ?? 50, morale:80, siegeDecay:0});
    const {q,r} = CITY_MAP[city.id];
    const fronts = hexNeighbors(q,r).filter(({col,row}) =>
      !HEX_CITY[hkey(col,row)] && !isWaterHex(col,row) && getHexMoveCost(col,row,'heavy') < 999);
    const army = (fac, spawnCityId, specs) => {
      const u = createUnit({fac,spawnCityId,squads:specs.map(([genName,troops]) =>
        ({genName,troops,maxTroops:Math.max(troops, 1000),morale:80,type:'heavy'}))});
      for(const s of u.squads) s._classChoice='warrior';
      return u;
    };
    const attackers = ['张辽','曹仁'].map((name,i) => Object.assign(army('wei','xuchang',[[name,cfg.attack[i]]]),
      {status:'siege',siegeTarget:city.id,hq:fronts[i].col,hr:fronts[i].row,_siegeTurnCount:2}));
    const defenders = ['马谡','王平'].map((name,i) => army('shu',city.id,[[name,cfg.defend[i]]]));
    G.units=[...attackers,...defenders];
    let lead = attackers[cfg.lead ?? 0];
    G.selUnitId = lead.id;
    const observe = {retreats:[], battle:null};
    const origRandom=Math.random, origAnim=_playSiegeBattleAnim, origRetreat=doRetreat, origBattle=resolveBattle;
    let rngIndex=0;
    const state=u=>({id:u.id,troops:getUnitTroops(u),status:u.status,pos:[u.hq,u.hr],node:getUnitNodeId(u),faction:u.fac});
    try {
      Math.random = () => cfg.seq?.[rngIndex++] ?? cfg.draw;
      _playSiegeBattleAnim = async () => {};
      doRetreat=(units,chasers,...rest)=>{
        const record={from:units.map(state),chasers:chasers.map(state),type:rest[0]};
        origRetreat(units,chasers,...rest);
        observe.retreats.push({...record,to:units.map(state)});
      };
      resolveBattle=(a,d,...rest)=>{
        const report=origBattle(a,d,...rest);
        observe.battle={atk:a.map(state),def:d.map(state),report};
        return report;
      };
      switchTab('mil');
      const button=document.querySelector('[onclick="launchSiegeAttack(\''+lead.id+'\')"]');
      if(!button) throw Error('siege control missing');
      button.click();
      const confirm=document.getElementById('bcBtnFight');
      if(!confirm.textContent.includes('发动攻城')) throw Error('siege confirm missing');
      const preview={title:document.getElementById('bcTitle')?.textContent,
        roster:[_currentBattleConfirm?.playerSide.map(u=>u.id),_currentBattleConfirm?.enemySide.map(u=>u.id)]};
      document.getElementById(cfg.withdraw ? 'bcBtnRetreat' : 'bcBtnFight').click();
      const waitFor = async check => {
        const end=Date.now()+2500;
        while(!check()) {
          if(Date.now()>end) throw Error('timed out waiting for the visible settlement');
          await new Promise(r=>setTimeout(r,25));
        }
      };
      if(cfg.withdraw) await Promise.resolve();
      else await waitFor(() => _currentBattleReport && document.getElementById('battleModal').style.display==='flex');
      const report=_currentBattleReport ?? _battleReports.at(-1);
      const rendered=report ? document.getElementById('brBody').textContent : null;
      const summary = {story:G.genChronicle['马谡']?.map(e=>e.text),lead:lead.id,preview,observe,report,rendered,owner:city.fac,
        initialNames:Object.fromEntries([...attackers,...defenders].map(u=>[u.id,u.squads[0]?.genName])),
        remaining:G.units.map(state),queue:G._pendingPrisoners?.slice()};
      if(cfg.dispose) {
        document.querySelector('#battleModal button[onclick="closeBattleModal()"]').click();
        document.querySelector('#genericModal button[onclick="_onSiegeAftermath(\'shangyong\',\'wei\',\'loot\')"]').click();
        await waitFor(() => document.getElementById('prisonerModal')?.style.display==='flex');
        const button = document.querySelector('#prisonerModal button[onclick="playerDisposePrisoner(\'release\', this)"]');
        if(!button) throw Error('missing prisoner release');
        button.click();
        summary.afterRelease={remaining:G.units.map(state),queue:G._pendingPrisoners?.slice()};
      }
      return summary;
    } finally {
      Math.random=origRandom;
      _playSiegeBattleAnim=origAnim;
      doRetreat=origRetreat;
      resolveBattle=origBattle;
      _currentBattleReport=null;
      _battleReports.length=0;
      _pendingBattleConfirms.length=0;
    }
  },cfg);
}

const captureRolls = [...Array(11).fill(null), .10, .98, .20, .20, .98, .98];
const noCaptureRolls = [...captureRolls];
noCaptureRolls[11] = .98;
const win = {attack:[6500,6500], defend:[600,650], draw:.98};
const hold = {attack:[3000,3000], defend:[1800,1800], draw:.98, lead:1};

async function run(launch = launchGame) {
  const {page,browser,consoleCollector}=await launch('r78-multisiege');
  try {
    const fixtures = [
      ['capture from second commander', {...win,seq:captureRolls,lead:1,dispose:true}],
      ['capture from first commander', {...win,seq:captureRolls,lead:0}],
      ['no capture', {...win,seq:noCaptureRolls,lead:1}],
      ['defender holds', hold],
      ['voluntary withdrawal', {...hold,withdraw:true}],
    ];
    const results = {};
    for (const [name,cfg] of fixtures) {
      results[name]=await fight(page,cfg);
      console.log(name,results[name].rendered);
    }
    const captured=results['capture from second commander'];
    const same=results['capture from first commander'];
    const control=results['no capture'];
    for(const result of [captured,same,control]) {
      const {report,observe,remaining,initialNames}=result;
      assert.equal(report.atkWins,true);
      assert.equal(report.annihilated,false);
      assert.deepEqual(report._atkUnitIds.map(id=>initialNames[id]),['张辽','曹仁']);
      assert.deepEqual(report._defUnitIds.map(id=>initialNames[id] ?? id), ['马谡','王平','_garrison_shangyong']);
      assert.deepEqual([report.defTroops,report.defLost],[1300,808]);
      assert.deepEqual(observe.battle.def.map(u=>u.troops),[227,246,19]);
      assert.deepEqual(remaining.filter(u=>u.faction==='shu').map(u=>[initialNames[u.id],u.troops,u.status,u.pos]),
        [['马谡',163,'halt',[34,38]]]);
      assert.match(result.rendered,/突围成功（-28%）.*王平突围失败，全军覆没/);
    }
    assert.notEqual(captured.lead,same.lead);
    for(const result of [captured,same]) {
      assert.deepEqual(result.queue,[{name:'马谡',capturerFid:'wei'}]);
      assert.match(result.rendered,/马谡 被俘，待处置/);
      assert.match(result.rendered,/马谡部残兵突围成功/);
      assert.doesNotMatch(result.rendered,/马谡突围成功/);
      assert.ok(result.story.some(s=>s.includes('被俘') && s.includes('残兵突围')));
    }
    assert.deepEqual(captured.afterRelease,{remaining:captured.remaining,queue:[]});
    assert.deepEqual(control.queue,[]);
    assert.match(control.rendered,/马谡突围成功/);
    assert.doesNotMatch(control.rendered,/马谡 被俘，待处置/);

    const defeated=results['defender holds'];
    assert.equal(defeated.owner,'shu');
    assert.equal(defeated.report.atkLost,954);
    assert.deepEqual(defeated.observe.retreats[0].from.map(u=>u.troops),[2523,2523]);
    assert.deepEqual(defeated.observe.retreats[0].to.map(u=>u.troops),[2260,2260]);
    assert.equal(defeated.queue.length,0);

    const withdrawn=results['voluntary withdrawal'];
    assert.equal(withdrawn.owner,'shu');
    assert.equal(withdrawn.report,undefined);
    assert.deepEqual(withdrawn.remaining.filter(u=>u.faction==='wei').map(u=>[u.troops,u.status,u.pos]),
      [[3000,'halt',[33,33]],[3000,'halt',[35,33]]]);
    consoleCollector.assertClean();
  } finally {await browser.close();}
}

module.exports={run};
if(require.main===module) run().catch(error=>{console.error(error);process.exitCode=1;});
