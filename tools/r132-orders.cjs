'use strict';
const names=['r12-ai-siege-move','r30-army-sortie-fallback','r8-ai-siege-retreated-army'];
async function run(launch){
  for(const name of names)await require('../tests/audit/full/'+name+'.cjs').run(async (id,options)=>{
    let current=await launch(id,options);
    // R30 uses a reload to reset the board. Give it a second independent game.
    const page=new Proxy({}, {get(_,key){
      if(key==='reload')return async()=>{
        current.consoleCollector.assertClean();
        await current.browser.close();
        current=await launch(id+'-second',options);
      };
      const value=current.page[key];
      return typeof value==='function'?value.bind(current.page):value;
    }});
    return {page,browser:{close:()=>current.browser.close()},
      consoleCollector:{get issues(){return current.consoleCollector.issues;},
        assertClean:()=>current.consoleCollector.assertClean()}};
  });
}
module.exports={run};
