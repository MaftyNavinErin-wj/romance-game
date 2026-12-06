'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

const expected = {
  drought: [
    { storage: 600, morale: 68, gentry: 65, civil: -3 },
    { storage: 850, morale: 58, gentry: 45, civil: 4, power: 2 },
    { pop: 9500, morale: 62, storage: 800, civil: 2 },
  ],
  plague: [
    { gold: 1700, pop: 9600, morale: 65, quality: 75, gentry: 63, civil: -3 },
    { gold: 1850, pop: 9400, morale: 60, quality: 70, military: 3, civil: 2 },
    { pop: 9200, morale: 55, quality: 65, civil: 3, plague: 2 },
  ],
  flood: [
    { gold: 1800, storage: 950, morale: 67, gentry: 55, civil: -3 },
    { pop: 9000, morale: 65, civil: 3, power: 2 },
    { morale: 62, storage: 900, civil: 2 },
  ],
  horse_trader: [{ gold: 1200, horses: 250 }, { gold: 1600, horses: 170 }, {}],
  quanjin_biao: [{ mandate: 45, reputation: 55, warlord: 3, han: -4 },
    { mandate: 27, warlord: -2, han: 2 }],
  return_emperor: [{ mandate: 20, reputation: 65, warlord: -3, han: 4 },
    { mandate: 33, han: -3 }],
  flood_siege: [{ decay: 0.5, pop: 9000, morale: 55, reputation: 57, civil: 5 }, {}],
};

async function setFixture(page, id, { route = 'player', gold = 2000, clinic = 0, emperor = true } = {}) {
  return page.evaluate(({ id, route, gold, clinic, emperor }) => {
    window.restoreSharedAudit?.();
    if (!window.baseSharedAuditUnits) window.baseSharedAuditUnits = [...G.units];
    G.units = [...window.baseSharedAuditUnits];
    const fid = route === 'ai' ? 'shu' : G.playerFac;
    const fac = G.factions[fid];
    const cities = Object.values(G.cities);
    const city = id === 'flood'
      ? cities.find(c => c.fac === fid && CITY_MAP[c.id].r > 27)
      : id === 'flood_siege'
        ? cities.find(c => c.fac !== fid && hexNeighbors(CITY_MAP[c.id].q, CITY_MAP[c.id].r)
          .some(nb => {
            const terrain = HEX_TERRAIN[hkey(nb.col, nb.row)] || '';
            return WATER_TERRAINS.has(terrain) || terrain === 'river';
          }))
        : cities.find(c => c.fac === fid && (id !== 'drought' || CITY_MAP[c.id].r < 19));
    if (!city) throw new Error('缺少合格城市 ' + id);
    const season = id === 'drought' ? '秋' : '夏';
    G.seasonIdx = SEASONS.indexOf(season);
    const previousCity = { ...city, buildings: city.buildings };
    Object.assign(city, { storage: 1000, pop: 10000, morale: 70, gentry: 60,
      counties: city.counties?.map(county => ({ ...county, loyalty: 60 })),
      popQuality: 80, siegeDecay: 0.1, _plague: undefined,
      buildings: { ...city.buildings, clinic } });
    const prevFac = {};
    for (const candidate of getScenarioFactions()) {
      prevFac[candidate] = G.factions[candidate]._eliminated;
      G.factions[candidate]._eliminated = candidate !== fid;
    }
    window.restoreSharedAudit = () => {
      Object.assign(city, previousCity);
      for (const [candidate, eliminated] of Object.entries(prevFac)) {
        G.factions[candidate]._eliminated = eliminated;
      }
    };
    fac.res.gold = gold;
    fac.res.horses = 100;
    Object.assign(fac.ethos, { mandate: 30, civil: 0, military: 0, power: 0 });
    G.reputation[fid] = 60;
    if (G.emperor) G.emperor.holder = emperor ? fid : null;
    if (id === 'flood_siege') {
      const unit = createUnit({ fac: fid, spawnCityId: city.id,
        squads: [{ genName: '贾诩', type: 'light', troops: 1000 }] });
      unit.status = 'siege';
      unit.siegeTarget = city.id;
      G.units = [unit];
    }
    const officials = (G.generals[fid] || []).filter(g => g.role !== 'ruler');
    const warlord = officials.find(g => GEN_TAGS[g.name]?.politics === 'warlord');
    const han = officials.find(g => GEN_TAGS[g.name]?.politics === 'uniHan');
    G.genFactionMod ||= {};
    for (const official of [warlord, han]) {
      if (official) G.genFactionMod[official.name] = 0;
    }
    window.sharedAuditRead = () => ({
      storage: city.storage, pop: city.pop, morale: city.morale, gentry: city.gentry,
      quality: city.popQuality, plague: city._plague?.hopsLeft ?? null, decay: city.siegeDecay,
      gold: fac.res.gold, horses: fac.res.horses, mandate: fac.ethos.mandate,
      civil: fac.ethos.civil, power: fac.ethos.power, military: fac.ethos.military,
      reputation: G.reputation[fid], warlord: G.genFactionMod[warlord?.name] ?? null,
      han: G.genFactionMod[han?.name] ?? null,
    });
    G._eventQueue = [];
    G._pendingEvent = null;
    document.getElementById('eventModal').style.display = 'none';
    G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(def => def.id !== id).map(def => [def.id, 1]));
    G._eventCatCooldown = {};
    G._eventFired = {};
    const def = EVENT_DEFS.find(def => def.id === id);
    const originalRandom = Math.random;
    _fastForward = route === 'fast';
    const before = window.sharedAuditRead();
    try {
      // Control the roll, then direct a same-faction city roll to the fixture city.
      const cityCandidates = cities.filter(c => c.fac === fid &&
        (id === 'drought' ? CITY_MAP[c.id].r < 19 : id === 'flood' ? CITY_MAP[c.id].r > 27 : true));
      let calls = 0;
      Math.random = () => calls++ === 1 && ['drought', 'plague', 'flood'].includes(id)
        ? (cityCandidates.indexOf(city) + 0.5) / cityCandidates.length : 0;
      rollEventsV2();
    } finally {
      _fastForward = false;
      Math.random = originalRandom;
    }
    return { before, after: window.sharedAuditRead(), city: city.id, fid,
      pending: G._pendingEvent?.def.id ?? null, selectedCity: G._pendingEvent?.ctx.city?.id ?? null,
      cooldown: G._eventCooldown[id] ?? null, expectedCooldown: def.cooldown, oneTime: def.oneTime ?? false };
  }, { id, route, gold, clinic, emperor });
}

