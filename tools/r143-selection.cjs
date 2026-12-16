'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r143-selection',async page=>{
  await page.evaluate(()=>{
    const {army,stage,field,at,roll}=battleFixture;
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const [west,east]=hexNeighbors(...at(field));
    G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='enemy';
    const lead=army('wei','张辽',5000),first=army('shu','魏延',2000,{pos:west});
    const selected=army('wu','吕蒙',3000,{pos:east});
    stage(lead,first,selected);
    G.selUnitId=lead.id;
    onUnitLeftClick(selected.id,{stopPropagation(){}});
    const order=_pendingBattleConfirms.shift();
    check(order?.fieldContact?.target===selected&&order.enemySide.length===1&&order.enemySide[0]===selected,'named map target');
    _setVassalStatus('wu','wei');
    check(!refreshBattleConfirm(order),'new vassal invalidates pending attack');
    autoResolvePendingBattle(order);
    check(!_battleReports.length&&getUnitTroops(selected)===3000&&getUnitTroops(first)===2000,'no replacement victim');
    // Exercise the vassal guard in the resolver directly. The normal confirmation refused to enter it.
    roll(.5);
    const relation=G.diplo['wei-wu'].rel;
    _resolveBattleEngagement([lead],[selected],'野外',null,false,{attacker:lead,target:selected});
    check(G.diplo['wei-wu'].rel===relation,'no battle penalty against vassal');
  });
});
const stack=battleCase('r143-stack-diagnostic',async page=>{
  await page.evaluate(()=>{
    const {army,stage,field,at}=battleFixture;
    const [west,east]=hexNeighbors(...at(field));
    G.diplo['wei-wu'].status=G.diplo['wu-wei'].status='enemy';
    const lead=army('wei','张辽',5000),first=army('shu','魏延',2000,{pos:west});
    const selected=army('wu','吕蒙',3000,{pos:east});
    stage(lead,first,selected);
    G.selUnitId=lead.id;
    // Deliberately invoke the callback directly. The normal left-click returns before showing a picker.
    onStackPickerSelect(selected.id);
    const order=_pendingBattleConfirms.shift();
    if(!order||order.fieldContact.target!==null||order.enemySide[0]!==first)throw Error('review picker fallback');
  });
});
module.exports={run:async launch=>{await run(launch);await stack(launch);}};
