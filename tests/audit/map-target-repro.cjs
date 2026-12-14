'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../visual_common');
const { setup } = require('./full/r4-battles.cjs');

const cases = [
  { name: 'single-front', order: ['wu'] },
  { name: 'wu-first', order: ['wu', 'shu'] },
  { name: 'shu-first', order: ['shu', 'wu'] },
  { name: 'click-shu', order: ['wu', 'shu'], target: 'shu' },
  { name: 'stacked-enemies', order: ['shu', 'wu'], stacked: true },
  { name: 'hidden-stack', order: ['shu', 'wu'], stacked: true, hidden: true },
  { name: 'hex-with-hidden-stack', order: ['shu', 'wu'], stacked: true, hidden: true, hex: true },
  { name: 'automatic', order: ['shu', 'wu'], target: null },
];

async function clickTarget({ name, order, target = 'wu', stacked = false, hidden = false, hex = false }, launch) {
  const { browser, page, consoleCollector } = await launch(`map-target-${name}`);
  try {
    await setup(page, 'field');
    const ids = await page.evaluate(({ order, target, stacked, hidden }) => {
      const plain = ({ col, row }) => !HEX_CITY[hkey(col, row)] && getTerrainAt(col, row) === 'plain';
      const field = Object.keys(HEX_TERRAIN).map(hparse).find(p => plain(p) &&
        hexNeighbors(p.col, p.row).every(plain));
      const [shuHex, wuHex] = hexNeighbors(field.col, field.row);
      const army = (fac, genName, troops, spawnCityId, pos) => Object.assign(createUnit({
        fac, spawnCityId, squads: [{ genName, troops, maxTroops: troops, type: 'heavy', morale: 80 }],
      }), { hq: pos.col, hr: pos.row, status: 'halt', mobilizingTurns: 0 });
      const player = army('wei', '张辽', 5000, 'xuchang', field);
      const opponents = {
        shu: army('shu', '魏延', 3000, 'chengdu', stacked ? wuHex : shuHex),
        wu: army('wu', '甘宁', 3000, 'jianye', wuHex),
      };
      if (hidden) opponents.shu.status = 'ambush';
      for (const fid of order) {
        G.diplo[`wei-${fid}`] = { status: 'enemy', rel: 0 };
        G.diplo[`${fid}-wei`] = { status: 'enemy', rel: 0 };
      }
      G.units = [player, ...order.map(fid => opponents[fid])];
      G.selUnitId = null;
      updateFog('wei');
      const center = hexToPixel(field.col, field.row);
      _mapScale = 3;
      _mapTx = 480 - center.x * _mapScale;
      _mapTy = 370 - center.y * _mapScale;
      renderAll();
      return { player: player.id, target: target ? opponents[target].id : null, expected: opponents[target ?? order[0]].id };
    }, { order, target, stacked, hidden });

    const flag = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
    if (target) {
      await flag(ids.player).click();
      if (hex) {
        await page.evaluate(id => {
          const unit = G.units.find(unit => unit.id === id);
          const { x, y } = hexToPixel(unit.hq, unit.hr);
          const svg = document.getElementById('mapSvg');
          const point = new DOMPoint(x * _mapScale + _mapTx, y * _mapScale + _mapTy)
            .matrixTransform(svg.getScreenCTM());
          handleMapClick({ clientX: point.x, clientY: point.y, target: svg });
        }, ids.target);
      } else {
        await flag(ids.target).click();
      }
    } else {
      await page.evaluate(id => _checkInstantBattleTrigger(G.units.find(unit => unit.id === id)), ids.player);
    }
    const confirm = page.locator('#battleConfirmModal');
    await confirm.waitFor();
    const defenders = await page.evaluate(target => _currentBattleConfirm.enemySide.map(unit => ({
      clicked: unit.id === target, faction: unit.fac, commander: unit.squads[0].genName,
    })), ids.target);
    const enemyText = await confirm.locator('#bcEnemyContent').innerText();
    const expectedFaction = target ?? order[0];
    const expectedCommander = expectedFaction === 'wu' ? '甘宁' : '魏延';
    const rivalCommander = expectedFaction === 'wu' ? '魏延' : '甘宁';
    assert.deepEqual(defenders, [{ clicked: Boolean(target), faction: expectedFaction, commander: expectedCommander }], name);
    assert.ok(enemyText.includes(expectedCommander), name);
    assert.ok(!enemyText.includes(rivalCommander), name);
    await page.evaluate(() => {
      const resolve = _resolveBattleEngagement;
      window.mapTargetResolved = null;
      _resolveBattleEngagement = (attackers, defenders, ...args) => {
        const result = resolve(attackers, defenders, ...args);
        window.mapTargetResolved = defenders.map(unit => unit.id);
        return result;
      };
    });
    await confirm.locator('#bcBtnFight').click();
    await page.waitForFunction(() => Array.isArray(window.mapTargetResolved));
    assert.deepEqual(await page.evaluate(() => window.mapTargetResolved), [ids.expected], name);
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log(name, order.join(' → '), JSON.stringify(defenders));
  } finally {
    await browser.close();
  }
}

async function run(launch = launchGame) {
  for (const scenario of cases) await clickTarget(scenario, launch);
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
