'use strict';
const assert = require('node:assert/strict');
const { launchGame,start214ShuDirect } = require('../../visual_common');

(async()=>{
  const {browser,page,consoleCollector}=await launchGame('r33-rare-decisions',context=>
    context.route('https://fonts.googleapis.com/**',route=>route.fulfill({body:''})));
  try {
    await start214ShuDirect(page);
    const rows=await page.evaluate(()=>{
      const make=(fac,name,pos,status='halt')=>Object.assign(createUnit({
        fac,spawnCityId:fac==='wei'?'xuchang':'jianye',
        squads:[{genName:name,type:'heavy',troops:1800,maxTroops:5000,morale:80}]
      }),{hq:pos.col,hr:pos.row,status,mobilizingTurns:0});
      const supplement=(cityId,name)=>{
        const city=G.cities[cityId],{q,r}=CITY_MAP[cityId];
        city.storage=1000000; city.pop=150000;
        const unit=make('wei',name,{col:q,row:r});
        const territory={[hkey(q,r)]:{fac:city.fac,cityId,dist:0}};
        return getUnitReinforcement(unit,territory,1500000,300).squads[0].recover;
      };
      const regional=['xuzhou','xuchang'].map(id=>['臧霸','张辽'].map(name=>supplement(id,name)));
      const {q,r}=CITY_MAP.xuchang,city=G.cities.xuchang;
      const pos=hexNeighbors(q,r).find(p=>!HEX_CITY[hkey(p.col,p.row)]&&!isWaterHex(p.col,p.row));
      const guard=make('wei','张辽',{col:q,row:r},'garrison');
      const attack=make('wu','甘宁',pos,'siege');
      attack.siegeTarget=city.id;
      G.units=[guard,attack];
      G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='enemy';
      // Fix only the win estimate and the engagement response to inspect the exit before rollback.
      const estimate=fuzzyEstimateWinRate,battle=aiInitiateBattle;
      const exits=[];
      try{
        fuzzyEstimateWinRate=()=>0.4;
        aiInitiateBattle=u=>{
          exits.push([u.status,unitsContact(u,attack),u.hq!==q||u.hr!==r]);
          return false;
        };
        city.siegeDecay=0.69;aiDefenderDecision('wei');
        const first=exits.length;
        city.siegeDecay=0.70;aiDefenderDecision('wei');
        exits.push([first,guard.status,guard.hq===q&&guard.hr===r]);
      }finally{fuzzyEstimateWinRate=estimate;aiInitiateBattle=battle}
      const isField=p=>!HEX_CITY[hkey(p.col,p.row)]&&getTerrainAt(p.col,p.row)==='plain';
      const tile=Object.keys(HEX_TERRAIN).map(hparse).find(p=>isField(p)&&hexNeighbors(p.col,p.row).some(isField));
      const near=hexNeighbors(tile.col,tile.row).find(isField);
      const a=make('wei','张辽',tile),b=make('wu','甘宁',near);
      G.units=[a,b];
      const entry=[];
      const duel=aiDecideDuelChallenger,resolve=_resolveBattleEngagement,random=Math.random;
      try{
        aiDecideDuelChallenger=()=>a.squads[0].genName;
        Math.random=()=>0.999;
        _resolveBattleEngagement=(atk,def,node,choice)=>{
          entry.push([atk[0].squads[0].morale,def[0].squads[0].morale,choice?.accepted,choice?.refuserName]);
        };
        for(const [left,right] of [[80,80],[99,11]]){
          _aiBattleProcessedThisTurn.clear();
          a.squads[0].morale=left;b.squads[0].morale=right;
          if(!aiInitiateBattle(a,b))throw Error('missing contact');
        }
      }finally{aiDecideDuelChallenger=duel;_resolveBattleEngagement=resolve;Math.random=random}
      return {regional,exits,entry};
    });
    console.log(rows);
    assert.ok(rows.regional[0][1]>0);
    assert.equal(rows.regional[0][0],rows.regional[0][1]*2);
    assert.equal(rows.regional[1][0],rows.regional[1][1]);
    assert.deepEqual(rows.exits,[['halt',true,true],[0,'garrison',true]]);
    assert.deepEqual(rows.entry,[[85,75,false,'甘宁'],[100,10,false,'甘宁']]);
    consoleCollector.assertClean();
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
