'use strict';

const assert = require('node:assert/strict');
const { CASES, prepare } = require('../../player_event_matrix');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

const options = {
  bronze_tower: [1, 2],
  chu_shi_biao: [1],
  scout_report: [1, 2],
  lure_ambush: [1],
  envoy_visit: [1, 2],
  distant_alliance: [1],
  three_kingdoms_settled: [1],
  propaganda_war: [1],
};

function read(page, target) {
  return page.evaluate(({ fid, links, unitIds }) => ({
    gold: G.factions[fid].res.gold,
    links: Object.fromEntries(links.map(key => [key, {
      rel: G.diplo[key].rel,
      status: G.diplo[key].status,
      declared: G.diplo[key]._warDeclaredTurn ?? null,
      cooldown: G['_diploCD_' + key.replace('-', '_')] ?? 0,
    }])),
    loyalty: { ...G.genLoyalty },
    accumulated: { ...G.loyaltyAccum },
    quality: Object.fromEntries(Object.values(G.cities).map(city => [city.id, city.popQuality])),
    units: Object.fromEntries(G.units.filter(u => unitIds.includes(u.id)).map(u =>
      [u.id, { scout: u._scoutBonus ?? null, status: u.status, ambush: u._advisedAmbush ?? null }])),
    morale: Object.fromEntries(G.units.filter(u => u.fac === fid).map(u =>
      [u.id, u.squads.map(squad => squad.morale)])),
    threat: structuredClone(G._threatBonus ?? {}),
    reputation: G.reputation[fid],
    strategy: G.factions[fid].ethos.strategy,
  }), target);
}

function expectedOutcome(before, target, id, index) {
  const expected = structuredClone(before);
  const changeLoyalty = (name, delta) => {
    if (!delta || before.loyalty[name] === undefined) return;
    const loyalty = Math.max(0, Math.min(100, expected.loyalty[name] + delta));
    expected.loyalty[name] = expected.accumulated[name] = loyalty;
  };

  switch (id) {
    case 'bronze_tower':
      if (index === 1) {
        expected.links['wei-wu'].rel += 20;
        expected.links['wu-wei'].rel += 20;
      }
      break;
    case 'chu_shi_biao':
      changeLoyalty('诸葛亮', -5);
      for (const { name, loyal, combat } of target.generals) {
        changeLoyalty(name, (loyal ? -5 : 0) + ({ hawk: -5, dove: 3 }[combat] ?? 0));
      }
      break;
    case 'scout_report':
      if (index === 2) {
        expected.gold -= 200;
        expected.units[target.unitId].scout = { radius: 3, expiresAt: target.turn + 2, precise: true };
      }
      break;
    case 'envoy_visit': {
      const pair = [`${target.fid}-${target.other}`, `${target.other}-${target.fid}`];
      for (const key of pair) {
        const edge = expected.links[key];
        edge.rel += index === 1 ? 5 : -60;
        if (index === 2) Object.assign(edge, { status: 'enemy', declared: target.turn, cooldown: 15 });
      }
      if (index === 2) {
        for (const [unitId, morale] of Object.entries(before.morale)) {
          expected.morale[unitId] = morale.map(value => Math.min(100, value + 5));
        }
      }
      break;
    }
    case 'three_kingdoms_settled':
      for (const id of target.cities) expected.quality[id] = Math.min(100, before.quality[id] + 5);
      break;
    case 'propaganda_war':
      changeLoyalty(target.speaker, -3);
      expected.strategy -= 1;
      break;
  }
  return expected;
}

