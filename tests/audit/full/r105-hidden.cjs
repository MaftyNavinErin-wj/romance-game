'use strict';
const {auditEvent} = require('../event-branches.cjs');
function run(launch) {
  return auditEvent('r105-hidden',launch,async () => {
    const {init,assert,click,def,isolate} = eventAudit;
    const id = 'enemy_starving';
    const setup = () => {
      init();
      isolate(id);
      const terrain = _buildTerritoryMap();
      const forest = Object.keys(terrain).find(k => terrain[k].fac==='shu' && !HEX_CITY[k] && HEX_TERRAIN[k]==='forest');
      const target = hparse(forest);
      const pos = Object.keys(terrain).map(hparse).find(p=>terrain[hkey(p.col,p.row)].fac==='shu' &&
        !HEX_CITY[hkey(p.col,p.row)] && !isWaterHex(p.col,p.row) && getHexMoveCost(p.col,p.row,'heavy')<999 &&
        hexDist(target.col,target.row,p.col,p.row)===3);
      const army = (fac,name,p) => Object.assign(createUnit({fac,spawnCityId:fac==='wei'?'xuchang':'chengdu',
        squads:[{genName:name,troops:3000,maxTroops:3000,morale:80,type:'heavy'}]}),
        {hq:p.col,hr:p.row,status:'halt',mobilizingTurns:0});
      const advisor=army('wei','张辽',pos), enemy=army('shu','马谡',target);
      enemy._noSupplyTurns=2;
      G.units=[advisor,enemy];
      G.diplo['wei-shu'].status=G.diplo['shu-wei'].status='enemy';
      G.fog.wei[forest]=FOG_VISIBLE;
      const hide=()=>{
        assert(_execSetAmbush('shu',{leader:'马谡'}),true,'legal ambush order');
        assert(isEnemyAmbushHidden(enemy),true,'enemy hidden at visible hex');
      };
      return {advisor,enemy,hide};
    };
    for(const phase of ['valid','decline','before','active','queue','reload','auto','hidden-first','auto-valid','attack']){
      const {advisor,enemy,hide}=setup();
      if(phase==='attack'){
        const p=hexNeighbors(enemy.hq,enemy.hr).find(p=>!HEX_CITY[hkey(p.col,p.row)] &&
          !isWaterHex(p.col,p.row) && getHexMoveCost(p.col,p.row,'heavy')<999 &&
          _buildTerritoryMap()[hkey(p.col,p.row)]?.fac==='shu');
        advisor.hq=p.col;
        advisor.hr=p.row;
      }
      if(phase==='before'||phase==='hidden-first') hide();
      if(phase==='hidden-first'){
        const pos=hexNeighbors(enemy.hq,enemy.hr).find(p=>!HEX_CITY[hkey(p.col,p.row)]&&!isWaterHex(p.col,p.row)&&getHexMoveCost(p.col,p.row,'heavy')<999);
        const other=createUnit({fac:'shu',spawnCityId:'chengdu',squads:[{genName:'魏延',type:'heavy',troops:2400,maxTroops:2400,morale:90}]});
        Object.assign(other,{hq:pos.col,hr:pos.row,status:'halt',_noSupplyTurns:1});
        G.units.push(other);
        G.fog.wei[hkey(pos.col,pos.row)]=FOG_VISIBLE;
      }
      rollEventsV2();
      if(phase==='before'){
        assert(G._pendingEvent?.def.id??null,null,'hidden target must not roll');
        continue;
      }
      const evt=G._pendingEvent;
      assert(evt?.def.id,id,'real starvation roll');
      if(phase==='hidden-first'){
        assert(evt.ctx.enemyGen,'魏延','skip hidden army, use visible enemy');
        click(2);
        continue;
      }
      assert(evt.ctx.enemyGen,'马谡','visible contact');
      if(phase==='attack'){
        click(1);
        const conf=_currentBattleConfirm||_pendingBattleConfirms[0];
        assert(conf?.namedBattle?.target.id,enemy.id,'only the visible adjacent enemy is engaged');
      } else if(phase==='auto-valid'){
        _clearPendingEvent();
        _autoResolvePlayerEvent(evt);
        assert(advisor._starvWatch?.targetId,enemy.id,'visible target in fast forward');
      } else if(phase==='valid'){
        click(0);
        assert([advisor.status,advisor._starvWatch?.targetId],['camp',enemy.id],'valid watch');
      } else if(phase==='decline'){
        G.units=[advisor];
        click(2);
        assert(G._eventCooldown[id],def(id).cooldown,'decline still allowed');
      } else {
        hide();
        if(phase==='active')click(0);
        if(phase==='queue'||phase==='auto'){
          _clearPendingEvent();
          if(phase==='auto')_autoResolvePlayerEvent(evt);
          else {G._eventQueue=[evt]; _popEventQueue();}
        }
        if(phase==='reload'){
          assert(await saveToSlot(1),true,'save');
          assert(await loadFromSlot(1),true,'restore');
        }
        const actual=G.units.find(u=>u.id===advisor.id);
        assert([actual.status,!!actual._starvWatch,G._eventCooldown[id]??null],['halt',false,null],phase);
      }
      assert(G._pendingEvent??null,null,'closed '+phase);
    }
  });
}
module.exports={run};