const choice = (page, index) => page.locator(`#eventModalBody [onclick="resolveEventChoice(${index})"]`);
const read = page => page.evaluate(() => window.sharedAuditRead());

async function clickChoice(page, id, index, values, options) {
  const fixture = await setFixture(page, id, options);
  assert.equal(fixture.pending, id);
  assert.deepEqual(fixture.after, fixture.before);
  if (fixture.selectedCity) assert.equal(fixture.selectedCity, fixture.city);
  assert.equal(await page.locator('#eventModalBody [onclick^="resolveEventChoice"]').count(), expected[id].length);
  const label = (await choice(page, index).innerText()).split('\n')[0];
  await choice(page, index).click();
  await page.locator('#eventModal').waitFor({ state: 'hidden' });
  const state = await page.evaluate(id => ({
    pending: G._pendingEvent, queued: G._eventQueue.length, cooldown: G._eventCooldown[id],
    category: G._eventCatCooldown[EVENT_DEFS.find(d => d.id === id).category],
    categoryExpected: EVENT_CAT_COOLDOWN, fired: G._eventFired[id] ?? null, turn: G.turn,
    values: window.sharedAuditRead(),
  }), id);
  assert.equal(state.pending, null);
  assert.equal(state.queued, 0);
  assert.equal(state.cooldown, fixture.expectedCooldown);
  assert.equal(state.category, state.categoryExpected);
  assert.equal(state.fired, fixture.oneTime ? state.turn : null);
  const changed = Object.fromEntries(Object.entries(state.values).filter(([key, value]) => value !== fixture.before[key]));
  console.log(JSON.stringify({ id, index, label, city: fixture.city, changed }));
  assert.deepEqual(state.values, { ...fixture.before, ...values });
}

