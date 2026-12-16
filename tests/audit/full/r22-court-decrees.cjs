'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-court-decrees', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'shu';
      const owners = G.generals[fid].filter(g => g.role !== 'ruler' && getGenFaction(g.name, fid));
      const proposer = owners.find(g => GENTRY_FAC_TO_STATES[getGenFaction(g.name, fid)]?.length) || owners[0];
      const politicalGroup = getGenFaction(proposer.name, fid);
      const region = GENTRY_FAC_TO_STATES[politicalGroup]?.find(id =>
        STATE_CITIES[id]?.some(cityId => G.cities[cityId]?.counties?.some(c => c.type === 'clan_base')));
      const scope = region && STATE_CITIES[region].map(id => G.cities[id])
        .find(c => c?.counties?.some(county => county.type === 'clan_base'));
      if (!scope) throw new Error('No court proposer with a landed gentry faction');
      scope.fac = fid;
      scope.counties = [
        { name: 'court clan', type: 'clan_base', clanFamily: ['first clan', 'second clan'], loyalty: 50, popShare: 0.5 },
        { name: 'court seat', type: 'seat', loyalty: 50, popShare: 0.5 },
      ];
      G.turn = 40;
      G.courtDecrees = undefined;
      G.genFactionMod = undefined;
      G.genFactionModLog = undefined;
      _expireCourtDecrees();
      const empty = getCourtDecreeBuffs(fid);
      const proposals = [...COURT_PROPOSALS_MIL, ...COURT_PROPOSALS_CIV].map(proposal =>
        ({ proposal, proposer, factionId: politicalGroup, effectVal: proposal.baseVal }));
      const [levy, upkeep, reinforce, build, farm, trade, morale, recruit] = proposals;
      const effectState = () => ({
        county: scope.counties.map(c => c.loyalty),
        city: scope.gentry,
        faction: G.genFactionMod[proposer.name],
        log: G.genFactionModLog[proposer.name].map(entry => entry.delta),
      });
      const ethos = () => ({ ...G.factions[fid].ethos });
      const before = ethos();

      _applyCourtDecisions(fid, [reinforce, recruit, farm], [0, 1]);
      const first = effectState();
      const firstEthos = ethos();
      const firstBuffs = getCourtDecreeBuffs(fid);
      _applyCourtDecisions(fid, [build, upkeep, levy], [0, 1]);
      const second = effectState();
      const secondEthos = ethos();
      _applyCourtDecisions(fid, [trade, morale, farm], [0, 1]);
      const third = effectState();
      const thirdEthos = ethos();
      const beforeRejection = getCourtDecreeBuffs(fid);
      _applyCourtDecisions(fid, [recruit], []);
      const rejected = effectState();
      const afterRejection = getCourtDecreeBuffs(fid);
      G.turn += 3;
      const expiry = getCourtDecreeBuffs(fid, true);
      _expireCourtDecrees();
      return { empty, before, first, firstEthos, firstBuffs, second, secondEthos, third, thirdEthos,
        expiry, rejected, beforeRejection, afterRejection, live: getCourtDecreeBuffs(fid), recordsLeft: G.courtDecrees.length };
    });
    assert.deepEqual(state.first.county, [64, 50]);
    assert.equal(state.first.city, 57);
    assert.ok(Math.abs(state.first.faction - 2.2) < 1e-9);
    assert.deepEqual(state.first.log, [1.5, 1.5, -0.8]);
    assert.deepEqual(state.second.county, [78, 50]);
    assert.deepEqual(state.third.county, [92, 50]);
    assert.equal(state.third.city, 71);
    assert.deepEqual(state.third.log, [1.5, -0.8, 1.5, 1.5, -0.8, 1.5, 1.5, -0.8]);
    assert.ok(state.firstEthos.military > state.before.military);
    assert.ok(state.firstEthos.power < state.before.power);
    assert.ok(state.secondEthos.strategy < state.firstEthos.strategy);
    assert.ok(state.thirdEthos.civil < state.secondEthos.civil);
    assert.equal(state.firstBuffs.reinforce, 0.1);
    assert.equal(state.firstBuffs.recruitWild, 0.25);
    assert.equal(state.firstBuffs.foodProd, 0);
    assert.deepEqual(state.rejected.county, [86, 50]);
    assert.equal(state.rejected.log.length, 8);
    assert.equal(state.rejected.log.at(-1), -0.8);
    assert.deepEqual(state.afterRejection, state.beforeRejection);
    assert.deepEqual(state.expiry, { ...state.empty, goldProd: 0.1 });
    assert.equal(state.recordsLeft, 0);
    assert.deepEqual(state.live, state.empty);
    console.log('PASS court decrees authorize once per county and only production settles at expiry');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
