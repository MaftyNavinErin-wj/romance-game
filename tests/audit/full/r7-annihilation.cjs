'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function encounter(kind, playerTroops, enemyTroops) {
  const { browser, page } = await launchGame('r7-annihilation');
  try {
    const { playerId, enemyId } = await setup(page, kind);
    const isAmbush = kind.startsWith('ambush');
    const genNames = await page.evaluate(({ isAmbush, playerTroops, enemyTroops }) => {
      const { player, enemy } = window.battleAudit;
      Object.assign(player.squads[0], { troops: playerTroops, maxTroops: playerTroops });
      if (!isAmbush) Object.assign(enemy.squads[0], { troops: enemyTroops, maxTroops: enemyTroops });
      const loyaltyEvent = applyLoyaltyEvent;
      applyLoyaltyEvent = (fac, event, context) => {
        if (event === 'battle_loss') window.lossRatio = context.lostRatio;
        return loyaltyEvent(fac, event, context);
      };
      const retreat = doRetreat;
      doRetreat = (losers, winners, result) => {
        window.beforePursuit = getUnitTroops(losers[0]);
        return retreat(losers, winners, result);
      };
      renderAll();
      return [player.squads[0].genName, enemy.squads[0].genName];
    }, { isAmbush, playerTroops, enemyTroops });
    const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
    await unit(playerId).click();
    if (isAmbush) {
      await page.locator(`button[onclick="setAmbush('${playerId}')"]`).click();
      await page.locator('#btnTurn').click();
      await page.waitForFunction(() => !document.getElementById('btnTurn').disabled);
      const event = page.locator('#eventModal');
      while (await page.evaluate(() => !!G._pendingEvent || G._eventQueue?.length > 0)) {
        await event.locator('[onclick^="resolveEventChoice("]:not([disabled])').first().click();
      }
    } else {
      await unit(enemyId).click();
    }
    await page.locator('#bcBtnFight').waitFor();
    await page.evaluate(({ isAmbush, enemyTroops }) => {
      // The AI commits to contact before we reduce the exposed army to 50 soldiers.
      if (isAmbush) {
        const squad = window.battleAudit.enemy.squads[0];
        Object.assign(squad, { troops: enemyTroops, maxTroops: enemyTroops });
      }
      Math.random = () => 0.01;
    }, { isAmbush, enemyTroops });
    await page.locator('#bcBtnFight').click();
    await page.locator('#battleModal button[onclick="closeBattleModal()"]').waitFor();
    const result = await page.evaluate(genNames => {
      const { player, enemy } = window.battleAudit;
      const report = _currentBattleReport;
      const playerWon = report.atkWins ?? report.ambushWins;
      const loser = playerWon ? enemy : player;
      const lost = playerWon ? report.defLost ?? report.victimLost : report.atkLost ?? report.ambushLost;
      return { lost, playerWon, annihilated: report.annihilated, loserOnMap: G.units.includes(loser),
        remaining: getUnitTroops(loser), beforePursuit: window.beforePursuit ?? null,
        start: playerWon ? report.defTroops ?? report.victimTroops : report.atkTroops ?? report.ambushTroops,
        lossRatio: window.lossRatio ?? null, retainer: getRetainers(genNames[playerWon ? 1 : 0]) };
    }, genNames);
    result.text = await page.locator('#battleModal').innerText();
    return result;
  } finally {
    await browser.close();
  }
}

async function main() {
  const field = await encounter('field', 50, 3500);
  const survived = await encounter('field', 2000, 3500);
  console.log(JSON.stringify({ field, survived }));
  const ambush = await encounter('ambush-fire', 6000, 50);
  console.log(JSON.stringify({ ambush }));

  for (const [result, playerWon] of [[field, false], [ambush, true]]) {
    assert.equal(result.annihilated, true);
    assert.equal(result.playerWon, playerWon);
    assert.equal(result.remaining, 0);
    assert.equal(result.loserOnMap, false);
    assert.equal(result.retainer, 0);
    assert.equal(result.beforePursuit, null);
    assert.equal(result.start, 50);
    assert.equal(result.lost, 50);
    assert.match(result.text, /败方损失\s*-50兵/);
    assert.match(result.text, /全军覆没/);
    assert.doesNotMatch(result.text, /成功脱离接触/);
  }
  assert.equal(field.lossRatio, 1);
  assert.equal(survived.annihilated, false);
  assert.equal(survived.playerWon, false);
  assert.equal(survived.loserOnMap, true);
  assert.ok(survived.remaining > 0);
  assert.equal(survived.lost + survived.beforePursuit, 2000);
  assert.match(survived.text, /败军溃逃时遭到追击/);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
