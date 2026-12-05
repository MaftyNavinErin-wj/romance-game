'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

const CASES = [
  { scenario: '190', faction: 'caocao', id: 'general_ceremony',
    name: '拜将大典', choice: '册封五大将军', duration: 18 },
  { scenario: '214', faction: 'shu', id: 'warrior_rivalry',
    name: '猛将争锋', choice: '安排比试', duration: 24 },
];

async function startGame(page, { scenario, faction }) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
  await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
}

async function checkManual(page, test) {
  await startGame(page, test);
  await page.locator('#btnTurn').click();
  const modal = page.locator('#eventModal');
  const choice = modal.getByText(test.choice);
  await choice.waitFor();
  const before = await page.evaluate(() => {
    const { def, fid, ctx } = G._pendingEvent;
    return {
      id: def.id, playerOnly: def.playerOnly, fid, turn: G.turn,
      cooldown: G._eventCooldown[def.id] ?? null,
      genA: ctx.genA, genB: ctx.genB,
      intimacy: ctx.genA ? getIntimacy(ctx.genA, ctx.genB) : null,
    };
  });
  assert.equal(before.id, test.id);
  assert.equal(before.playerOnly, true);
  assert.equal(before.fid, test.faction);
  assert.equal(before.turn, 2);
  assert.equal(before.cooldown, null);

  await choice.click();
  const after = await page.evaluate(({ id, genA, genB, name }) => {
    const { category } = EVENT_DEFS.find(def => def.id === id);
    return {
      cooldown: G._eventCooldown[id], category: G._eventCatCooldown[category],
      chosen: G.logs.filter(entry => entry.msg.includes(`${name}——`)).length,
      intimacy: genA ? getIntimacy(genA, genB) : null,
    };
  }, { ...before, name: test.name });
  assert.equal(after.cooldown, test.duration);
  assert.equal(after.category, 3);
  assert.equal(after.chosen, 1);
  if (before.genA) assert.equal(after.intimacy, before.intimacy + 25);
  else assert.equal(await page.locator('#ceremonyModal').isVisible(), true);
  console.log(`${test.scenario} 普通推进第 2 旬手选「${test.name}」，冷却 ${after.cooldown}/${after.category}`);
}

async function checkFastForward(page, test) {
  await startGame(page, test);
  const result = await page.evaluate(async () => {
    const playerOnlyResolved = [];
    const autoResolve = _autoResolvePlayerEvent;
    _autoResolvePlayerEvent = function (event) {
      autoResolve(event);
      if (event.def.playerOnly && G._eventCooldown[event.def.id] === event.def.cooldown) {
        playerOnlyResolved.push({ id: event.def.id, fid: event.fid });
      }
    };
    await fastForwardTurns(10);
    return {
      turn: G.turn, playerOnlyResolved, pending: G._pendingEvent?.def.id ?? null,
      queued: G._eventQueue.length,
    };
  });
  assert.equal(result.turn, 11);
  assert.equal(result.pending, null);
  assert.equal(result.queued, 0);
  assert.ok(result.playerOnlyResolved.length > 0);
  assert.ok(result.playerOnlyResolved.every(event => event.fid === test.faction));
  assert.equal(await page.locator('#eventModal').isVisible(), false);
  console.log(`${test.scenario} 快进第 1 → 11 旬自动结算玩家专属事件 ${result.playerOnlyResolved.map(event => event.id).join('、')}`);
}

async function main() {
  for (const test of CASES) {
    const { browser, context, page } = await launchGame('player_event_paths');
    try {
      const url = page.url();
      await checkManual(page, test);
      const fast = await context.newPage();
      await fast.goto(url, { waitUntil: 'domcontentloaded' });
      await checkFastForward(fast, test);
    } finally {
      await browser.close();
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
