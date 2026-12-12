'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect, saveSlot, reopenSlot } = require('../../visual_common');

function snapshot(page, name) {
  return page.evaluate(name => {
    const holders = Object.keys(G.generals).filter(fid => hasFacGen(fid, name));
    const fid = holders[0];
    return {
      holders, original: [G.genOrigFac[name], G.genOrigRole[name] ?? null],
      joined: [G.genJoinSource[name], G.genJoinTurn[name]], seniority: seniority(name, fid),
      loyalty: [G.genLoyalty[name], G.loyaltyAccum[name]], merit: G.genMerit[name],
      offices: [G.genPost[name] ?? null, G.factions.shu.strategist, G.factions.wei.strategist,
        G.cities.chengdu.prefect, G.cities.luoyang.prefect],
      deployed: G.units.filter(unit => unit.squads.some(squad => squad.genName === name)).map(unit => unit.fac),
      indexed: GEN_MAP[name] === G.generals[fid].find(g => g.name === name),
      recruitable: !!G.recruitableGens[name], wild: G.wildPool.includes(name),
    };
  }, name);
}

async function surrender(page) {
  const button = page.locator('#prisonerModal button[onclick*="surrender"]');
  assert.equal(await button.isEnabled(), true);
  await button.click();
  await page.locator('#prisonerModal').waitFor({ state: 'hidden' });
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r14-returning-prisoner', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const name = await page.evaluate(() => {
      const cores = _scenarioMaterialized.foundingCores.wei;
      const gen = G.generals.wei.find(g => g.role !== 'ruler' && cores.has(g.name));
      const name = gen.name;
      G.turn = 20;
      G.genLoyalty[name] = G.loyaltyAccum[name] = 80;
      G.genMerit[name] = 101;
      G.genPost[name] = ALL_POSTS[0].name;
      G.genFactionMod[name] = 14;
      G.factions.shu._tech.researched = new Set();
      G.factions.wei.strategist = name;
      G.cities.luoyang.prefect = name;
      resolvePrisoners([name], 'shu', true);
      showNextPrisonerModal();
      Math.random = () => 0;
      return name;
    });
    await surrender(page);
    const captured = await snapshot(page, name);
    assert.deepEqual(captured, {
      holders: ['shu'], original: ['wei', null], joined: ['capture', 20], seniority: 'defector',
      loyalty: [50, 50], merit: 50, offices: [null, null, null, null, null], deployed: [],
      indexed: true, recruitable: false, wild: false,
    });
    const boundaries = await page.evaluate(name => {
      G.turn = 199;
      const early = [seniority(name, 'shu'), getGenFactions(name, 'shu')];
      G.turn++;
      const mature = [seniority(name, 'shu'), getGenFactions(name, 'shu')];
      return { early, mature };
    }, name);
    assert.deepEqual(boundaries.early, ['defector', ['warlord_remnant']]);
    assert.equal(boundaries.mature[0], 'elder');
    assert.ok(boundaries.mature[1].length);
    assert.ok(!boundaries.mature[1].includes('warlord_remnant'));
    await saveSlot(page, 1);
    const reopened = await reopenSlot(page, 1);
    assert.deepEqual(await snapshot(reopened, name), { ...captured, seniority: 'elder' });
    await reopened.evaluate(name => {
      G.turn++;
      G.genLoyalty[name] = G.loyaltyAccum[name] = 80;
      G.factions.wei._tech.researched = new Set(['pol1', 'pol2']);
      G.factions.shu.strategist = name;
      G.cities.chengdu.prefect = name;
      G.genPost[name] = ALL_POSTS[0].name;
      const army = createUnit({ fac: 'shu', spawnCityId: 'chengdu',
        squads: [{ genName: name, troops: 300, maxTroops: 300, morale: 80, type: 'heavy' }] });
      G.units.push(army);
      G.selUnitId = army.id;
      resolvePrisoners([name], 'wei', true);
      showNextPrisonerModal();
      Math.random = () => 0;
    }, name);
    await surrender(reopened);
    const returned = await snapshot(reopened, name);
    assert.deepEqual(returned, {
      ...captured, holders: ['wei'], joined: ['founding', 201], seniority: 'founding', loyalty: [60, 60], merit: 25,
    });
    assert.equal(await reopened.evaluate(() => G.selUnitId), null);
    console.log(JSON.stringify({ name, captured, boundaries, returned }));
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
