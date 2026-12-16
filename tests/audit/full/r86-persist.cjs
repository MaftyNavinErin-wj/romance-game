'use strict';

const assert = require('node:assert/strict');
const {battleCase} = require('../r20-battle-fixture.cjs');

const saveButton = 'button[title="存档/读档"]';
const title = 'button[title="返回主菜单"]';
const closePanel = '#saveOverlay button[onclick="closeSaveLoadPanel()"]';
const reportDone = '#battleModal button[onclick="closeBattleModal()"]';
const rowFor = (page, slot) => page.locator(`.save-slot[data-slot="${slot}"]`);

async function save(page, slot, expected = true) {
  await page.locator(saveButton).click();
  const row = rowFor(page, slot);
  await row.waitFor();
  await row.click();
  await page.locator('#spBtnAction').click();
  if (expected) {
    await row.locator('.slot-fac').waitFor();
  } else {
    await page.waitForFunction(() => [...document.querySelectorAll('.notif')].some(el =>
      /请先(关闭所有战报窗口|完成战前确认)再存档/.test(el.textContent)));
    assert.equal(await row.locator('.slot-fac').count(), 0);
  }
  await page.locator(closePanel).click();
  await page.locator('#saveOverlay').waitFor({state: 'detached'});
}

async function load(page, slot) {
  await page.locator(title).click();
  await page.waitForFunction(() => document.getElementById('tsLoadBtn')?.disabled === false);
  await page.locator('#tsLoadBtn').click();
  await rowFor(page, slot).locator('.slot-fac').waitFor();
  await rowFor(page, slot).click();
  await page.locator('#spBtnAction').click();
  await page.locator('#titleScreen').waitFor({state: 'detached'});
  await page.locator('#saveOverlay').waitFor({state: 'detached'});
}

async function stage(page) {
  await page.evaluate(() => {
    const {army, field, at, stage, roll} = battleFixture;
    const ring = hexNeighbors(...at(field));
    const own = [army('wei', '张辽', 3000), army('wei', '许褚', 3000, {pos: ring[1]})];
    const foe = [army('shu', '张飞', 3100, {pos: ring[0]}), army('shu', '魏延', 3100, {pos: ring[5]})];
    stage(...own, ...foe);
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    G.autoDuelMode = 'off';
    G.selUnitId = own[0].id;
    window.confirm = () => true;
    window.r86Fighters = {own, foe};
    window.r86Resolutions = [];
    const resolve = _resolveBattleEngagement;
    _resolveBattleEngagement = (attackers, defenders, ...rest) => {
      window.r86Resolutions.push({
        epoch: _claudeAIGameEpoch,
        allCurrent: [...attackers, ...defenders].every(unit => G.units.includes(unit)),
        turn: G.turn,
      });
      return resolve(attackers, defenders, ...rest);
    };
    // Keep the genuine duel prelude; skip the later collision animation to isolate it.
    _playBattleCollisionAnim = async () => {};
    roll(0.999);
    updateFog('wei');
    renderAll();
  });
}

async function contact(page) {
  assert.equal(await page.evaluate(() => {
    const {own, foe} = window.r86Fighters;
    return aiInitiateBattle(foe[0], own[0]);
  }), true);
  await page.locator('#battleConfirmModal').waitFor();
}

async function fight(page, duel) {
  if (duel) {
    await page.locator('#duelBtn_张辽').click();
    await page.evaluate(() => battleFixture.roll(0.01, 0.65));
  } else {
    await page.evaluate(() => battleFixture.roll(0.65));
  }
  await page.locator('#bcBtnFight').click();
  if (duel) await page.locator('.duel-prelude-layer').waitFor({state: 'attached'});
}

const read = page => page.evaluate(() => ({
  turn: G.turn,
  epoch: _claudeAIGameEpoch,
  relation: G.diplo['wei-shu'].rel,
  units: G.units.map(u => [u.id, u.squads[0].genName, getUnitTroops(u), u.squads[0].morale,
    u.level, u.exp, G.genMerit[u.squads[0].genName]]),
  confirmed: !!_currentBattleConfirm,
  queued: _pendingBattleConfirms.length,
  reports: _battleReports.length + Number(!!_currentBattleReport),
  animating: _battleAnimating,
  layer: !!document.querySelector('.duel-prelude-layer'),
  prisoners: G._pendingPrisoners.map(p => p.name),
  logs: G.logs.filter(l => l.type === 'battle' || l.type === 'diplo').map(l => l.msg),
}));

