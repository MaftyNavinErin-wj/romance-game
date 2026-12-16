'use strict';

const assert = require('node:assert/strict');

async function prepare(page) {
  await page.evaluate(() => {
    if (location.origin !== 'https://romance.invalid' || window.fetch || window.XMLHttpRequest || window.WebSocket) {
      throw Error('Expected the offline DOM launcher');
    }
    const slots = new Map();
    const prompts = [];
    window.bootAudit = { slots, prompts, answer: false, holdWrite: false, holdRead: false };
    window.confirm = message => {
      prompts.push(message);
      return bootAudit.answer;
    };
    window.storage = {
      async get(key) {
        if (bootAudit.holdRead) await new Promise(resolve => { bootAudit.releaseRead = resolve; });
        return slots.has(key) ? { key, value: slots.get(key) } : null;
      },
      async set(key, value) {
        if (bootAudit.holdWrite) await new Promise(resolve => { bootAudit.releaseWrite = resolve; });
        slots.set(key, value);
        return { key, value };
      },
      async delete(key) {
        slots.delete(key);
        return { key, deleted: true };
      },
    };
  });
}

const confirm = (page, answer) => page.evaluate(answer => { bootAudit.answer = answer; }, answer);

async function saveLoad(page) {
  const at = selector => page.locator(selector);
  const title = at('#titleScreen');
  const panel = at('#saveOverlay');
  const action = at('#spBtnAction');
  const remove = at('#spBtnDelete');
  const slot = i => at(`#saveSlotList [data-slot="${i}"]`);
  const gold = () => page.evaluate(() => G.factions[G.playerFac].res.gold);
  const storedGold = i => page.evaluate(i => {
    const save = bootAudit.slots.get(SAVE_KEY_PREFIX + i);
    if (!save) return null;
    const data = JSON.parse(save);
    return data.factions[data.playerFac].res.gold;
  }, i);
  const closePanel = async () => {
    await panel.locator('[onclick="closeSaveLoadPanel()"]').click();
    await panel.waitFor({ state: 'detached' });
  };
  const choose = async i => {
    await slot(i).waitFor();
    await slot(i).click();
    assert.equal(await slot(i).evaluate(el => el.classList.contains('sel')), true);
  };

  await page.waitForFunction(() => document.getElementById('tsLoadBtn')?.title === '暂无存档');
  assert.equal(await at('#tsLoadBtn').isDisabled(), true);
  await title.locator('[onclick="_exitGame()"]').click();
  assert.equal(await title.isVisible(), true);
  await page.evaluate(async () => {
    const close = window.close, alert = window.alert;
    window.close = () => { bootAudit.closeRequested = true; };
    window.alert = () => { bootAudit.closeNotice = true; };
    try {
      bootAudit.answer = true;
      document.querySelector('[onclick="_exitGame()"]').click();
      await new Promise(resolve => setTimeout(resolve, 350));
    } finally {
      window.close = close;
      window.alert = alert;
      bootAudit.answer = false;
    }
  });
  assert.deepEqual(await page.evaluate(() => [bootAudit.closeRequested, bootAudit.closeNotice]), [true, true]);

  await title.locator('.primary').click();
  await at('[onclick="onScenarioSelect(\'190\')"]').click();
  const choices = await page.evaluate(() =>
    [...document.querySelectorAll('#factionSelectOverlay [onclick]')].filter(el =>
      el.getAttribute('onclick').startsWith('startAs(')).length);
  assert.equal(choices,
    await page.evaluate(() => Object.values(SCENARIOS['190'].factions).filter(f => f.playable).length));
  await at('#factionSelectOverlay .ts-btn').click();
  await at('[onclick="onScenarioSelect(\'214\')"]').click();
  await at('[onclick="startAs(\'shu\',\'214\')"]').click();
  await at('#mapRoot').waitFor();
  await at('#tutCard .tut-skip').click();
  await at('#tutOverlay').waitFor({ state: 'detached' });
  const base = await gold();

  await at('[onclick="showSaveLoadPanel(\'save\')"]').click();
  await slot(1).waitFor();
  assert.equal(await action.isDisabled(), true);
  assert.equal(await remove.isDisabled(), true);
  await page.evaluate(async () => {
    // Disabled network and absent selection leave storage untouched even for a stale event.
    await _onSlotSave();
    await _onSlotDelete();
    await _onSlotLoad();
  });
  await choose(1);
  assert.equal(await action.isDisabled(), false);
  assert.equal(await remove.isDisabled(), true);
  await action.click();
  await slot(1).locator('.slot-fac').waitFor();
  assert.equal(await storedGold(1), base);
  assert.equal(await slot(1).evaluate(el => el.classList.contains('sel')), true);
  assert.equal(await remove.isDisabled(), false);

  await page.evaluate(() => { G.factions.shu.res.gold += 123; });
  await action.click();
  await remove.click();
  assert.equal(await storedGold(1), base);
  await confirm(page, true);
  await action.click();
  await page.waitForFunction(gold => JSON.parse(bootAudit.slots.get(SAVE_KEY_PREFIX + 1)).factions.shu.res.gold === gold, base + 123);

  // The original save may finish after the player replaced its panel.
  await choose(2);
  await page.evaluate(() => { bootAudit.holdWrite = true; });
  await action.click();
  await page.waitForFunction(() => !!bootAudit.releaseWrite);
  await page.evaluate(() => {
    closeSaveLoadPanel();
    showSaveLoadPanel('load');
    bootAudit.holdWrite = false;
    bootAudit.releaseWrite();
  });
  await slot(3).waitFor();
  await choose(3);
  assert.equal(await action.isDisabled(), true);
  assert.equal(await storedGold(2), base + 123);
  await page.evaluate(() => _onSlotLoad());
  assert.equal(await panel.isVisible(), true);

  // In-flight list refresh loses its original DOM node on close.
  await page.evaluate(() => {
    bootAudit.holdRead = true;
    window.detachedRefresh = _refreshSlotList(true);
  });
  await page.waitForFunction(() => !!bootAudit.releaseRead);
  await panel.locator('.sp-title').click();
  assert.equal(await panel.isVisible(), true);
  await panel.click();
  await panel.waitFor({ state: 'detached' });
  await page.evaluate(async () => {
    bootAudit.holdRead = false;
    bootAudit.releaseRead();
    await window.detachedRefresh;
    await _refreshSlotList();
    _updateSlotButtons();
    closeSaveLoadPanel();
  });

  await confirm(page, false);
  await at('[title="返回主菜单"]').click();
  assert.equal(await title.count(), 0);
  await confirm(page, true);
  await at('[title="返回主菜单"]').click();
  await title.waitFor();
  await page.waitForFunction(() => !document.getElementById('tsLoadBtn').disabled);
  await at('#tsLoadBtn').click();
  await choose(2);
  await confirm(page, false);
  await action.click();
  assert.equal(await title.isVisible(), true);
  assert.equal(await panel.isVisible(), true);

  // A previously advertised slot disappeared before the store was read.
  await confirm(page, true);
  await page.evaluate(() => { bootAudit.slots.delete(SAVE_KEY_PREFIX + 2); });
  await action.click();
  await page.waitForFunction(() => [...document.querySelectorAll('.notif')].some(el => el.textContent === '读档失败'));
  assert.equal(await title.isVisible(), true);

  await choose(1);
  await page.evaluate(() => { HEX_CITY = {}; });
  await action.click();
  await panel.waitFor({ state: 'detached' });
  await at('#mapRoot').waitFor();
  assert.equal(await title.count(), 0);
  assert.equal(await gold(), base + 123);
  assert.ok(await page.evaluate(() => Object.keys(HEX_CITY).length > 0));

  await at('[title="返回主菜单"]').click();
  await page.waitForFunction(() => !document.getElementById('tsLoadBtn').disabled);
  await at('#tsLoadBtn').click();
  await choose(1);
  await confirm(page, false);
  await remove.click();
  assert.equal(await storedGold(1), base + 123);
  await confirm(page, true);
  await remove.click();
  await slot(1).locator('.slot-empty').waitFor();
  await closePanel();
  await page.waitForFunction(() => document.getElementById('tsLoadBtn').disabled);
  assert.deepEqual(await page.evaluate(() => [bootAudit.slots.size,
    bootAudit.prompts.some(s => s.includes('覆盖')), bootAudit.prompts.some(s => s.includes('删除槽位'))]), [0, true, true]);
}

