'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r32-people-faction-pressure', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const ruler = getFactionRuler(fid);
      const founder = '赵云';
      const royal = '关羽';
      const remnant = '夏侯惇';
      const defector = '张郃';
      const newcomer = '孟达';
      const advisor = '李严';
      const formerRuler = '刘璋';
      G.turn = 45;
      G.factions[fid].res.gold = 10000;
      const random = Math.random;
      let captured;
      try {
        Math.random = () => 0;
        captured = resolvePrisoners([remnant, defector], fid, false);
        recruitWild(newcomer);
        recruitWild(formerRuler);
      } finally {
        Math.random = random;
      }
      const affiliations = name => [getGenFaction(name, fid), getGenFactions(name, fid)];
      const transferred = [remnant, defector, newcomer].map(affiliations);

      // Model a reduced court, a returning clan member, and two origins from older rosters.
      const court = [founder, royal, remnant, defector, newcomer, advisor];
      G.generals[fid] = G.generals[fid].filter(g => [ruler, formerRuler, ...court].includes(g.name));
      G.genJoinSource[royal] = 'member';
      G.genOrigFac[defector] = 'yuan';
      G.genJoinSource[formerRuler] = 'capture';
      G.genOrigRole[formerRuler] = 'ruler';
      const olderOrigins = [defector, formerRuler].map(affiliations);
      G.generals[fid] = G.generals[fid].filter(g => g.name !== formerRuler);

      for (const city of Object.values(G.cities)) if (city.fac === fid) city.prefect = null;
      for (const g of G.generals[fid]) {
        g.pol = 1;
        delete G.genPost[g.name];
      }
      G.genPost[advisor] = ALL_POSTS.find(post => post.tier === 3).name;
      const officeActive = genHasOffice(advisor, fid);
      const setup = (retainers) => {
        G.turn++;
        court.forEach((name, index) => setRetainers(name, retainers[index], 'heavy'));
      };
      const inspect = () => {
        const { factions, total } = calcFactionInfluence(fid);
        const ratio = id => factions[id].influence / total;
        const breakdown = getGenFactionModBreakdown(founder, fid).items;
        const before = G.genFactionMod?.[founder] ?? 0;
        processFactionLoyalty();
        return { ratios: ['royalty', 'warlord_remnant', 'defector', 'newcomer'].map(ratio),
          steps: breakdown.map(item => item.delta).sort(), delta: G.genFactionMod[founder] - before };
      };

      // The first court puts the old clan in the middle band and the ruling clan over 40%.
      setup([1000, 2500, 1000, 1000, 500, 0]);
      G.genFactionMod = undefined;
      const middle = inspect();
      // The old clan and new recruits gain influence while the ruling clan falls below 40%.
      setup([1000, 500, 2000, 1000, 1500, 0]);
      const strong = inspect();
      // No outgroup reaches its pressure threshold in a founder-led court.
      setup([12000, 500, 1000, 500, 500, 0]);
      const weak = inspect();
      return { captured, transferred, olderOrigins, officeActive, middle, strong, weak, expected: [remnant, defector] };
    });
    assert.deepEqual(state.captured, state.expected.map(name => ({ name, action: 'surrender' })));
    assert.deepEqual(state.transferred, [
      ['warlord_remnant', ['warlord_remnant']], ['defector', ['defector']], ['newcomer', ['newcomer']],
    ]);
    assert.deepEqual(state.olderOrigins, [['defector', ['defector']], ['warlord_remnant', ['warlord_remnant']]]);
    assert.equal(state.officeActive, true);
    const [royalMiddle, remnantMiddle, defectorMiddle, newcomerMiddle] = state.middle.ratios;
    assert.ok(royalMiddle > 0.4 && remnantMiddle > 0.15 && remnantMiddle <= 0.25 &&
      defectorMiddle > 0.1 && newcomerMiddle <= 0.15, JSON.stringify(state.middle.ratios));
    assert.deepEqual(state.middle.steps, [-0.1, -0.15, -0.15]);
    const [royalStrong, remnantStrong, defectorStrong, newcomerStrong] = state.strong.ratios;
    assert.ok(royalStrong <= 0.4 && remnantStrong > 0.25 && defectorStrong > 0.1 && newcomerStrong > 0.15,
      JSON.stringify(state.strong.ratios));
    assert.deepEqual(state.strong.steps, [-0.1, -0.15, -0.25]);
    assert.deepEqual(state.weak.steps, []);
    for (const band of [state.middle, state.strong, state.weak]) {
      assert.ok(Math.abs(band.delta - band.steps.reduce((total, value) => total + value, 0)) < 1e-9,
        JSON.stringify(band));
    }
    consoleCollector.assertClean();
    console.log('PASS surrender affiliations and faction-loyalty pressure across influence bands');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