const writeFields = ({epoch, confirmed, queued, reports, animating, layer, ...fields}) => fields;
const signals = ({confirmed, queued, reports, animating, layer}) => [confirmed, queued, reports, animating, layer];

const midSave = battleCase('r86-mid-duel-save', async page => {
  await stage(page);
  const before = await read(page);
  await contact(page);
  assert.equal((await read(page)).confirmed, true);
  assert.equal(await page.evaluate(async () => saveToSlot(1)), false);
  await fight(page, true);
  const half = await read(page);
  assert.deepEqual(signals(half), [true, 0, 0, true, true]);
  assert.deepEqual(half.units.map(u => u[2]), before.units.map(u => u[2]));
  assert.notDeepEqual(half.units.map(u => u[3]), before.units.map(u => u[3]));
  await save(page, 1, false);
  await page.evaluate(async () => {
    await confirmBattle(true);
    await nextTurn();
    await fastForwardTurns(2);
  });
  assert.deepEqual(await read(page), half);
  assert.deepEqual(await page.evaluate(() => window.r86Resolutions), []);
  await page.locator(reportDone).waitFor({timeout: 12000});
  const battle = await read(page);
  assert.deepEqual(await page.evaluate(() => window.r86Resolutions),
    [{epoch: before.epoch, allCurrent: true, turn: before.turn}]);
  assert.notDeepEqual(battle.units.map(u => u[2]), half.units.map(u => u[2]));
  await page.locator(reportDone).click();
  const settled = await read(page);
  assert.equal(settled.reports, 0);
  assert.notDeepEqual(battle.units.map(u => u.slice(4)), settled.units.map(u => u.slice(4)));
  await save(page, 2);

  await load(page, 2);
  const restored = await read(page);
  assert.deepEqual(writeFields(restored), writeFields(settled));
  console.log(JSON.stringify({phase: 'duel-save', before, half, settled, restored}));
});

const reloadDuringDuel = battleCase('r86-reload-active-duel', async page => {
  await stage(page);
  await save(page, 1);
  const before = await read(page);
  await contact(page);
  await fight(page, true);
  assert.deepEqual(signals(await read(page)), [true, 0, 0, true, true]);
  await load(page, 1);
  const initial = await read(page);
  assert.deepEqual(writeFields(initial), writeFields(before));
  await page.waitForFunction(() => !_battleAnimating, null, {timeout: 15000});
  const after = await read(page);
  assert.deepEqual(await page.evaluate(() => window.r86Resolutions), []);
  assert.deepEqual(signals(after), [false, 0, 0, false, false]);
  assert.deepEqual(writeFields(after), writeFields(before));
  console.log(JSON.stringify({phase: 'duel-reload', initial, after}));
});

const reportGate = battleCase('r86-queued-report-save-guard', async page => {
  await stage(page);
  await contact(page);
  await fight(page, false);
  const queued = await read(page);
  assert.deepEqual(signals(queued), [false, 0, 1, false, false]);
  assert.equal(await page.locator(reportDone).isVisible(), false);
  await save(page, 1, false);
  await page.locator(reportDone).waitFor();
  await page.locator(reportDone).click();
  const settled = await read(page);
  await save(page, 1);
  await load(page, 1);
  assert.deepEqual(writeFields(await read(page)), writeFields(settled));
  console.log(JSON.stringify({phase: 'report-save-guard', queued, settled}));
});