async function startWei(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator("[onclick=\"onScenarioSelect('214')\"]:visible").click();
  await page.locator("[onclick=\"startAs('wei','214')\"]:visible").click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
}

async function resolveNaturalDecisions(page, decisions, rolls) {
  for (let count = 0; count < 40; count++) {
    const next = await page.waitForFunction(() => {
      const selected = _activeCourtCouncil?.selected ?? [];
      const courtRequired = (_activeCourtCouncil?.proposals.length ?? 0) >= 3 ? 2 : 1;
      const controls = [
        ['event', '#eventModalBody [onclick^="resolveEventChoice"]'],
        ['ceremony', '#crm-confirm'],
        ['ceremony selection', '#ceremonyModal .crm-cb:not(:checked)'],
        ['battle confirmation', '#bcBtnFight'],
        ['battle report', '#battleModal [onclick="closeBattleModal()"]'],
        ['court council', selected.length === courtRequired ? '#_courtBtnOk' : '#courtModal .court-card'],
        ['prisoner', `#prisonerModal [onclick^="playerDisposePrisoner('release'"]`],
        ['peace offer', '#genericModal [onclick^="rejectPeaceOffer"]'],
        ['vassal offer', '#genericModal button[value="reject"]'],
        ['siege arrival', `#siegeArrivalModal [onclick^="_siegeArrivalChoice('siege'"]`],
        ['siege aftermath', '#genericModal [onclick^="_onSiegeAftermath"]'],
      ];
      // Visibility alone does not establish which overlapping modal can receive a click.
      for (const [kind, selector] of controls) {
        const items = Array.from(document.querySelectorAll(selector));
        const available = items.map((element, index) => ({ element, index })).filter(({ element, index }) => {
          if (element.disabled || (kind === 'court council' && selector !== '#_courtBtnOk' &&
              selected.includes(index))) return false;
          const rect = element.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return rect.width > 0 && rect.height > 0 && element.contains(hit);
        });
        const preferred = kind === 'event' && available.find(({ element }) => element.textContent.includes('推迟'));
        const item = preferred || available[0];
        if (item) return {
          kind, selector, index: item.index, turn: G.turn,
          eventId: kind === 'event' ? G._pendingEvent?.def.id : null,
          label: item.element.innerText.split('\n')[0],
        };
      }
      const waiting = G._pendingEvent || G._eventQueue.length || G._pendingCeremony ||
        _currentBattleConfirm || _pendingBattleConfirms.length || _currentBattleReport ||
        _battleReports.length || _activeCourtCouncil || _activePeaceOffer || _activeVassalOffer ||
        G._pendingPrisoners?.length || G._pendingSiegeAftermath?.length;
      return waiting ? false : { complete: true };
    }, null, { timeout: 15000 });
    const action = await next.jsonValue();
    await next.dispose();
    if (action.complete) return false;
    try {
      await page.locator(action.selector).nth(action.index).click({ timeout: 1000 });
    } catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      // A delayed modal can move on top between the hit test and the click.
      continue;
    }
    if (action.kind === 'event') {
      rolls.push({ id: action.eventId, turn: action.turn, label: action.label });
      if (Object.hasOwn(expected, action.eventId)) {
        assert.ok(await page.evaluate(id => G._eventCooldown[id] > 0 && G._pendingEvent?.def.id !== id,
          action.eventId));
        return true;
      }
    } else {
      decisions.push({ turn: action.turn, kind: action.kind });
    }
  }
  assert.fail(`同一旬待办未清空 ${JSON.stringify({ decisions, rolls })}`);
}

