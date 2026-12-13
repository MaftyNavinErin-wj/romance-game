'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page } = await launch('r22-natural-succession-fallback', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const state = await page.evaluate(() => {
      const fid = 'wei';
      const ruler = G.generals[fid].find(g => g.role === 'ruler');
      const [founder, strongest, witness] = G.generals[fid].filter(g =>
        g !== ruler && !_isClanRoyalty(g.name, fid, ruler.name));
      const named = [ruler, founder, strongest, witness];
      G.generals[fid] = named;
      G.turn = 40;
      G.startYear = 214;
      ruler.birthYear = 155;
      const pref = G.cities.luoyang;
      pref.prefect = ruler.name;
      G.factions[fid].strategist = ruler.name;
      G.genPost[ruler.name] = ALL_POSTS[0].name;
      G.genPost[founder.name] = ALL_POSTS[1].name;
      G.genRetainers = { [ruler.name]: 425 };
      const beforeRetainers = [getRetainers(ruler.name), getRetainersDisplay(ruler.name), getRetainerType(ruler.name)];
      const presetType = _scenarioMaterialized.initialRetainers[ruler.name]?.type ?? null;
      G.genRetainers = undefined;
      setRetainers(ruler.name, 425, 'heavy');
      G.genJoinTurn[founder.name] = 1;
      G.genJoinSource[founder.name] = 'founding';
      G.genJoinTurn[strongest.name] = 1;
      G.genJoinSource[strongest.name] = 'member';
      G.genJoinTurn[witness.name] = 1;
      G.genJoinSource[witness.name] = 'member';
      strongest.cha = 99;
      founder.cha = 45;
      witness.cha = 40;
      G.genLoyalty[strongest.name] = G.loyaltyAccum[strongest.name] = 87;
      G.genLoyalty[witness.name] = G.loyaltyAccum[witness.name] = 7;
      G.genChronicle[ruler.name] = [];
      const squad = { genName: ruler.name, troops: 200, maxTroops: 200, morale: 80, type: 'heavy' };
      const unit = createUnit({ fac: fid, spawnCityId: 'luoyang', squads: [squad] });
      G.units = [unit];
      G.selUnitId = unit.id;
      G.genNaturalDeathTurn[ruler.name] = G.turn;
      const witnessRel = getIntimacy(witness.name, ruler.name);
      const support = pref.counties.map(c => c.loyalty);
      killGen(ruler.name, null, { trigger: 'natural_age' });
      const first = { ruler: getFactionRuler(fid), appointed: G.generals[fid].filter(g => g.role === 'ruler').map(g => g.name),
        loyalty: [founder, strongest, witness].map(g => [G.genLoyalty[g.name], G.loyaltyAccum[g.name]]),
        duties: [pref.prefect, G.factions[fid].strategist, G.genPost[ruler.name] ?? null, G.genPost[founder.name] ?? null],
        naturalEntry: G.genChronicle[ruler.name].at(-1).text,
        ttl: G.genNaturalDeathTurn[ruler.name] ?? null, units: G.units.length, selection: G.selUnitId,
        retainers: getRetainers(ruler.name), support: pref.counties.map(c => c.loyalty),
        intimacy: getIntimacy(witness.name, ruler.name) };
      const clan = [strongest, witness].map(g => _isClanRoyalty(g.name, fid, founder.name));
      if (clan.includes(true)) throw new Error('Fallback fixture requires no second ruler kinsman');
      killGen(founder.name, null, { trigger: 'natural_age' });
      return { first, support, witnessRel, founder: founder.name, strongest: strongest.name, second: getFactionRuler(fid),
        secondLoyalty: G.genLoyalty[strongest.name], historical: getFactionDef(fid).ruler, original: ruler.name,
        beforeRetainers, presetType };
    });
    assert.deepEqual(state.first.appointed, [state.founder]);
    assert.equal(state.first.ruler, state.founder);
    assert.deepEqual(state.first.loyalty, [[100, 100], [77, 77], [0, 0]]);
    assert.deepEqual(state.first.duties, [null, null, null, null]);
    assert.match(state.first.naturalEntry, /寿终正寝，享年60岁/);
    assert.deepEqual([state.first.ttl, state.first.units, state.first.selection, state.first.retainers], [null, 0, null, 0]);
    assert.deepEqual(state.first.support, state.support);
    assert.equal(state.first.intimacy, state.witnessRel);
    assert.equal(state.second, state.strongest);
    assert.equal(state.secondLoyalty, 100);
    assert.equal(state.historical, state.original);
    assert.deepEqual(state.beforeRetainers, [425, 400, state.presetType]);
    console.log('PASS natural succession favors founders then charisma, clears offices and preserves family support');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
