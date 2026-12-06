'use strict';

const assert = require('node:assert/strict');
const { CASES, prepare } = require('../../player_event_matrix');
const { launchGame } = require('../../visual_common');

async function inFixture(context, url, id, fid, baseline, usePage) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator(`[onclick="startAs('${fid}','214')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const fixture = await page.evaluate(prepare, { id, choiceIndex: baseline });
    const result = await usePage(page, fixture);
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await page.close();
  }
}

function state(page, { id, category, name }) {
  return page.evaluate(({ id, category, name }) => ({
    turn: G.turn,
    pending: G._pendingEvent?.def.id || null,
    queue: G._eventQueue.map(event => event.def.id),
    cooldown: G._eventCooldown[id] || 0,
    categoryCooldown: G._eventCatCooldown[category] || 0,
    fired: G._eventFired[id] ?? null,
    logs: G.logs.filter(({ msg }) => msg.includes(name + '——')).map(({ msg }) => msg),
    ceremony: !!document.getElementById('ceremonyModal'),
    queuedBattles: _pendingBattleConfirms.length,
    currentBattle: Boolean(_currentBattleConfirm),
  }), { id, category, name });
}

async function adjustFixture(page, id, index, officeVariant) {
  return page.evaluate(({ id, index, officeVariant }) => {
    const evt = G._pendingEvent;
    const { def, ctx, fid } = evt;
    let adjustment;
    if (officeVariant) {
      // Garrison commander already has troops. Attach an actual vacant office entry.
      const post = [...MIL_POSTS.tier3, ...CIV_POSTS.tier3].find(p =>
        !Object.values(G.genPost).includes(p.name));
      if (!post) throw Error('No vacant office for the commander');
      G.genPost[ctx.genName] = post.name;
      adjustment = 'give the qualifying commander a vacant office';
    } else if (id === 'gen_overpowered' && index === 1) {
      const tile = hexNeighbors(ctx.unit.hq, ctx.unit.hr).find(({ col, row }) =>
        ['plain', 'forest', 'hill'].includes(HEX_TERRAIN[hkey(col, row)]) &&
        !Object.values(CITY_MAP).some(c => c.q === col && c.r === row) &&
        !G.units.some(u => u.hq === col && u.hr === row));
      if (!tile) throw Error('No adjacent unoccupied land tile');
      ctx.unit.hq = tile.col;
      ctx.unit.hr = tile.row;
      ctx.unit.status = 'halt';
      adjustment = 'move the qualifying commander to nearby open land';
    }
    if (!adjustment) return null;
    const fresh = def.condition(fid);
    if (!fresh) throw Error('Adjusted state no longer qualifies for the original event');
    evt.ctx = { ...fresh, fid };
    _showEventToPlayer(evt);
    return adjustment;
  }, { id, index, officeVariant });
}
function prepareEffects({ id, index, officeVariant, fixedSupport }) {
  const { ctx, fid, def } = G._pendingEvent;
  const fac = G.factions[fid];
  const owned = Object.values(G.cities).filter(city => city.fac === fid);
  const city = ctx.city || G.cities[ctx.cityId];
  const clip = (value, min = 0, max = 100) => Math.max(min, Math.min(max, value));
  const bestLocal = () => ctx.localGentryGens.filter(gen =>
    !isResearchHost(fid, gen.name) && !hasChangedDutyThisTurn(gen.name)).sort((a, b) => b.pol - a.pol)[0]?.name;
  const relation = target => () => G.diplo[fid + '-' + target].rel;
  const gold = () => fac.res.gold;
  const checks = {};
  const expect = (name, read, project) => {
    const before = read();
    checks[name] = { before, read, expected: project(before) };
  };
  const same = value => value;
  const delta = amount => value => value + amount;
  const capped = amount => value => clip(value + amount);
  const goldDelta = amount => expect('gold', gold, delta(amount));
  const loyalty = name => () => G.genLoyalty[name];
  const morale = amount => expect('morale', () => city.morale, capped(amount));
  const promises = () => G._eventPromises.slice(window.eventPromiseStart);
  window.eventPromiseStart = G._eventPromises.length;

  // For the cross-turn audit, align each city with its county aggregate and
  // choose a value close to a consumer threshold. No effect or tick is mocked.
  let supportCities = [];
  let supportDelta;
  let initialSupport;
  if (id === 'gentry_pressure' && index === 2) {
    const states = FACTION_DEFS.find(f => f.id === ctx.facId).gentryStates;
    supportCities = owned.filter(c => states.includes(CITY_TO_STATE[c.id]));
    [supportDelta, initialSupport] = [-5, 61];
  } else if (id === 'humble_complaint' && index === 0) {
    supportCities = owned;
    [supportDelta, initialSupport] = [-3, 61];
  } else if (id === 'gentry_unrest' && index < 2) {
    supportCities = [city];
    [supportDelta, initialSupport] = [index === 0 ? 15 : 12, 29];
  } else if (id === 'refugee_influx' && index !== 1) {
    supportCities = [city];
    [supportDelta, initialSupport] = [index === 0 ? -3 : -5, 61];
  } else if (id === 'harvest_bounty' && index === 2) {
    supportCities = [city];
    [supportDelta, initialSupport] = [5, 58];
  } else if (id === 'reckless_trouble' && index === 1) {
    supportCities = [city];
    [supportDelta, initialSupport] = [-5, 61];
  }
  if (supportDelta !== undefined && !supportCities.length) throw Error('No affected city for the support audit');
  for (const target of supportCities) {
    if (!target.counties?.length) throw Error('No counties in ' + target.id);
    target.counties.forEach(county => { county.loyalty = initialSupport; });
    target.gentry = initialSupport;
    target.morale = 70;
    const projected = clip(initialSupport + supportDelta);
    expect(target.id + ':support', () => target.gentry, () => projected);
    expect(target.id + ':counties', () => target.counties.map(county => county.loyalty),
      values => fixedSupport ? values.map(value => clip(value + supportDelta)) : values);
  }
  const cityFields = (property, project) => expect(property, () => city[property], project);

  switch (id) {
    case 'gen_overpowered':
      if (officeVariant || index === 2) {
        goldDelta(officeVariant ? -300 : -200);
        const ambitious = getGenMeta(ctx.genName).values.includes('野心');
        expect('loyalty', loyalty(ctx.genName), capped(officeVariant && ambitious ? 3 : officeVariant ? 8 : 5));
      }
      break;
    case 'gentry_offer': {
      const bounds = STAGE_GENTRY_BOUNDS[getStage(fid)];
      const change = [8, 3, -8][index];
      const weights = city.counties.map(county => county.popShare);
      const countyLoyalty = () => city.counties.map(county => county.loyalty);
      const projected = countyLoyalty().map(value => clip(value + change, bounds.min, bounds.max));
      expect('countyLoyalty', countyLoyalty, () => projected);
      cityFields('gentry', () => Math.round(projected.reduce((sum, value, i) => sum + value * weights[i], 0) * 10) / 10);
      goldDelta(index === 2 ? 0 : 500);
      if (index === 1) cityFields('prefect', bestLocal);
      break;
    }
    case 'gentry_pressure': {
      const slots = getPostSlots(fid);
      const posts = getFacPosts(fid);
      const free = slots.mil[0] + slots.civ[0] - posts.filter(post => post.postDef.tier === 3).length;
      const open = [...MIL_POSTS.tier3, ...CIV_POSTS.tier3].filter(post =>
        !posts.some(used => used.postDef.name === post.name));
      if (index < 2) {
        const requested = index === 0 ? ctx.noOfficeGens : ctx.noOfficeGens.slice(0, 1);
        const appointed = free >= requested.length;
        const ends = requested.map((name, i) => appointed ? open[i].name : null);
        expect('offices', () => requested.map(name => G.genPost[name] ?? null), () => ends);
        expect('promises', promises, () => appointed ? [] : requested.map(genName => ({
          genName, fid, type: 'C2_office', promisedAt: G.turn, deadline: G.turn + 3, penalty: index === 0 ? -8 : -5,
        })));
        for (const [i, name] of ctx.noOfficeGens.entries()) {
          const gain = index === 0 ? 10 : i === 0 ? 8 : -5;
          expect(name + ':loyalty', loyalty(name), capped(gain + (ends[i] ? 8 : 0)));
        }
      } else if (index === 3) {
        expect('loyaltyDecay', () => G._factionLoyaltyDecay?.[ctx.facId + '_' + fid] ?? null,
          () => ({perTurn: -0.3, remaining: 12}));
      }
      break;
    }
    case 'humble_complaint':
      if (index === 0) {
        const avail = [...MIL_POSTS.tier3, ...CIV_POSTS.tier3].find(post =>
          !getFacPosts(fid).some(used => used.postDef.name === post.name));
        const name = ctx.complainerName;
        const appointed = avail && !hasChangedDutyThisTurn(name);
        expect('office', () => G.genPost[name] ?? null, () => appointed ? avail.name : null);
        expect('complainerLoyalty', loyalty(name), capped(appointed ? 26 : 18));
      } else if (index === 2) {
        ctx.humbleNoOffice.forEach(({ name }) => expect(name + ':loyalty', loyalty(name), capped(-3)));
      }
      break;
    case 'gentry_unrest':
      if (index === 0) { goldDelta(-400); morale(5); }
      if (index === 1) cityFields('prefect', bestLocal);
      if (index === 2) expect('promises', promises, () => [{
        genName: '_city_' + city.id, fid, type: 'C4_unrest', promisedAt: G.turn, deadline: G.turn + 6,
        penalty: 0, _c4data: { cityId: city.id },
      }]);
      break;
    case 'bronze_tower':
      if (index === 1) expect('wuRelation', relation('wu'), value => clip(value + 20, -100));
      if (index !== 0) goldDelta(0);
      break;
    case 'scout_report':
      if (index !== 0) {
        goldDelta(index === 2 ? -200 : 0);
        expect('scoutBonus', () => ctx.unit._scoutBonus ?? null,
          value => index === 2 ? { radius: 3, expiresAt: G.turn + 2, precise: true } : value);
      }
      break;
    case 'supply_crisis':
      if (index === 1) {
        expect('rations', () => ctx.unit._extraRations ?? 0, same);
        expect('squadMorale', () => ctx.unit.squads.map(squad => squad.morale), values => values.map(capped(10)));
      }
      break;
    case 'envoy_visit':
      if (index === 1) expect('relation', relation(ctx.targetFid), value => clip(value + 5, -100));
      if (index !== 0) goldDelta(0);
      break;
    case 'distant_alliance':
      if (index === 1) {
        goldDelta(0);
        expect('threat', () => G._threatBonus?.[ctx.allyFid]?.[ctx.enemyFid] ?? 0, same);
        expect('relation', () => G.diplo[ctx.allyFid + '-' + ctx.enemyFid].rel, same);
      }
      break;
    case 'three_kingdoms_settled':
      if (index === 1) expect('populationQuality', () => owned.map(c => c.popQuality),
        values => values.map(value => clip((value || 80) + 5)));
      break;
    case 'scholar_visit':
      if (index === 1) {
        goldDelta(-200);
        cityFields('popQuality', value => clip((value || 80) + 8));
      }
      if (index === 2) {
        goldDelta(-50);
        expect('reputation', () => G.reputation[fid], capped(3));
      }
      break;
    case 'refugee_influx':
      if (index === 0) {
        cityFields('pop', value => Math.floor(value * 1.08));
        morale(-3);
      } else if (index === 1) {
        morale(2);
        expect('reputation', () => G.reputation[fid], capped(-2));
        cityFields('pop', same);
      } else {
        const cap = garrisonCap(city);
        cityFields('pop', value => Math.floor(value * 1.03));
        cityFields('garrison', value => Math.min(cap, (value || 0) + 500));
        morale(-5);
      }
      break;
    case 'harvest_bounty':
      if (index !== 1) {
        expect('grainBonus', () => city._grainBonus || 0, delta(0.15));
        cityFields('storage', value => Math.floor(value * (index === 0 ? 0.85 : 0.90)));
        if (index === 2) morale(5);
        else {
          const { q, r } = CITY_MAP[city.id];
          const nearby = G.units.filter(unit => unit.fac === fid && getUnitTroops(unit) > 0 &&
            hexDist(unit.hq, unit.hr, q, r) <= 2);
          expect('nearbyMorale', () => nearby.flatMap(unit => unit.squads.map(squad => squad.morale)),
            values => values.map(capped(10)));
        }
      }
      break;
    case 'reckless_trouble':
      if (index === 1) {
        goldDelta(0);
        morale(-3);
        expect('loyalty', loyalty(ctx.genName), capped(5));
      }
      break;
    case 'anti_corruption':
      if (index !== 0) {
        const start = G.courtDecrees?.length ?? 0;
        expect('decrees', () => G.courtDecrees?.slice(start) ?? [], () => index === 1 ? [{
          fid, buffKey: 'corruptReduce', effectVal: -0.05, name: '重用士族治腐', proposer: ctx.genName, expiresAt: G.turn + 9,
        }] : []);
        expect('ethosCivil', () => fac.ethos.civil, delta(index === 1 ? -1 : 2));
      }
      break;
    case 'juxiaolian':
      if (index === 1) {
        const gentry = G.generals[fid].filter(gen => gen.role !== 'ruler' && GEN_TAGS[gen.name]?.origin === 'gentry');
        expect('factionMod', () => gentry.map(gen => G.genFactionMod?.[gen.name] ?? 0),
          values => values.map(value => clip(value - 2, -20, 20)));
        expect('recruitBonus', () => G._juxiaolianBonus?.[fid] ?? 0, same);
      }
      break;
  }

  if (supportCities.length) {
    _showEventToPlayer({ ...G._pendingEvent, def });
  }
  window.readEventEffects = () => Object.fromEntries(Object.entries(checks)
    .map(([key, { read, ...values }]) => [key, { ...values, actual: read() }]));
  return supportCities.map(city => ({ id: city.id, initialSupport }));
}

async function assertNextTurnSupport(page, cities, beforeTurn, fixedSupport) {
  const cityIds = cities.map(({ id }) => id);
  await page.evaluate(cities => {
    const cityIds = cities.map(({ id }) => id);
    const tracked = new Set(cityIds);
    const reference = Object.fromEntries(cities.map(({ id, initialSupport }) => [id, initialSupport]));
    const trace = window.eventSupportTrace = {};
    const read = city => ({
      support: city.gentry,
      counties: city.counties.map(({ popShare, loyalty }) => ({ popShare, loyalty })),
    });
    const originalMorale = processMorale;
    processMorale = function(city) {
      if (!tracked.has(city.id)) return originalMorale(city);
      const withoutCityWrite = { ...city, gentry: reference[city.id] };
      originalMorale(withoutCityWrite);
      originalMorale(city);
      trace[city.id] = {
        readForMorale: city.gentry,
        moraleFromCityWrite: Number((city.morale - withoutCityWrite.morale).toFixed(4)),
      };
    };
    const originalCorruption = calcCityCorruption;
    calcCityCorruption = function(city, count) {
      const actual = originalCorruption(city, count);
      const record = trace[city.id];
      if (record && !record.beforeAggregate && record.corruptionFromCityWrite === undefined) {
        const withoutCityWrite = originalCorruption({ ...city, gentry: reference[city.id] }, count);
        const { gold } = getCityProd(city);
        record.corruptionFromCityWrite = Number((actual - withoutCityWrite).toFixed(4));
        record.goldLostFromCityWrite = Math.floor(gold * actual) - Math.floor(gold * withoutCityWrite);
      }
      return actual;
    };
    const originalGentry = processGentry;
    processGentry = function() {
      for (const id of cityIds) trace[id].beforeAggregate = read(G.cities[id]);
      originalGentry();
      for (const id of cityIds) trace[id].afterAggregate = read(G.cities[id]);
    };
    // Keep chance-driven events out of the controlled one-turn comparison.
    Math.random = () => 0.99;
  }, cities);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(cityIds => cityIds.every(id => window.eventSupportTrace[id]?.afterAggregate) &&
    !document.getElementById('btnTurn').disabled, cityIds);
  const { turn, trace } = await page.evaluate(() => ({ turn: G.turn, trace: window.eventSupportTrace }));
  assert.equal(turn, beforeTurn + 1);
  const moraleModifier = support => support >= 80 ? 0.3 : support >= 60 ? 0.1 : support >= 40 ? 0 :
    support >= 20 ? -0.3 : -0.6;
  for (const { id: cityId, initialSupport } of cities) {
    const record = trace[cityId];
    const { beforeAggregate, afterAggregate } = record;
    const weighted = Math.round(afterAggregate.counties.reduce((total, county) =>
      total + county.loyalty * county.popShare, 0) * 10) / 10;
    assert.equal(afterAggregate.support, weighted, cityId);
    assert.equal(beforeAggregate.support, record.readForMorale, cityId);
    assert.equal(record.moraleFromCityWrite,
      Number((moraleModifier(record.readForMorale) - moraleModifier(initialSupport)).toFixed(4)), cityId);
    assert.ok(Number.isFinite(record.corruptionFromCityWrite), cityId);
    if (!fixedSupport) assert.notEqual(afterAggregate.support, beforeAggregate.support, cityId);
  }
  return trace;
}


async function assertColdRead(page, cities, slot, expectCountyAggregate) {
  const read = cityIds => ({
    turn: G.turn,
    pending: G._pendingEvent?.def.id ?? null,
    cities: cityIds.map(id => {
      const { gentry, counties, morale, storage, _grainBonus } = G.cities[id];
      return { id, gentry, morale, storage, grainBonus: _grainBonus,
        counties: counties.map(({ loyalty, popShare }) => ({ loyalty, popShare })) };
    }),
  });
  const cityIds = cities.map(({ id }) => id);
  const expected = await page.evaluate(read, cityIds);
  assert.equal(await page.evaluate(slot => saveToSlot(slot), slot), true);
  const reopened = await page.context().newPage();
  const errors = [];
  reopened.on('pageerror', error => errors.push(error.message));
  reopened.on('dialog', dialog => dialog.accept());
  try {
    await reopened.goto(page.url(), { waitUntil: 'domcontentloaded' });
    await reopened.locator('#tsLoadBtn').click();
    await reopened.locator(`.save-slot[data-slot="${slot}"]`).click();
    await reopened.locator('#spBtnAction').click();
    await reopened.locator('#saveOverlay').waitFor({ state: 'detached' });
    const actual = await reopened.evaluate(read, cityIds);
    const projected = structuredClone(expected);
    if (expectCountyAggregate) {
      for (const city of projected.cities) {
        city.gentry = Math.round(city.counties.reduce((sum, county) => sum + county.loyalty * county.popShare, 0) * 10) / 10;
      }
    }
    assert.deepEqual(actual, projected);
    assert.deepEqual(errors, []);
    return { saved: expected, reopened: actual };
  } finally {
    await reopened.close();
  }
}

async function compareSupportControl(context, url, id, fid, baseline, index, fixedSupport, actual) {
  const control = await inFixture(context, url, id, fid, baseline, async page => {
    const cities = await page.evaluate(prepareEffects, { id, index, fixedSupport });
    await page.locator(`#eventModal [onclick="resolveEventChoice(${index})"]`).click();
    // Keep the chosen option's population, food and morale effects. Revert only
    // the support intervention before advancing the otherwise identical fixture.
    const turn = await page.evaluate(cities => {
      for (const { id, initialSupport } of cities) {
        G.cities[id].gentry = initialSupport;
        G.cities[id].counties.forEach(county => { county.loyalty = initialSupport; });
      }
      return G.turn;
    }, cities);
    return assertNextTurnSupport(page, cities, turn, true);
  });
  const difference = id === 'harvest_bounty' ? 5 : -5;
  return Object.fromEntries(Object.entries(actual).map(([cityId, observed]) => {
    const testSupport = observed.afterAggregate.support;
    const controlSupport = control[cityId].afterAggregate.support;
    const resultingDifference = Number((testSupport - controlSupport).toFixed(1));
    assert.equal(resultingDifference, fixedSupport ? difference : 0, id + ' / ' + cityId);
    return [cityId, { testSupport, controlSupport, resultingDifference }];
  }));
}

