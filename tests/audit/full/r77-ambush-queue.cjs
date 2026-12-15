'use strict';
const assert=require('node:assert/strict');
const {battleCase}=require('../r20-battle-fixture.cjs');

async function run(launch){
  const errors=[];
  for(const mode of ['abort','attack','fast','separate']){
    try {
    await battleCase('r77-ambush-'+mode,async page=>{
      const start=await page.evaluate(mode=>{
        const {at,army,stage,roll,tile}=battleFixture;
        const plain=p=>getTerrainAt(...at(p))==='plain'&&!HEX_CITY[hkey(...at(p))];
        const find=other=>tile('forest',p=>hexNeighbors(...at(p)).filter(plain).length>=3 &&
          (!other||hexDist(...at(other),...at(p))>7));
        const pos=find(), second=find(pos);
        const ring=hexNeighbors(...at(pos)).filter(plain);
        const lead=army('wei','张辽',5000,{pos});
        const reserve=army('wei','曹仁',5000,{pos:second});
        const first=army('shu','马谡',3400,{pos:ring[0]});
        const next=army('wu','黄盖',3500,{pos:mode==='separate'?hexNeighbors(...at(second)).find(plain):ring[1]});
        for(const fac of ['shu','wu'])G.diplo['wei-'+fac].status=G.diplo[fac+'-wei'].status='enemy';
        first._aiRole=next._aiRole='defend';
        stage(lead,first,next,...(mode==='separate'?[reserve]:[]));
        roll(.99);
        _fastForward=false;
        runAI=async()=>{};
        rollEventsV2=()=>{};
        _playAmbushBattleAnim=async()=>{};
        const order=u=>{
          G.selUnitId=u.id;
          switchTab('mil');
          renderAll();
          document.querySelector('[onclick="setAmbush(\''+u.id+'\')"]').click();
          if(u.status!=='ambush')throw Error('ambush order rejected');
        };
        order(lead);
        if(mode==='separate')order(reserve);
        window.qState=()=>({turn:G.turn,active:_currentBattleConfirm?.playerSide[0]?.id||null,
          enemy:_currentBattleConfirm?.enemySide[0]?.fac||null,queue:_pendingBattleConfirms.length,
          status:lead.status,pos:[lead.hq,lead.hr],distance:hexDist(lead.hq,lead.hr,next.hq,next.hr),
          reports:_battleReports.length+Number(!!_currentBattleReport),troops:getUnitTroops(next),
          ambushes:G.logs.filter(l=>l.msg.includes('伏击战')||l.msg.includes('设伏，')).map(l=>l.msg)});
        return {leader:lead.id,reserve:reserve.id,pos:at(pos)};
      },mode);
      if(mode==='fast'){
        const state=await page.evaluate(async()=>{await fastForwardTurns(1);return qState();});
        console.log({mode,start,state});
        assert.equal(state.turn,2);
        assert.equal(state.troops,3500);
        assert.equal(state.queue,0);
        return;
      }
      await page.locator('#btnTurn').click();
      await page.waitForFunction(()=>!!_currentBattleConfirm?.ambushBattle,null,{timeout:15000});
      const before=await page.evaluate(()=>qState());
      assert.deepEqual([before.turn,before.active,before.enemy,before.queue],[2,start.leader,'shu',1]);
      await page.locator(mode==='attack'?'#bcBtnFight':'#bcBtnRetreat').click();
      await page.waitForFunction(()=>!_pendingBattleConfirms.length);
      const state=await page.evaluate(()=>qState());
      console.log({mode,start,before,state});
      assert.equal(state.status,'halt');
      assert.equal(state.troops,3500);
      if(mode!=='separate'&&state.active){
        await page.locator('#bcBtnFight').click();
        console.log('unexpected second resolution',await page.evaluate(()=>qState()));
      }
      assert.equal(state.active,mode==='separate'?start.reserve:null);
      assert.equal(state.reports,mode==='attack'?1:0);
      if(mode==='separate'){
        assert.equal(state.enemy,'wu');
        await page.locator('#bcBtnRetreat').click();
      }
      if(mode==='attack'){
        await page.waitForFunction(()=>!!_currentBattleReport);
        await page.evaluate(()=>closeBattleModal());
      }
      const done=await page.evaluate(async()=>{await fastForwardTurns(1);return qState();});
      assert.deepEqual([done.turn,done.active,done.queue,done.reports],[3,null,0,0]);
    })(launch);
    } catch(e){console.error(mode,e);errors.push(mode);}
  }
  assert.deepEqual(errors,[]);
}
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
