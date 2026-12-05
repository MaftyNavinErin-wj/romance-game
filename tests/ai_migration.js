'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function main() {
  const { browser, page } = await launchGame('ai_migration');
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
    const outcomes = await page.evaluate(() => {
      const source = G.cities.hanzhong;
      const target = G.cities.yizhou_n;
      const faction = G.factions.shu;
      const enemy = G.units.find(u => u.fac === 'wei');
      const pos = CITY_MAP.hanzhong;
      const safePos = CITY_MAP.yizhou_n;
      const threat = Object.keys(HEX_TERRAIN).map(hparse).find(({ col, row }) => {
        const distance = hexDist(col, row, pos.q, pos.r);
        return distance > MIGRATE_ENEMY_CHECK_RANGE && distance <= 6 &&
          hexDist(col, row, safePos.q, safePos.r) > MIGRATE_ENEMY_CHECK_RANGE;
      });
      if (!threat) throw new Error('No threat hex found outside migration exclusion range');
      G.units = [enemy];
      enemy.squads[0].troops = 4000;
      G.diplo['shu-wei'].status = 'enemy';
      G.diplo['wei-shu'].status = 'enemy';
      Object.values(G.cities).filter(c => c.fac === 'shu' && c !== source).forEach(c => { c._migrateCooldown = G.turn + 6; });
      target.storage = 1000000;
      delete _techEffectCache.shu;
      const testMigration = (civil, nearby, legacyPersonality) => {
        faction.ethos.civil = civil;
        if (legacyPersonality) faction.aiPersonality = legacyPersonality;
        else delete faction.aiPersonality;
        G._migratedThisTurn = false;
        Object.assign(source, { pop: 120000, garrison: 0, _migrateCooldown: 0 });
        target.pop = 80000;
        const tile = nearby ? { col: pos.q, row: pos.r } : threat;
        Object.assign(enemy, { hq: tile.col, hr: tile.row });
        _aiConsiderMigration('shu');
        return [source.pop, target.pop];
      };
      return {
        normal: testMigration(0, false),
        oldPersonality: testMigration(0, false, 'reckless'),
        benevolent: testMigration(-21, false),
        enemyTooClose: testMigration(0, true),
      };
    });
    console.log('214 蜀汉迁民', outcomes);
    assert.notDeepEqual(outcomes.normal, [120000, 80000]);
    assert.deepEqual(outcomes.oldPersonality, outcomes.normal);
    assert.deepEqual(outcomes.benevolent, [120000, 80000]);
    assert.deepEqual(outcomes.enemyTooClose, [120000, 80000]);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
