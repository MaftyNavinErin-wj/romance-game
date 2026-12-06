'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function run() {
  const { browser, page } = await launchGame('fast_forward_prisoners');
  try {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    await page.locator("[onclick=\"switchTab('stats')\"]").click();

    // The quiet first run exercises the actual fast-forward button with an empty queue.
    const fastButton = page.locator('#btnFastForward');
    await page.evaluate(() => {
      _ffTurns = 1;
      window.finishedFastRuns = 0;
      const advance = fastForwardTurns;
      fastForwardTurns = async turns => {
        await advance(turns);
        window.finishedFastRuns++;
      };
    });
    await fastButton.click();
    await page.waitForFunction(() => window.finishedFastRuns === 1);
    assert.equal(await page.locator('#prisonerModal').isVisible(), false);

    await page.evaluate(() => {
      // Place one field battle in this turn's AI phase. The game resolves and clears
      // its own confirmation and report during fast-forward.
      const originalAI = runAI;
      runAI = async () => {
        runAI = originalAI;
        const attacker = G.units.find(u => u.fac === 'wei' && u.squads.some(sq => sq.genName === '曹操'));
        const defender = G.units.find(u => u.fac === 'shu' && u.squads.filter(sq => sq.genName).length >= 2);
        const city = CITY_MAP.hanzhong;
        const hex = hexNeighbors(city.q, city.r).find(({ col, row }) =>
          ['plain', 'road', 'hill', 'forest'].includes(HEX_TERRAIN[hkey(col, row)]));
        for (const unit of [attacker, defender]) Object.assign(unit, { hq: hex.col, hr: hex.row, status: 'halt' });
        attacker.squads.forEach(sq => { sq.troops = 10000; sq.morale = 100; });
        defender.squads.forEach(sq => { sq.troops = 800; sq.morale = 50; });
        defender._retreatedThisTurn = true;
        _pendingBattleConfirms.push({
          playerSide: [attacker], enemySide: [defender], playerIsAttacker: true, nodeLabel: '汉中城外',
        });
      };
      const resolve = resolveBattle;
      const collect = collectPrisoners;
      collectPrisoners = (...args) => {
        const random = Math.random;
        Math.random = () => 0.01;
        try { return collect(...args); } finally { Math.random = random; }
      };
      resolveBattle = (...args) => {
        const random = Math.random;
        Math.random = () => 0.5;
        try {
          const report = resolve(...args);
          window.fastBattle = {
            fastForward: _fastForward, won: report.atkWins, lost: report.defLost, before: report.defTroops,
          };
          return report;
        } finally { Math.random = random; }
      };
    });
    await fastButton.click();
    await page.waitForFunction(() => window.finishedFastRuns === 2);
    const handoff = await page.evaluate(() => ({
      turn: G.turn,
      fast: _fastForward,
      queue: G._pendingPrisoners.map(item => item.name),
      reports: _battleReports.length,
      battle: window.fastBattle,
      blocked: _hasUnresolvedPlayerDecision(),
    }));
    const prisonerModal = page.locator('#prisonerModal');
    const visible = await prisonerModal.isVisible();
    console.log({ ...handoff, prisonerModal: visible });
    assert.equal(handoff.fast, false);
    assert.equal(handoff.reports, 0);
    assert.ok(handoff.battle?.fastForward && handoff.battle.won);
    assert.ok(handoff.queue.length >= 2);
    assert.equal(handoff.blocked, true);
    if (!visible) {
      await page.locator('#btnTurn').click();
      assert.equal(await page.evaluate(() => G.turn), handoff.turn);
    }
    assert.equal(visible, true, 'Fast-forward must return the first pending prisoner decision');

    for (const name of handoff.queue) {
      await prisonerModal.getByText(name, { exact: true }).waitFor();
      await prisonerModal.locator("button[onclick*='release']").click();
    }
    assert.deepEqual(await page.evaluate(() => G._pendingPrisoners), []);
    assert.equal(await prisonerModal.isVisible(), false);
    await page.locator('#btnTurn').click();
    await page.waitForFunction(turn => G.turn === turn + 1, handoff.turn);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