async function tutorial(page) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
  await page.locator('#tutCard').waitFor();
  const result = await page.evaluate(() => {
    const state = () => [G.turn, G.factions.wei.res.gold, G.units.length, G.generals.wei.length];
    const initial = state();
    const click = selector => document.querySelector(selector).click();
    const [map, panel, turn] = ['.map-wrap', '#leftPanel', '#btnTurn'].map(s => document.querySelector(s));
    click('.tut-dot:nth-child(2)');
    const highlightsMap = map.classList.contains('tut-highlight');
    const detail = document.querySelector('#tutCard .tut-detail-btn');
    detail.click();
    const detailOpens = detail.classList.contains('open');
    detail.click();
    const detailCloses = !detail.classList.contains('open');
    click('.tut-dot:nth-child(9)');
    const tutorialCard = document.getElementById('tutCard');
    const layout = [tutorialCard.style.right, panel.classList.contains('tut-highlight'), turn.classList.contains('tut-highlight')];
    // White-box missing/replaced UI during tutorial repaint.
    const restore = [map, panel, turn].map(el => [el, el.parentNode, el.nextSibling]);
    for (const [el] of restore) el.remove();
    _renderTutPage();
    const missingTarget = document.querySelectorAll('.tut-highlight').length;
    for (const [el, parent, sibling] of restore) parent.insertBefore(el, sibling);
    click('.tut-dot:last-child');
    click('#tutCard .primary');
    closeTutorial();
    showTabHelp('_missing_');
    const unknownHelp = _tabHelpHtml('_missing_');
    return { highlightsMap, layout, detailOpens, detailCloses, missingTarget, unknownHelp,
      cleanup: [G.tutorialDone, document.querySelectorAll('.tut-section-dim').length,
        document.querySelectorAll('.tut-highlight').length],
      unchanged: JSON.stringify(initial) === JSON.stringify(state()) };
  });
  assert.deepEqual(result, {
    highlightsMap: true, layout: ['16px', true, true], detailOpens: true, detailCloses: true,
    missingTarget: 0, unknownHelp: '', cleanup: [true, 0, 0], unchanged: true,
  });
  await page.locator('#tutOverlay').waitFor({ state: 'detached' });
  await page.evaluate(() => {
    closeTutorial();
    _renderTutPage();
    _positionTutCard({});
  });
}

