'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r37-people-huangquan-rates', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const officer = '黄权';
      const control = '同属性对照俘虏';
      const ruler = '对照主公';
      const buyer = 'audit';
      const original = getGenOrigFac(officer);
      const member = GEN_MAP[officer];
      if (!member) throw new Error('The 214 scenario must contain 黄权');
      GEN_MAP[control] = { ...member, name: control };
      GEN_TAGS[control] = { ...GEN_TAGS[officer] };
      COMPAT[control] = COMPAT[officer];
      G.genLoyalty[officer] = G.genLoyalty[control] = 70;
      if (original) G.generals[original] = [];
      G.generals[buyer] = [];
      const pair = () => [officer, control].map(name => ({
        surrender: calcSurrenderRate(buyer, name), poach: _calcPoachRate(name, buyer),
      }));
      const leaderless = pair();
      G.generals[buyer].push({ name: ruler, role: 'ruler', cha: 100 });
      setIntimacy(ruler, officer, 20);
      setIntimacy(ruler, control, 20);
      const led = pair();
      const random = Math.random;
      try {
        Math.random = () => (led[0].surrender + led[1].surrender) / 2;
        const dispositions = [officer, control].map(name => aiDisposePrisoner(name, buyer));
        return { leaderless, led, dispositions };
      } finally {
        Math.random = random;
      }
    });
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, JSON.stringify(state));
    for (const [officer, control] of [state.leaderless, state.led]) {
      for (const rate of ['surrender', 'poach']) {
        assert.ok(officer[rate] > 0.20 && control[rate] < 0.85, JSON.stringify(state));
        near(control[rate] - officer[rate], 0.20);
      }
    }
    near(state.led[0].surrender - state.leaderless[0].surrender, 0.16);
    near(state.led[0].poach - state.leaderless[0].poach, 0.12);
    assert.deepEqual(state.dispositions, ['release', 'surrender']);
    consoleCollector.assertClean();
    console.log('PASS 黄权’s 20-point resistance applies to surrender and poaching with and without a ruler');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
