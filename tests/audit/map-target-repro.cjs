'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../visual_common');
const { setup } = require('./full/r4-battles.cjs');

const cases = [
  { name: 'single-front', order: ['wu'] },
  { name: 'wu-first', order: ['wu', 'shu'] },
  { name: 'shu-first', order: ['shu', 'wu'] },
];

async function clickTarget({ name, order }, launch) {
  const { browser, page, consoleCollector } = await launch(`map-target-${name}`);
  try {
    await setup(page, 'field');
    const ids = await page.evaluate(order => {
      const plain = ({ col, row }) => !HEX_CITY[hkey(col, row)] && getTerrainAt(col, row) === 'plain';
      const field = Object.keys(HEX_TERRAIN).map(hparse).find(p => plain(p) &&
        hexNeighbors(p.col, p.row).every(plain));
      const [shuHex, wuHex] = hexNeighbors(field.col, field.row);
      const army = (fac, genName, troops, spawnCityId, pos) => Object.assign(createUnit({
        fac, spawnCityId, squads: [{ genName, troops, maxTroops: troops, type: 'heavy', morale: 80 }],
      }), { hq: pos.col, hr: pos.row, status: 'halt', mobilizingTurns: 0 });
      const player = army('wei', '张辽', 5000, 'xuchang', field);
      const opponents = {
        shu: army('shu', '魏延', 3000, 'chengdu', shuHex),
        wu: army('wu', '甘宁', 3000, 'jianye', wuHex),
      };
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
      return { player: player.id, target: opponents.wu.id };
    }, order);

    const flag = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
    await flag(ids.player).click();
    await flag(ids.target).click();
    const confirm = page.locator('#battleConfirmModal');
    await confirm.waitFor();
    const defenders = await page.evaluate(target => _currentBattleConfirm.enemySide.map(unit => ({
      clicked: unit.id === target, faction: unit.fac, commander: unit.squads[0].genName,
    })), ids.target);
    const enemyText = await confirm.locator('#bcEnemyContent').innerText();
    const shown = { defenders, namesGanNing: enemyText.includes('甘宁') };
    assert.deepEqual(consoleCollector.issues.filter(issue => !issue.endsWith('net::ERR_NAME_NOT_RESOLVED')), []);
    console.log(name, order.join(' → '), JSON.stringify(shown));
    return shown;
  } finally {
    await browser.close();
  }
}

async function run(launch = launchGame) {
  const observed = {};
  for (const scenario of cases) observed[scenario.name] = await clickTarget(scenario, launch);

  const clicked = { defenders: [{ clicked: true, faction: 'wu', commander: '甘宁' }], namesGanNing: true };
  assert.deepEqual(observed, Object.fromEntries(cases.map(({ name }) => [name, clicked])),
    'Clicking Gan Ning must select his army regardless of the order of nearby factions');
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
