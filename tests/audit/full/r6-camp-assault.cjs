'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function checkCampHolds(page, kind) {
  const { playerId, enemyId } = await setup(page, kind);
  const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
  await page.evaluate(() => {
    const { player, enemy } = window.battleAudit;
    player.squads[0].troops = 50;
    enemy.squads[0].troops = enemy.squads[0].maxTroops = 8500;
    renderAll();
  });
  await unit(playerId).click();
  await unit(enemyId).click();
  const raid = kind === 'camp-raid-holds';
  if (raid) await page.evaluate(() => { Math.random = () => 0.01; });
  await page.locator(raid ? '#bcBtnRetreat' : '#bcBtnFight').click();
  const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
  await close.waitFor({ timeout: 25000 });
  const result = await page.evaluate(() => {
    const { player, enemy, positions } = window.battleAudit;
    return { won: _currentBattleReport.atkWins, raidSuccess: _currentBattleReport.raidSuccess,
      attacker: getUnitTroops(player), defender: getUnitTroops(enemy), status: enemy.status,
      stayed: enemy.hq === positions[1].col && enemy.hr === positions[1].row };
  });
  console.log(JSON.stringify({ kind, ...result }));
  assert.equal(result.won, false);
  if (raid) assert.equal(result.raidSuccess, true);
  assert.equal(result.attacker, 0);
  assert.ok(result.defender > 0);
  assert.equal(result.stayed, true);
  assert.equal(result.status, 'camp');
  await close.click();
  const secondId = await page.evaluate(() => {
    const { col, row } = window.battleAudit.positions[0];
    const second = createUnit({ fac: 'wei', spawnCityId: 'liangzhou',
      squads: [{ genName: '徐晃', type: 'heavy', troops: 3000, maxTroops: 3000, morale: 80 }] });
    Object.assign(second, { hq: col, hr: row, status: 'halt', mobilizingTurns: 0, _apRemaining: 10 });
    if (!G.units.includes(second)) G.units.push(second);
    updateFog('wei');
    renderAll();
    return second.id;
  });
  await unit(secondId).click();
  await unit(enemyId).click();
  await page.getByRole('button', { name: /强攻营寨/ }).waitFor();
}

async function run(launch = launchGame, only) {
  for (const kind of ['camp-ordinary', 'camp-luxun', 'camp-assault-holds', 'camp-raid-holds']) {
    if (only && kind !== only) continue;
    const { browser, page, consoleCollector } = await launch('r6-camp-assault');
    try {
      if (kind.endsWith('-holds')) {
        await checkCampHolds(page, kind);
        assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
        continue;
      }
      const { playerId, enemyId } = await setup(page, kind);
      const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
      await page.evaluate(() => {
        const audit = window.battleAudit;
        const battle = resolveBattle;
        audit.entries = [];
        resolveBattle = function (attackers, defenders, terrain) {
          const squad = defenders[0].squads[0];
          audit.entries.push({ morale: squad.morale, defense: squad._defBonus });
          return battle(attackers, defenders, terrain);
        };
      });
      for (const encounter of [1, 2]) {
        if (encounter === 2) {
          // Re-establish contact. Keep the surviving squads' actual strength and morale.
          await page.evaluate(() => {
            const { player, enemy, positions } = window.battleAudit;
            [player, enemy].forEach((army, index) => {
              if (!G.units.includes(army) || !getUnitTroops(army)) throw Error('Rematch needs survivors');
              const { col, row } = positions[index];
              Object.assign(army, { hq: col, hr: row, status: index ? 'camp' : 'halt', _apRemaining: 10 });
            });
            updateFog(G.playerFac);
            renderAll();
          });
        }
        await unit(playerId).click();
        await unit(enemyId).click();
        await page.locator('#battleConfirmModal').waitFor();
        const hasLuXun = kind === 'camp-luxun';
        const defenseText = hasLuXun ? /火营.*防御加成失效/ : /营寨防御\+10%/;
        const preview = await page.locator('#bcEnemyContent').innerText();
        const strategy = await page.locator('#bcDuelArea').innerText();
        const expectedOdds = await page.evaluate(mult => {
          const { player, enemy } = window.battleAudit;
          const projected = mult === 1 ? { ...enemy, squads: enemy.squads.map(sq => ({ ...sq, morale: Math.max(10, sq.morale - 5) })) } : enemy;
          return getStrengthLabel(calcUnitATK(player, [projected]), calcUnitDEF(projected) * mult);
        }, hasLuXun ? 1 : 1.1);
        assert.ok((await page.locator('#bcOdds').innerHTML()).includes(expectedOdds));
        const before = await page.evaluate(() => {
          if (_currentBattleConfirm._aiPreDuel) throw Error('Unexpected duel in morale control');
          return window.battleAudit.enemy.squads[0].morale;
        });
        await page.locator('#bcBtnFight').click();
        const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
        await close.waitFor({ timeout: 25000 });
        const result = await page.evaluate(() => {
          const { entries, enemy } = window.battleAudit;
          return { entry: entries.at(-1), count: entries.length, after: enemy.squads[0].morale,
            residualDefense: enemy.squads[0]._defBonus ?? null, troops: getUnitTroops(enemy) };
        });
        console.log(JSON.stringify({ kind, encounter, before, ...result }));
        assert.equal(result.count, encounter);
        assert.match(preview, defenseText);
        assert.match(strategy, defenseText);
        const report = await page.locator('#battleModal').innerText();
        assert.match(report, defenseText);
        if (hasLuXun) assert.doesNotMatch(report, /防御\+10%/);
        assert.equal(result.entry.morale, hasLuXun ? Math.max(10, before - 5) : before);
        assert.equal(result.entry.defense, hasLuXun ? 1 : 1.10);
        assert.equal(result.residualDefense, null);
        await close.click();
      }
      assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
