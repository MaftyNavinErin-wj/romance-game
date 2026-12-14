'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-warnings', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const evidence = await page.evaluate(() => {
      const fid = 'shu', c = G.cities.chengdu;
      G.turn = 20;
      _claudeAI._intelHistory[fid] = {
        lastSeen: {
          '刘备': { fac:fid, turn:16, troops:8000, loc:'成都' },
          '曹操': { fac:'wei', turn:16, troops:5000, loc:'洛阳' },
          '夏侯惇': { fac:'wei', turn:17, troops:5000, loc:'许昌' },
        },
        visibleTrend:{},lostCities:[{city:'nanyang',turn:15,toFac:'wei'},
          {city:'xuchang',turn:14,toFac:'wei'},{city:'luoyang',turn:7,toFac:'wei'}],
      };
      const intel = _buildIntelWarnings(fid);
      // One city; fixed garrison expense. The five-turn warning is strict.
      Object.values(G.cities).filter(o=>o.fac===fid && o!==c).forEach(o=>o.fac='wei');
      c.pop=100000; c.garrison=90000;
      c.base.food=0; c.base.gold=0;
      c.buildings={}; c.buildQueue=[];
      const unit=G.units.find(u=>u.fac===fid);
      G.units=[unit];
      unit.status='halt'; unit.squads=unit.squads.slice(0,1);
      const rows=[];
      for (const [troops,turns] of [[15000,5],[15001,4],[15001,0]]) {
        unit.squads[0].troops=unit.squads[0].maxTroops=troops;
        invalidateCityCache();
        const net=getCityFoodNet(c);
        if(net>=0)throw Error('need a food deficit');
        c.storage=-net*turns;
        const snap=getGameState(fid);
        rows.push({net,stock:c.storage,days:snap.cities[0].food_t,summary:snap.econ,warn:snap.warn||[]});
      }
      return {intel,rows};
    });
    const {intel,rows}=evidence;
    console.log(JSON.stringify(evidence));
    assert.ok(intel.some(s=>s.includes('曹操部') && s.includes('4旬未见')));
    assert.ok(!intel.some(s=>s.includes('刘备部') || s.includes('夏侯惇部')));
    assert.ok(intel.some(s=>s.includes('夺取南阳')));
    assert.ok(!intel.some(s=>s.includes('夺取许昌') || s.includes('夺取洛阳')));
    assert.ok(intel.some(s=>s.includes('南阳→许昌')));
    assert.equal(intel.filter(s=>s.includes('南阳已19旬无情报')).length,1);
    assert.deepEqual(rows.map(r=>r.days),[5,4,0]);
    for(const [i,r] of rows.entries()){
      assert.equal(r.summary.fnet,Math.round(r.net));
      assert.ok(r.warn.includes('粮亏'+r.summary.fnet+'/旬'));
      assert.ok(r.summary.gnet<0 && r.warn.includes('金亏'+r.summary.gnet+'/旬'));
      assert.equal(r.warn.some(w=>w.startsWith('兵民比')),i>0);
      assert.equal(r.warn.some(w=>w.startsWith('chengdu粮')),i>0);
    }
    consoleCollector.assertClean();
    console.log('PASS r32-warnings');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
