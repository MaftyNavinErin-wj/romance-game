'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

const injected = 'r12 injected collision failure';
const flag = (page, id) => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);

async function checkCollision(page, fail) {
  const { playerId, enemyId } = await setup(page, 'field');
  await flag(page, playerId).click();
  await flag(page, enemyId).click();
  const confirm = page.locator('#battleConfirmModal');
  await confirm.waitFor();
  const before = await page.evaluate(() => {
    const { player, enemy } = window.battleAudit;
    return [getUnitTroops(player), getUnitTroops(enemy)];
  });
  await page.evaluate(({ fail, injected }) => {
    if (!fail) {
      // Force the fog gate independently of combat eligibility after contact.
      const { player, enemy } = window.battleAudit;
      for (const unit of [player, enemy]) G.fog[G.playerFac][hkey(unit.hq, unit.hr)] = FOG_EXPLORED;
      return;
    }
    const create = document.createElementNS;
    document.createElementNS = function (ns, tag, ...rest) {
      if (tag === 'circle' && document.querySelector('.battle-anim-layer') &&
          document.querySelector('#unitsLayer g[style*="visibility: hidden"]')) {
        document.createElementNS = create;
        window.battleAudit.failedWithUnitsHidden = _battleAnimating;
        throw new Error(injected);
      }
      return create.call(this, ns, tag, ...rest);
    };
  }, { fail, injected });
  await confirm.locator('#bcBtnFight').click();
  const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
  await close.waitFor({ timeout: 25000 });
  const after = await page.evaluate(() => {
    const { player, enemy, layers, failedWithUnitsHidden } = window.battleAudit;
    return {
      troops: [getUnitTroops(player), getUnitTroops(enemy)],
      report: _currentBattleReport?.type,
      locked: _battleAnimating,
      animated: layers.includes('battle-anim-layer'),
      injectedAtLockedState: !!failedWithUnitsHidden,
      leftoverLayers: document.querySelectorAll('.battle-anim-layer').length,
      hiddenUnits: document.querySelectorAll('#unitsLayer g[style*="visibility: hidden"]').length,
    };
  });
  assert.ok(after.troops.some((troops, index) => troops < before[index]));
  assert.deepEqual(after, {
    troops: after.troops, report: 'battle', locked: false, animated: fail,
    injectedAtLockedState: fail, leftoverLayers: 0, hiddenUnits: 0,
  });
  await close.click();
  await page.locator('#battleModal').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => _currentBattleReport), null);
  console.log(fail ? 'collision exception cleanup' : 'fog-hidden collision', JSON.stringify(after));
}

async function checkFogMarch(page) {
  const { playerId } = await setup(page, 'field');
  const target = await page.evaluate(() => {
    const { player } = window.battleAudit;
    G.units = [player];
    const pos = hexNeighbors(player.hq, player.hr).find(({ col, row }) =>
      !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row) && getHexMoveCost(col, row, 'heavy', false) < 999);
    const key = hkey(pos.col, pos.row);
    // Create a controlled old explored level so marching must reveal this hex.
    G.fog[G.playerFac][key] = FOG_EXPLORED;
    invalidateFogCache();
    renderAll();
    const { x, y } = hexToPixel(pos.col, pos.row);
    const point = new DOMPoint(x, y).matrixTransform(document.getElementById('mapRoot').getScreenCTM());
    window.battleAudit.fogLayers = [];
    const capture = records => {
      for (const record of records) {
        for (const added of record.addedNodes) {
          if (!added.matches?.('.fog-reveal-anim')) continue;
          window.battleAudit.fogLayers.push({
            count: added.querySelectorAll('path').length,
            input: added.getAttribute('pointer-events'),
            next: added.nextElementSibling?.id,
          });
        }
      }
    };
    new MutationObserver(capture).observe(document.getElementById('mapRoot'), { childList: true });
    return { ...pos, key, x: point.x, y: point.y };
  });

  const overlay = page.locator('#ov-btn-gold');
  await overlay.click();
  const firstFogKey = await page.locator('#fogLayer').getAttribute('data-render-key');
  await flag(page, playerId).click();
  await page.mouse.click(target.x, target.y);
  await page.waitForFunction(() => !_marchAnimating);
  await page.waitForFunction(() => window.battleAudit.fogLayers.length > 0);
  await page.locator('.fog-reveal-anim').waitFor({ state: 'detached' });
  const after = await page.evaluate(key => {
    const { player, fogLayers } = window.battleAudit;
    return {
      position: [player.hq, player.hr],
      revealed: G.fog[G.playerFac][key] === FOG_VISIBLE,
      map: document.getElementById('mapRoot').getAttribute('transform'),
      overlay: document.querySelector('#ovRoot > g')?.getAttribute('transform'),
      overlayInputs: getComputedStyle(document.getElementById('ovRoot')).pointerEvents,
      activeOverlay: _activeOverlay,
      fogLayers,
    };
  }, target.key);
  assert.deepEqual(after.position, [target.col, target.row]);
  assert.equal(after.revealed, true);
  assert.notEqual(await page.locator('#fogLayer').getAttribute('data-render-key'), firstFogKey);
  assert.equal(after.map, after.overlay);
  assert.equal(after.overlayInputs, 'none');
  assert.equal(after.activeOverlay, 'gold');
  assert.ok(after.fogLayers.some(layer => layer.count > 0 && layer.input === 'none' && layer.next === 'moveLayer'));
  await overlay.click();
  assert.equal(await page.locator('#ovRoot > g').count(), 0);
  assert.equal(await page.locator('#fogLayer').count(), 1);
  console.log('march reveal and overlay', JSON.stringify(after));
}

async function run(launch = launchGame, only) {
  const cases = {
    exception: page => checkCollision(page, true),
    hidden: page => checkCollision(page, false),
    fog: checkFogMarch,
  };
  assert.ok(!only || cases[only], `Unknown case: ${only}`);
  for (const [name, check] of Object.entries(cases)) {
    if (only && only !== name) continue;
    const { browser, page, consoleCollector } = await launch('r12-map-animation');
    try {
      await check(page);
      const issues = consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED'));
      if (name === 'exception') {
        assert.equal(issues.length, 1);
        assert.ok(issues[0].includes('[BattleAnim] exception:') && issues[0].includes(injected));
      } else {
        assert.deepEqual(issues, []);
      }
    } finally {
      await browser.close();
    }
  }
}

module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(error => { console.error(error); process.exitCode = 1; });
