'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

const FACTION = { 190: 'caocao', 214: 'wei' };

async function startGame(page, scenario) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
  await page.locator(`[onclick="startAs('${FACTION[scenario]}','${scenario}')"]`).click();
}

async function saveSlot(page, slot) {
  await page.locator('button[title="存档/读档"]').click();
  const row = page.locator(`.save-slot[data-slot="${slot}"]`);
  await row.click();
  await page.locator('#spBtnAction').click();
  await row.locator('.slot-fac').waitFor();
  await page.locator('#saveOverlay button[onclick="closeSaveLoadPanel()"]').click();
  await page.locator('#saveOverlay').waitFor({ state: 'detached' });
}

async function returnToTitle(page) {
  await page.locator('button[title="返回主菜单"]').click();
  await page.locator('#titleScreen').waitFor();
}

async function loadSlot(page, slot) {
  await page.locator('#tsLoadBtn').click();
  await page.locator(`.save-slot[data-slot="${slot}"]`).click();
  await page.locator('#spBtnAction').click();
  await page.locator('#titleScreen').waitFor({ state: 'detached' });
}

async function readState(page) {
  return page.evaluate(() => ({
    scenario: G.scenarioId,
    faction: G.playerFac,
    turn: G.turn,
    factions: Object.keys(G.factions).sort(),
    rosters: Object.keys(G.generals).sort(),
    diplomacy: Object.keys(G.diplo).sort(),
    deathList: Object.keys(G.genNaturalDeathTurn).sort(),
    openingLogs: G.logs.map(entry => entry.msg),
    xuchangRetainers: G.cities.xuchang.billetPool?.find(troop => troop.genName === '夏侯惇')?.troops ?? 0,
    tutorialDone: G.tutorialDone,
    resupplyOn: G.resupplyOn,
    autoDuelMode: G.autoDuelMode,
    activeTab: G.activeTab,
    activeTabButton: document.querySelector('.tab.active')?.getAttribute('onclick'),
  }));
}

function summarize(state) {
  return `${state.scenario} ${state.factions.length}/${state.rosters.length}/${state.diplomacy.length}`
    + ` 死亡名单 ${state.deathList.length}，许昌夏侯惇 ${state.xuchangRetainers}，日志 ${state.openingLogs.length}`;
}

async function switchAndReload(first, second) {
  const { browser, context, page } = await launchGame('scenario_reset');
  try {
    const gameErrors = [];
    const observePage = current => {
      current.on('dialog', dialog => dialog.accept());
      current.on('pageerror', error => gameErrors.push(error));
    };
    observePage(page);
    await startGame(page, first);
    await page.locator('#tutOverlay .tut-skip').click();
    await page.locator('#tutOverlay').waitFor({ state: 'detached' });
    const cold = await readState(page);
    await saveSlot(page, 1);
    await page.locator('#resTog').click();
    await page.locator(`.tab[onclick="switchTab('stats')"]`).click();
    await page.getByRole('button', { name: '最高勇武自动叫阵' }).click();

    await returnToTitle(page);
    await startGame(page, second);
    const switched = await readState(page);
    await saveSlot(page, 2);

    const url = page.url();
    await page.close();
    const reopened = await context.newPage();
    observePage(reopened);
    await reopened.goto(url, { waitUntil: 'domcontentloaded' });
    await loadSlot(reopened, 2);
    const reloaded = await readState(reopened);
    await returnToTitle(reopened);
    await loadSlot(reopened, 1);
    const cleanReload = await readState(reopened);

    assert.deepEqual(gameErrors, []);
    console.log(`${first} → ${second} | 冷开 ${summarize(cold)} | 切换 ${summarize(switched)}`
      + ` | 重开读档 ${summarize(reloaded)} | 读回首局 ${summarize(cleanReload)}`);
    return { cold, switched, reloaded, cleanReload };
  } finally {
    await browser.close();
  }
}

async function main() {
  const to214 = await switchAndReload('190', '214');
  const to190 = await switchAndReload('214', '190');
  const cold190 = to214.cold;
  const cold214 = to190.cold;

  assert.deepEqual([cold190.factions.length, cold190.rosters.length, cold190.diplomacy.length, cold190.deathList.length], [15, 14, 182, 98]);
  assert.deepEqual([cold214.factions.length, cold214.rosters.length, cold214.diplomacy.length, cold214.deathList.length], [5, 4, 12, 104]);
  assert.deepEqual(cold190.openingLogs, []);
  assert.equal(cold214.openingLogs.length, 2);
  assert.equal(cold214.xuchangRetainers, 1800);

  for (const [direction, target] of [[to214, cold214], [to190, cold190]]) {
    assert.deepEqual(direction.switched, { ...target, resupplyOn: false, autoDuelMode: 'best' });
    assert.deepEqual(direction.reloaded, direction.switched);
    assert.deepEqual(direction.cleanReload, direction.cold);
  }
  console.log('[scenario-reset] PASS');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
