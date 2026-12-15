'use strict';

const assert = require('node:assert/strict');

// Local DOM scenario: one land assault via the military panel, one loot choice and one prisoner release.
// Initial marching, alternative decisions, pixel hit testing and browser animation are outside this case.
// ROMANCE_R77_REPRO_BREAKOUT=1 runs the separate annihilated-guard regression.
const closeReport = '#battleModal button[onclick="closeBattleModal()"]';
const loot = "#genericModal button[onclick=\"_onSiegeAftermath('shangyong','wei','loot')\"]";
const release = "#prisonerModal button[onclick=\"playerDisposePrisoner('release', this)\"]";
const saveButton = 'button[title="存档/读档"]';
const closeSave = '#saveOverlay button[onclick="closeSaveLoadPanel()"]';

async function stage(page, {draw, guardTroops}) {
  return page.evaluate(({draw, guardTroops}) => {
    G.playerFac = G.selFac = 'wei';
    initGame('214');
    document.getElementById('titleScreen')?.remove();
    window.confirm = () => true;
    // Keep the battle and its modal chain. Suppress animation and unrelated turn activity.
    _playSiegeBattleAnim = async () => {};
    rollEventsV2 = () => {};
    runAI = async () => {};
    Math.random = () => draw;
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';

    const city = Object.assign(G.cities.shangyong, {fac: 'shu', garrison: 50, morale: 80, siegeDecay: 0});
    const {q, r} = CITY_MAP[city.id];
    const front = hexNeighbors(q, r).find(({col, row}) => !HEX_CITY[hkey(col, row)] &&
      !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy') < 999);
    if (!front) throw Error('missing land approach');

    function army(fac, spawnCityId, genName, troops, maxTroops = troops) {
      const unit = createUnit({fac, spawnCityId, squads: [{genName, troops, maxTroops, type: 'heavy', morale: 80}]});
      unit.squads[0]._classChoice = 'warrior';
      return unit;
    }
    const lead = Object.assign(army('wei', 'xuchang', '张辽', 6500), {
      status: 'siege', siegeTarget: city.id, hq: front.col, hr: front.row, _siegeTurnCount: 2,
    });
    const guard = army('shu', city.id, '马谡', guardTroops, Math.max(3200, guardTroops));
    const reserve = army('wei', 'xuchang', '曹仁', 3200);
    G.units = [lead, guard, reserve];
    G.selUnitId = lead.id;
    return {lead: lead.id, guard: guard.id};
  }, {draw, guardTroops});
}

const read = page => page.evaluate(() => {
  const city = G.cities.shangyong;
  const ruler = G.generals.wei.find(g => g.role === 'ruler');
  const rewards = Object.fromEntries(['张辽', '曹仁', '马谡'].map(name => {
    const unit = G.units.find(u => u.squads.some(sq => sq.genName === name));
    return [name, {
      exp: unit?.exp ?? null, level: unit?.level ?? null, merit: G.genMerit[name] ?? 0,
      commandExp: G.genStatExp[name]?.com ?? 0, aptitudeExp: G.genAptExp[name]?.heavy ?? 0,
      retainers: getRetainers(name),
    }];
  }));
  const report = _currentBattleReport;
  return {
    turn: G.turn, player: G.playerFac, owner: city.fac, occupied: city.occupied,
    history: G.cityHistory[city.id] ?? null, prefect: city.prefect ?? null,
    ownershipChanges: (G._cityChangeLog ?? []).filter(row => row.cityId === city.id),
    morale: city.morale, pop: city.pop, gentry: city.gentry, loyalties: city.counties.map(c => c.loyalty),
    resources: G.factions.wei.res, reputation: G.reputation.wei, rewards,
    army: G.units.find(u => u.squads.some(sq => sq.genName === '张辽'))?.status,
    prisoner: {
      factions: Object.keys(G.generals).filter(fid => G.generals[fid].some(g => g.name === '马谡')),
      intimacy: getIntimacy('马谡', ruler.name), dead: G.deadGenerals.has('马谡'),
    },
    pendingCity: G._pendingSiegeAftermath ?? null, pendingPrisoners: G._pendingPrisoners,
    reportCount: _battleReports.length + Number(!!report),
    report: report ? {type: report.type, wins: report.atkWins, attackerIds: report._atkUnitIds,
      defenderIds: report._defUnitIds, captures: report.siegeCaptureReports, breakout: report.breakoutReports} : null,
  };
});

async function save(page, slot) {
  await page.locator(saveButton).click();
  const row = page.locator(`.save-slot[data-slot="${slot}"]`);
  await row.waitFor();
  await row.click();
  await page.locator('#spBtnAction').click();
  await row.locator('.slot-fac').waitFor();
  await page.locator(closeSave).click();
  await page.locator('#saveOverlay').waitFor({state: 'detached'});
}

async function load(page, slot) {
  await page.locator('button[title="返回主菜单"]').click();
  await page.waitForFunction(() => document.getElementById('tsLoadBtn')?.disabled === false);
  await page.locator('#tsLoadBtn').click();
  const row = page.locator(`.save-slot[data-slot="${slot}"]`);
  await row.locator('.slot-fac').waitFor();
  await row.click();
  await page.locator('#spBtnAction').click();
  await page.locator('#saveOverlay').waitFor({state: 'detached'});
  assert.equal(await page.locator('#titleScreen').count(), 0);
}

async function remember(page, key, selector) {
  await page.evaluate(({key, selector}) => {
    window[key] = document.querySelector(selector);
  }, {key, selector});
}

const replay = (page, key) => page.evaluate(key => window[key].click(), key);

async function advance(page) {
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
}

async function assault(page, lead) {
  await page.locator(`[onclick="switchTab('mil')"]`).click();
  await page.locator(`[onclick="launchSiegeAttack('${lead}')"]`).click();
  const fight = page.locator('#bcBtnFight');
  assert.match(await fight.innerText(), /发动攻城/);
  await fight.click();
  await page.locator(closeReport).waitFor();
}

const guardState = (page, id) => page.evaluate(id => {
  const guard = G.units.find(u => u.id === id);
  return guard ? {status: guard.status, loc: getUnitNodeId(guard), troops: getUnitTroops(guard)} : null;
}, id);

async function reproduceBreakout(page) {
  const {lead, guard} = await stage(page, {draw: 0.20, guardTroops: 100});
  await page.evaluate(guard => {
    const original = calcBreakoutChance;
    window.guardBeforeBreakout = null;
    calcBreakoutChance = unit => {
      if (unit.id === guard) window.guardBeforeBreakout = getUnitTroops(unit);
      return original(unit);
    };
  }, guard);
  await assault(page, lead);
  const {report} = await read(page);
  const battleLoss = await page.evaluate(() => {
    const {annihilated, defTroops, defLost} = _currentBattleReport;
    return {annihilated, defTroops, defLost, guardBeforeBreakout: window.guardBeforeBreakout};
  });
  const openReport = await guardState(page, guard);
  await page.locator(closeReport).click();
  await page.locator(loot).waitFor();
  await page.locator(loot).click();
  await page.locator(release).waitFor();
  await page.locator(release).click();
  await page.evaluate(() => { Math.random = () => 0.99; });
  await advance(page);
  const nextTurn = await guardState(page, guard);
  console.log(JSON.stringify({phase: 'captured guard', ...battleLoss, captures: report.captures,
    breakout: report.breakout, openReport, nextTurn}));
  assert.deepEqual([battleLoss.annihilated, battleLoss.defTroops, battleLoss.defLost], [true, 150, 150]);
  assert.deepEqual(report.captures, [{name: '马谡', action: 'pending'}]);
  assert.equal(report.breakout.some(row => row.name === '马谡' && row.success), false, 'A captured officer cannot escape');
  assert.equal(openReport, null, 'A destroyed guard must leave the army list');
  assert.equal(nextTurn, null, 'A destroyed guard must not refill on the next turn');
}

async function run(launch = require('../../visual_common').launchGame) {
  const wipe = await launch('r77-wiped-guard');
  try {
    await reproduceBreakout(wipe.page);
    wipe.consoleCollector.assertClean();
  } finally {
    await wipe.browser.close();
  }
  const {browser, page, consoleCollector} = await launch('r77-aftermath');
  try {
    // 0.50 misses standard battle capture, fails breakout, then hits the city-fall capture bonus.
    const {lead, guard} = await stage(page, {draw: 0.50, guardTroops: 2600});
    const start = await read(page);
    assert.equal(start.owner, 'shu');
    await assault(page, lead);

    const resolved = await read(page);
    assert.equal(await page.evaluate(() => _currentBattleReport.annihilated), false);
    const pending = [{name: '马谡', capturerFid: 'wei'}];
    assert.deepEqual(resolved.report, {
      type: 'siege', wins: true, attackerIds: [lead], defenderIds: [guard, '_garrison_shangyong'],
      captures: [{name: '马谡', action: 'pending'}], breakout: [{name: '马谡', success: false, lossRate: 100}],
    });
    assert.equal(await guardState(page, guard), null);
    assert.match(await page.locator('#brBody').innerText(), /马谡 被俘，待处置/);
    assert.deepEqual([resolved.owner, resolved.army, resolved.prefect, resolved.history],
      ['wei', 'garrison', null, {takenBy: 'wei', fromFac: 'shu', turn: start.turn}]);
    assert.deepEqual(resolved.ownershipChanges,
      [...start.ownershipChanges, {turn: start.turn, cityId: 'shangyong', from: 'shu', to: 'wei'}]);
    assert.ok(resolved.occupied > 1);
    assert.equal(resolved.reportCount, 1);
    assert.equal(resolved.pendingCity, null);
    assert.deepEqual(resolved.pendingPrisoners, pending);
    assert.deepEqual(resolved.resources, start.resources);
    assert.deepEqual(resolved.rewards['张辽'], {...start.rewards['张辽'], merit: start.rewards['张辽'].merit + 10,
      retainers: resolved.rewards['张辽'].retainers});
    assert.ok(resolved.rewards['张辽'].retainers <= start.rewards['张辽'].retainers);
    assert.equal(await page.locator(release).isVisible(), false);
    assert.equal(await page.locator(loot).isVisible(), false);
    assert.equal(await page.evaluate(() => saveToSlot(1)), false);
    assert.deepEqual(await read(page), resolved);

    await remember(page, 'oldReportButton', closeReport);
    await page.locator(closeReport).click();
    await page.locator(loot).waitFor();
    const awarded = await read(page);
    const before = resolved.rewards['张辽'];
    const after = awarded.rewards['张辽'];
    const experience = after.exp - before.exp + (after.level - before.level) * 15;
    assert.deepEqual([experience, after.merit - before.merit, after.commandExp - before.commandExp,
      after.aptitudeExp - before.aptitudeExp], [17, 8, 2, 3]);
    assert.ok(after.retainers > before.retainers);
    assert.deepEqual(awarded, {...resolved, pendingCity: ['shangyong'], reportCount: 0, report: null,
      rewards: {...resolved.rewards, 张辽: after}});
    await replay(page, 'oldReportButton');
    await advance(page);
    assert.deepEqual(await read(page), awarded);
    assert.equal(await page.locator(release).isVisible(), false);
    await save(page, 1);

    const {lootGold, shares} = await page.evaluate(() => {
      const city = G.cities.shangyong;
      return {lootGold: Math.floor((getCityProd(city)?.gold ?? 50) * 0.4 * 12),
        shares: city.counties.map(c => c.popShare)};
    });
    assert.equal(lootGold, 57);
    await remember(page, 'oldLootButton', loot);
    await page.locator(loot).click();
    await page.locator(release).waitFor();
    const looted = await read(page);
    const loyalties = awarded.loyalties.map(loyalty => Math.max(0, loyalty - 15));
    assert.deepEqual(looted, {...awarded, pendingCity: null, morale: Math.max(0, awarded.morale - 20),
      pop: Math.max(500, Math.floor(awarded.pop * 0.9)), loyalties,
      gentry: Number(loyalties.reduce((sum, loyalty, i) => sum + loyalty * shares[i], 0).toFixed(1)),
      resources: {...awarded.resources, gold: awarded.resources.gold + lootGold},
      reputation: Math.max(0, awarded.reputation - 3)});
    assert.ok(looted.gentry < awarded.gentry);
    await replay(page, 'oldLootButton');
    assert.deepEqual(await read(page), looted);
    await save(page, 2);

    await remember(page, 'oldReleaseButton', release);
    await page.locator(release).click();
    const disposed = await read(page);
    assert.deepEqual(disposed, {...looted, pendingPrisoners: [], prisoner: {
      factions: ['shu'], intimacy: Math.min(100, looted.prisoner.intimacy + 25), dead: false,
    }});
    assert.ok(disposed.prisoner.intimacy > looted.prisoner.intimacy);
    await replay(page, 'oldReleaseButton');
    assert.deepEqual(await read(page), disposed);
    await save(page, 3);
    await load(page, 3);
    assert.deepEqual(await read(page), disposed);

    await page.evaluate(() => { Math.random = () => 0.99; });
    // The normal tick also awards office merit and trains retainers in the garrison.
    const officeMerit = await page.evaluate(names => Object.fromEntries(names.map(name => {
      const prefectures = Object.values(G.cities).filter(c => c.prefect === name).length;
      const strategistPosts = getScenarioFactions().filter(fid => G.factions[fid].strategist === name).length;
      const otherPosts = getScenarioFactions().flatMap(getFacPosts).filter(post => post.genName === name).length;
      return [name, 0.3 * (prefectures + strategistPosts) + 0.2 * otherPosts];
    })), Object.keys(disposed.rewards));
    await advance(page);
    const next = await read(page);
    assert.equal(next.turn, disposed.turn + 1);
    assert.deepEqual([next.owner, next.occupied, next.history, next.army],
      ['wei', disposed.occupied - 1, disposed.history, 'garrison']);
    assert.deepEqual(next.ownershipChanges, disposed.ownershipChanges);
    assert.deepEqual([next.pendingCity, next.pendingPrisoners, next.reportCount], [null, [], 0]);
    for (const [name, reward] of Object.entries(next.rewards)) {
      const {merit, retainers, ...battleExp} = reward;
      const {merit: previousMerit, retainers: previousRetainers, ...previousBattleExp} = disposed.rewards[name];
      assert.deepEqual(battleExp, previousBattleExp, name);
      assert.ok(Math.abs(merit - previousMerit - officeMerit[name]) < 1e-9, name);
      assert.ok(retainers >= previousRetainers, name);
    }
    await save(page, 4);
    await load(page, 4);
    assert.deepEqual(await read(page), next);
    console.log(JSON.stringify({phase: 'settled', leader: after, lootGold, owner: next.owner,
      turn: next.turn, occupied: next.occupied, resources: next.resources, prisoner: disposed.prisoner}));

    for (const [slot, saved, control] of [[1, awarded, loot], [2, looted, release]]) {
      await load(page, slot);
      assert.deepEqual(await read(page), saved);
      await page.locator(control).waitFor();
      await advance(page);
      assert.deepEqual(await read(page), saved);
      if (slot === 1) {
        assert.equal(await page.locator(release).isVisible(), false);
        await page.locator(loot).click();
        await page.locator(release).waitFor();
        assert.deepEqual(await read(page), looted);
      } else {
        assert.equal(await page.locator(loot).isVisible(), false);
      }
      await page.locator(release).click();
      assert.deepEqual(await read(page), disposed);
      await advance(page);
      assert.deepEqual(await read(page), next);
      console.log(JSON.stringify({phase: 'resumed', slot, city: saved.pendingCity, prisoners: saved.pendingPrisoners,
        owner: next.owner, turn: next.turn}));
    }
    consoleCollector.assertClean();
  } finally {
    await browser.close();
  }
}

module.exports = {run};
if (require.main === module) run().catch(e => {console.error(e); process.exitCode = 1;});