async function assertCappedPreview(context, url, fid, baseline, otherCounties, expected) {
  return inFixture(context, url, 'harvest_bounty', fid, baseline, async page => {
    const prior = await page.evaluate(otherCounties => {
      const evt = G._pendingEvent;
      const { city } = evt.ctx;
      city.counties.forEach((county, index) => { county.loyalty = index === 0 ? 100 : otherCounties; });
      city.gentry = _aggregateGentry(city);
      _showEventToPlayer(evt);
      return { id: city.id, support: city.gentry };
    }, otherCounties);
    const option = page.locator('#eventModal [onclick="resolveEventChoice(2)"]');
    const display = await option.innerText();
    assert.ok(display.includes(`豪族+${expected}`), display);
    await option.click();
    const after = await page.evaluate(id => G.cities[id].gentry, prior.id);
    assert.equal(after, 100);
    const actualDifference = Number((after - prior.support).toFixed(1));
    assert.equal(actualDifference, expected);
    return { city: prior.id, display, previous: prior.support, after, actualDifference };
  });
}

async function main(launch = launchGame) {
  const { browser, context, page: title } = await launch('../../audit/full/event-options-browser');
  const url = title.url();
  const selected = process.env.PR_EVENT_OPTION_ID ? CASES.filter(([id]) => id === process.env.PR_EVENT_OPTION_ID) : CASES;
  assert.ok(selected.length, 'No matching event definitions');
  const fixedSupport = process.env.PR_EVENT_SUPPORT_FIXED !== '0';
  const report = { fixedSupport, definitions: selected.length, shown: 0, original: 0, clicked: 0, blocked: [], failures: [], options: [], variants: 0, immediateAlternativeEffects: 0, immediateBaselineEffects: 0, immediateVariantEffects: 0, nextTurnSupportCases: 0, coldReads: 0, pairedControls: 0 };
  try {
    const playerOnlyIds = await title.evaluate(() => EVENT_DEFS.filter(def => def.playerOnly).map(def => def.id));
    assert.deepEqual(CASES.map(([id]) => id).sort(), playerOnlyIds.sort());
    for (const [id, fid, , baseline = 0] of selected) {
      let catalog;
      await inFixture(context, url, id, fid, baseline, async (page, fixture) => {
        const modal = page.locator('#eventModal');
        assert.equal(await modal.isVisible(), true);
        assert.ok((await modal.locator('#eventModalTitle').textContent()).includes(fixture.name));
        catalog = await page.evaluate(() => {
          const { def, ctx } = G._pendingEvent;
          return def.choices(ctx).map(({ label, disabled }) => ({ label, disabled: Boolean(disabled) }));
        });
        assert.equal(catalog.length, fixture.optionCount);
        assert.equal(await modal.locator('[onclick^="resolveEventChoice"]').count(), catalog.length);
      });
      report.shown += catalog.length;
      report.original++;
      const alternatives = catalog.map((option, index) => ({ ...option, index })).filter(option => option.index !== baseline);
      if (id === 'gen_overpowered') alternatives.push({ index: 0, label: '① 赐金安抚', officeVariant: true });
      if (['gentry_pressure', 'gentry_unrest', 'refugee_influx'].includes(id)) {
        alternatives.push({ ...catalog[baseline], index: baseline, original: true });
      }
      for (const option of alternatives) {
        const { index, officeVariant = false } = option;

        const record = { id, index, label: option.label, ...(option.original ? { original: true } : {}) };
        try {
          const result = await inFixture(context, url, id, fid, baseline, async (page, fixture) => {
            const modal = page.locator('#eventModal');
            const button = modal.locator(`[onclick="resolveEventChoice(${index})"]`);
            const disabled = () => button.evaluate(el => getComputedStyle(el).pointerEvents === 'none');
            const initiallyDisabled = await disabled();
            if (!officeVariant) assert.equal(initiallyDisabled, option.disabled);
            if (initiallyDisabled || officeVariant) {
              record.adjustment = await adjustFixture(page, id, index, officeVariant);
            }
            assert.equal((await button.locator('div').first().textContent()).trim(), option.label);
            if (await disabled()) {
              return { ...record, reason: (await button.innerText()).trim(), officeVariant };
            }
            const supportCities = await page.evaluate(prepareEffects, { id, index, officeVariant, fixedSupport });
            const fields = { id, name: fixture.name, category: fixture.category };
            const before = await state(page, fields);
            assert.equal(before.pending, id);
            assert.deepEqual(before.queue, []);
            await button.click();
            assert.equal(await modal.isVisible(), false);
            const after = await state(page, fields);
            assert.equal(after.turn, before.turn);
            assert.equal(after.pending, null);
            assert.deepEqual(after.queue, []);
            assert.equal(after.cooldown, fixture.cooldown);
            assert.equal(after.categoryCooldown, 3);
            assert.equal(after.fired, fixture.oneTime ? before.turn : null);
            if (id === 'enemy_starving') assert.equal(after.currentBattle, index === 1);
            assert.deepEqual(after.logs.slice(0, before.logs.length), before.logs);
            assert.equal(after.logs.length, before.logs.length + 1);
            assert.ok(after.logs.at(-1).endsWith('——' + option.label));
            const effects = await page.evaluate(() => window.readEventEffects());
            for (const [field, { actual, expected }] of Object.entries(effects)) {
              assert.deepEqual(actual, expected, id + ' option ' + index + ' / ' + field);
            }
            const coldReadSample = id === 'harvest_bounty' && index === 2;
            const immediateColdRead = supportCities.length ? await assertColdRead(page, supportCities, 1, !fixedSupport) : undefined;
            const nextTurnSupport = supportCities.length ?
              await assertNextTurnSupport(page, supportCities, after.turn, fixedSupport) : undefined;
            const nextTurnColdRead = coldReadSample ? await assertColdRead(page, supportCities, 2) : undefined;
            return {
              ...record, ceremony: after.ceremony, queuedBattles: after.queuedBattles, currentBattle: after.currentBattle,
              ...(Object.keys(effects).length ? { effects } : {}), nextTurnSupport, immediateColdRead, nextTurnColdRead,
            };
          });
          if (result.reason) {
            report.blocked.push(result);
          } else {
            if (result.nextTurnSupport && index === 2 && ['harvest_bounty', 'refugee_influx'].includes(id)) {
              result.supportControl = await compareSupportControl(
                context, url, id, fid, baseline, index, fixedSupport, result.nextTurnSupport);
              report.pairedControls++;
            }
            report.options.push(result);
            if (officeVariant) report.variants++;
            else if (!option.original) report.clicked++;
            if (result.effects) {
              if (option.original) report.immediateBaselineEffects++;
              else if (officeVariant) report.immediateVariantEffects++;
              else report.immediateAlternativeEffects++;
            }
            if (result.nextTurnSupport) report.nextTurnSupportCases++;
            if (result.immediateColdRead) report.coldReads++;
            if (result.nextTurnColdRead) report.coldReads++;
          }
        } catch (error) {
          report.failures.push({ ...record, officeVariant, error: error.stack });
        }
      }
    }
    const harvest = selected.find(([id]) => id === 'harvest_bounty');
    if (fixedSupport && harvest) {
      report.cappedHarvestPreviews = [
        await assertCappedPreview(context, url, harvest[1], harvest[3], 98, 1.4),
        await assertCappedPreview(context, url, harvest[1], harvest[3], 100, 0),
      ];
    }
    console.log(JSON.stringify(report, null, 2));
    assert.deepEqual(report.failures, []);
    const counts = [report.blocked, report.failures];
    const skipped = counts.flat().filter(option => !option.officeVariant && !option.original).length;
    assert.equal(report.shown, report.original + report.clicked + skipped);
    if (selected.length === CASES.length) {
      assert.deepEqual([report.shown, report.original, report.clicked, report.variants], [73, 27, 46, 1]);
      assert.deepEqual([
        report.immediateAlternativeEffects, report.immediateBaselineEffects, report.immediateVariantEffects,
        report.nextTurnSupportCases, report.coldReads, report.pairedControls,
      ], [29, 3, 1, 8, 9, 2]);
    }

  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { run: main };
