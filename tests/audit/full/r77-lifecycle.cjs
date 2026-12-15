'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const seedrandom = require('../../vendor/seedrandom.js');

const html = fs.readFileSync('project_romance_v181.html', 'utf8');
const dom = new JSDOM(html, {
  runScripts: 'outside-only',
  url: 'file:///project_romance_v181.html',
  pretendToBeVisual: true,
});
const { window } = dom;
window.fetch = () => { throw Error('Network disabled'); };
window.Math.random = seedrandom('r77-lifecycle');
const context = dom.getInternalVMContext();
const run = (source, filename) => vm.runInContext(source, context, { filename });
for (const script of window.document.scripts) {
  const path = script.getAttribute('src');
  if (path === 'src/dev/debug.js') continue;
  run(path ? fs.readFileSync(path, 'utf8') : script.textContent, path || 'inline game');
}

const inspect = run(String(function inspect(scenario) {
  initGame(scenario);
  const factions = getScenarioFactions();
  const pairs = factions.flatMap(a => factions.filter(b => a !== b).map(b => {
    const left = G.diplo[a + '-' + b];
    const right = G.diplo[b + '-' + a];
    return { a, b, status: left?.status, malformed: !left || !right ||
      left.status !== right.status || left.suzerain !== right.suzerain };
  }));
  const territory = _buildTerritoryMap();
  const passable = (col, row) => getHexMoveCost(col, row, 'light', false) < 999;
  const allNonCityComponents = new Map();
  const componentSizes = [];
  for (let col = 0; col < HEX_COLS; col++) {
    for (let row = 0; row < HEX_ROWS; row++) {
      const key = hkey(col, row);
      if (allNonCityComponents.has(key) || HEX_CITY[key] || !passable(col, row)) continue;
      const componentId = componentSizes.length;
      const queue = [{ col, row }];
      allNonCityComponents.set(key, componentId);
      for (let index = 0; index < queue.length; index++) {
        for (const pos of hexNeighbors(queue[index].col, queue[index].row)) {
          const next = hkey(pos.col, pos.row);
          if (allNonCityComponents.has(next) || HEX_CITY[next] || !passable(pos.col, pos.row)) continue;
          allNonCityComponents.set(next, componentId);
          queue.push(pos);
        }
      }
      componentSizes.push(queue.length);
    }
  }
  const adjacentComponents = new Set();
  const citiesMissingNonCityAccess = [];
  for (const city of CITIES_DEF) {
    const access = hexNeighbors(city.q, city.r)
      .map(pos => allNonCityComponents.get(hkey(pos.col, pos.row)))
      .filter(id => id !== undefined);
    if (!access.length) citiesMissingNonCityAccess.push(city.id);
    access.forEach(id => adjacentComponents.add(id));
  }
  let connectedChecks = 0;
  let inaccessibleDefenderStarts = 0;
  const failures = [];
  for (const city of Object.values(G.cities)) {
    const fid = city.fac;
    if (!G.factions[fid]) continue;
    const def = CITY_MAP[city.id];
    const center = { col: def.q, row: def.r };
    const adjacent = hexNeighbors(center.col, center.row).filter(p => {
      const cellCity = G.cities[HEX_CITY[hkey(p.col, p.row)]];
      return passable(p.col, p.row) && (!cellCity || cellCity.fac === fid || cellCity.fac === 'none');
    });
    const defenderStarts = [center, ...adjacent];
    const component = new Set([hkey(center.col, center.row)]);
    const queue = [center];
    for (let index = 0; index < queue.length; index++) {
      for (const pos of hexNeighbors(queue[index].col, queue[index].row)) {
        const key = hkey(pos.col, pos.row);
        const cellCity = G.cities[HEX_CITY[key]];
        if (component.has(key) || !passable(pos.col, pos.row) ||
          (cellCity && cellCity.fac !== fid && cellCity.fac !== 'none')) continue;
        component.add(key);
        queue.push(pos);
      }
    }
    for (const [key, entry] of Object.entries(territory)) {
      if (entry.cityId !== city.id) continue;
      const enemy = hparse(key);
      if (!passable(enemy.col, enemy.row)) continue;
      for (const start of defenderStarts) {
        const unit = { id: 'sample', hq: start.col, hr: start.row };
        const spot = _aiFindAmbushHex(unit, { hq: enemy.col, hr: enemy.row }, city.id, fid);
        if (!spot || hexDist(start.col, start.row, spot.col, spot.row) <= 1) continue;
        connectedChecks++;
        if (component.has(hkey(spot.col, spot.row))) continue;
        inaccessibleDefenderStarts++;
        const path = hexAstar(start.col, start.row, spot.col, spot.row, 'light', fid);
        if (!path || path.path.length <= 1) failures.push({ fid, city: city.id, start, enemy, spot });
      }
    }
  }
  return JSON.stringify({
    scenario, pairs: pairs.length, malformed: pairs.filter(p => p.malformed),
    vassals: pairs.filter(p => p.status === 'vassal'),
    rosters: factions.map(fid => [fid, G.generals[fid].length,
      G.generals[fid].filter(g => g.role === 'ruler').map(g => [g.name, G.genNaturalDeathTurn[g.name]]),
      Object.values(G.cities).filter(c => c.fac === fid).length]),
    wildClans: G.wildPool.filter(name => getGenMeta(name)?.clan),
    map: { cities: CITIES_DEF.length, cityAccessComponentSizes: [...adjacentComponents]
      .map(id => componentSizes[id]), citiesMissingNonCityAccess },
    connectedChecks, inaccessibleDefenderStarts, failures,
  });
}).replace(/^function /, '(function ') + ')', 'inspect current scenarios');

