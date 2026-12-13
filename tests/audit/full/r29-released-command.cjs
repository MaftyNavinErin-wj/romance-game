'use strict';
const assert=require('node:assert/strict');
const {launchGame,start214ShuDirect}=require('../../visual_common');

(async()=>{
  const {browser,page}=await launchGame('r29-released-command');
  try {
    await start214ShuDirect(page);
    const data=await page.evaluate(()=>{
      const name='张辽',fid='wei';
      const officer=G.generals[fid].find(g=>g.name===name);
      const a=G.units.find(u=>u.fac===fid);
      a.squads=[{...a.squads[0],genName:name}];
      const b=G.units.find(u=>u.fac==='shu');
      G.units=[a,b];
      G.selUnitId=a.id;
      _removeGeneralToWild(fid,officer);
      const removed=[G.selUnitId,G.units.length,G.wildPool.includes(name),hasFacGen(fid,name)];
      // A release may postdate a change of roster. No stale entry may remain in the wild pool.
      releaseGen(name,'shu');
      const returned=[G.wildPool.includes(name),G.generals[fid].filter(g=>g.name===name).length];
      G.selUnitId=b.id;
      _removeGeneralToWild(fid,GEN_MAP[name]);
      return [removed,returned,G.selUnitId===b.id,G.wildPool.filter(n=>n===name).length];
    });
    assert.deepEqual(data,[[null,1,true,false],[false,1],true,1]);
    console.log('PASS r29-released-command');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
