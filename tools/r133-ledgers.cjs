'use strict';

const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r133-ledgers', async page => {
  await page.evaluate(() => {
    const equal = (actual, expected, label) => {
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        throw Error(label + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
      }
    };
    const turn = 40;
    const reset = (fid = 'shu') => {
      G.playerFac = G.selFac = fid;
      initGame('214');
      G.playerFac = G.selFac = fid;
      G.turn = turn;
      G.units = [];
      G.logs = [];
      G.genFactionMod = {};
      G.genFactionModLog = {};
    };
    const pair = (a, b, status, rel, extra = {}) => {
      G.diplo[a + '-' + b] = { status, rel, ...extra };
      G.diplo[b + '-' + a] = { status, rel, ...extra };
    };
    const relations = (a, b) => [G.diplo[a + '-' + b], G.diplo[b + '-' + a]];
    const checkPair = (a, b, status, rel, label) => {
      equal(relations(a, b).map(d => [d.status, Math.round(d.rel * 100) / 100]), [[status, rel], [status, rel]], label);
    };
    const warSetup = (a, b, rel = 50) => {
      pair(a, b, 'neutral', rel, { _brokenAllyTurn: turn - 6, _peaceTurn: turn - 3 });
      G.reputation[a] = 90;
    };
    const checkWar = (a, b, expectedRel, label) => {
      checkPair(a, b, 'enemy', expectedRel, label);
      equal(relations(a, b).map(d => [d._warDeclaredTurn, d._betrayal]), [[turn, true], [turn, true]], label + ' timestamps');
      equal([G._warClaimStrength[a + '-' + b], G._claimGentryHook[a + '-' + b]],
        ['none', -25], label + ' claim');
      equal(G.reputation[a], 43, label + ' reputation');
    };

    // Rebel is an off-scenario faction. Stale scenario relations can still arrive at the shared
    // settlement functions. They must settle their ledgers without firing scenario faction events.
    reset('rebel');
    warSetup('rebel', 'shu');
    diploWar('shu');
    checkWar('rebel', 'shu', 35, 'off-scenario player war');
    equal([G._diploCD_rebel_shu, G._diploCD_shu_rebel], [15, 15], 'player war cooldowns');

    reset();
    warSetup('rebel', 'shu');
    equal(_execDeclareWar('rebel', { target: 'shu' }), true, 'off-scenario instruction war');
    checkWar('rebel', 'shu', 35, 'off-scenario instruction war ledger');

    reset();
    warSetup('rebel', 'shu');
    pair('rebel', 'wu', 'neutral', 70);
    pair('shu', 'wu', 'neutral', 50);
    equal(_applyDriveWolfWar('rebel', 'shu', 'wu'), true, 'drive-wolf war');
    checkWar('rebel', 'shu', 35, 'drive-wolf war ledger');
    checkPair('rebel', 'wu', 'neutral', 70, 'instigator relationship preserved');
    equal(_applyDriveWolfWar('rebel', 'shu', 'wu'), false, 'drive-wolf replay');
    equal(G.reputation.rebel, 43, 'drive-wolf replay does not charge reputation');

    for (const [a, b] of [['rebel', 'shu'], ['shu', 'rebel']]) {
      reset();
      pair(a, b, 'enemy', 20);
      G._warClaimStrength = { [a + '-' + b]: 'none' };
      G._claimGentryHook = { [b + '-' + a]: -25 };
      _applyPeaceAgreement(a, b);
      checkPair(a, b, 'neutral', 40, 'peace with off-scenario party');
      equal(relations(a, b).map(d => d._peaceTurn), [turn, turn], 'peace timestamp');
      equal([G['_diploCD_' + a + '_' + b], G['_diploCD_' + b + '_' + a]], [15, 15], 'peace cooldowns');
      equal([Object.keys(G._warClaimStrength), Object.keys(G._claimGentryHook)], [[], []], 'peace clears claims');
    }

    for (const instruct of [false, true]) {
      for (const [a, b] of [['shu', 'rebel'], ['rebel', 'shu']]) {
        reset(a);
        pair(a, b, 'neutral', 75);
        const gold = G.factions[a].res.gold = 700;
        battleFixture.roll(0);
        if (instruct) equal(_execProposeAlliance(a, { target: b }), true, 'alliance instruction issued');
        else diploAlly(b);
        checkPair(a, b, 'ally', 75, 'off-scenario alliance');
        equal(G.factions[a].res.gold, gold - 500, 'alliance cost');
      }
    }

    reset();
    const rulerSeat = G.emperor.cityId;
    const oldHolder = G.emperor.holder;
    const holderBase = getFactionIdentity(oldHolder)._baseType || 'warlord';
    checkEmperorCapture(rulerSeat, oldHolder, 'none');
    equal([G.emperor.holder, getFactionIdentity(oldHolder).type], [null, holderBase], 'unoccupied imperial city');
    checkEmperorCapture(rulerSeat, 'none', 'shu');
    equal([G.emperor.holder, getFactionIdentity('shu').type], ['shu', 'emperor_holder'], 'new imperial holder');
    setFactionIdentity('wu', 'type', 'emperor');
    checkEmperorCapture(rulerSeat, 'shu', 'wu');
    equal([G.emperor.holder, getFactionIdentity('wu').type], ['wu', 'emperor'], 'existing emperor keeps identity');
    checkEmperorCapture(rulerSeat, 'wu', 'rebel');
    equal(G.emperor.holder, 'wu', 'rebel capture does not transfer imperial holder');

    reset();
    pair('shu', 'wu', 'neutral', 79);
    checkDiplo();
    equal(relations('shu', 'wu').map(d => d.status), ['neutral', 'neutral'], 'automatic alliance below threshold');
    pair('shu', 'wu', 'neutral', 80);
    checkDiplo();
    checkPair('shu', 'wu', 'ally', 80.15, 'automatic alliance before drift');
    warSetup('shu', 'wu', 10);
    setFactionIdentity('shu', 'type', 'han_royal');
    checkDiplo();
    checkWar('shu', 'wu', 9.8, 'automatic war before drift');

    reset();
    G.factions.shu.ethos = null;
    pair('shu', 'wei', 'neutral', 65);
    pair('shu', 'wu', 'enemy', 10);
    G.factions.shu.res.gold = 1500;
    battleFixture.roll(0.999);
    aiDoDiplo('shu');
    checkPair('shu', 'wei', 'neutral', 65, 'neutral AI without ethos');
    checkPair('shu', 'wu', 'enemy', 13, 'rejected peace AI without ethos');
    equal(G.factions.shu.res.gold, 1200, 'rejected peace AI net deposit');

    reset();
    pair('shu', 'wu', 'neutral', 50);
    const stock = G.factions.shu.res;
    Object.assign(stock, { gold: 21000, wood: 100 });
    delete G._tradeCD;
    diploTrade('wu', 'missing-offer');
    equal([stock.gold, stock.wood, Object.keys(G._tradeCD)], [21000, 100, []], 'unavailable offer');
    pair('shu', 'wu', 'enemy', 50);
    diploTrade('wu', 'wood');
    equal([stock.gold, stock.wood, Object.keys(G._tradeCD)], [21000, 100, []], 'enemy market restriction');
    pair('shu', 'wu', 'neutral', 50);
    delete G.scoutReveals;
    const woodCity = _findTradeCity('wu', '产木').id;
    diploTrade('wu', 'wood');
    equal([stock.gold, stock.wood, G._tradeCD.shu_wu], [20500, 450, turn + 9], 'market settlement');
    equal(G.scoutReveals.map(r => [r.fid, r.cityId, r.expiresAt]), [['shu', woodCity, turn + 3]], 'market visibility');
    delete G._tradeAgreements;
    diploTradeAgreement('wu');
    equal([stock.gold, G._tradeAgreements], [20500 - TRADE_AGR_COST,
      [{ factions: ['shu', 'wu'], since: turn }]], 'player creates agreement collection');
    delete G._tradeAgreements;
    pair('wu', 'wei', 'neutral', 50);
    pair('shu', 'wu', 'neutral', 54);
    G.factions.wu.res.gold = TRADE_AGR_COST * 2;
    battleFixture.roll(0);
    aiDoTradeAgreement('wu');
    equal(G._tradeAgreements, [], 'AI waits for relation threshold');
    pair('shu', 'wu', 'neutral', 55);
    aiDoTradeAgreement('wu');
    equal([G.factions.wu.res.gold, G._tradeAgreements], [TRADE_AGR_COST,
      [{ factions: ['wu', 'shu'], since: turn }]], 'AI creates agreement collection');

    reset();
    // A stale owned neighbor with missing map data must not become a migration destination.
    const sourceId = 'chengdu';
    const source = G.cities[sourceId];
    const ownedNeighbor = getMigrateTargets(sourceId)[0];
    const roadsBefore = ROAD_ADJ[sourceId];
    const staleId = 'stale-city';
    G.cities[staleId] = { ...source, id: staleId };
    ROAD_ADJ[sourceId] = [...roadsBefore, staleId];
    equal(getMigrateTargets(sourceId).includes(staleId), false, 'missing map neighbor excluded');
    equal(canMigrate(staleId).ok, false, 'missing map source without legal destinations');
    _aiConsiderMigration('missing-faction');
    equal(G._migratedThisTurn, false, 'missing AI faction does not use migration');
    ROAD_ADJ[sourceId] = roadsBefore;
    const destination = G.cities[ownedNeighbor];
    // Use the stale source only with the resolver. Its missing region follows the cross-region baseline.
    Object.assign(G.cities[staleId], { pop: 50000, storage: 10000, morale: 100, popQuality: 100, counties: [] });
    const startPop = destination.pop;
    const startMorale = destination.morale;
    const migration = getMigrationPlan(G.cities[staleId], .5);
    executeMigration(staleId, ownedNeighbor, .5);
    equal([G.cities[staleId].pop, destination.pop, G._migratedThisTurn],
      [25000, startPop + migration.arrivedPop, true], 'migration population and turn limit');
    equal(destination.morale < startMorale, true, 'migration destination morale cost');

    reset();
    const shu = G.factions.shu;
    const feiyi = getWildGenDef('费祎');
    G.turn = feiyi.minTurn;
    G.wildPool = [feiyi.name];
    shu.res.gold = 5000;
    battleFixture.roll(0.999);
    equal(_doRecruitWild(feiyi.name, 'shu', true), false, 'refused recruitment');
    equal([shu.res.gold, G.wildRecruitCD[feiyi.name].until], [3500, G.turn + 3], 'recruitment offer and cooldown');
    battleFixture.roll(0);
    equal(_doRecruitWild(feiyi.name, 'shu', true), false, 'recruitment cooldown blocks retry');
    equal(shu.res.gold, 3500, 'blocked recruitment does not charge');
    G.turn += 3;
    equal(_doRecruitWild(feiyi.name, 'shu', true), true, 'recruitment retry');
    equal([shu.res.gold, G.wildPool, G.genJoinSource[feiyi.name], G.wildRecruitCD[feiyi.name]],
      [1500, [], 'recruit', undefined], 'recruitment cost and personnel ledger');
    equal(G.genChronicle[feiyi.name].length, 1, 'recruitment chronicle');
    equal(appointGenPost(feiyi.name, ALL_POSTS[0].name, 'shu'), true, 'appoint production specialist');
    const cityProd = Object.values(G.cities).filter(c => c.fac === 'shu').map(getCityProd);
    shu.res.wood = 0;
    shu.res.iron = 0;
    processFacEconomy();
    equal([shu.res.wood, shu.res.iron], ['wood', 'iron'].map(key =>
      Math.floor(cityProd.reduce((total, p) => total + p[key], 0) * 1.05)), 'appointed Fei Yi materials ledger');

    reset();
    const recruit = G.generals.shu.find(g => g.role !== 'ruler');
    const name = recruit.name;
    const office = ALL_POSTS.find(p => p.track === 'civ' && p.tier === 1);
    G.genLoyalty[name] = G.loyaltyAccum[name] = 90;
    const loyaltyBefore = G.genLoyalty[name];
    equal(appointGenPost(name, office.name, 'shu'), true, 'appoint court officer');
    equal([G.genPost[name], G.genLoyalty[name], G.loyaltyAccum[name]],
      [office.name, loyaltyBefore + 8, loyaltyBefore + 8], 'appointment loyalty ledger');
    equal(dismissGenPost(name, 'shu'), false, 'repeat duty change rejected');
    equal(G.genLoyalty[name], 98, 'blocked dismissal loyalty');
    checkPostDowngrade('shu');
    equal([G.genPost[name], G.genLoyalty[name], G.loyaltyAccum[name]],
      [undefined, 95, 95], 'over-capacity office dismissed with loyalty cost');

    G.factionRulers = undefined;
    setFactionRuler(null, name);
    equal([getFactionRuler(null), G.factionRulers], [null, undefined], 'invalid ruler update');
    setFactionRuler('shu', null);
    equal(getFactionRuler('shu'), null, 'recorded vacancy versus scenario fallback');
    setFactionRuler('shu', name);
    equal(getFactionRuler('shu'), name, 'ruler ledger recreated');
    refreshPostBuffs('missing-faction');
    equal(G.factions['missing-faction'], undefined, 'missing faction refresh cannot create faction');
    const faction = G.factions.wei;
    delete G.factions.wei;
    _updateStateAnchorClock();
    equal(G.factions.wei, undefined, 'anchor clock skips missing faction');
    G.factions.wei = faction;

    reset();
    const aptGen = G.generals.shu.find(g => g.apt && Object.values(g.apt).some(grade => APT_GROW_THRESHOLD[grade]));
    const aptKey = Object.keys(aptGen.apt).find(key => APT_GROW_THRESHOLD[aptGen.apt[key]]);
    const grade = aptGen.apt[aptKey];
    const threshold = APT_GROW_THRESHOLD[grade];
    const multiplier = 1 + getTechEffect('shu', 'aptExpMult');
    equal(addAptExp(aptGen.name, aptKey, (threshold - 1) / multiplier), false, 'aptitude below promotion');
    equal(addAptExp(aptGen.name, aptKey, 3 / multiplier), true, 'aptitude promotion');
    equal([aptGen.apt[aptKey], Math.round(G.genAptExp[aptGen.name][aptKey])],
      [APT_GRADES[APT_GRADES.indexOf(grade) + 1], 2], 'aptitude grade and carried experience');
    const squadsOf = type => G.generals.shu
      .filter(g => GEN_CLASS[g.name]?.includes(type))
      .map(g => ({ genName: g.name, _classChoice: type }));
    const [minister] = squadsOf('minister');
    const [leader, secondLeader] = squadsOf('commander');
    equal(getUnitClassBuffs({ squads: [minister] }).supplyRange, 1, 'minister baseline supply');
    equal(getUnitClassBuffs({ squads: [minister, leader] }).supplyRange, 2, 'minister with commander supply');
    equal(getUnitClassBuffs({ squads: [minister, leader, secondLeader] }).supplyRange,
      1, 'conflicting commanders disable bonus');
    equal(genClassBuffsHtml(minister.genName, 'minister', null, null, false, null, null, false).includes('+1'), true, 'minister preview');

    reset();
    const scholar = G.generals.shu.find(g => g.role !== 'ruler' &&
      !Object.values(G.cities).some(c => c.prefect === g.name));
    const research = G.factions.shu._tech;
    const [researchId, project] = Object.entries(TECH_TREE).find(([id, def]) =>
      def.stat && def.expReward && !def.prereq.length && !research.researched.has(id));
    const resources = G.factions.shu.res;
    for (const [key, cost] of Object.entries(project.cost)) resources[key] = cost;
    equal(startTechResearch('shu', researchId, scholar.name), true, 'research starts at exact budget');
    equal(Object.keys(project.cost).map(key => resources[key]), Object.keys(project.cost).map(() => 0), 'research debit');
    equal(setPrefect('chengdu', scholar.name), false, 'research host cannot take prefecture');
    const totalTurns = research.current.turnsLeft;
    const expBefore = G.genStatExp[scholar.name]?.[project.stat] || 0;
    const statBefore = scholar[project.stat];
    for (let i = 1; i < totalTurns; i++) processTechResearch();
    equal([research.current.turnsLeft, research.researched.has(researchId)], [1, false], 'no early research completion');
    processTechResearch();
    equal([research.current, research.researched.has(researchId)], [null, true], 'research completion ledger');
    equal((G.genStatExp[scholar.name][project.stat] - expBefore) +
      (scholar[project.stat] - statBefore) * STAT_GROW_THRESHOLD >= project.expReward, true, 'research experience payout');

    reset();
    const city = G.cities.chengdu;
    const donorId = ROAD_ADJ.chengdu.find(id => G.cities[id].fac === 'shu');
    const donor = G.cities[donorId];
    for (const other of Object.values(G.cities)) {
      if (other.fac === 'shu') other.transferCD = 6;
    }
    Object.assign(city, { storage: 0, garrison: 1000000, transferCD: 0 });
    Object.assign(donor, { storage: 100000, garrison: 0, transferCD: 0, base: { ...donor.base, food: 500000 } });
    const transferBefore = donor.storage;
    const length = cityDist(donorId, city.id);
    const loss = length <= 1 ? .05 : length <= 2 ? .12 : .20;
    const shipment = getGrainShipment(donor, Math.floor(getCityFoodCost(city).total * 8), Math.ceil(length * 1.5), loss);
    aiDoTransfer('shu');
    equal(G.transfers.map(t => [t.from, t.to, t.amount, t.turnsLeft]),
      [[donorId, city.id, shipment.net, shipment.effectiveTurns]], 'AI transfers one grain shipment');
    equal([donor.storage, donor.transferCD, city.storage], [transferBefore - shipment.sent, 6, 0], 'grain transit ledger');
    for (let i = 0; i < shipment.effectiveTurns; i++) processTransfers();
    equal([G.transfers.length, city.storage], [0, shipment.net], 'grain credited at arrival');

    reset();
    const courtier = G.generals.shu.find(g => g.role !== 'ruler');
    const successionRuler = getFactionRuler('shu');
    const otherCourtier = G.generals.shu.find(g => g.role !== 'ruler' && g !== courtier);
    G.generals.shu = G.generals.shu.filter(g => g !== otherCourtier &&
      (g === courtier || g.role === 'ruler'));
    G.generals.shu.push(otherCourtier);
    G.genJoinSource[courtier.name] = 'founding';
    // Put both candidates in real offices. Whichever wins must vacate all previous assignments.
    for (const [index, g] of [courtier, otherCourtier].entries()) {
      G.genPost[g.name] = ALL_POSTS[index].name;
      G.genLoyalty[g.name] = G.loyaltyAccum[g.name] = 80;
      Object.values(G.cities).filter(c => c.fac === 'shu')[index].prefect = g.name;
      G.recruitableGens[g.name] = { fid: 'shu', since: turn };
    }
    const expectedSuccessor = [courtier, otherCourtier]
      .filter(g => _isClanRoyalty(g.name, 'shu', successionRuler)).sort((a, b) => b.cha - a.cha)[0] ||
      [courtier, otherCourtier].filter(g => seniority(g.name, 'shu') === 'founding').sort((a, b) => b.cha - a.cha)[0];
    G.factions.shu.strategist = expectedSuccessor.name;
    const survivor = [courtier, otherCourtier].find(g => g !== expectedSuccessor);
    const successionCost = _isClanRoyalty(expectedSuccessor.name, 'shu', successionRuler) ? 5 : 10;
    killGen(successionRuler, null, { trigger: 'natural_age' });
    equal([getFactionRuler('shu'), expectedSuccessor.role, G.genLoyalty[expectedSuccessor.name],
      G.loyaltyAccum[expectedSuccessor.name], G.factions.shu.strategist, G.genPost[expectedSuccessor.name]],
      [expectedSuccessor.name, 'ruler', 100, 100, null, undefined], 'succession clears old duties');
    equal(Object.values(G.cities).some(c => c.prefect === expectedSuccessor.name), false, 'new ruler vacates prefecture');
    equal([G.genLoyalty[survivor.name], G.loyaltyAccum[survivor.name]],
      [80 - successionCost, 80 - successionCost], 'succession loyalty cost');

    G.genMerit[survivor.name] = 9;
    surrenderGen(survivor.name, 'wu');
    equal([G.generals.shu.some(g => g.name === survivor.name),
      G.generals.wu.filter(g => g.name === survivor.name).length, G.genPost[survivor.name],
      G.genMerit[survivor.name], G.genJoinSource[survivor.name]],
      [false, 1, undefined, 4, 'capture'], 'surrender moves one roster entry and halves merit');

    reset();
    const doomed = G.generals.shu.find(g => g.role !== 'ruler');
    const doomedName = doomed.name;
    addWildGenDef({ ...doomed, defectedFrom: 'wei', defectedTurn: 1, minTurn: 1 });
    G.genJoinTurn[doomedName] = turn - 9;
    G.genLoyalty[doomedName] = G.loyaltyAccum[doomedName] = 24;
    G.cities.chengdu.prefect = doomedName;
    G.factions.shu.strategist = doomedName;
    G.genPost[doomedName] = ALL_POSTS[0].name;
    checkLoyaltyThresholds();
    equal([G.generals.shu.some(g => g.name === doomedName), G.wildPool.includes(doomedName),
      G.cities.chengdu.prefect, G.factions.shu.strategist, G.genPost[doomedName]],
      [false, true, null, null, undefined], 'defection clears personnel appointments');
    equal([getWildGenDef(doomedName).defectedFrom, getWildGenDef(doomedName).defectedTurn,
      getWildGenDef(doomedName).minTurn], ['shu', turn, turn], 'defection refreshes pre-existing wild data');

    reset();
    const noMap = 'stale-economy-city';
    G.cities[noMap] = { ...G.cities.chengdu, id: noMap, fac: 'wu', pop: 120000 };
    const validOffers = _getTradeOffers('wu');
    delete G.cities[noMap];
    equal(validOffers, _getTradeOffers('wu'), 'stale city has no trade inventory');
    G.cities[noMap] = { ...G.cities.chengdu, id: noMap, fac: 'wu', pop: 120000 };
    _aiConsiderMigration('wu');
    equal(G.cities[noMap].pop, 120000, 'stale AI source cannot migrate');
    equal(G._migratedThisTurn, false, 'stale AI source does not consume turn');
    G.cities[noMap].fac = 'shu';
    G.cities[noMap].counties = [];
    const sourcePop = G.cities.chengdu.pop;
    const stalePop = G.cities[noMap].pop;
    const plan = getMigrationPlan(G.cities.chengdu, .25);
    executeMigration('chengdu', noMap, .25);
    equal([G.cities.chengdu.pop, G.cities[noMap].pop],
      [sourcePop - plan.movedPop, stalePop + plan.arrivedPop], 'missing destination region still accounts for migration losses');

    reset();
    const rulingGeneral = G.generals.shu.find(g => g.role === 'ruler');
    const rulerInfluence = _genInfluence(rulingGeneral, 'shu');
    equal(rulerInfluence, rulingGeneral.pol / 100 +
      Math.floor(getRetainers(rulingGeneral.name) / RETAINER_INFLUENCE_DIV) * .1,
      'untagged influence uses base weighting');
    equal(Object.values(calcFactionInfluence('shu').factions).some(f => f.gens.includes(rulingGeneral.name)),
      false, 'ruler excluded from faction influence');
  });
});

module.exports = { run };
