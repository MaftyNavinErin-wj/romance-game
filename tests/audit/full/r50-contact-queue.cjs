'use strict';

const assert = require('node:assert/strict');
const { launchGame, reopenSlot, saveSlot } = require('../../visual_common');

const confirm = '#battleConfirmModal';
const closeReport = '#battleModal button[onclick="closeBattleModal()"]';

async function stage(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'190\')"]').click();
  await page.locator('[onclick="startAs(\'caocao\',\'190\')"]').click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

  return page.evaluate(() => {
    const plain = p => HEX_TERRAIN[hkey(p.col, p.row)] === 'plain' && !HEX_CITY[hkey(p.col, p.row)];
    const plains = Object.keys(HEX_TERRAIN).map(hparse).filter(plain);
    const contact = p => hexNeighbors(p.col, p.row).find(plain);
    const a = plains.find(contact);
    const b = plains.find(p => hexDist(p.col, p.row, a.col, a.row) >= 8 && contact(p));
    const army = (fac, city, name, point) => Object.assign(createUnit({
      fac, spawnCityId: city,
      squads: [{ genName: name, troops: 6000, maxTroops: 6000, type: 'heavy', morale: 80 }],
    }), { hq: point.col, hr: point.row, status: 'halt', mobilizingTurns: 0 });
    const ownAtk = army('caocao', 'chenliu', '夏侯惇', a);
    const yuan = army('yuanshao', 'ye', '颜良', contact(a));
    const dong = army('dongzhuo', 'luoyang', '华雄', b);
    const ownDef = army('caocao', 'chenliu', '曹仁', contact(b));
    yuan._retreatedThisTurn = true;
    G.units = [ownAtk, yuan, dong, ownDef];
    for (const foe of [yuan.fac, dong.fac]) {
      G.diplo[`caocao-${foe}`].status = G.diplo[`${foe}-caocao`].status = 'enemy';
    }
    G.logs = [];
    updateFog(G.playerFac);
    return { ownAtk: ownAtk.id, yuan: yuan.id, dong: dong.id, ownDef: ownDef.id };
  });
}

function snapshot(page) {
  return page.evaluate(() => ({
    scenario: G.scenarioId, turn: G.turn, faction: G.playerFac,
    confirms: [_currentBattleConfirm?.enemySide[0].fac ?? null,
      _pendingBattleConfirms.map(c => c.enemySide[0].fac)],
    reports: [_currentBattleReport?.atkFac ?? null, _battleReports.map(r => r.atkFac)],
    units: G.units.map(u => ({
      id: u.id, pos: [u.hq, u.hr], troops: getUnitTroops(u), morale: u.squads[0].morale, status: u.status,
      exp: u.exp, level: u.level, merit: G.genMerit?.[u.squads[0].genName] ?? 0,
    })),
  }));
}

const slotValue = page => page.evaluate(async () => (await _store.get(SAVE_KEY_PREFIX + 1))?.value);

