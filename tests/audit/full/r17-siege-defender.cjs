'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r17-siege-defender');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    page.setDefaultTimeout(5000);
    const cases = [
      { name: '张辽', intelligence: 59, hold: true },
      { name: '郝昭', intelligence: 90, hold: true },
      { name: '郝昭', intelligence: 90, hold: true, leaves: true },
      { name: '张辽', intelligence: 75, hold: false },
    ];
    for (const [index, scenario] of cases.entries()) {
      if (index) await page.reload({ waitUntil: 'domcontentloaded' });
      await setup(page, 'field');
      const before = await page.evaluate(({ name, intelligence }) => {
        const { player, enemy } = window.battleAudit;
        const city = G.cities.xuchang;
        const { q, r } = CITY_MAP[city.id];
        const neighbor = hexNeighbors(q, r).find(p => {
          const k = hkey(p.col, p.row);
          return !HEX_CITY[k] && !isWaterHex(p.col, p.row) && getHexMoveCost(p.col, p.row, 'heavy') < 999;
        });
        const place = (u, hq, hr, status) => Object.assign(u, { hq, hr, status, _retreatedThisTurn: false });
        const squad = (genName, troops) => ({ genName, type: 'heavy', troops, maxTroops: troops, morale: 90 });
        place(player, q, r, 'garrison');
        player.squads = [squad(name, 9000)];
        const support = place(createUnit({ fac: 'wei', spawnCityId: city.id,
          squads: [squad('于禁', 5000)] }), q, r, 'garrison');
        place(enemy, neighbor.col, neighbor.row, 'siege');
        enemy.squads = [squad('魏延', 901), squad('关平', 300)];
        enemy.siegeTarget = city.id;
        enemy._siegeTurnCount = 3;
        const attackerSupport = place(createUnit({ fac: 'shu', spawnCityId: 'chengdu',
          squads: [squad('严颜', 1403)] }), neighbor.col, neighbor.row, 'halt');
        GEN_MAP[name] = { ...GEN_MAP[name], int: intelligence };
        GEN_MAP['于禁'] = { ...GEN_MAP['于禁'], int: 40 };
        city.garrison = 1200;
        city.siegeDecay = 0.25;
        const base = getSiegeDefMult(city);
        G.units = [player, support, enemy, attackerSupport];
        Math.random = () => 0.5;
        updateFog('wei');
        renderAll();
        const accepted = aiInitiateBattle(enemy);
        _showNextBattleConfirm();
        window.battleAudit.support = support;
        return { base, accepted, cards: _currentBattleConfirm && {
          defenders: _currentBattleConfirm.playerSide.length,
          attackers: _currentBattleConfirm.enemySide.length,
        } };
      }, scenario);
      assert.equal(before.accepted, true);
      assert.deepEqual(before.cards, { defenders: 2, attackers: 2 });
      await page.locator('#battleConfirmModal').waitFor();
      assert.match(await page.locator('#bcLocation').innerText(), /敌军攻城/);
      const friendly = await page.locator('#bcPlayerContent').innerText();
      assert.match(friendly, /合计兵力 1\.4万/);
      assert.match(friendly, /城防军 1200人/);
      assert.match(friendly, /于禁/);
      const enemy = await page.locator('#bcEnemyContent').innerText();
      assert.match(enemy, /已围城3旬/);
      assert.match(await page.locator('#bcOdds').innerText(), /围城进度25%/);
      if (scenario.intelligence < 60) {
        assert.equal(enemy.match(/不明部队/g)?.length, 2);
        assert.doesNotMatch(enemy, /魏延|关平|严颜|1,201|1,403/);
      } else if (scenario.intelligence >= 90) {
        for (const name of ['魏延', '关平', '严颜']) assert.match(enemy, new RegExp(name + '武'));
        assert.match(enemy, /1,201/);
        assert.match(enemy, /1,403/);
      } else {
        assert.match(enemy, /情报较清晰/);
        assert.match(enemy, /魏延.*关平/);
        assert.match(enemy, /严颜/);
        assert.doesNotMatch(enemy, /武\d|智\d|1,201|1,403/);
      }
      const option = page.locator(scenario.hold ? '#bcBtnFight' : '#bcBtnRetreat');
      const optionText = await option.innerText();
      assert.match(optionText, scenario.hold ? /坚守城池/ : /出城迎战/);
      if (scenario.hold) {
        const expectedPreview = before.base + (scenario.name === '郝昭' ? 0.15 : 0);
        assert.equal(optionText.match(/×([\d.]+)/)[1], expectedPreview.toFixed(2));
        assert.ok((await page.locator('#bcOdds').innerText()).includes('×' + expectedPreview.toFixed(2)));
      }
      if (scenario.leaves) {
        await page.evaluate(() => {
          const { player } = window.battleAudit;
          Object.assign(player, { hq: CITY_MAP.liangzhou.q, hr: CITY_MAP.liangzhou.r });
        });
      }
      await option.click();
      const close = page.locator('#battleModal [onclick="closeBattleModal()"]');
      await close.waitFor({ timeout: 25000 });
      const settled = await page.evaluate(() => {
        const r = _currentBattleReport;
        const { player, support } = window.battleAudit;
        return { type: r.type, atkFac: r.atkFac, defFac: r.defFac, defMult: r.defMult,
          owner: G.cities.xuchang.fac, garrison: G.cities.xuchang.garrison,
          home: [player, support].map(u => [getUnitNodeId(u), u.status]),
          skills: (r.skillLogs || []).map(skill => skill.name) };
      });
      assert.deepEqual([settled.atkFac, settled.defFac, settled.owner], ['shu', 'wei', 'wei']);
      if (scenario.hold) {
        assert.equal(settled.type, 'siege');
        assert.ok(settled.garrison < 1200);
        const hasHaoZhao = scenario.name === '郝昭' && !scenario.leaves;
        assert.equal(settled.skills.includes('拒蜀'), hasHaoZhao);
        assert.equal(settled.defMult, before.base + (hasHaoZhao ? 0.15 : 0));
        if (scenario.leaves) assert.deepEqual(settled.home[0], ['liangzhou', 'garrison']);
      } else {
        assert.equal(settled.type, 'battle');
        assert.equal(settled.defMult, undefined);
        assert.equal(settled.garrison, 1200);
        assert.deepEqual(settled.home, [['xuchang', 'garrison'], ['xuchang', 'garrison']]);
      }
      await close.click();
      console.log(`PASS siege defender ${scenario.hold ? 'hold' : 'sortie'}, INT ${scenario.intelligence} and two-army panels`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
