'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r141-wounds',async page=>{
  await page.evaluate(()=>{
    const check=(ok,msg)=>{if(!ok)throw Error(msg);};
    const names=['夏侯惇','张辽'];
    const initial=G.turn;
    G.selFac=G.playerFac='wei';
    G.genWounded=Object.fromEntries(names.map(n=>[n,initial+2]));
    for(const turn of [initial,initial+1,initial+2]){
      G.turn=turn;
      switchTab('gen');
      for(const name of names){
        const card=[...document.querySelectorAll('.gen-item')].find(n=>
          n.getAttribute('onclick')==="openGenProfile('"+name+"','wei')");
        const attrs=[...card.querySelectorAll('.attr')].map(n=>n.textContent);
        check(card.textContent.includes('重伤')===(turn<initial+2),'badge '+name);
        G.playerFac='shu';
        G._pendingPrisoners=[{name,capturerFid:'shu'}];
        check(showNextPrisonerModal()!==false,'no prisoner dialog');
        const panel=document.getElementById('prisonerModal');
        const values=[...panel.querySelectorAll('span')].map(n=>n.textContent);
        for(const [index,label,stat] of [[0,'统','com'],[1,'武','war'],[2,'智','int'],[3,'政','pol'],[4,'魅','cha']]){
          const affected=turn<initial+2&&(stat==='int'||stat==='war'&&name!=='夏侯惇');
          const base=GEN_MAP[name][stat],expected=affected?Math.floor(base*.8):base;
          const str=label+expected+(affected?'↓':'');
          check(getEffectiveStat(name,stat)===expected,'wrong simulation '+name+stat);
          check(attrs[index]===str,'roster '+name+' '+attrs[index]+' expected '+str);
          check(values.includes(str),'prisoner '+name+' expected '+str);
        }
        panel.remove();G._pendingPrisoners=[];G.playerFac='wei';
      }
    }
    check(getEffectiveStat('无此人','war')===60,'unknown officer');
  });
});
module.exports={run};
