'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-battle-capture-passives', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const squads = (...names) => ({ squads: names.map(genName => ({ genName })) });
      const ordinary = G.generals.wei.find(g => g.role !== 'ruler' && g.name !== '典韦').name;
      const random = Math.random;
      let plain, duel, special, protection, liu, zhao, city, wiped;
      try {
        Math.random = () => 0.39;
        plain = collectPrisoners([squads(ordinary)], 'normal', 0.5, false);
        duel = collectPrisoners([squads(ordinary)], 'normal', 0.5, true);
        special = collectPrisoners([squads(ordinary)], 'normal', 0.5, false, [squads('潘璋')]);
        city = collectPrisoners([squads(ordinary)], 'city_fall', 0.5, false);
        wiped = collectPrisoners([squads(ordinary)], 'faction_wiped', 0.5, false);
        Math.random = () => 0;
        protection = collectPrisoners([squads(null, ordinary, '典韦'), squads('孙权', '周泰')], 'normal', 0.5, false);
        Math.random = () => 0.16;
        liu = collectPrisoners([squads('刘备', ordinary)], 'normal', 0.5, false);
        zhao = collectPrisoners([squads('赵云', ordinary)], 'normal', 0.5, false);
      } finally {
        Math.random = random;
      }
      G._pendingPrisoners = undefined;
      const pending = resolvePrisoners(duel, 'shu', true);
      return { ordinary, plain, duel, special, protection, liu, zhao, city, wiped,
        pending, queue: G._pendingPrisoners, stillWei: hasFacGen('wei', ordinary) };
    });
    assert.deepEqual(state.plain, []);
    assert.deepEqual(state.duel, [state.ordinary]);
    assert.deepEqual(state.special, state.duel);
    assert.deepEqual(state.protection, ['周泰']);
    assert.deepEqual([state.liu, state.zhao], [[], []]);
    assert.deepEqual(state.city, state.duel);
    assert.deepEqual(state.wiped, state.duel);
    assert.deepEqual(state.pending, [{ name: state.ordinary, action: 'pending' }]);
    assert.deepEqual(state.queue, [{ name: state.ordinary, capturerFid: 'shu' }]);
    assert.equal(state.stillWei, true);
    const injuries = await page.evaluate(name => {
      G.genWounded = undefined;
      const early = isGenWounded(name);
      const fallback = getEffectiveStat('absent', 'war');
      const gen = GEN_MAP[name];
      gen.war = 91;
      gen.int = 81;
      gen.com = 75;
      G.turn = 60;
      const firstHit = checkWounded(name);
      const during = ['war', 'int', 'com'].map(stat => getEffectiveStat(name, stat));
      G.turn = G.genWounded[name] - 1;
      const secondHit = checkWounded(name);
      const due = G.genWounded[name];
      G.turn = due;
      const atExpiry = ['war', 'int', 'com'].map(stat => getEffectiveStat(name, stat));
      const afterExpiryHit = checkWounded(name);
      return { early, fallback, firstHit, during, secondHit, atExpiry, afterExpiryHit,
        renewed: G.genWounded[name] > due };
    }, state.ordinary);
    assert.deepEqual(injuries, { early: false, fallback: 60, firstHit: 'wounded',
      during: [72, 64, 75], secondHit: 'dead', atExpiry: [91, 81, 75],
      afterExpiryHit: 'wounded', renewed: true });
    console.log('PASS battlefield capture passives and exact wound expiry');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
