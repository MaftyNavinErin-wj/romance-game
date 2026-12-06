'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

async function start(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator("[onclick=\"onScenarioSelect('214')\"]:visible").click();
  await page.locator("[onclick=\"startAs('wei','214')\"]:visible").click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function enthronement(page) {
  const tab = page.locator("[onclick=\"switchTab('dip')\"]");
  const button = page.getByRole('button', { name: '👑 称帝', exact: true });
  const state = () => page.evaluate(() => ({
    identity: getFactionIdentity('wei').type,
    emperor: G.emperor,
    reputation: G.reputation.wei,
    relations: Object.fromEntries(['shu', 'wu', 'nanman'].map(fid => [fid,
      [G.diplo[`wei-${fid}`].rel, G.diplo[`${fid}-wei`].rel],
    ])),
    mandates: Object.fromEntries(['wei', 'shu', 'wu', 'nanman'].map(fid => [fid, G.factions[fid].ethos.mandate])),
    claims: ['shu', 'wu', 'nanman'].map(fid =>
      getAvailableClaims('wei', fid).find(claim => ['punish_tyrant', 'overthrow_pretender'].includes(claim.id) &&
        claim.strength === 'strong')?.id ?? null),
  }));
  await tab.click();
  assert.equal(await button.isDisabled(), true);
  await page.evaluate(() => {
    // Keep each fixture at the relevant threshold and refresh via the actual tab.
    clearAllPostsByGen('华歆');
    const cities = Object.values(G.cities);
    const owned = cities.filter(city => city.fac === 'wei');
    owned.slice(10).forEach(city => { city.fac = 'shu'; });
    cities.filter(city => city.fac === 'shu').slice(0, Math.max(0, 10 - owned.length))
      .forEach(city => { city.fac = 'wei'; });
    G.turn = 23;
    G.reputation.wei = 40;
    ['wei', 'shu', 'wu', 'nanman'].forEach(fid => { G.factions[fid].ethos.mandate = 0; });
    for (const other of ['shu', 'wu', 'nanman']) {
      for (const key of [`wei-${other}`, `${other}-wei`]) {
        Object.assign(G.diplo[key], { rel: 50, status: 'neutral' });
        delete G.diplo[key].suzerain;
      }
    }
    setFactionIdentity('wu', 'type', 'emperor');
  });
  await tab.click();
  assert.equal(await button.isDisabled(), true);
  await page.evaluate(() => {
    G.turn = 24;
    G.reputation.wei = 39;
  });
  await tab.click();
  assert.equal(await button.isDisabled(), true);
  await page.evaluate(() => {
    G.reputation.wei = 40;
    Object.assign(G.diplo['wei-shu'], { status: 'vassal', suzerain: 'shu' });
  });
  await tab.click();
  assert.equal(await button.isDisabled(), true);
  await page.evaluate(() => {
    G.diplo['wei-shu'].status = 'neutral';
    delete G.diplo['wei-shu'].suzerain;
    const owned = Object.values(G.cities).filter(city => city.fac === 'wei');
    window.enthroneCity = owned.at(-1);
    window.enthroneCity.fac = 'shu';
  });
  await tab.click();
  assert.equal(await button.isDisabled(), true);
  await page.evaluate(() => { window.enthroneCity.fac = 'wei'; });
  await tab.click();
  assert.equal(await button.isEnabled(), true);
  const before = await state();
  assert.equal(before.emperor.holder, 'wei');
  assert.deepEqual(before.claims, [null, null, null]);
  const cancellation = page.waitForEvent('dialog').then(async dialog => {
    assert.match(dialog.message(), /信誉\+10/);
    await dialog.dismiss();
  });
  await Promise.all([button.click(), cancellation]);
  assert.deepEqual(await state(), before);
  const confirmation = page.waitForEvent('dialog').then(dialog => dialog.accept());
  await Promise.all([button.click(), confirmation]);
  const after = await state();
  assert.deepEqual(after, {
    identity: 'emperor', emperor: null, reputation: 50,
    relations: { shu: [35, 35], wu: [25, 25], nanman: [35, 35] },
    mandates: { wei: 28, shu: 12, wu: 12, nanman: 12 }, claims: ['punish_tyrant', 'overthrow_pretender', 'punish_tyrant'],
  });
  assert.match(await page.locator('#rightContent').innerText(), /已称帝/);
  assert.match(await page.locator('#rightContent').innerText(), /天子已废/);
  assert.equal(await button.count(), 0);
  await saveSlot(page, 1);
  page = await reopenSlot(page, 1);
  await page.locator("[onclick=\"switchTab('dip')\"]").click();
  assert.deepEqual(await state(), after);
  console.log('PASS enthronement gates, cancellation, confirmation, claims and persistence');
}

async function advance(page) {
  const turn = await page.evaluate(() => G.turn);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(turn => G.turn === turn + 1 && !document.getElementById('btnTurn').disabled, turn);
}

async function succession(page) {
  const fixture = await page.evaluate(() => {
    const names = { ruler: '曹操', heir: '曹丕', founder: '程昱', witness: '荀攸' };
    const generals = G.generals.wei;
    const find = name => generals.find(gen => gen.name === name);
    const qualifications = {
      ruler: getFactionRuler('wei'),
      heirClan: _isClanRoyalty(names.heir, 'wei'),
      founderClan: _isClanRoyalty(names.founder, 'wei'),
    };
    const rivals = generals.filter(gen => !Object.values(names).includes(gen.name));
    rivals.forEach(gen => { gen.cha = 1; });
    find(names.heir).cha = 70;
    find(names.founder).cha = 95;
    find(names.witness).cha = 20;
    G.genJoinSource[names.founder] = 'founding';
    G.genJoinSource[names.heir] = 'member';
    G.genLoyalty[names.witness] = 80;
    G.loyaltyAccum[names.witness] = 80;
    const appointment = Object.values(G.genPost).find(Boolean);
    window.successionRead = () => {
      const ruler = getFactionRuler('wei');
      return {
        ruler, rulerRoles: G.generals.wei.filter(gen => gen.role === 'ruler').map(gen => gen.name),
        previousRulerAlive: hasFacGen('wei', names.ruler),
        previousRulerInUnit: G.units.some(unit => unit.squads.some(squad => squad.genName === names.ruler)),
        deathScheduled: Object.hasOwn(G.genNaturalDeathTurn, names.ruler),
        prefect: G.cities.ye.prefect,
        strategist: G.factions.wei.strategist,
        heirPost: G.genPost[names.heir] ?? null,
        rulerLoyalty: G.genLoyalty[ruler],
        rulerAccum: G.loyaltyAccum[ruler],
        witnessLoyalty: G.genLoyalty[names.witness],
        witnessAccum: G.loyaltyAccum[names.witness],
        chronicle: G.genChronicle[ruler]?.at(-1)?.text,
      };
    };
    runAI = async () => {};
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.map(event => [event.id, 50]));
    Object.keys(G.genNaturalDeathTurn).forEach(name => { G.genNaturalDeathTurn[name] = G.turn + 50; });
    G.genNaturalDeathTurn[names.ruler] = G.turn + 2;
    const kill = killGen;
    killGen = (name, killerName, options) => {
      const witnessBefore = G.genLoyalty[names.witness];
      const officesBefore = [G.cities.ye.prefect, G.factions.wei.strategist, G.genPost[names.heir]];
      const result = kill(name, killerName, options);
      if (name === names.ruler) {
        window.naturalSuccession = { ...window.successionRead(), trigger: options?.trigger, witnessBefore, officesBefore };
      }
      return result;
    };
    return { names, qualifications, appointment };
  });
  const { names } = fixture;
  assert.deepEqual(fixture.qualifications, { ruler: names.ruler, heirClan: true, founderClan: false });
  assert.ok(fixture.appointment);
  await advance(page);
  const early = await page.evaluate(() => window.successionRead());
  assert.equal(early.ruler, names.ruler);
  assert.deepEqual(early.rulerRoles, [names.ruler]);
  assert.equal(early.previousRulerAlive, true);
  await page.evaluate(({ names, appointment }) => {
    G.cities.ye.prefect = names.heir;
    G.factions.wei.strategist = names.heir;
    G.genPost[names.heir] = appointment;
  }, fixture);
  await advance(page);
  const inherited = await page.evaluate(() => window.naturalSuccession);
  console.log('Natural succession:', JSON.stringify(inherited));
  assert.equal(inherited.trigger, 'natural_age');
  assert.equal(inherited.previousRulerAlive, false);
  assert.equal(inherited.previousRulerInUnit, false);
  assert.equal(inherited.ruler, names.heir);
  assert.deepEqual(inherited.rulerRoles, [names.heir]);
  assert.deepEqual(inherited.officesBefore, [names.heir, names.heir, fixture.appointment]);
  assert.equal(inherited.prefect, null);
  assert.equal(inherited.strategist, null);
  assert.equal(inherited.heirPost, null);
  assert.equal(inherited.rulerLoyalty, 100);
  assert.equal(inherited.rulerAccum, 100);
  assert.equal(inherited.witnessLoyalty, Math.max(0, inherited.witnessBefore - 5));
  assert.equal(inherited.witnessAccum, inherited.witnessLoyalty);
  assert.match(inherited.chronicle, /曹操薨逝.*曹丕以宗亲之身/);
  assert.equal(await page.locator('.fc.wei .fc-r').innerText(), names.heir);
  assert.equal(await page.evaluate(name => Object.hasOwn(G.genNaturalDeathTurn, name), names.ruler), false);
  await saveSlot(page, 1);
  page = await reopenSlot(page, 1);
  assert.deepEqual(await page.evaluate(() => [getFactionRuler('wei'), G.generals.wei.filter(gen => gen.role === 'ruler').map(gen => gen.name)]),
    [names.heir, [names.heir]]);
  assert.equal(await page.locator('.fc.wei .fc-r').innerText(), names.heir);
  console.log('PASS natural clan succession, offices, loyalty and persistence');
}

async function run(launch = launchGame) {
  for (const test of [enthronement, succession]) {
    const { browser, page } = await launch('../../audit/full');
    try {
      page.setDefaultTimeout(15000);
      await start(page);
      await test(page);
    } catch (error) {
      console.error(test.name, error);
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };

if (require.main === module) {
  run().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