async function scenario(page) {
  const result = await page.evaluate(() => {
    // Synthetic scenario variants borrow the genuine registers, with the two touched
    // fixture rows restored before normal scenario materialization resumes.
    const scenarioId = '__boot_audit__';
    const sc = structuredClone(SCENARIOS['214']);
    const active = Object.entries(sc.generals).find(([, row]) => row.status === 'active');
    const wild = Object.entries(sc.generals).find(([, row]) => row.status === 'wild');
    const fac = Object.keys(sc.factions)[0];
    const [activeName, activeRow] = active;
    const [wildName, wildRow] = wild;
    delete sc.factions[fac].aiPersonality;
    delete activeRow.merit;
    delete activeRow.retainer;
    delete activeRow.post;
    activeRow.fac = '__unlisted_faction__';
    activeRow.relations = [...activeRow.relations || [], { target: wildName, type: 'audit' }, { intimacy: 5, type: 'audit' }];
    wildRow.wildData = { ...wildRow.wildData, post: { title: 'audit' }, merit: 8, retainer: { count: 700, type: 'heavy' } };
    SCENARIOS[scenarioId] = sc;
    let observed;
    try {
      const data = materializeScenario(scenarioId);
      observed = {
        aiAbsent: !Object.hasOwn(data.aiPersonalities, fac),
        activeUnlisted: data.GENS_FULL.__unlisted_faction__.some(g => g.name === activeName),
        activeWithoutBonuses: [data.initialMerit[activeName], data.initialRetainers[activeName], data.genMeta[activeName].post],
        wild: [data.initialMerit[wildName], data.initialRetainers[wildName], data.wildMeta[wildName].post],
        malformedRelationsFiltered: data.initialIntimacyPairs.every(([, target, value]) => !!target && typeof value === 'number'),
      };
    } finally { delete SCENARIOS[scenarioId]; }
    const fallbackName = '__boot_title__';
    GEN_BASE[fallbackName] = { wildMeta: { title: '待出仕' } };
    const title = _scenarioTitleFallback(fallbackName, {}, sc, {}, {}, []);
    delete GEN_BASE[fallbackName];
    return { observed, title,
      ruler: ['uniHan', 'warlord'].map(politics => _scenarioTitleFallback(fallbackName, {}, sc, { role: 'ruler' }, { politics }, [])),
      warrior: _scenarioTitleFallback(fallbackName, { war: 95 }, sc, {}, {}, []),
      defaults: [_scenarioStateFromGenBase({ birthplace: '洛阳' }), _scenarioStateFromGenBase({ birthplace: '交州' }),
        _scenarioTagsFromGenBase({ values: ['名门'] }).origin, _scenarioClassesFromGenBase({ classTagsAll: ['unknown'] })],
    };
  });
  assert.deepEqual(result, {
    observed: { aiAbsent: true, activeUnlisted: true, activeWithoutBonuses: [undefined, undefined, undefined],
      wild: [8, { count: 700, type: 'heavy' }, { title: 'audit' }], malformedRelationsFiltered: true },
    title: '待出仕', ruler: ['汉室州牧', '乱世诸侯'], warrior: '阵前猛将', defaults: ['si', 'jiao', 'noble', ['warrior']],
  });
}

async function run(launch) {
  const errors = [];
  for (const audit of [saveLoad, tutorial, scenario]) {
    const name = 'r134-boot-' + audit.name;
    const { browser, page, consoleCollector } = await launch(name);
    try {
      await prepare(page);
      await audit(page);
      consoleCollector.assertClean();
      console.log('PASS', name);
    } catch (error) {
      errors.push(new Error(name, { cause: error }));
    } finally { await browser.close(); }
  }
  if (errors.length) throw new AggregateError(errors, 'Offline boot audit');
}

module.exports = { run };
