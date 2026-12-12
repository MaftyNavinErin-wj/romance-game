'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect, saveSlot, reopenSlot } = require('../../visual_common');

async function render(page, name) {
  await page.evaluate(() => {
    let panel = document.getElementById('poachAudit');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'poachAudit';
      document.body.appendChild(panel);
    }
    renderGenTab(panel);
  });
  return page.locator(`#poachAudit button[onclick="poachGen('${name}')"]`);
}

function account(page, { name, counties }) {
  return page.evaluate(({ name, counties }) => ({
    gold: G.factions.shu.res.gold,
    cooldown: G._poachCooldown?.[name] ?? null,
    holders: Object.keys(G.generals).filter(fid => hasFacGen(fid, name)),
    relation: ['shu-wei', 'wei-shu'].map(key => G.diplo[key].rel),
    counties: counties.map(({ city, name }) => G.cities[city].counties.find(entry => entry.name === name).loyalty),
    listed: !!getPoachableRecord(name, 'shu'),
    duties: [G.cities.luoyang.prefect, G.factions.wei.strategist, G.genPost[name] ?? null],
    retainers: getRetainers(name),
    loyalty: [G.genLoyalty[name], G.loyaltyAccum[name]],
  }), { name, counties });
}

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r16-poach-accounting', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const fixture = await page.evaluate(() => {
      const gen = G.generals.wei.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.clan);
      const name = gen.name;
      [gen.com, gen.war, gen.int, gen.pol, gen.cha] = [89, 79, 79, 79, 79];
      const city = G.cities.luoyang;
      const clan = GEN_TAGS[name].clan;
      const isFamily = county => county.type === 'clan_base' && _countyClanList(county).includes(clan);
      const home = Object.values(G.cities).find(city => city.fac === 'wei' && city.counties.some(isFamily));
      const family = home.counties.find(isFamily);
      const other = home.counties.find(county => !isFamily(county));
      family.loyalty = other.loyalty = 70;
      G.turn = 20;
      G.selFac = 'shu';
      G.factions.shu._tech.researched = new Set(['pol7']);
      G.factions.shu.res.gold = 1199;
      G.genJoinTurn[name] = 1;
      G.genLoyalty[name] = G.loyaltyAccum[name] = 30;
      G.genPost[name] = ALL_POSTS[0].name;
      city.prefect = name;
      G.factions.wei.strategist = name;
      setRetainers(name, 200, 'heavy');
      G.diplo['shu-wei'].rel = G.diplo['wei-shu'].rel = 30;
      checkLoyaltyThresholds();
      return { name, counties: [family, other].map(county => ({ city: home.id, name: county.name })), post: G.genPost[name] };
    });
    const low = await render(page, fixture.name);
    assert.equal(await low.isDisabled(), true);
    assert.match(await low.innerText(), /1200/);
    await page.evaluate(name => poachGen(name), fixture.name);
    const poor = await account(page, fixture);
    assert.deepEqual(poor, {
      gold: 1199, cooldown: null, holders: ['wei'], relation: [30, 30], counties: [70, 70],
      listed: true, duties: [fixture.name, fixture.name, fixture.post], retainers: 200, loyalty: [30, 30],
    });
    const equalRoll = await page.evaluate(name => {
      G.factions.shu.res.gold = 1200;
      const rate = _calcPoachRate(name, 'shu');
      Math.random = () => rate;
      return rate;
    }, fixture.name);
    await (await render(page, fixture.name)).click();
    const failed = await account(page, fixture);
    assert.deepEqual(failed, { ...poor, gold: 0, cooldown: 20 });
    await saveSlot(page, 1);
    const reopened = await reopenSlot(page, 1);
    assert.deepEqual(await account(reopened, fixture), failed);
    for (const turn of [20, 21, 22]) {
      await reopened.evaluate(({ turn, name }) => {
        G.turn = turn;
        G.factions.shu.res.gold = 2400;
        GEN_MAP[name].com = 90;
        Math.random = () => 0;
      }, { turn, name: fixture.name });
      const blocked = await render(reopened, fixture.name);
      assert.equal(await blocked.isDisabled(), true);
      assert.match(await blocked.innerText(), /2400/);
      await reopened.evaluate(name => poachGen(name), fixture.name);
      assert.deepEqual(await account(reopened, fixture), { ...failed, gold: 2400 });
    }
    const successRoll = await reopened.evaluate(name => {
      G.turn = 23;
      const rate = _calcPoachRate(name, 'shu');
      Math.random = () => rate - 0.001;
      return rate;
    }, fixture.name);
    assert.ok(equalRoll >= 0.2 && equalRoll <= 0.85);
    assert.equal(successRoll, equalRoll);
    await (await render(reopened, fixture.name)).click();
    const success = await account(reopened, fixture);
    assert.deepEqual(success, {
      gold: 0, cooldown: 23, holders: ['shu'], relation: [15, 15], counties: [40, 70],
      listed: false, duties: [null, null, null], retainers: 0, loyalty: [60, 60],
    });
    assert.equal(await (await render(reopened, fixture.name)).count(), 0);
    console.log(JSON.stringify({ name: fixture.name, rate: equalRoll, poor, failed, success }));
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
