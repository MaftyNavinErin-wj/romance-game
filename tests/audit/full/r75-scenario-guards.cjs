'use strict';
const {auditEvent}=require('../event-branches.cjs');
const {launchGame}=require('../../visual_common');
function run(launch=launchGame){
  return auditEvent('r75-scenario-guards',launch,()=>{
    const {init,assert}=eventAudit;
    for(const [scenario,fid] of [['190','caocao'],['214','wei']]){
      init(fid,scenario);
      const cities=Object.values(G.cities), factions=getScenarioFactions();
      assert(cities.length,55,scenario+' canonical city count');
      const nodes=[...new Set([...cities.map(c=>c.id),...ROADS.flat()])];
      const idx=new Map(nodes.map((n,i)=>[n,i]));
      const distance=nodes.map((_,i)=>nodes.map((_,j)=>i===j?0:Infinity));
      for(const [a,b] of ROADS){
        const i=idx.get(a),j=idx.get(b);
        distance[i][j]=distance[j][i]=1;
      }
      for(let k=0;k<nodes.length;k++) for(const row of distance){
        if(!Number.isFinite(row[k])) continue;
        for(let j=0;j<nodes.length;j++) row[j]=Math.min(row[j],row[k]+distance[k][j]);
      }
      const unreachable=[];
      for(const a of cities){
        assert(_aiScoreTarget(fid,a)>0,true,scenario+' positive target '+a.id);
        for(const b of cities){
          const d=distance[idx.get(a.id)][idx.get(b.id)];
          if(!Number.isFinite(d)) unreachable.push([a.id,b.id]);
          assert(cityDist(a.id,b.id),Number.isFinite(d)?d:3,'route '+a.id+' to '+b.id);
        }
      }
      assert(unreachable.length,0,'disconnected '+scenario+' '+JSON.stringify(unreachable.slice(0,3)));
      assert(cityDist(cities[0].id,'_missing_'),3,'unknown tile fallback');
      assert(_aiScoreTarget(fid,{id:'_missing_'}),0,'unknown target score');
      const serving=factions.flatMap(f=>G.generals[f]||[]), pending=G.genPendingPool||[];
      assert([...serving,...pending].every(g=>!!g.name),true,scenario+' initial names');
      const listed=serving[0], next=pending[0];
      G.generals[fid].push({});
      pending.push({});
      _rebuildGEN_MAP();
      assert([GEN_MAP[listed.name]===listed,GEN_MAP[next.name]===next,Object.hasOwn(GEN_MAP,'undefined')],
        [true,true,false],scenario+' skip nameless entries without replacing named references');
      pending.pop(); G.generals[fid].pop();
      const gold=G.factions[fid].res.gold;
      aiDoRecruitTalent('_missing_');
      assert(G.factions[fid].res.gold,gold,'no cost for nonexistent faction');
    }
    init();
    const u=G.units.find(x=>x.fac==='wei');
    G.units=[u];
    u.squads=[{genName:'张辽',type:'heavy',troops:1000,maxTroops:1000,morale:80},
      {genName:'曹仁',type:'heavy',troops:0,maxTroops:0,morale:80}];
    G.factions.wei.res.gold=0;
    G.factions.wei._salaryDebtTurns=4;
    processUnitSalary();
    assert(u.squads.map(s=>s.troops),[950,0],'debt turn five only charges existing capacity');
  });
}
module.exports={run};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
