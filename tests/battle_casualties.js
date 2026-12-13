'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function playCase(scenario, fid, enemy, action) {
  const { browser, page } = await launchGame('battle_casualties');
  try {
    page.setDefaultTimeout(7000);
    await page.locator('#titleScreen .primary').click();
    await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
    await page.locator(`[onclick="startAs('${fid}','${scenario}')"]`).click();
    await page.evaluate(async enemy => {
      if (document.getElementById('tutOverlay')) closeTutorial();
      diploWar(enemy, null);
      await nextTurn();
    }, enemy);
    // 按原复现选事件首项，保留它打开但未确认的册封候选窗。
    const choices = page.locator('#eventModalBody [onclick^="resolveEventChoice"]:not([disabled])');
    for (let count = 0; count < 8 && await choices.first().isVisible(); count++) {
      await choices.first().dispatchEvent('click');
      await page.waitForFunction(() => G._pendingEvent || G._eventQueue.length === 0);
    }
    await page.evaluate(() => {
      _playSiegeBattleAnim = async () => {};
      const resolve = resolveBattle;
      window.combat = null;
      resolveBattle = (attackers, defenders, terrain) => {
        const total = units => units.reduce((sum, unit) => sum + getUnitTroops(unit), 0);
        const before = [total(attackers), total(defenders)];
        const report = resolve(attackers, defenders, terrain);
        const after = [total(attackers), total(defenders)];
        window.combat = { before, after, attackWon: report.atkWins, losses: [report.atkLost, report.defLost] };
        return report;
      };
    });
    await action(page);
    // Field duels and the collision animation finish before the report opens.
    await page.locator('#battleModal').waitFor({ timeout: 20000 });
    const reported = await page.locator('#battleModal .br-result-row')
      .filter({ hasText: '胜方损失' }).first().textContent();
    return { ...await page.evaluate(() => window.combat), reported };
  } finally {
    await browser.close();
  }
}

async function siege(page) {
  const ordered = await page.evaluate(() => {
    const caoRen = G.units.find(unit => unit.fac === 'wei' && unit.squads[0].genName === '曹仁');
    Object.assign(caoRen, { hq: 35, hr: 33 });
    const { q, r } = CITY_MAP.shangyong;
    return issueUnitMove(caoRen, q, r, 'shangyong', true);
  });
  assert.equal(ordered, true);
  await page.locator('#siegeArrivalModal').getByText('直接攻城', { exact: false }).dispatchEvent('click');
}

async function field(page) {
  const ordered = await page.evaluate(() => {
    const attacker = G.units.find(unit => unit.fac === 'caocao' && getUnitTroops(unit) === 2700);
    const defender = G.units.find(unit => unit.fac === 'dongzhuo' && getUnitTroops(unit) === 6200);
    Object.assign(attacker, { hq: 53, hr: 24 });
    Object.assign(defender, { hq: 52, hr: 25 });
    return issueUnitMove(attacker, defender.hq, defender.hr, null, true);
  });
  assert.equal(ordered, true);
  await page.locator('#battleConfirmModal').waitFor();
  await page.locator('#bcBtnFight').dispatchEvent('click');
}

async function checkAmbushes() {
  const { browser, page } = await launchGame('battle_casualties');
  try {
    return await page.evaluate(() => {
      function run(strongAmbushes) {
        startAs('wei', '214');
        Math.random = () => 0.5;
        const stronger = G.units.filter(unit => unit.fac === 'wei').slice(0, 2);
        const weaker = G.units.filter(unit => unit.fac === 'shu').slice(0, 1);
        const strongSquads = stronger.flatMap(unit => unit.squads);
        const weakSquads = weaker.flatMap(unit => unit.squads);
        strongSquads.forEach((squad, index) => {
          squad.troops = 4200 + index * 600;
          setRetainers(squad.genName, 2500, squad.type);
        });
        weakSquads.forEach(squad => { squad.troops = 1300; });
        const before = strongSquads.map(squad => [squad.troops, getRetainers(squad.genName)]);
        const report = strongAmbushes
          ? resolveAmbush(stronger, weaker, 'plain', false)
          : resolveAmbush(weaker, stronger, 'plain', false);
        const squads = strongSquads.map((squad, index) => {
          const [troops, retainers] = before[index];
          const lost = troops - squad.troops;
          return {
            lost,
            expectedRetainers: Math.floor(lost * ((retainers / troops) * RETAINER_PROTECT)),
            lostRetainers: retainers - getRetainers(squad.genName),
          };
        });
        return {
          strongAmbushes,
          ambushWon: report.ambushWins,
          reported: strongAmbushes ? report.ambushLost : report.victimLost,
          squads,
        };
      }
      return [run(true), run(false)];
    });
  } finally {
    await browser.close();
  }
}

async function main() {
  const siegeResult = await playCase('214', 'wei', 'shu', siege);
  const fieldResult = await playCase('190', 'caocao', 'dongzhuo', field);
  const ambushResults = await checkAmbushes();
  console.log('#49', JSON.stringify({ siegeResult, fieldResult, ambushResults }, null, 2));
  assert.deepEqual(siegeResult.before, [5500, 1890]);
  assert.equal(siegeResult.attackWon, true);
  assert.deepEqual(siegeResult.losses, [172, 753]);
  assert.deepEqual(siegeResult.after, [5328, 1137]);
  assert.match(siegeResult.reported, /胜方损失\s*-172兵/);
  assert.deepEqual(fieldResult.before, [2700, 6200]);
  assert.equal(fieldResult.attackWon, false);
  assert.deepEqual(fieldResult.losses, [1697, 599]);
  assert.deepEqual(fieldResult.after, [1003, 5601]);
  assert.match(fieldResult.reported, /胜方损失\s*-599兵/);
  assert.deepEqual(ambushResults.map(outcome => outcome.reported), [376, 364]);
  for (const outcome of ambushResults) {
    assert.equal(outcome.ambushWon, outcome.strongAmbushes);
    assert.ok(outcome.squads.length > 1);
    assert.equal(outcome.squads.reduce((sum, squad) => sum + squad.lost, 0), outcome.reported);
    for (const squad of outcome.squads) assert.equal(squad.lostRetainers, squad.expectedRetainers);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
