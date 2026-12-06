'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function main() {
  const { browser, page } = await launchGame('retreat-loss');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();

    const cases = [
      { before: [200], after: [169] },
      { before: [100, 100], after: [84, 85] },
      { before: [103, 102, 101], after: [87, 86, 86] },
      { before: [0, 1, 0], after: [0, 0, 0] },
      { before: [1, 399], after: [1, 337] },
    ];
    for (const { before, after } of cases) {
      await page.evaluate(before => {
        const spot = Object.keys(HEX_TERRAIN).map(hparse).find(({ col, row }) =>
          !HEX_CITY[hkey(col, row)] && getTerrainAt(col, row) === 'plain' &&
          hexNeighbors(col, row).every(nb =>
            !HEX_CITY[hkey(nb.col, nb.row)] && getTerrainAt(nb.col, nb.row) === 'plain'));
        const approach = hexNeighbors(spot.col, spot.row)[0];
        const spawn = (fac, names, counts, position) => Object.assign(createUnit({
          fac,
          spawnCityId: fac === 'wei' ? 'liangzhou' : 'chengdu',
          squads: counts.map((troops, i) => ({
            genName: names[i], type: 'light', troops, maxTroops: troops, morale: 80,
          })),
        }), { hq: position.col, hr: position.row, status: 'halt' });
        const fleeing = spawn('wei', ['荀攸', '满宠', '陈群'], before, spot);
        const chaser = spawn('shu', ['伊籍'], [9000], approach);
        G.units = [fleeing, chaser];
        window.retreatLoss = { fleeing, expected: null, messages: [] };
        const originalCalc = calcPursuitLoss;
        calcPursuitLoss = (fleeSide, chaseSide) => {
          calcPursuitLoss = originalCalc;
          const loss = originalCalc(fleeSide, chaseSide);
          window.retreatLoss.expected = loss;
          return loss;
        };
        const originalLog = log;
        log = (message, type) => {
          if (message.includes('撤退被追击')) {
            log = originalLog;
            window.retreatLoss.messages.push(message);
          }
          return originalLog(message, type);
        };
        Math.random = () => 0.5;
        _pendingBattleConfirms.push({ playerSide: [fleeing], enemySide: [chaser], nodeLabel: '撤退损失' });
        _showNextBattleConfirm();
      }, before);

      const hint = await page.locator('#bcRetreatHint').innerText();
      assert.match(hint, /可退，但恐遭追击损失/);
      await page.locator('#bcBtnRetreat').click();
      const actual = await page.evaluate(() => {
        const { fleeing, expected, messages } = window.retreatLoss;
        return { expected, messages, after: fleeing.squads.map(squad => squad.troops) };
      });
      const deducted = before.reduce((sum, troops, i) => sum + troops - actual.after[i], 0);
      console.log(JSON.stringify({ before, hint, deducted, ...actual }));
      assert.ok(actual.expected > 0);
      assert.deepEqual(actual.messages, [`🏃 荀攸部撤退被追击，损失${actual.expected}人`]);
      assert.equal(deducted, actual.expected);
      assert.deepEqual(actual.after, after);
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
