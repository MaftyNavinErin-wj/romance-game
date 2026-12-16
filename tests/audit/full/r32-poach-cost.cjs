'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-poach-cost', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const out=await page.evaluate(()=>{
      G.turn=20;
      const name=G.generals.wei.find(g=>g.role!=='ruler'&&
        Math.max(g.com,g.war,g.int,g.pol,g.cha)<90).name;
      G.genLoyalty[name]=30;
      G.genJoinTurn[name]=1;
      G.recruitableGens={[name]:{fid:'wei',since:20}};
      G._poachCooldown={};
      G.factions.wei.strategist=name;
      delete G.genOrigFac[name];
      const origRole=G.genOrigRole[name]='general';
      const res=G.factions.shu.res;
      const attempt=roll=>{
        const rand=Math.random;
        try { Math.random=()=>roll; poachGen(name); }
        finally { Math.random=rand; }
        return [res.gold,G._poachCooldown[name]??null,hasFacGen('wei',name),
          hasFacGen('shu',name),G.factions.wei.strategist===name];
      };
      if(!getPoachableRecord(name,'shu')||getTechEffect('shu','poachCostMult')) throw Error('fixture');
      res.gold=1499;
      const short=attempt(0);
      res.gold=1500;
      const fail=attempt(0.99999);
      res.gold=1500;
      G.turn=22;
      const wait=attempt(0);
      G.turn=23;
      const ok=attempt(0);
      const origin=[G.genOrigFac[name],G.genOrigRole[name]];
      const duplicate=attempt(0);
      return {name,short,fail,wait,ok,origin,origRole,duplicate};
    });
    console.log(out);
    assert.deepEqual(out.short,[1499,null,true,false,true]);
    assert.deepEqual(out.fail,[0,20,true,false,true]);
    assert.deepEqual(out.wait,[1500,20,true,false,true]);
    assert.deepEqual(out.ok,[0,23,false,true,false]);
    assert.deepEqual(out.origin,['wei',out.origRole]);
    assert.deepEqual(out.duplicate,out.ok);
    consoleCollector.assertClean();
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
