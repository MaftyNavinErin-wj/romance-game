'use strict';
const assert = require('node:assert/strict');
const { launchGame } = require('../tests/visual_common');
const { setup } = require('../tests/audit/full/r4-battles.cjs');

async function run() {
  for (const kind of ['field', 'camp', 'siege']) {
    const { browser, page, consoleCollector } = await launchGame('r64-duel-' + kind);
    try {
      const {playerId, enemyId} = await setup(page, kind === 'camp' ? 'camp-duel' : 'field');
      const order = await page.evaluate(kind => {
        const { player, enemy } = battleAudit;
        // Put the stronger candidate second, preserving the order presented to the resolver.
        player.squads.unshift({ ...player.squads[0], genName: '曹仁', troops: 500, maxTroops: 500 });
        enemy.squads[0].genName = '魏延';
        if (kind === 'siege') {
          const {q, r} = CITY_MAP.shangyong;
          const home = hexNeighbors(q,r).find(p => !isWaterHex(p.col,p.row) && getHexMoveCost(p.col,p.row,'heavy') < 99);
          Object.assign(player, {hq:home.col, hr:home.row, status:'siege', siegeTarget:'shangyong', _siegeTurnCount:2});
          Object.assign(enemy, {hq:q, hr:r, status:'garrison'});
          G.cities.shangyong.garrison = 50;
          const center = hexToPixel(home.col, home.row);
          _mapTx = 480 - center.x * _mapScale;
          _mapTy = 370 - center.y * _mapScale;
        }
        updateFog(G.playerFac);
        renderAll();
        _playDuelPreludeAnim = _playBattleCollisionAnim = _playSiegeBattleAnim = _playCampBattleAnim = async () => {};
        return getDuelCandidates([player], false).map(c => [c.name, GEN_MAP[c.name].war]);
      }, kind);
      assert.equal(order.length, 2, JSON.stringify(order));
      assert.ok(order[0][1] < order[1][1], JSON.stringify(order));
      const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
      await unit(playerId).click();
      await page.evaluate(() => { Math.random = () => 0; });
      if (kind === 'siege') await page.locator(`button[onclick="launchSiegeAttack('${playerId}')"]`).click();
      else await unit(enemyId).click();
      await page.locator('#battleConfirmModal').waitFor();
      assert.equal(await page.evaluate(() => _currentBattleConfirm._aiPreDuel?.challengerName), '魏延');
      await page.evaluate(() => { Math.random = () => .01; });
      await page.locator('#bcBtnFight').click();
      await page.locator('#battleModal').waitFor({timeout: 12000});
      const actual = await page.evaluate(() => {
        const {type, activeDuel: d} = _currentBattleReport;
        return [type, d?.accepted, d?.atkName, d?.defName, _battleReports.length];
      });
      assert.deepEqual(actual, [kind === 'field' ? 'battle' : kind, true, '魏延', order[1][0], 0]);
      assert.deepEqual(consoleCollector.issues.filter(i => !i.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
      console.log('PASS', kind, JSON.stringify({order, actual}));
    } finally { await browser.close(); }
  }
}

run().catch(e => { console.error(e); process.exitCode = 1; });
