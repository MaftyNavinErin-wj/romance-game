'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function runEncounter(raidRoll) {
  const { browser, page, consoleCollector } = await launchGame('r7-raid-initiative');
  try {
    const { playerId, enemyId } = await setup(page, 'camp-raid');
    const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
    const closeReport = page.locator('#battleModal button[onclick="closeBattleModal()"]');
    await page.evaluate(raidRoll => {
      const audit = window.battleAudit;
      const resolveField = resolveBattle;
      Object.assign(audit.player.squads[0], { troops: 4000, maxTroops: 4000 });
      renderAll();
      audit.entries = [];
      Math.random = () => raidRoll;
      resolveBattle = function (attackers, defenders, terrain, ...options) {
        const squads = [...attackers, ...defenders].flatMap(army => army.squads);
        const inputs = squads.map(squad => [squad.troops, squad.morale]);
        const outerRandom = Math.random;
        Math.random = () => 0.5;
        try {
          const report = resolveField(attackers, defenders, terrain, ...options);
          audit.entries.push({ terrain, inputs, atkATK: report.atkATK, defATK: report.defATK,
            atkDEF: report.atkDEF, defDEF: report.defDEF, defLost: report.defLost });
          return report;
        } finally {
          Math.random = outerRandom;
        }
      };
    }, raidRoll);

    await unit(playerId).click();
    await unit(enemyId).click();
    await page.locator('#bcBtnRetreat').click();
    await closeReport.waitFor();
    const raid = await page.evaluate(() => ({
      success: _currentBattleReport.raidSuccess,
      bonus: _currentBattleReport.raidBonus ?? null,
      entries: window.battleAudit.entries.slice(),
    }));
    const initiativeText = /攻方先手\s*×1\.10 加成/;
    const raidText = await page.locator('#battleModal').innerText();
    if (raid.success) assert.match(raidText, initiativeText);
    else assert.doesNotMatch(raidText, initiativeText);
    await closeReport.click();

    // Re-establish contact for a normal field battle with the same inputs as a successful raid.
    await page.evaluate(() => {
      const { player, enemy, positions } = window.battleAudit;
      [player, enemy].forEach((army, index) => {
        if (!G.units.includes(army) || !getUnitTroops(army)) throw Error('Rematch needs survivors');
        const { col, row } = positions[index];
        Object.assign(army, { hq: col, hr: row, status: 'halt', _apRemaining: 10,
          _retreatedThisTurn: true });
        Object.assign(army.squads[0], { troops: index ? 3500 : 4000, morale: index ? 50 : 80 });
      });
      updateFog(G.playerFac);
      renderAll();
    });
    await unit(playerId).click();
    await unit(enemyId).click();
    await page.locator('#bcBtnFight').click();
    await closeReport.waitFor();
    assert.doesNotMatch(await page.locator('#battleModal').innerText(), initiativeText);
    const field = await page.evaluate(() => ({
      bonus: _currentBattleReport.raidBonus ?? null,
      entries: window.battleAudit.entries.slice(),
    }));
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    return { raid, field };
  } finally {
    await browser.close();
  }
}

async function main() {
  const failed = await runEncounter(0.99);
  const successful = await runEncounter(0.01);
  console.log(JSON.stringify({ failed, successful }));
  assert.equal(failed.raid.success, false);
  assert.equal(failed.raid.bonus, null);
  assert.equal(failed.raid.entries.length, 0);
  assert.equal(successful.raid.success, true);
  assert.equal(successful.raid.entries.length, 1);
  assert.equal(failed.field.bonus, null);
  assert.equal(successful.field.bonus, null);
  assert.equal(failed.field.entries.length, 1);
  assert.equal(successful.field.entries.length, 2);
  const [raid, rematch] = successful.field.entries;
  const [field] = failed.field.entries;
  assert.deepEqual(rematch, field);
  assert.deepEqual(raid.inputs, field.inputs);
  assert.equal(raid.terrain, field.terrain);
  assert.equal(raid.defATK, field.defATK);
  assert.equal(raid.atkDEF, field.atkDEF);
  assert.equal(raid.defDEF, field.defDEF);
  assert.ok(Math.abs(raid.atkATK - field.atkATK * 1.10) <= 1.05,
    `Expected the raid to multiply field ATK ${field.atkATK} by 1.10, got ${raid.atkATK}`);
  assert.equal(successful.raid.bonus, 1.10);
  assert.ok(raid.defLost > field.defLost);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
