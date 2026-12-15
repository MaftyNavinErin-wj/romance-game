'use strict';

const assert = require('node:assert/strict');

const saveButton = 'button[title="存档/读档"]';
const titleButton = 'button[title="返回主菜单"]';
const closePanel = '#saveOverlay button[onclick="closeSaveLoadPanel()"]';
const reportDone = '#battleModal button[onclick="closeBattleModal()"]';
const release = '#prisonerModal button[onclick="playerDisposePrisoner(\'release\', this)"]';
const cityChoice = city => `#genericModal button[onclick="_onSiegeAftermath('${city}','wei','pacify')"]`;
const chooseEvent = '#eventModal [onclick="resolveEventChoice(0)"]';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function stage(page, {captures, event}) {
  await page.evaluate(({captures, event}) => {
    G.playerFac = G.selFac = 'wei';
    initGame('214');
    document.getElementById('titleScreen')?.remove();
    window.confirm = () => true;
    Math.random = () => 0.99;
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    const sites = [
      ['shangyong', '张辽', '马谡'],
      ['hanzhong', '曹仁', '黄忠'],
    ].map(([id, name, captive]) => {
      const city = Object.assign(G.cities[id], {fac: 'shu', garrison: 50, morale: 80, siegeDecay: 0});
      const {q, r} = CITY_MAP[id];
      const front = hexNeighbors(q, r).find(({col, row}) => !HEX_CITY[hkey(col, row)] &&
        !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy') < 999);
      if (!front) throw Error('missing land approach for ' + id);
      const army = (fac, spawnCityId, genName, troops, maxTroops) =>
        createUnit({fac, spawnCityId, squads: [{genName, troops, maxTroops, type: 'heavy', morale: 80}]});
      const attacker = Object.assign(army('wei', 'xuchang', name, 6500, 6500),
        {status: 'siege', siegeTarget: id, hq: front.col, hr: front.row, _siegeTurnCount: 2});
      const defender = captures ? army('shu', id, captive, 100, 3200) : null;
      return {city, attacker, defender};
    });
    G.units = sites.flatMap(({attacker, defender}) => defender ? [attacker, defender] : [attacker]);
    G.selUnitId = sites[0].attacker.id;

    // Deterministically submit two real siege results at the AI phase of one tick.
    // No AI decision, movement, or animation is under test here.
    window.accept81Reports = [];
    runAI = async () => {
      if (window.accept81Reports.length) return;
      Math.random = () => 0.2;
      for (const {city, attacker, defender} of sites) {
        city.garrison = 50;
        const before = getUnitTroops(attacker);
        const report = resolveSiegeBattle([attacker], defender ? [defender] : [], city, city.name);
        if (!report?.atkWins) throw Error('staged siege did not win at ' + city.id);
        report.playerWasAttacker = true;
        const after = getUnitTroops(attacker);
        window.accept81Reports.push({id: city.id, before, after,
          attacker: attacker.id, lost: report.atkLost, captures: report.siegeCaptureReports, breakout: report.breakoutReports, defTroops: report.defTroops, defLost: report.defLost});
        _battleReports.push(report);
      }
      Math.random = () => 0.99;
    };
    rollEventsV2 = () => {
      if (event && !window.accept81Reports.length) {
        const def = EVENT_DEFS.find(def => def.id === 'drought');
        _showEventToPlayer({def, fid: 'wei', ctx: {fid: 'wei', city: G.cities.xuchang}});
      }
    };
    renderAll();
  }, {captures, event});
}

function snapshot(page) {
  return page.evaluate(() => {
    const ruler = G.generals.wei.find(g => g.role === 'ruler').name;
    return {
      turn: G.turn,
      cities: ['shangyong', 'hanzhong'].map(id => {
        const c = G.cities[id];
        return {id, owner: c.fac, occupied: c.occupied, morale: c.morale,
          loyalty: c.counties.map(co => co.loyalty), history: G.cityHistory[id]};
      }),
      units: G.units.filter(u => u.fac === 'wei').map(u => {
        const name = u.squads[0].genName;
        return {id: u.id, name, troops: getUnitTroops(u), exp: u.exp, level: u.level,
          merit: G.genMerit[name], command: G.genStatExp[name]?.com ?? 0,
          aptitude: G.genAptExp[name]?.heavy ?? 0, grade: GEN_MAP[name].apt.heavy, retainers: getRetainers(name)};
      }),
      pending: {
        active: _currentBattleReport?._siegeAftermathCityId ?? null,
        reports: _battleReports.map(r => r._siegeAftermathCityId),
        cities: G._pendingSiegeAftermath ?? [],
        people: G._pendingPrisoners.map(p => p.name),
        event: G._pendingEvent?.def?.id ?? null,
      },
      event: {storage: G.cities.xuchang.storage, cooldown: G._eventCooldown.drought ?? 0},
      prisoners: ['马谡', '黄忠'].map(name => ({name, dead: G.deadGenerals.has(name),
        factions: Object.keys(G.generals).filter(fid => G.generals[fid].some(g => g.name === name)),
        intimacy: getIntimacy(name, ruler)})),
    };
  });
}

async function turn(page) {
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
}

async function save(page, slot) {
  await page.locator(saveButton).click();
  const row = page.locator(`.save-slot[data-slot="${slot}"]`);
  await row.waitFor();
  await row.click();
  await page.locator('#spBtnAction').click();
  await row.locator('.slot-fac').waitFor();
  await page.locator(closePanel).click();
  await page.locator('#saveOverlay').waitFor({state: 'detached'});
}

async function load(page, slot) {
  await page.locator(titleButton).click();
  await page.waitForFunction(() => document.getElementById('tsLoadBtn')?.disabled === false);
  await page.locator('#tsLoadBtn').click();
  const row = page.locator(`.save-slot[data-slot="${slot}"]`);
  await row.locator('.slot-fac').waitFor();
  await row.click();
  await page.locator('#spBtnAction').click();
  await page.locator('#saveOverlay').waitFor({state: 'detached'});
  assert.equal(await page.locator('#titleScreen').count(), 0);
}

function assertReward(before, after, rewarded) {
  assert.equal(after.troops, before.troops);
  const totalExp = unit => unit.exp + (unit.level - 1) * 15;
  assert.deepEqual([
    totalExp(after) - totalExp(before), after.merit - before.merit,
    after.command - before.command, after.aptitude - before.aptitude,
  ], rewarded ? [17, 8, 2, before.grade === 'S' ? 0 : 3] : [0, 0, 0, 0]);
}

async function positive(page) {
  await stage(page, {captures: true, event: true});
  await turn(page);
  await page.locator(chooseEvent).waitFor();
  const pendingEvent = await snapshot(page);
  assert.equal(pendingEvent.pending.event, 'drought');
  assert.deepEqual(pendingEvent.pending.people, ['马谡', '黄忠']);
  await turn(page);
  assert.deepEqual(await snapshot(page), pendingEvent);
  await page.locator(chooseEvent).click();
  const resolved = await snapshot(page);
  assert.equal(resolved.event.storage, Math.floor(pendingEvent.event.storage * 0.6));
  assert.equal(resolved.event.cooldown, 12);
  assert.deepEqual(resolved.cities.map(c => c.owner), ['wei', 'wei']);
  const reports = await page.evaluate(() => window.accept81Reports);
  assert.ok(resolved.units.every((unit, i) => unit.troops >= reports[i].after && unit.troops <= reports[i].before));
  for (const report of reports) {
    assert.equal(report.before - report.after, report.lost);
    assert.equal(report.defTroops, report.defLost);
  }
  await page.locator(reportDone).waitFor();
  assert.equal((await snapshot(page)).pending.active, 'shangyong');
  assert.equal(await page.evaluate(async () => await saveToSlot(1)), false);
  await page.locator(reportDone).click();
  await page.locator(reportDone).waitFor();
  const first = await snapshot(page);
  assert.equal(first.pending.active, 'hanzhong');
  assertReward(resolved.units[0], first.units[0], true);
  assertReward(resolved.units[1], first.units[1], false);
  await page.locator(reportDone).click();
  await page.locator(cityChoice('shangyong')).waitFor();
  const awarded = await snapshot(page);
  assertReward(first.units[0], awarded.units[0], false);
  assertReward(first.units[1], awarded.units[1], true);
  assert.deepEqual(awarded.pending.cities, ['shangyong', 'hanzhong']);
  assert.equal(await page.locator(release).isVisible(), false);
  await page.locator(cityChoice('shangyong')).click();
  await page.locator(cityChoice('hanzhong')).click();
  await save(page, 1);
  const saved = await snapshot(page);
  assert.deepEqual(saved.pending, {active: null, reports: [], cities: [], people: ['马谡', '黄忠'], event: null});
  assert.deepEqual(saved.units, awarded.units);

  async function dispose() {
    for (const [index, name] of saved.pending.people.entries()) {
      await page.locator(release).waitFor();
      assert.match(await page.locator('#prisonerModal').innerText(), new RegExp(name));
      await page.locator(release).click();
      const state = await snapshot(page);
      assert.deepEqual(state.pending.people, saved.pending.people.slice(index+1));
      assert.equal(state.prisoners[index].intimacy, Math.min(100, saved.prisoners[index].intimacy + 25));
      assert.deepEqual(state.units, saved.units);
    }
    return snapshot(page);
  }

  const disposed = await dispose();
  await turn(page);
  const advanced = await snapshot(page);
  assert.equal(advanced.turn, disposed.turn + 1);
  assert.deepEqual(advanced.pending, disposed.pending);
  for (const [index, unit] of advanced.units.entries()) {
    const before = disposed.units[index];
    assert.deepEqual([unit.exp, unit.level, unit.command, unit.aptitude],
      [before.exp, before.level, before.command, before.aptitude]);
  }

  await load(page, 1);
  assert.deepEqual(await snapshot(page), saved);
  assert.deepEqual(await dispose(), disposed);
  await turn(page);
  assert.deepEqual(await snapshot(page), advanced);
  console.log(JSON.stringify({phase: 'positive', reports, savedTurn: saved.turn,
    replayedTurn: advanced.turn, units: saved.units, released: disposed.prisoners, event: saved.event}));
}

async function reproTitle(page) {
  await stage(page, {captures: true, event: false});
  await turn(page);
  for (let i = 0; i < 2; i++) {
    await page.locator(reportDone).waitFor();
    await page.locator(reportDone).click();
  }
  for (const id of ['shangyong', 'hanzhong']) await page.locator(cityChoice(id)).click();
  await page.locator(release).waitFor();
  await page.evaluate(({release, titleButton}) => {
    document.querySelector(release).click();
    document.querySelector(titleButton).click();
  }, {release, titleButton});
  await page.locator('#titleScreen').waitFor();
  await sleep(360);
  const ghost = await page.locator(release).isVisible();
  const evidence = await page.evaluate(() => ({
    title: getComputedStyle(document.getElementById('titleScreen')).zIndex,
    prisoner: document.getElementById('prisonerModal')?.style.zIndex,
    people: G._pendingPrisoners.map(p => p.name),
  }));
  console.log(JSON.stringify({phase: 'return-title', ghost, ...evidence}));
  assert.equal(ghost, false);
  assert.deepEqual(evidence.people, []);
}

async function fastForward(page) {
  await stage(page, {captures: true, event: false});
  await page.evaluate(() => {
    const giveReward = applyBattleExp;
    const handleCity = _applySiegeAftermath;
    window.accept81Effects = {rewards: [], cities: []};
    applyBattleExp = report => {
      window.accept81Effects.rewards.push([G.turn, report._siegeAftermathCityId]);
      return giveReward(report);
    };
    _applySiegeAftermath = (id, fac, choice) => {
      window.accept81Effects.cities.push([G.turn, id, fac, choice]);
      return handleCity(id, fac, choice);
    };
  });
  await page.locator(`[onclick="switchTab('stats')"]`).click();
  const button = page.locator('#btnFastForward');
  const start = await snapshot(page);
  await button.click();
  await page.waitForFunction(() => !_fastForward);
  const stop = await snapshot(page);
  assert.equal(stop.turn, start.turn + 5);
  assert.deepEqual(stop.pending, {
    active: null, reports: [], cities: [], people: ['马谡', '黄忠'], event: null,
  });
  const rewards = ['shangyong', 'hanzhong'].map(id => [start.turn + 1, id]);
  const effects = await page.evaluate(() => window.accept81Effects);
  assert.deepEqual(effects, {rewards, cities: rewards.map(row => [...row, 'wei', 'pacify'])});
  assert.deepEqual(stop.units.map(unit => [unit.level, unit.exp, unit.command]), [[2, 2, 2], [2, 2, 2]]);
  await page.locator(release).waitFor();
  assert.match(await page.locator('#prisonerModal').innerText(), /马谡/);
  // The game controls are reachable during the delay before the next prisoner.
  await page.locator(release).click();
  assert.equal(await page.locator(release).isVisible(), false);
  const between = await snapshot(page);
  assert.deepEqual(between.pending.people, ['黄忠']);
  await button.click();
  assert.deepEqual(await snapshot(page), between);
  console.log(JSON.stringify({phase: 'fast-forward', from: start.turn, to: stop.turn, effects, pending: stop.pending}));
}

async function reproTurnGap(page) {
  await stage(page, {captures: false, event: false});
  const turnButton = page.locator('#btnTurn');
  await turn(page);
  const before = await snapshot(page);
  assert.equal(await page.locator(reportDone).isVisible(), false);
  assert.deepEqual(before.pending, {
    active: null, reports: ['shangyong', 'hanzhong'], cities: [], people: [], event: null,
  });
  await turnButton.click();
  const after = await snapshot(page);
  assert.equal(after.turn, before.turn);
  assert.deepEqual(after.pending, before.pending);
  assert.deepEqual(after.units, before.units);
  await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
  console.log(JSON.stringify({phase: 'turn-gap', before: before.turn, after: after.turn, reports: after.pending.reports}));
}
async function reproFastForwardGap(page) {
  await stage(page, {captures: false, event: false});
  await page.locator(`[onclick="switchTab('stats')"]`).click();
  await page.evaluate(() => {
    const run = runAI;
    const handleCity = _applySiegeAftermath;
    window.accept81Pacified = [];
    let delayOnce = true;
    runAI = async () => {
      await run();
      // Model an asynchronous AI turn that outlasts the previously scheduled report.
      if (_fastForward && delayOnce) {
        delayOnce = false;
        await new Promise(resolve => setTimeout(resolve, 420));
      }
    };
    _applySiegeAftermath = (id, fac, choice) => {
      window.accept81Pacified.push([G.turn, id, fac, choice]);
      return handleCity(id, fac, choice);
    };
  });
  await turn(page);
  const before = await snapshot(page);
  assert.equal(await page.locator(reportDone).isVisible(), false);
  assert.deepEqual(before.pending.reports, ['shangyong', 'hanzhong']);
  await page.locator('#btnFastForward').click();
  await page.waitForFunction(() => !_fastForward);
  const after = await snapshot(page);
  assert.deepEqual(after, before);
  for (let i=0; i<2; i++) {
    await page.locator(reportDone).waitFor();
    await page.locator('#btnFastForward').click();
    assert.equal((await snapshot(page)).turn, before.turn);
    await page.locator(reportDone).click();
    if (i === 0) await page.locator('#btnFastForward').click();
  }
  for (const id of ['shangyong', 'hanzhong']) await page.locator(cityChoice(id)).click();
  const settled = await snapshot(page);
  assert.equal(settled.turn, before.turn);
  assert.deepEqual(settled.units.map(unit => [unit.level, unit.exp, unit.command]), [[2, 2, 2], [2, 2, 2]]);
  const pacified = await page.evaluate(() => window.accept81Pacified);
  assert.deepEqual(pacified, ['shangyong', 'hanzhong'].map(id => [before.turn,id,'wei','pacify']));
  await page.locator('#btnFastForward').click();
  await page.waitForFunction(() => !_fastForward);
  assert.equal((await snapshot(page)).turn, before.turn + 5);
  assert.deepEqual(await page.evaluate(() => window.accept81Pacified), pacified);
  console.log(JSON.stringify({phase: 'fast-forward-gap', from: before.turn, to: after.turn,
    rewarded: settled.units.map(unit => unit.command), pacified}));
}
async function run(launch) {
  for (const [name, test] of [['positive', positive], ['return-title', reproTitle], ['fast-forward', fastForward], ['turn-gap', reproTurnGap], ['fast-forward-gap', reproFastForwardGap]]) {
    const {browser, page, consoleCollector} = await launch('r81-persist-' + name);
    try {
      await test(page);
      consoleCollector.assertClean();
    } finally {
      await browser.close();
    }
  }
}

module.exports = {run};