async function naturalTurn(page) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await startWei(page);
  const rolls = [];
  const decisions = [];
  const advanced = [];
  for (let turn = 0; turn < 18; turn++) {
    if (await resolveNaturalDecisions(page, decisions, rolls)) {
      console.log(JSON.stringify({ advanced, decisions, natural: rolls }));
      return;
    }
    const before = await page.evaluate(() => G.turn);
    await page.locator('#btnTurn').click({ timeout: 5000 });
    try {
      await page.waitForFunction(previous =>
        G.turn === previous + 1 && !document.getElementById('btnTurn').disabled,
      before, { timeout: 10000 });
    } catch (error) {
      const state = await page.evaluate(() => ({
        turn: G.turn, ceremony: !!G._pendingCeremony, court: !!_activeCourtCouncil,
        pendingCourt: !!window._pendingCourtCouncil,
        prisoner: G._pendingPrisoners?.length ?? 0,
        confirms: [!!_currentBattleConfirm, _pendingBattleConfirms.length],
        aftermath: G._pendingSiegeAftermath?.length ?? 0,
        peace: !!_activePeaceOffer, vassal: !!_activeVassalOffer,
        visible: Array.from(document.querySelectorAll('[id$="Modal"]')).filter(el => el.getClientRects().length).map(el => el.id),
      }));
      throw new Error(`第 ${before} 旬点击后未推进 ${JSON.stringify(state)}`, { cause: error });
    }
    advanced.push(before + 1);
  }
  if (await resolveNaturalDecisions(page, decisions, rolls)) {
    console.log(JSON.stringify({ advanced, decisions, natural: rolls }));
    return;
  }
  assert.fail(`18 次原样推进未遇到共享玩家事件，已点选 ${JSON.stringify(rolls)}`);
}

async function main() {
  const { browser, page } = await launchGame('../../audit/full');
  page.setDefaultTimeout(10000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const check = async (label, run) => {
    try {
      await run();
      console.log(`PASS ${label}`);
    } catch (error) {
      console.error(`FAIL ${label}`, error);
      process.exitCode = 1;
    }
  };
  try {
    if (process.argv[2] === 'natural') {
      await check('unmodified player turns', () => naturalTurn(page));
      assert.deepEqual(pageErrors, []);
      return;
    }
    await startWei(page);
    for (const [id, cases] of Object.entries(expected)) {
      for (const [index, values] of cases.entries()) {
        await check(`${id} ${index + 1}`, () => clickChoice(page, id, index, values));
      }
    }
    for (const [id, gold, disabled] of [['plague', 149, [0, 1]], ['flood', 199, [0]], ['horse_trader', 399, [0, 1]]]) {
      await check(`${id} below threshold`, async () => {
        const fixture = await setFixture(page, id, { gold });
        for (const index of disabled) {
          assert.equal(await choice(page, index).evaluate(el => getComputedStyle(el).pointerEvents), 'none');
          // Exercise the settlement guard separately from the visual pointer restriction.
          await page.evaluate(index => resolveEventChoice(index), index);
          assert.deepEqual(await read(page), fixture.before);
          assert.equal(await page.evaluate(() => G._pendingEvent?.def.id), id);
        }
        console.log(JSON.stringify({ id, gold, disabled, unchanged: await read(page) }));
      });
    }
    await check('plague clinic', () => clickChoice(page, 'plague', 2,
      { ...expected.plague[2], pop: 9600 }, { clinic: 1 }));
    await check('quanjin_biao without emperor', () => clickChoice(page, 'quanjin_biao', 0,
      { mandate: 40, warlord: 3, han: -4 }, { emperor: false }));
    for (const route of ['ai', 'fast']) {
      await check(`horse_trader ${route}`, async () => {
        const fixture = await setFixture(page, 'horse_trader', { route, gold: 800 });
        assert.equal(fixture.pending, null);
        assert.equal(await page.locator('#eventModal').isVisible(), false);
        assert.equal(fixture.cooldown, fixture.expectedCooldown);
        assert.deepEqual(fixture.after, { ...fixture.before, gold: 400, horses: 170 });
        console.log(JSON.stringify({ route, fid: fixture.fid, gold: [800, 400], horses: [100, 170] }));
      });
    }
    await check('unmodified player turns', () => naturalTurn(page));
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
