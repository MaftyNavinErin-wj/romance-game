'use strict';
const {launchGame,start214ShuDirect}=require(process.cwd()+'/tests/visual_common');
(async()=>{
  const {browser,page}=await launchGame('phase3-succession');
  try{
    await start214ShuDirect(page);
    const check=await page.evaluate(async()=>{
      const out=[];
      for (const withHeir of [true,false]){
        initGame('214');
        const group=G.generals.wei;
        const ruler=group.find(g=>g.role==='ruler');
        const heir=group.find(g=>g.name==='曹丕');
        G.generals.wei=withHeir?[ruler,heir]:[ruler];
        G.units=G.units.filter(u=>u.fac!=='wei');
        for (const c of Object.values(G.cities)) if(c.fac==='wei')c.prefect=null;
        G.factions.wei.strategist=null;
        G.genNaturalDeathTurn[ruler.name]=G.turn+1;
        runAI=async()=>{};
        _fastForward=true;
        await nextTurn();
        out.push({withHeir,turn:G.turn,dead:G.deadGenerals.has(ruler.name),
          cities:Object.values(G.cities).filter(c=>c.fac==='wei').length,
          people:G.generals.wei.map(g=>[g.name,g.role]),ruler:getFactionRuler('wei'),
          eliminated:!!G.factions.wei._eliminated});
      }
      return out;
    });
    console.log(JSON.stringify(check));
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});