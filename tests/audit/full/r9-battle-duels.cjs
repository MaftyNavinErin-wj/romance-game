'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function stageDuel(page, mode) {
  const ids = await setup(page, mode === 'camp' ? 'camp-duel' : 'field');
  await page.evaluate(mode => {
    const audit = window.battleAudit;
    const { player, enemy } = audit;
    // Two eligible defenders exercise the strongest-opponent ordering.
    enemy.squads.push({ ...enemy.squads[0], genName: '张苞', troops: 500, maxTroops: 500 });
    if (mode === 'camp') enemy.squads[0].genName = '魏延';
    if (mode === 'siege') {
      const { q, r } = CITY_MAP.shangyong;
      const home = hexNeighbors(q, r).find(({ col, row }) =>
        !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy') < 99);
      Object.assign(player, { hq: home.col, hr: home.row, status: 'siege',
        siegeTarget: 'shangyong', _siegeTurnCount: 2 });
      Object.assign(enemy, { hq: q, hr: r, status: 'garrison' });
      G.cities.shangyong.garrison = 50;
      const center = hexToPixel(home.col, home.row);
      _mapTx = 480 - center.x * _mapScale;
      _mapTy = 370 - center.y * _mapScale;
      updateFog(G.playerFac);
      renderAll();
    }
    audit.snapshot = () => [player, enemy].map(u => u.squads.map(s => s.morale));
    const observe = () => { audit.entries.push(audit.snapshot()); };
    audit.entries = [];
    const field = _resolveBattleEngagement;
    const assault = resolveSiegeBattle;
    const camp = resolveCampBattle;
    _resolveBattleEngagement = (...args) => { observe(); return field(...args); };
    resolveSiegeBattle = (...args) => { observe(); return assault(...args); };
    resolveCampBattle = (...args) => { observe(); return camp(...args); };
  }, mode);
  return ids;
}

async function checkDuel(page, kind) {
  const [mode, source, choice] = kind.split('-');
  const siege = mode === 'siege';
  const camp = mode === 'camp';
  const ai = source === 'ai';
  const accepted = choice === 'accept';
  const { playerId, enemyId } = await stageDuel(page, mode);
  const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
  await unit(playerId).click();
  await page.evaluate(ai => { Math.random = () => ai ? 0 : 0.999; }, ai);
  if (siege) await page.locator(`button[onclick="launchSiegeAttack('${playerId}')"]`).click();
  else await unit(enemyId).click();

  const confirm = page.locator('#battleConfirmModal');
  const duelPanel = page.locator('#bcDuelArea');
  const fight = page.locator('#bcBtnFight');
  await confirm.waitFor();
  assert.match(await page.locator('#bcLocation').innerText(), siege ? /攻城战/ : camp ? /营寨战/ : /遭遇战/);
  assert.equal(await page.evaluate(() => !!_currentBattleConfirm._aiPreDuel), ai);
  const names = await page.evaluate(() => {
    const { enemy } = window.battleAudit;
    return enemy.squads.map(s => s.genName).sort((a, b) => GEN_MAP[b].war - GEN_MAP[a].war);
  });
  if (ai) {
    assert.match(await duelPanel.innerText(), new RegExp(names[0] + '.*出(?:城|阵|营)叫阵'));
    // Where available, a player selection must not add another duel after the AI challenge.
    if (!camp) await page.locator('#duelBtn_张辽').click();
  } else {
    const challenger = page.locator('#duelBtn_张辽');
    await challenger.click();
    assert.match(await page.locator('#bcDuelHint').innerText(), new RegExp(names[0] + '.*接受概率'));
    await page.locator('#duelBtn_none').click();
    assert.equal(await page.evaluate(() => _duelChallenger), null);
    await challenger.click();
  }

  if (choice === 'cancel') {
    const troops = () => page.evaluate(() => G.units.map(getUnitTroops));
    const before = await troops();
    await page.locator('#bcBtnRetreat').click();
    await confirm.waitFor({ state: 'hidden' });
    const state = await page.evaluate(() => {
      const { player, entries } = window.battleAudit;
      return { status: player.status, target: player.siegeTarget, count: player._siegeTurnCount,
        city: G.cities.shangyong.fac, entries, reports: _battleReports.length,
        current: _currentBattleConfirm, challenger: _duelChallenger };
    });
    assert.deepEqual(state, { status: 'halt', target: null, count: 0, city: 'shu',
      entries: [], reports: 0, current: null, challenger: null });
    assert.deepEqual(await troops(), before);
    console.log(kind, JSON.stringify(state));
    return;
  }

  await page.evaluate(accepted => { Math.random = () => accepted ? 0.01 : 0.999; }, accepted);
  await fight.click();
  const report = page.locator('#battleModal');
  const close = report.locator('button[onclick="closeBattleModal()"]');
  await close.waitFor({ timeout: 25000 });
  const state = await page.evaluate(() => {
    const { activeDuel, atkFac, defFac, type, atkLost, defLost } = _currentBattleReport;
    return { duel: activeDuel, atkFac, defFac, type, atkLost, defLost,
      entries: window.battleAudit.entries, selected: _duelChallenger };
  });
  console.log(kind, JSON.stringify(state));
  assert.deepEqual([state.atkFac, state.defFac, state.type], ['wei', 'shu', mode === 'field' ? 'battle' : mode]);
  assert.ok(state.atkLost + state.defLost > 0);
  assert.equal(state.selected, null);
  assert.equal(state.entries.length, 1);
  assert.equal(state.duel.accepted, accepted);
  assert.equal(Boolean(state.duel.aiWasChallenger), ai);
  const [challenger, opponent] = ai ? [names[0], '张辽'] : ['张辽', names[0]];
  const active = report.locator('.br-duel').filter({ hasText: ai ? /敌方叫阵/ : /战前叫阵/ });
  assert.equal(await active.count(), 1);
  if (accepted) {
    assert.deepEqual([state.duel.atkName, state.duel.defName], [challenger, opponent]);
    assert.deepEqual(state.entries[0], ai ? [[98], [58, 58]] : [[58], [100, 100]]);
    assert.deepEqual(await active.locator('.br-duel-name').allTextContents(), [challenger, opponent]);
  } else {
    const war = await page.evaluate(name => GEN_MAP[name].war, opponent);
    assert.deepEqual([state.duel.challengerName, state.duel.refuserName, state.duel.refuserWar],
      [challenger, opponent, war]);
    assert.deepEqual(state.entries[0], ai ? [[75], [85, 85]] : [[85], [75, 75]]);
    assert.match(await active.innerText(), new RegExp(challenger + '[\\s\\S]*' + opponent + '（武' + war + '）'));
    assert.match(await active.innerText(), ai ? /我军士气因怯战小挫/ : /敌军士气因怯战小挫/);
  }
  await close.click();
}

async function run(launch = launchGame, only) {
  const cases = ['field-player-accept', 'field-player-refuse', 'field-ai-accept', 'field-ai-refuse',
    'siege-player-accept', 'siege-player-refuse', 'siege-ai-accept', 'siege-ai-refuse', 'siege-player-cancel', 'camp-ai-accept', 'camp-ai-refuse'];
  assert.ok(!only || cases.includes(only), `Unknown case: ${only}`);
  for (const kind of cases) {
    if (only && kind !== only) continue;
    const { browser, page, consoleCollector } = await launch('r9-battle-duels');
    try {
      await checkDuel(page, kind);
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