const testRecruit = run('(' + (async function testRecruit(loseAll) {
  G.playerFac = 'kongrong';
  G.selFac = 'kongrong';
  initGame('190');
  const fid = G.playerFac;
  const original = G.generals[fid].map(g => [g.name, g.role]);
  const aged = G.generals[fid].filter(g => loseAll || g.role === 'ruler').map(g => g.name);
  // Keep the actual actors and let nextTurn process due deaths in order.
  aged.forEach(name => { G.genNaturalDeathTurn[name] = G.turn + 1; });
  await nextTurn();
  const afterDeaths = G.generals[fid].map(g => [g.name, g.role]);
  const name = G.wildPool.find(name => getGenMeta(name)?.clan);
  const panel = document.getElementById('rightContent');
  renderGenTab(panel);
  const button = panel.querySelector('button[onclick="recruitWild(\'' + name + '\')"]');
  const goldBefore = G.factions[fid].res.gold;
  // Outside-only JSDOM does not compile the game's inline event attributes.
  if (button) button.onclick = Function(button.getAttribute('onclick'));
  const random = Math.random;
  Math.random = () => 0;
  try { button?.click(); } finally { Math.random = random; }
  return JSON.stringify({
    turn: G.turn, original, aged, afterDeaths, didDie: aged.every(name => G.deadGenerals.has(name)),
    cities: Object.values(G.cities).filter(c => c.fac === fid).map(c => c.id),
    eliminated: !!G.factions[fid]._eliminated, name, button: !!button, disabled: button?.disabled, goldBefore,
    spent: goldBefore - G.factions[fid].res.gold, recruited: G.generals[fid].some(g => g.name === name),
    rulerAfterRecruit: G.generals[fid].find(g => g.role === 'ruler')?.name ?? null,
    liveRulerAccessor: getFactionRuler(fid), scenarioRuler: getFactionDef(fid).ruler,
    chronicle: G.genChronicle[name],
  });
}).toString() + ')', 'exercise normal recruitment following controlled deaths');

const testDiplomacy = run('(' + (function testDiplomacy() {
  G.playerFac = 'shu';
  G.selFac = 'shu';
  initGame('214');
  const getPair = () => ({
    forward: getDiploStatus('shu', 'nanman'),
    reverse: getDiploStatus('nanman', 'shu'),
    suzerain: getSuzerain('nanman'),
    hostile: [isHostile('shu', 'nanman'), isHostile('nanman', 'shu')],
  });
  const normal = getPair();
  const roundTrip = _serializeG();
  _deserializeG(roundTrip);
  const reloaded = getPair();
  playerReleaseVassal('shu', 'nanman');
  const released = getPair();
  const random = Math.random;
  Math.random = () => 0;
  try { diploDemandVassal('shu', 'nanman'); } finally { Math.random = random; }
  const demanded = getPair();
  const snapshot = JSON.parse(roundTrip);
  snapshot.diplo['shu-nanman'].status = 'enemy';
  _deserializeG(JSON.stringify(snapshot));
  return JSON.stringify({ normal, reloaded, released, demanded, anomaly: getPair(),
    battleProtection: isSuzerain('shu', 'nanman') });
}).toString() + ')', 'test bilateral vassal pair and synthetic one-way save');

async function main() {
  for (const scenario of ['190', '214']) {
    const result = JSON.parse(inspect(scenario));
    console.log(JSON.stringify(result));
    assert.deepEqual(result.malformed, []);
    assert.equal(result.connectedChecks, 7568);
    assert.equal(result.inaccessibleDefenderStarts, 0);
    assert.deepEqual(result.failures, []);
    assert.equal(result.map.cityAccessComponentSizes.length, 1);
    assert.deepEqual(result.map.citiesMissingNonCityAccess, []);
  }
  const diplomacy = JSON.parse(testDiplomacy());
  assert.deepEqual(diplomacy.normal, diplomacy.reloaded);
  assert.deepEqual(diplomacy.normal, diplomacy.demanded);
  assert.equal(diplomacy.released.forward, 'neutral');
  assert.equal(diplomacy.released.reverse, 'neutral');
  assert.deepEqual(diplomacy.anomaly.hostile, [true, false]);
  assert.equal(diplomacy.battleProtection, true);
  console.log(JSON.stringify({ diplomacy }));
  for (const loseAll of [false, true]) {
    const recruitment = JSON.parse(await testRecruit(loseAll));
    console.log(JSON.stringify({ loseAll, recruitment }));
    assert.equal(recruitment.didDie, true);
    assert.equal(recruitment.button, true);
    assert.equal(recruitment.recruited, true);
    assert.equal(recruitment.spent, 1500);
    assert.equal(recruitment.eliminated, false);
    assert.equal(recruitment.rulerAfterRecruit === null, loseAll);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => window.close());