async function play(page, ids, saved) {
  const gate = await page.evaluate(async ({ ownAtk, yuan }) => {
    _playDuelPreludeAnim = _playBattleCollisionAnim = async () => {};
    Math.random = () => 0.99;
    const attacker = G.units.find(u => u.id === ownAtk);
    const center = hexToPixel(attacker.hq, attacker.hr);
    _mapScale = 3;
    _mapTx = 480 - center.x * _mapScale;
    _mapTy = 370 - center.y * _mapScale;
    renderAll();
    const clickFlag = id => document.querySelector(
      `#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`
    ).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    clickFlag(ownAtk);
    clickFlag(yuan);
    // The map handler schedules presentation. Attempt the normal slot write
    // in the same task, before that callback can consume the pending contact.
    const before = {
      queued: _pendingBattleConfirms.map(c => c.enemySide[0].fac),
      current: !!_currentBattleConfirm,
      visible: document.getElementById('battleConfirmModal').style.display === 'flex',
      reports: _battleReports.length + Number(!!_currentBattleReport),
    };
    const ok = await saveToSlot(1);
    return { before, ok, reason: [...document.querySelectorAll('.notif')].at(-1)?.textContent };
  }, ids);
  assert.deepEqual(gate, {
    before: { queued: ['yuanshao'], current: false, visible: false, reports: 0 },
    ok: false, reason: '请先关闭所有战报窗口再存档',
  });
  assert.equal(await slotValue(page), saved);

  await page.locator(confirm).waitFor();
  assert.equal(await page.evaluate(id => aiInitiateBattle(G.units.find(u => u.id === id)), ids.dong), true);
  const first = await snapshot(page);
  assert.deepEqual(first.confirms, ['yuanshao', ['dongzhuo']]);
  assert.deepEqual(first.reports, [null, []]);

  const context = () => page.evaluate(() => {
    const conf = _currentBattleConfirm;
    const contact = conf.namedBattle || conf.fieldContact;
    return {
      attacks: conf.playerIsAttacker, attacker: contact.attacker.id, target: contact.target?.id ?? null,
      player: conf.playerSide.map(u => u.id), enemy: conf.enemySide.map(u => u.id),
      title: document.getElementById('bcLocation').textContent,
      fire: !!document.getElementById('bcNavalFireCheck'), aiDuel: conf._aiPreDuel,
    };
  });
  const chooseAndFight = async name => {
    const selected = name ? `#duelBtn_${name}` : '#duelBtn_none';
    await page.locator(selected).click();
    assert.equal(await page.evaluate(() => _duelChallenger), name);
    await page.evaluate(() => { Math.random = () => 0.01; });
    await page.locator('#bcBtnFight').click();
    // Use the same deterministic draw for every prebattle prompt.
    await page.evaluate(() => { Math.random = () => 0.99; });
  };
  const open = async (role, attacker, target, player, enemy) => {
    assert.deepEqual(await context(), {
      attacks: role, attacker, target, player: [player], enemy: [enemy],
      title: '【野外】遭遇战', fire: false, aiDuel: null,
    });
  };
  await open(true, ids.ownAtk, ids.yuan, ids.ownAtk, ids.yuan);
  await chooseAndFight('夏侯惇');
  await page.waitForFunction(() => _currentBattleConfirm?.enemySide[0].fac === 'dongzhuo');
  assert.deepEqual((await snapshot(page)).reports, [null, ['caocao']]);
  await open(false, ids.dong, null, ids.ownDef, ids.dong);
  await chooseAndFight(null);

  const reports = [];
  for (const [attack, defense, atk, def, challenger] of [
    ['caocao', 'yuanshao', ids.ownAtk, ids.yuan, '夏侯惇'],
    ['dongzhuo', 'caocao', ids.dong, ids.ownDef, null],
  ]) {
    await page.locator(closeReport).waitFor();
    const report = await page.evaluate(() => {
      const r = _currentBattleReport;
      return {
        attack: r.atkFac, defense: r.defFac,
        atk: r._atkUnitIds, def: r._defUnitIds, type: r.type, naval: !!r.isNaval,
        atkLost: r.atkLost, defLost: r.defLost, atkWins: r.atkWins,
        challenger: r.activeDuel?.atkName ?? null, accepted: r.activeDuel?.accepted ?? null,
      };
    });
    assert.deepEqual([report.attack, report.defense, report.atk, report.def, report.type, report.naval,
      report.challenger, report.accepted],
    [attack, defense, [atk], [def], 'battle', false, challenger, challenger ? true : null]);
    assert.ok(report.atkLost > 0 && report.defLost > 0);
    assert.equal(await page.evaluate(() => saveToSlot(1)), false);
    assert.equal(await slotValue(page), saved);
    const before = await snapshot(page);
    await page.locator(closeReport).click();
    const after = await snapshot(page);
    const meritChanges = after.units.filter(u => u.merit !== before.units.find(v => v.id === u.id).merit);
    assert.deepEqual(meritChanges.map(u => u.id), [atk, def]);
    for (const u of meritChanges) {
      const victorious = (u.id === atk) === report.atkWins;
      assert.equal(u.merit - before.units.find(v => v.id === u.id).merit, victorious ? 8 : 3);
    }
    reports.push(report);
  }
  const settled = await snapshot(page);
  assert.deepEqual([settled.confirms, settled.reports], [[null, []], [null, []]]);
  assert.equal(settled.turn, first.turn);
  return { first, reports, settled };
}

async function run(launch = launchGame) {
  const { browser, page } = await launch('r50-contact-queue', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    const ids = await stage(page);
    const before = await snapshot(page);
    assert.deepEqual([before.scenario, before.faction], ['190', 'caocao']);
    await saveSlot(page, 1);
    const saved = await slotValue(page);
    assert.ok(saved);
    const direct = await play(page, ids, saved);
    const replayPage = await reopenSlot(page, 1);
    assert.deepEqual(await snapshot(replayPage), before);
    assert.deepEqual(await play(replayPage, ids, saved), direct);
    await saveSlot(replayPage, 2);
    const final = await reopenSlot(replayPage, 2);
    await final.evaluate(() => { _showNextBattleConfirm(); showNextBattleReport(); });
    assert.equal(await final.locator(confirm).isVisible(), false);
    assert.equal(await final.locator(closeReport).isVisible(), false);
    assert.deepEqual(await snapshot(final), direct.settled);
    console.log(JSON.stringify({ ids, reports: direct.reports, settled: direct.settled }));
    console.log('PASS r50-contact-queue');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