async function run(context, url, id, index) {
  const [, fid] = CASES.find(([event]) => event === id);
  let page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator(`[onclick="startAs('${fid}','214')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    await page.evaluate(prepare, { id, choiceIndex: 0 });
    const target = await page.evaluate(({ id, index, zeroQuality }) => {
      const event = G._pendingEvent;
      const { ctx, def, fid } = event;
      if (id === 'bronze_tower') {
        G.diplo['wei-wu'].rel = 35;
        G.diplo['wu-wei'].rel = 25;
      }
      if (id === 'three_kingdoms_settled') {
        const [first, second] = Object.values(G.cities).filter(city => city.fac === fid);
        first.popQuality = 98;
        if (zeroQuality) {
          // Drive the real same-turn plague spread from a controlled adjacent city.
          ensureCityNeighbors();
          const source = Object.values(G.cities).find(city =>
            city.fac !== 'rebel' && G._cityNeighbors[city.id].includes(second.id));
          if (!source) throw new Error('No plague source adjacent to the controlled city');
          for (const cityId of G._cityNeighbors[source.id]) {
            if (cityId !== second.id) G.cities[cityId]._plague = { turn: G.turn, hopsLeft: 0 };
          }
          second.popQuality = 20;
          source._plague = { turn: G.turn, hopsLeft: 1 };
          processPlagueSpreads();
          if (second.popQuality !== 5) throw new Error('Plague spread did not reduce population quality to five');
          G.turn = 82; // First summer turn after the 72-turn event threshold.
          G.seasonIdx = SEASONS.indexOf('夏');
          const plague = EVENT_DEFS.find(def => def.id === 'plague');
          const ownCities = Object.values(G.cities).filter(city => city.fac === fid);
          const random = Math.random;
          const rolls = [0, (ownCities.indexOf(second) + 0.5) / ownCities.length];
          Math.random = () => rolls.shift();
          const plagueContext = plague.condition(fid);
          Math.random = random;
          if (plagueContext.city !== second) throw new Error('Plague selected another city');
          G._eventQueue.unshift(event);
          G._pendingEvent = null;
          _showEventToPlayer({ def: plague, fid, ctx: { ...plagueContext, fid }, forPlayer: true });
        }
      }
      if (id === 'scout_report') {
        G.factions[fid].res.gold = 199;
        if (!def.choices(ctx)[2].disabled) throw new Error('Spy is enabled with insufficient funds');
        G.factions[fid].res.gold = 200;
        const advisor = GEN_MAP[ctx.advisorName];
        advisor.int = 70;
        ctx.bestInt = 70;
        if (!def.choices(ctx)[2].disabled) throw new Error('Spy is enabled at exactly 70 intelligence');
        advisor.int = 71;
        ctx.bestInt = 71;
      }
      if (!zeroQuality) _showEventToPlayer(event);
      if (def.choices(ctx)[index].disabled) throw new Error('Fixture choice disabled');
      return {
        zeroCityId: zeroQuality ? Object.values(G.cities).filter(city => city.fac === fid)[1].id : null,
        fid, turn: G.turn, other: ctx.targetFid, speaker: ctx.genName, unitId: ctx.unit?.id,
        links: id === 'envoy_visit' && index === 2 ? [`${fid}-${ctx.targetFid}`, `${ctx.targetFid}-${fid}`] : Object.keys(G.diplo),
        unitIds: G.units.map(u => u.id),
        cities: Object.values(G.cities).filter(city => city.fac === fid).map(city => city.id),
        generals: G.generals[fid].filter(gen => gen.role !== 'ruler').map(({ name }) =>
          ({ name, loyal: getGenMeta(name).values.includes('汉室死忠'), combat: GEN_TAGS[name]?.combat })),
      };
    }, { id, index, zeroQuality: process.argv.includes('--zero-quality') });
    if (target.zeroCityId) {
      await page.locator('#eventModal [onclick="resolveEventChoice(2)"]').click();
      assert.equal((await read(page, target)).quality[target.zeroCityId], 0);
      await page.waitForFunction(() => G._pendingEvent?.def.id === 'three_kingdoms_settled');
    }
    const before = await read(page, target);
    await page.locator(`#eventModal [onclick="resolveEventChoice(${index})"]`).click();
    assert.equal(await page.locator('#eventModal').isVisible(), false);
    const after = await read(page, target);
    const expected = expectedOutcome(before, target, id, index);
    // No-claim declaration also reduces reputation and shifts strategy.
    if (id === 'envoy_visit' && index === 2) {
      expected.reputation -= 12;
      expected.strategy += 6;
    }
    assert.deepEqual(after, expected);

    if (id === 'scout_report' && index === 2) {
      await saveSlot(page, 1);
      page = await reopenSlot(page, 1);
      assert.deepEqual((await read(page, target)).units[target.unitId].scout, after.units[target.unitId].scout);
      const expiry = await page.evaluate(unitId => {
        const originalTurn = G.turn;
        const unit = G.units.find(u => u.id === unitId);
        const radius = () => getUnitVisionRadius(unit);
        const initial = radius();
        G.turn++;
        const next = radius();
        G.turn++;
        const expired = radius();
        G.turn = originalTurn;
        return [initial, next, expired];
      }, target.unitId);
      assert.equal(expiry[1], expiry[0]);
      assert.equal(expiry[2], expiry[1] - 3);
    }
    assert.deepEqual(errors, []);
    console.log(`${id} ${index + 1} passed`);
  } finally {
    await page.close();
  }
}

(async () => {
  const { browser, context, page } = await launchGame('../../audit/full/r3-diplomatic-effects-browser');
  try {
    for (const [id, choices] of Object.entries(options)) {
      if (process.argv[2] && process.argv[2] !== id) continue;
      for (const index of choices) await run(context, page.url(), id, index);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
