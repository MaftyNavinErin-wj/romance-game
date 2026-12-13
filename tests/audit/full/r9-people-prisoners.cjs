'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function reset(page) {
  await page.reload();
  await start214ShuDirect(page);
}

async function prisonerState(page, name) {
  return page.evaluate(name => ({
    holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
    weiRuler: getFactionRuler('wei'),
    shuRuler: getFactionRuler('shu'),
    queue: G._pendingPrisoners.length,
    wild: G.wildPool.filter(n => n === name).length,
    intimacy: getIntimacy(getFactionRuler('shu'), name),
  }), name);
}

async function checkRulerPrisoner(page, action) {
  await reset(page);
  const setup = await page.evaluate(() => {
    const name = getFactionRuler('wei');
    setIntimacy(getFactionRuler('shu'), name, 10);
    const report = resolvePrisoners([name], 'shu', true);
    showNextPrisonerModal();
    return { name, report, ruler: getFactionRuler('shu') };
  });
  assert.deepEqual(setup.report, [{ name: setup.name, action: 'pending' }]);
  const modal = page.locator('#prisonerModal');
  await modal.waitFor();
  assert.equal(await modal.locator('button:disabled').count(), 1);
  assert.equal(await modal.locator('button[onclick*="surrender"]').count(), 0);
  assert.deepEqual(await prisonerState(page, setup.name), {
    holders: ['wei'], weiRuler: setup.name, shuRuler: setup.ruler, queue: 1, wild: 0, intimacy: 10,
  });

  if (action === 'stale surrender') {
    // Exercise the handler guard with an obsolete action on a current modal button.
    await modal.locator('button[onclick*="release"]').evaluate(button =>
      playerDisposePrisoner('surrender', button));
  } else {
    await modal.locator(`button[onclick*="${action}"]`).click();
  }
  await modal.waitFor({ state: 'hidden' });

  const after = await prisonerState(page, setup.name);
  assert.equal(after.queue, 0);
  assert.equal(after.wild, 0);
  assert.equal(after.shuRuler, setup.ruler);
  if (action === 'execute') {
    assert.deepEqual(after.holders, []);
    assert.ok(after.weiRuler);
    assert.notEqual(after.weiRuler, setup.name);
    assert.equal(await page.evaluate(() => G.generals.wei.filter(g => g.role === 'ruler').length), 1);
  } else {
    assert.deepEqual(after.holders, ['wei']);
    assert.equal(after.weiRuler, setup.name);
    assert.equal(after.intimacy, 35);
  }
  return { action, name: setup.name, after };
}

async function checkExiledPrisoner(page) {
  await reset(page);
  const setup = await page.evaluate(() => {
    const name = G.generals.wei.find(g => g.role !== 'ruler').name;
    surrenderGen(name, 'wu');
    G.generals.wei = []; // The prisoner's original faction has fallen.
    G.factions.wu.strategist = name;
    G.cities.jianye.prefect = name;
    G.genPost[name] = ALL_POSTS.find(p => p.tier === 1).name;
    G.recruitableGens[name] = { fid: 'wu', since: G.turn };
    G.genFactionMod[name] = 5;
    G.genFactionModLog[name] = [];
    const unit = createUnit({
      fac: 'wu', spawnCityId: 'jianye',
      squads: [{ genName: name, troops: 211, maxTroops: 211, morale: 80, type: 'heavy' }],
    });
    G.units.push(unit);
    G.selUnitId = unit.id;
    setIntimacy(getFactionRuler('shu'), name, 0);
    const report = resolvePrisoners([name], 'shu', true);
    showNextPrisonerModal();
    return { name, unitId: unit.id, turn: G.turn, report };
  });
  assert.deepEqual(setup.report, [{ name: setup.name, action: 'pending' }]);
  const modal = page.locator('#prisonerModal');
  const release = modal.locator('button[onclick*="release"]');
  await release.click();
  await modal.waitFor({ state: 'hidden' });
  const after = await page.evaluate(({ name, unitId }) => ({
    holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
    wild: G.wildPool.filter(n => n === name).length,
    minTurn: getWildGenDef(name)?.minTurn,
    strategist: G.factions.wu.strategist,
    prefect: G.cities.jianye.prefect,
    post: G.genPost[name] ?? null,
    selected: G.selUnitId,
    army: G.units.some(unit => unit.id === unitId),
    poachable: name in G.recruitableGens,
    modifier: name in G.genFactionMod,
    modifierLog: name in G.genFactionModLog,
    intimacy: getIntimacy(getFactionRuler('shu'), name),
  }), setup);
  assert.deepEqual(after, {
    holders: [], wild: 1, minTurn: setup.turn, strategist: null, prefect: null, post: null,
    selected: null, army: false, poachable: false, modifier: false, modifierLog: false, intimacy: 25,
  });
  return { name: setup.name, after };
}

async function run() {
  const { browser, page, consoleCollector } = await launchGame('r9-people-prisoners', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    for (const action of ['release', 'execute', 'stale surrender']) {
      console.log(JSON.stringify(await checkRulerPrisoner(page, action)));
    }
    console.log(JSON.stringify(await checkExiledPrisoner(page)));
    await reset(page);
    // A non-ruler changing sides must not retain command of the losing army.
    const joined=await page.evaluate(()=>{
      const name='张辽';
      const old=createUnit({fac:'wei',spawnCityId:'xuchang',
        squads:[{genName:name,troops:500,maxTroops:500,morale:80,type:'heavy'}]});
      G.units=[old];
      G.selUnitId=old.id;
      surrenderGen(name,'shu');
      return [hasFacGen('shu',name),hasFacGen('wei',name),G.units.length,G.selUnitId];
    });
    assert.deepEqual(joined,[true,false,0,null]);
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