const passiveReload = battleCase('r86-passive-animation-reload', async page => {
  await stage(page);
  await page.evaluate(() => {
    const {army, stage} = battleFixture;
    const sites = [['shangyong', '司马懿'], ['hanzhong', '曹仁']].map(([id, name]) => {
      const city = Object.assign(G.cities[id], {fac: 'shu', garrison: 50, morale: 80, siegeDecay: 0});
      const {q, r} = CITY_MAP[id];
      const front = hexNeighbors(q, r).find(({col, row}) => !HEX_CITY[hkey(col, row)] &&
        !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy') < 999);
      const attacker = army('wei', name, 6500, {
        pos: front, status: 'siege', siegeTarget: id, _siegeTurnCount: 2,
      });
      return {city, attacker};
    });
    const {own, foe} = window.r86Fighters;
    stage(...own, ...foe, ...sites.map(({attacker}) => attacker));
    updateFog('wei');
    renderAll();
    Math.random = () => 0.99;
    rollEventsV2 = runRebelAI = () => {};
    window.r86Animations = [];
    const play = _playSiegeBattleAnim;
    _playSiegeBattleAnim = async (report, attackers, defenders, pos, city) => {
      window.r86Animations.push({id: city.id, epoch: _claudeAIGameEpoch, current: city === G.cities[city.id]});
      return play(report, attackers, defenders, pos, city);
    };
    runAI = async () => {
      for (const {city, attacker} of sites) {
        const posSnap = {[attacker.id]: {hq: attacker.hq, hr: attacker.hr, troops: getUnitTroops(attacker)}};
        const report = resolveSiegeBattle([attacker], [], city, city.name);
        if (!report?.atkWins) throw Error('fixture failed to take ' + city.id);
        _battleReports.push(report);
        _pendingBattleAnimations.push({kind: 'siege', report, attackers: [attacker], defenders: [], posSnap, city});
      }
      if (!aiInitiateBattle(foe[0], own[0])) throw Error('fixture failed to queue second contact');
    };
  });
  await save(page, 1);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => !!document.querySelector('.siege-anim-layer'));
  const pending = await read(page);
  assert.deepEqual(signals(pending), [false, 1, 2, true, false]);
  assert.equal(await page.locator('#battleConfirmModal').isVisible(), false);
  await save(page, 2, false);
  await load(page, 1);
  const initial = await read(page);
  assert.deepEqual(signals(initial), [false, 0, 0, true, false]);
  const queuedOnLoad = await page.evaluate(() => _pendingBattleAnimations.map(req => req.city.id));
  assert.deepEqual(queuedOnLoad, []);
  await page.waitForFunction(() => !_battleAnimating, null, {timeout: 15000});
  const animations = await page.evaluate(() => window.r86Animations);
  assert.deepEqual(animations, [{id: 'shangyong', epoch: pending.epoch, current: true}]);
  assert.deepEqual(signals(await read(page)), [false, 0, 0, false, false]);
  assert.equal(await page.locator('.siege-anim-layer').count(), 0);
  console.log(JSON.stringify({phase: 'passive-reload', pending: signals(pending),
    restored: signals(initial), queuedOnLoad, animations}));
});
const ambushGate = battleCase('r86-ambush-persistence', async page => {
  const lead = await page.evaluate(() => {
    const {at, army, stage, roll, tile} = battleFixture;
    const plain = p => getTerrainAt(...at(p)) === 'plain' && !HEX_CITY[hkey(...at(p))];
    const pos = tile('forest', p => hexNeighbors(...at(p)).some(plain));
    const near = hexNeighbors(...at(pos)).find(plain);
    const lead = army('wei', '张辽', 5000, {pos});
    const foe = army('shu', '马谡', 3400, {pos: near, _aiRole: 'defend'});
    stage(lead, foe);
    G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
    G.selUnitId = lead.id;
    runAI = async () => {};
    runRebelAI = rollEventsV2 = () => {};
    roll(0.99);
    window.confirm = () => true;
    updateFog('wei');
    renderAll();
    return lead.id;
  });
  await page.locator(`[onclick="switchTab('mil')"]`).click();
  await page.locator(`[onclick="setAmbush('${lead}')"]`).click();
  await page.locator('#btnTurn').click();
  await page.waitForFunction(() => !!_currentBattleConfirm?.ambushBattle);
  assert.equal(await page.evaluate(async () => saveToSlot(1)), false);
  await page.locator('#bcBtnFight').click();
  await page.waitForFunction(() => !!document.querySelector('.ambush-anim-layer'));
  const during = await read(page);
  assert.deepEqual(signals(during), [false, 0, 1, true, false]);
  await save(page, 1, false);
  await page.locator(reportDone).waitFor({timeout: 12000});
  const report = await page.evaluate(() => ({type: _currentBattleReport.type, defended: _currentBattleReport.victimLost}));
  assert.equal(report.type, 'ambush');
  await page.locator(reportDone).click();
  const settled = await read(page);
  assert.equal(settled.reports, 0);
  await save(page, 1);
  await load(page, 1);
  assert.deepEqual(writeFields(await read(page)), writeFields(settled));
  console.log(JSON.stringify({phase: 'ambush-save-guard', during: signals(during), report, settled}));
});
async function run(launch) {
  for (const audit of [midSave, reloadDuringDuel, reportGate, passiveReload, ambushGate]) await audit(launch);
}

module.exports = {run};
