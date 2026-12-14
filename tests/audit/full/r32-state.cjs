'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-state', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    // No network calls. Inspect the same snapshot the AI receives.
    const data = await page.evaluate(() => {
      const fid = 'shu', city = G.cities.chengdu;
      const free = G.generals.shu.filter(g => g.role !== 'ruler' && !_genDeployed(g.name, fid) &&
        !Object.values(G.cities).some(c => c.prefect === g.name));
      const [pref, strat] = free.map(g => g.name);
      if (!setPrefect(city.id, pref) || !setStrategist(fid, strat)) throw Error('appointment setup');
      const fac = G.factions.shu;
      Object.assign(fac.res, { gold: 50000, iron: 50000, wood: 50000 });
      for (const n of [pref, strat]) G.genLoyalty[n] = 65;
      const names = snap => [pref, strat].map(n => snap.generals.find(g => g.name === n)?.assign || null);
      const first = getGameState(fid);
      for (const n of [pref, strat]) G.genLoyalty[n] = 66;
      const filtered = getGameState(fid);
      const sum = first.gen_summary;
      const offered = first.cities.find(c => c.id === city.id).can.split(',');
      city.buildQueue = offered.slice(0, 3).map(id => ({ id, turnsLeft: 3 }));
      if (city.buildQueue.length !== 3 || offered[0] === '-') throw Error('need three build options');
      const checks = [];
      for (const pop of [499999, 500000]) {
        city.pop = pop;
        const snap = getGameState(fid);
        const row = snap.cities.find(c => c.id === city.id);
        checks.push([pop, snap.constraints.some(c => c.startsWith('建造队列满:') && c.includes(city.id)),
          row.q.split(',').length, row.can]);
      }
      fac._tech.researched = new Set(Object.keys(TECH_TREE));
      G.claims['shu-wei'] = {type:Object.keys(CLAIM_TYPES)[0], ready:true};
      const end = getGameState(fid);
      for (const other of getScenarioFactions().filter(f => f !== fid)) G.factions[other]._eliminated = true;
      const alone = getGameState(fid);
      return { roles:names(first), high:names(filtered), total:sum.total, count:sum.in_army+sum.prefect+sum.strategist+sum.idle,
        checks, done:end.tech.avail === undefined, hasClaim:end.diplo.find(d => d.fid === 'wei').claim === G.claims['shu-wei'].type,
        empty:[alone.diplo.length, alone.fog_estimates === undefined], absent:_buildConstraints('missing') };
    });
    assert.deepEqual(data.roles, ['守','师']);
    assert.deepEqual(data.high, [null,null]);
    assert.equal(data.total, data.count);
    assert.deepEqual(data.checks[0], [499999,true,3,'-']);
    assert.deepEqual(data.checks[1].slice(0,3), [500000,false,3]);
    assert.ok(data.done && data.hasClaim);
    assert.deepEqual(data.empty, [0,true]);
    assert.deepEqual(data.absent, []);
    console.log(data);
    consoleCollector.assertClean();
    console.log('PASS r32-state');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
