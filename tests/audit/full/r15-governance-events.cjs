'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r15-governance-events', context => context.route('https://fonts.googleapis.com/**', route =>
    route.fulfill({ contentType: 'text/css', body: '' })));
  try {
    const actual = await page.evaluate(() => {
      startAs('wei', '214');
      const faction = G.factions.wei;
      faction.taxId = 'norm';
      faction._postBuffs = {};
      for (const relation of Object.values(G.diplo)) if (relation.status === 'vassal') relation.status = 'neutral';
      const modal = document.getElementById('eventModal');
      const startTurn = 120;
      const owned = Object.values(G.cities).filter(city => city.fac === 'wei');
      const roster = G.generals.wei.slice();
      const ruler = roster.find(g => g.role === 'ruler');
      const strongest = [...roster].filter(g => g.role !== 'ruler' && g.pol >= 80).sort((a, b) => b.pol - a.pol)[0];
      const gentry = roster.filter(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.origin === 'gentry')
        .sort((a, b) => b.pol - a.pol).slice(0, 3);
      const other = roster.find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.origin !== 'gentry');
      const setup = id => {
        G.turn = startTurn;
        _fastForward = false;
        G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(def => def.id !== id).map(def => [def.id, 100]));
        G._eventCatCooldown = {};
        Object.assign(faction.ethos, { power: 0, civil: 0 });
        Math.random = () => 0;
      };
      const pending = () => G._pendingEvent?.def.id ?? null;
      const pick = option => modal.querySelector(`[onclick="resolveEventChoice(${option})"]`).click();
      const shot = () => [faction.ethos.power, faction.ethos.civil];
      const reason = () => G._pendingEvent.ctx.genName;

      for (const city of owned) Object.assign(city, { prefect: null, gentry: 50 });
      setup('anti_corruption');
      Math.random = () => 0.10;
      rollEventsV2();
      const prevented = [pending()];
      Math.random = () => 0;
      for (const retained of [3, 4]) {
        owned.forEach((city, index) => { city.fac = index < retained ? 'wei' : 'wu'; });
        rollEventsV2();
        prevented.push(pending());
      }
      owned.forEach(city => { city.fac = 'wei'; });
      G.generals.wei = [ruler];
      rollEventsV2();
      prevented.push(pending());
      G.generals.wei = roster;
      const corruption = [];
      for (const option of [0, 1, 2]) {
        setup('anti_corruption');
        delete G.courtDecrees;
        const city = owned[0];
        const before = calcCityCorruption(city, owned.length);
        rollEventsV2();
        const offered = [pending(), reason() === strongest.name, modal.textContent.includes(strongest.name)];
        pick(option);
        const active = calcCityCorruption(city, owned.length);
        const decree = G.courtDecrees?.at(-1) ?? null;
        const payment = () => {
          faction.res.gold = 10000;
          processFacEconomy();
          return [faction.res.gold, faction._corruptLoss];
        };
        const inForce = payment();
        G.turn += 9;
        const expired = calcCityCorruption(city, owned.length);
        const after = payment();
        corruption.push({ offered, ethos: shot(), cooldown: G._eventCooldown.anti_corruption,
          decree: decree && [decree.buffKey, decree.effectVal, decree.expiresAt, decree.proposer === strongest.name],
          rates: [before, active, expired].map(rate => +rate.toFixed(4)),
          extraGold: inForce[0] - after[0], savedLoss: after[1] - inForce[1] });
      }

      const applicants = [];
      for (const option of [0, 1]) {
        setup('juxiaolian');
        delete G._juxiaolianBonus;
        G.generals.wei = [ruler, ...gentry.slice(0, 2), other];
        rollEventsV2();
        const tooFew = pending();
        G.generals.wei = [ruler, ...gentry, other];
        G.genFactionMod = Object.fromEntries([[ruler.name, 3], [other.name, 4],
          [gentry[0].name, 19], [gentry[1].name, -19]]);
        Math.random = () => 0.08;
        rollEventsV2();
        const wrongRoll = pending();
        Math.random = () => 0;
        rollEventsV2();
        const proposal = [pending(), reason() === gentry[0].name, G._pendingEvent.ctx.gentryCount];
        pick(option);
        const modifications = [ruler, other, ...gentry].map(g => G.genFactionMod[g.name]);
        const before = G._juxiaolianBonus?.wei ?? null;
        refreshWildPool();
        const first = G.wildPool.length;
        const next = G._juxiaolianBonus?.wei ?? null;
        const unique = new Set(G.wildPool).size;
        const recruited = getAllRecruitedNames();
        const eligible = G.wildPool.every(name => !recruited.has(name));
        refreshWildPool();
        applicants.push({ tooFew, wrongRoll, proposal, modifications, before, next, sizes: [first, unique, G.wildPool.length],
          eligible, ethos: shot(), cooldown: G._eventCooldown.juxiaolian });
      }
      return { prevented, corruption, applicants, poolSize: WILD_POOL_SIZE };
    });

    assert.deepEqual(actual.prevented, [null, null, null, null]);
    for (const [index, outcome] of actual.corruption.entries()) {
      const enforced = index !== 2;
      assert.deepEqual(outcome.offered, ['anti_corruption', true, true]);
      assert.deepEqual(outcome.ethos, [[3, -2], [-3, -1], [0, 2]][index]);
      assert.equal(outcome.cooldown, 18);
      assert.deepEqual(outcome.decree, enforced ? ['corruptReduce', -0.05, 129, true] : null);
      const [before, active, after] = outcome.rates;
      assert.equal(after, before);
      assert.equal(active, +(before - (enforced ? 0.05 : 0)).toFixed(4));
      assert.equal(outcome.extraGold, outcome.savedLoss);
      if (enforced) assert.ok(outcome.extraGold > 0);
      else assert.equal(outcome.extraGold, 0);
    }

    const n = actual.poolSize;
    const gates = { tooFew: null, wrongRoll: null, proposal: ['juxiaolian', true, 3], next: null, eligible: true, cooldown: 18 };
    assert.deepEqual(actual.applicants, [
      { ...gates, modifications: [3, 4, 20, -16, 3], before: 2, sizes: [n + 2, n + 2, n], ethos: [-2, 0] },
      { ...gates, modifications: [3, 4, 17, -20, -2], before: null, sizes: [n, n, n], ethos: [1, 0] },
    ]);
    consoleCollector.assertClean();
    console.log('PASS governance event gates, corruption decrees and one-use recruitment expansion');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
