'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot, start214ShuDirect } = require('../../visual_common');

async function setup(page, originalFactionAlive) {
  await page.reload();
  await start214ShuDirect(page);
  return page.evaluate(originalFactionAlive => {
    const name = '张辽';
    surrenderGen(name, 'wu');
    if (!originalFactionAlive) G.generals.wei = [];
    G.factions.wu.strategist = name;
    G.cities.jianye.prefect = name;
    G.genPost[name] = ALL_POSTS.find(post => post.tier === 1).name;
    G.genFactionMod[name] = 5;
    G.genFactionModLog[name] = [];
    const army = createUnit({
      fac: 'wu', spawnCityId: 'jianye',
      squads: [{ genName: name, troops: 211, maxTroops: 211, morale: 80, type: 'heavy' }],
    });
    G.units.push(army);
    G.selUnitId = army.id;
    setIntimacy(getFactionRuler('shu'), name, 10);
    resolvePrisoners([name], 'shu', true);
    showNextPrisonerModal();
    Math.random = () => 0.99;
    return { name, army: army.id, turn: G.turn, post: G.genPost[name], command: GEN_MAP[name].com };
  }, originalFactionAlive);
}

async function state(page, { name, army }) {
  return page.evaluate(({ name, army }) => ({
    holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
    wild: G.wildPool.filter(n => n === name).length,
    minTurn: getWildGenDef(name)?.minTurn ?? null,
    command: getWildGenDef(name)?.com ?? null,
    strategist: G.factions.wu.strategist,
    prefect: G.cities.jianye.prefect,
    post: G.genPost[name] ?? null,
    army: G.units.some(unit => unit.id === army),
    selected: G.selUnitId,
    modifier: G.genFactionMod[name] ?? null,
    modifierLog: G.genFactionModLog[name] ?? null,
    intimacy: getIntimacy(getFactionRuler('shu'), name),
    chronicle: G.genChronicle[name].at(-1).text,
  }), { name, army });
}

async function decline(page) {
  await page.locator('#prisonerModal button[onclick*="surrender"]').click();
  await page.locator('#prisonerModal').waitFor({ state: 'hidden' });
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r9-people-prisoner-refusal', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    const existing = await setup(page, true);
    await decline(page);
    const chronicle = '被俘后拒绝归降，宁死不屈，自行离去。';
    const stillWu = await state(page, existing);
    assert.deepEqual(stillWu, {
      holders: ['wu'], wild: 0, minTurn: null, command: null, strategist: existing.name, prefect: existing.name,
      post: existing.post, army: true, selected: existing.army, modifier: 5, modifierLog: [],
      intimacy: 10, chronicle,
    });

    const fallen = await setup(page, false);
    await decline(page);
    const wild = await state(page, fallen);
    assert.deepEqual(wild, {
      holders: [], wild: 1, minTurn: fallen.turn, command: fallen.command, strategist: null, prefect: null,
      post: null, army: false, selected: null, modifier: null, modifierLog: null, intimacy: 10, chronicle,
    });
    await saveSlot(page, 1);
    const reopened = await reopenSlot(page, 1);
    assert.deepEqual(await state(reopened, fallen), wild);
    const after = await reopened.evaluate(name => {
      G.factions.shu.res.gold = 3000;
      Math.random = () => 0;
      recruitWild(name);
      return {
        holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
        wild: G.wildPool.includes(name),
        gold: G.factions.shu.res.gold,
        origin: getGenOrigFac(name),
      };
    }, fallen.name);
    assert.deepEqual(after, { holders: ['shu'], wild: false, gold: 1500, origin: 'wei' });
    consoleCollector.assertClean();
    console.log(JSON.stringify({ stillWu, wild, after }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
