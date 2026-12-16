'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r65-politics', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const court = await page.evaluate(async () => {
      const fid = G.playerFac;
      const faction = G.factions[fid];
      const [war, reserve, civil] = G.generals[fid].filter(g => g.role !== 'ruler');
      const [first, second] = Object.values(G.cities).filter(c => c.fac === fid);
      const [mil, replacement] = MIL_POSTS.tier2;
      const [tax] = CIV_POSTS.tier2;
      const click = selector => {
        const element = document.querySelector(selector);
        if (!element) throw new Error('Missing control ' + selector);
        element.click();
      };
      const appoint = (gen, post) => {
        openPostAppoint(post.name, fid);
        click(`#postModal [onclick^="appointGenPostWithPreview('${gen.name}',"]`);
      };
      const dismiss = gen => {
        openPostAction(gen.name, fid);
        click('#postModal button[onclick^="if(dismissGenPost"]');
      };
      const offices = () => [war, reserve, civil].map(g => getGenPostDef(g.name)?.name ?? null);
      const account = gen => [G.genLoyalty[gen.name], G.loyaltyAccum[gen.name]];
      runAI = async () => {};
      rollEventsV2 = () => {};
      G.units = [];
      G.genPost = {};
      G.courtDecrees = [];
      G.turn = 8;
      setFactionIdentity(fid, 'stage', 'regional');
      for (const city of Object.values(G.cities).filter(c => c.fac === fid)) city.prefect = null;
      for (const gen of [war, reserve, civil]) {
        G.genLoyalty[gen.name] = 70;
        G.loyaltyAccum[gen.name] = 70.25;
        G.genMerit[gen.name] = 65;
      }
      war.com = 90;
      reserve.com = 80;
      civil.pol = 95;

      const influenceBefore = calcFactionInfluence(fid).total;
      appoint(war, mil);
      const appointed = account(war);
      const influenceAfter = calcFactionInfluence(fid).total;
      const blockedPrefect = setPrefect(first.id, war.name);
      appoint(reserve, replacement);
      appoint(civil, tax);
      const appointedOffices = offices();
      dismiss(reserve);
      const refusedDismissal = offices();
      closeModal();

      const salaryByTurn = [];
      const settleEconomy = processFacEconomy;
      processFacEconomy = () => {
        const gold = faction.res.gold;
        const cities = Object.values(G.cities).filter(c => c.fac === fid);
        const gross = cities.reduce((sum, city) => {
          const production = getCityProd(city).gold;
          return sum + production - Math.floor(production * calcCityCorruption(city, cities.length));
        }, 0);
        const income = getFactionGoldIncome(fid, gross).goldWithBuff + calcTradeAgrIncome(fid)
          - Math.floor(cities.reduce((sum, city) => sum + city.garrison, 0) * GAR_SALARY_RATE);
        const decreeGold = faction._postBuffs.goldProd - calcPostBuffs(fid).goldProd;
        settleEconomy();
        salaryByTurn.push({ turn: G.turn, gold, income, after: faction.res.gold,
          salary: faction._postSalary, decreeGold });
      };

      await nextTurn();
      const prefect = setPrefect(first.id, war.name);
      const lockedMove = setPrefect(second.id, war.name);
      dismiss(reserve);
      const dismissal = offices();
      const dismissalAccount = account(reserve);
      const salaryAfterDismissal = calcPostSalary(fid);
      const moveOrigin = first.prefect;

      let proposals;
      const generate = _generateCourtProposals;
      _generateCourtProposals = whose => {
        if (whose !== fid) return generate(whose);
        const original = Math.random;
        Math.random = () => 0.3;
        try {
          proposals = generate(whose);
          return proposals;
        } finally {
          Math.random = original;
        }
      };
      await nextTurn();


      const deadline = performance.now() + 2500;
      while (!document.querySelector('#_courtBtnOk') && performance.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      if (!document.querySelector('#_courtBtnOk')) {
        throw new Error(JSON.stringify({ turn: G.turn, offices: offices(), pending: window._pendingCourtCouncil?.length,
          proposals: proposals?.map(p => p.proposal.id), modal: document.getElementById('courtModal').style.display,
          event: G._pendingEvent?.def?.id, conclave: G.courtDecrees }));
      }
      const visibleCards = document.querySelectorAll('#courtModal .court-card').length;
      click('#_courtBtnOk');
      const premature = G.courtDecrees.filter(d => d.fid === fid).length;
      click('#courtModal [data-cidx="1"]');
      click('#_courtBtnOk');
      const relocated = setPrefect(second.id, war.name);
      const moveDestination = [first.prefect, second.prefect];
      const adoption = G.courtDecrees.filter(d => d.fid === fid).map(d =>
        [d.buffKey, d.effectVal, d.expiresAt]);
      const proposalEffects = proposals.map(p => [p.proposal.id, p.effectVal]);
      const factionDeltas = [war, civil].map(g => (G.genFactionModLog[g.name] || [])
        .filter(e => e.turn === 10).map(e => e.delta));
      const live = [];
      for (let i = 0; i < 4; i++) {
        await nextTurn();
        const buff = getCourtDecreeBuffs(fid);
        live.push([G.turn, buff.goldProd, buff.upkeep]);
      }
      return { appointed, influenceBefore, influenceAfter, appointedOffices, refusedDismissal, blockedPrefect,
        prefect, lockedMove, dismissal, dismissalAccount, salaryAfterDismissal, salaryByTurn, moveOrigin,
        relocated, moveDestination, war: war.name, proposalEffects, visibleCards, premature, adoption,
        factionDeltas, live };
    });
    assert.deepEqual(court.appointed, [78, 78.25]);
    assert.ok(court.influenceAfter > court.influenceBefore);
    assert.ok(court.appointedOffices.every(Boolean));
    assert.deepEqual(court.refusedDismissal, court.appointedOffices);
    assert.deepEqual([court.blockedPrefect, court.prefect, court.lockedMove, court.relocated], [false, true, false, true]);
    assert.equal(court.moveOrigin, court.war);
    assert.deepEqual(court.moveDestination, [null, court.war]);
    assert.deepEqual(court.dismissal, [court.appointedOffices[0], null, court.appointedOffices[2]]);
    assert.ok(court.dismissalAccount[0] < 78);
    assert.equal(court.salaryAfterDismissal, 55);
    assert.deepEqual(court.salaryByTurn.map(e => [e.turn, e.salary]),
      [[9, 85], [10, 55], [11, 55], [12, 55], [13, 55], [14, 55]]);
    for (const e of court.salaryByTurn) assert.equal(e.after - e.gold, e.income - e.salary);
    assert.equal(court.visibleCards, 2);
    assert.equal(court.premature, 0);
    assert.equal(court.proposalEffects[0][0], 'upkeep');
    assert.equal(court.proposalEffects[1][0], 'trade');
    assert.ok(Math.abs(court.proposalEffects[0][1] + 0.12) < 0.001);
    assert.ok(Math.abs(court.proposalEffects[1][1] - 0.125) < 0.001);
    const gold = court.proposalEffects[1][1];
    assert.deepEqual(court.adoption, [['goldProd', gold, 13]]);
    assert.ok(court.factionDeltas[0].includes(-0.8));
    assert.ok(court.factionDeltas[1].includes(1.5));
    assert.deepEqual(court.live, [[11, gold, 0], [12, gold, 0], [13, 0, 0], [14, 0, 0]]);
    court.salaryByTurn.forEach((e, i) => assert.ok(Math.abs(e.decreeGold - [0, 0, gold, gold, gold, 0][i]) < 1e-9));
    const research = await page.evaluate(async () => {
      const fid = G.playerFac;
      const faction = G.factions[fid];
      const city = Object.values(G.cities).find(c => c.fac === fid && !c.prefect);
      const host = G.generals[fid].find(g => g.role !== 'ruler'
        && !Object.values(G.cities).some(c => c.prefect === g.name));
      const tech = faction._tech;
      const { cost, expReward } = TECH_TREE.econ1;
      const balances = () => Object.fromEntries(Object.keys(cost).map(key => [key, faction.res[key]]));
      const exp = () => G.genStatExp[host.name]?.int || 0;
      host.int = 85;
      G.turn = 21;
      tech.researched.clear();
      for (const [key, amount] of Object.entries(cost)) faction.res[key] = amount;
      const initial = balances();
      openTechResearchPicker('econ1');
      const row = [...document.querySelectorAll('#genericModalBody [onclick^="confirmTechResearch"]')]
        .find(element => element.getAttribute('onclick') === `confirmTechResearch('econ1','${host.name}')`);
      if (!row) throw new Error('Research host was not offered by the picker');
      row.click();
      const charged = balances();
      const working = { ...tech.current };
      const blockedPrefect = setPrefect(city.id, host.name);
      const rejectedRepeat = startTechResearch(fid, 'econ1', host.name);
      const blockedBalances = balances();
      const before = exp();
      const progress = [];
      for (let i = 0; i < working.turnsTotal; i++) {
        await nextTurn();
        progress.push([tech.current?.turnsLeft ?? 0, getTechEffect(fid, 'foodProdMult')]);
      }
      const awarded = exp() - before;
      const acceptedPrefect = setPrefect(city.id, host.name);
      const rival = getScenarioFactions().find(f => f !== fid);
      const rivalTech = G.factions[rival]._tech;
      rivalTech.researched = new Set(Object.keys(TECH_TREE));
      rivalTech.current = null;
      const rivalGold = G.factions[rival].res.gold;
      aiDoTechResearch(rival);
      return { initial, charged, working, blockedPrefect, rejectedRepeat, blockedBalances, progress,
        awarded, expReward, acceptedPrefect, rivalIdle: !rivalTech.current && G.factions[rival].res.gold === rivalGold };
    });
    assert.deepEqual(research.initial, { gold: 600, wood: 400 });
    assert.deepEqual(research.charged, { gold: 0, wood: 0 });
    assert.deepEqual(research.blockedBalances, research.charged);
    assert.deepEqual([research.blockedPrefect, research.rejectedRepeat, research.acceptedPrefect], [false, false, true]);
    assert.equal(research.working.turnsLeft, 5);
    assert.deepEqual(research.progress, [[4, 0], [3, 0], [2, 0], [1, 0], [0, 0.06]]);
    assert.equal(research.awarded, research.expReward);
    assert.equal(research.rivalIdle, true);
    consoleCollector.assertClean();
    console.log('PASS political appointments, duty locks, payroll, court decrees and research settlement');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
