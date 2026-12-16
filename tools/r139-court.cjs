'use strict';
// Check the existing warning copy and thresholds without changing loyalty simulation.
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r139-court',async page=>{
  await page.evaluate(()=>{
    const fid=G.playerFac,holder=document.createElement('div');
    const roster=G.generals[fid],king=roster.find(g=>g.role==='ruler');
    const members=roster.filter(g=>g.role!=='ruler').slice(0,3);
    const check=(cond,msg)=>{if(!cond)throw Error(msg);};
    const impact=calcFactionInfluence,loyalty=calcLoyaltyDelta,post=hasAnyPost;
    const vacancies=_buildCourtVacancies;
    try{
      G.generals[fid]=[king];
      G.courtDecrees=[];
      _facInfluenceCache={};
      renderFactionTab(holder);
      check(holder.textContent.includes('尚无朝臣')&&holder.textContent.includes('朝堂无虞'),'no ministers');
      G.generals[fid]=[king,...members];
      members.forEach(g=>{G.genLoyalty[g.name]=80;G.genFactionMod[g.name]=-11;});
      const fi=Object.fromEntries(FACTION_DEFS.map(d=>[d.id,{influence:0,gens:[]}]));
      calcFactionInfluence=()=>({factions:fi,total:100});
      calcLoyaltyDelta=()=>({total:0});
      hasAnyPost=()=>false;
      _buildCourtVacancies=()=>[];
      check(_buildCourtNarrative(fid).includes('朝堂安宁'),'quiet court');
      const names=members.map(g=>g.name);
      fi.gentry_zhongyuan={influence:50,gens:names};
      fi.defector.influence=12;
      fi.newcomer.influence=18;
      fi.warlord_remnant.influence=20;
      const warnings=_buildCourtWarnings(fid);
      for(const token of ['降将势涨','新附过众','旧阀遗族','一家独大']){
        check(warnings.some(w=>w.text.includes(token)),token);
      }
      check(_buildCourtNarrative(fid).includes('权倾朝野'),'dominant faction');
      check(!warnings.some(w=>w.text.includes('人无职')),'dominant bloc exempt from idle warning');
      for(const [value,delta,expected] of [[29,-1,'危在旦夕'],[31,-1,'约1旬生变'],[49,-1,'约19旬生变'],[49,-.9,'渐行渐远'],[49,-.1,null],[50,-1,null]]){
        members.forEach(g=>G.genLoyalty[g.name]=value);
        calcLoyaltyDelta=()=>({total:delta});
        const before=JSON.stringify(G.genLoyalty);
        renderFactionTab(holder);
        const rows=[...holder.querySelectorAll('.cw-text')].filter(n=>n.textContent.includes('离心'));
        check(expected?rows.length===3&&rows.every(n=>n.textContent.includes(expected)):!rows.length,'urgency '+value+' '+delta);
        check(holder.textContent.includes('众心离散')===(value<40),'mean loyalty');
        check(holder.textContent.includes('离德'),'faction attitude');
        check(before===JSON.stringify(G.genLoyalty),'render mutated loyalty');
      }
      G.factions[fid]._ethosLog=[];
      renderEthosTab(holder);
      check(!holder.textContent.includes('undefined'),'empty ethos log');
    }finally{
      calcFactionInfluence=impact;calcLoyaltyDelta=loyalty;hasAnyPost=post;_buildCourtVacancies=vacancies;
    }
  });
});
module.exports={run};
