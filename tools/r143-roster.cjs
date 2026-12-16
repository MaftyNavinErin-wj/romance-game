'use strict';
const {battleCase}=require('../tests/audit/r20-battle-fixture.cjs');
const run=battleCase('r143-roster',async page=>{
  await page.evaluate(()=>{
    const check=(ok,msg)=>{if(!ok) throw Error(msg);};
    G.turn=30;
    G.selFac=G.playerFac='wei';
    const officers=G.generals.shu.filter(g=>g.role!=='ruler'&&GEN_MAP[g.name]);
    const top=g=>Math.max(...['com','war','int','pol','cha'].map(k=>GEN_MAP[g.name][k]));
    G.recruitableGens={};
    G._poachCooldown={};
    const pair=[officers.find(g=>top(g)>=90),officers.find(g=>top(g)<90)];
    for(const {name} of pair){
      G.genLoyalty[name]=30;
      G.recruitableGens[name]={fid:'shu',since:29};
      check(getPoachableRecord(name,'wei'),'not eligible '+name);
    }
    const buttons=()=>pair.map(({name})=>[...document.querySelectorAll('button')]
      .find(el=>el.getAttribute('onclick')==="poachGen('"+name+"')"));
    for(const [gold,elapsed,mode] of [[0,5,'金不足'],[10000,2,'冷却中'],[10000,3,'点击花费']]){
      G.factions.wei.res.gold=gold;
      for(const {name} of pair)G._poachCooldown[name]=G.turn-elapsed;
      switchTab('gen');
      for(const [i,button] of buttons().entries()){
        check(button&&button.title.includes(mode),'reason '+mode+' '+button?.title);
        check(button.disabled===(elapsed!==3),'button '+mode);
        check(button.textContent.includes(Math.floor((i?1500:3000)*(1+getTechEffect('wei','poachCostMult')))),'cost');
      }
      check(G.factions.wei.res.gold===gold,'render spent gold');
    }
    G.selFac='shu';
    switchTab('gen');
    check(buttons().every(b=>!b),'own officers targetable');
  });
});
module.exports={run};
