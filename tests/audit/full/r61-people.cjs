'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect, saveSlot, reopenSlot } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r61-people', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);

    const duty = await page.evaluate(() => {
      const name = '赵云';
      const ruler = getFactionRuler('shu');
      const foreign = '夏侯惇';
      G.factions.shu.strategist = null;
      G.genLoyalty[ruler] = G.loyaltyAccum[ruler] = 100;
      const foreignRejected = setStrategist('shu', foreign);
      const rulerAppointed = setStrategist('shu', ruler);
      const rulerFaction = getGenFaction(ruler, 'shu');
      const rulerLoyalty = G.genLoyalty[ruler];
      const rulerDismissedSameTurn = setStrategist('shu', null);
      const office = G.factions.shu.strategist;
      const city = G.cities.chengdu;
      const cityFac = city.fac;
      const cityPrefect = city.prefect;
      city.fac = null;
      city.prefect = null;
      G.genLoyalty[name] = G.loyaltyAccum[name] = 70;
      const beforeNeutral = G.factions.shu.ethos.power;
      const appointedNeutral = setPrefect(city.id, name);
      const afterNeutral = [city.prefect, G.genLoyalty[name], G.factions.shu.ethos.power];
      G.turn++;
      const removedNeutral = setPrefect(city.id, null);
      const afterRemoval = [city.prefect, G.genLoyalty[name], G.factions.shu.ethos.power];
      city.fac = cityFac;
      city.prefect = cityPrefect;
      const ethos = G.factions.shu.ethos;
      delete G.factions.shu.ethos;
      const legacy = calcLoyaltyDelta(name, 'shu');
      G.factions.shu.ethos = ethos;
      const aptitude = GEN_MAP[name].apt;
      const baseGrade = aptitude.heavy;
      aptitude.heavy = '?';
      const unsupported = addAptExp(name, 'heavy', 100);
      const rejectedGrade = aptitude.heavy;
      aptitude.heavy = baseGrade;
      const previousChronicle = G.genChronicle;
      delete G.genChronicle;
      addGenChronicle(name, '不应写入不存在的小传表');
      const noChronicleCreated = G.genChronicle === undefined;
      G.genChronicle = previousChronicle;
      return {
        name, ruler, foreignRejected, rulerAppointed, rulerFaction, rulerLoyalty,
        rulerDismissedSameTurn, office, appointedNeutral, beforeNeutral, afterNeutral,
        removedNeutral, afterRemoval, unsupported, rejectedGrade, noChronicleCreated,
        legacyFinite: Number.isFinite(legacy.total), legacyHasEthos: legacy.items.some(item => item.label.startsWith('价值观')),
      };
    });
    assert.equal(duty.foreignRejected, false);
    assert.equal(duty.rulerAppointed, true);
    assert.equal(duty.rulerFaction, null);
    assert.equal(duty.rulerLoyalty, 100);
    assert.equal(duty.rulerDismissedSameTurn, false);
    assert.equal(duty.office, duty.ruler);
    assert.equal(duty.appointedNeutral, true);
    assert.deepEqual(duty.afterNeutral, [duty.name, 78, duty.beforeNeutral]);
    assert.equal(duty.removedNeutral, true);
    assert.deepEqual(duty.afterRemoval, [null, 75, duty.beforeNeutral]);
    assert.equal(duty.unsupported, false);
    assert.equal(duty.rejectedGrade, '?');
    assert.equal(duty.noChronicleCreated, true);
    assert.equal(duty.legacyFinite, true);
    assert.equal(duty.legacyHasEthos, false);

    const people = await page.evaluate(() => {
      const name = '夏侯惇';
      const companion = '张飞';
      const capturer = getFactionRuler('shu');
      const originalRole = G.genOrigRole[name];
      const from = G.generals.wei.find(g => g.name === name);
      G.turn = 20;
      G.genJoinTurn[name] = 1;
      G.genLoyalty[name] = G.loyaltyAccum[name] = 35;
      checkLoyaltyThresholds();
      const recruitable = getPoachableRecord(name, 'shu')?.fid;
      const budget = G.factions.wei.res.gold;
      G.playerFac = 'wei';
      poachGen(name);
      const ownRejected = hasFacGen('wei', name) && G.factions.wei.res.gold === budget &&
        G.genLoyalty[name] === 35 && getPoachableRecord(name)?.fid === 'wei';
      G.playerFac = 'shu';
      delete G.genOrigFac[name];
      const random = Math.random;
      try {
        Math.random = () => 0;
        const succeeded = _execPoach('shu', { general: name });
        if (!succeeded || !hasFacGen('shu', name)) throw Error('expected a successful AI poach');
      } finally {
        Math.random = random;
      }
      const transferred = {
        old: hasFacGen('wei', name), fresh: GEN_MAP[name] !== from,
        original: G.genOrigFac[name], role: G.genOrigRole[name],
        joined: G.genJoinSource[name], loyalty: G.genLoyalty[name],
      };

      const unit = createUnit({ fac: 'shu', spawnCityId: 'chengdu', squads: [[name, 181], [companion, 257]]
        .map(([genName, troops]) => ({ genName, troops, maxTroops: troops, type: 'heavy', morale: 80 })) });
      G.units.push(unit);
      G.cities.chengdu.prefect = name;
      G.factions.shu.strategist = name;
      G.genPost[name] = ALL_POSTS[0].name;
      const optional = ['recruitableGens', 'genFactionMod', 'genFactionModLog'];
      const ledgers = optional.map(key => G[key]);
      optional.forEach(key => { delete G[key]; });
      setIntimacy(capturer, name, -50);
      releaseGen(name, 'shu');
      const afterRelease = {
        roster: [hasFacGen('shu', name), hasFacGen('wei', name)],
        offices: [G.cities.chengdu.prefect, G.factions.shu.strategist, G.genPost[name] ?? null],
        squads: unit.squads.map(sq => [sq.genName, sq.troops]),
        missing: optional.every(key => !(key in G)),
        relation: getIntimacy(capturer, name),
      };
      optional.forEach((key, i) => { G[key] = ledgers[i]; });

      const labels = [-75, -74, -50, -49, -20, -19, 19, 20].map(value => getRelationLabel(value).label);
      setIntimacy(capturer, name, -25);
      applyDuelIntimacy(null, name, 'draw');
      const noDuel = getIntimacy(capturer, name);
      const dove = G.generals.shu.find(g => GEN_TAGS[g.name]?.combat === 'dove').name;
      const hawk = G.generals.shu.find(g => g.name !== '魏延' && GEN_TAGS[g.name]?.combat === 'hawk').name;
      setIntimacy('魏延', dove, 0);
      setIntimacy('魏延', hawk, 0);
      applyBattleIntimacy([{ squads: ['魏延', dove, hawk].map(genName => ({ genName })) }], [], true);
      return {
        name, companion, capturer, recruitable, ownRejected, transferred, originalRole: originalRole || from.role || 'general',
        afterRelease, labels, noDuel, doveDelta: getIntimacy('魏延', dove), hawkDelta: getIntimacy('魏延', hawk),
        doveExpected: Math.round(getCompatGrowthMult('魏延', dove)) - 2,
        hawkExpected: Math.round(getCompatGrowthMult('魏延', hawk)),
      };
    });
    assert.equal(people.recruitable, 'wei');
    assert.equal(people.ownRejected, true);
    assert.deepEqual(people.transferred, {
      old: false, fresh: true, original: 'wei', role: people.originalRole, joined: 'poach', loyalty: 60,
    });
    assert.deepEqual(people.afterRelease, {
      roster: [false, true], offices: [null, null, null], squads: [[people.companion, 257]],
      missing: true, relation: -25,
    });
    assert.deepEqual(people.labels, ['宿敌/仇敌', '反感', '反感', '不和', '不和', '陌生', '陌生', '同僚']);
    assert.equal(people.noDuel, -25);
    assert.equal(people.doveDelta, people.doveExpected);
    assert.equal(people.hawkDelta, people.hawkExpected);

    const turnover = await page.evaluate(() => {
      const oldRuler = getFactionRuler('wei');
      const survivor = '曹仁';
      const witness = '司马懿';
      G.generals.wei = G.generals.wei.filter(g => [oldRuler, survivor, witness].includes(g.name));
      G.factions.wei.strategist = survivor;
      G.cities.luoyang.prefect = survivor;
      G.genPost[survivor] = ALL_POSTS[0].name;
      G.genLoyalty[witness] = 80;
      delete G.genChronicle[oldRuler];
      const optional = ['recruitableGens', 'loyaltyAccum', 'genNaturalDeathTurn', 'genFactionMod', 'genFactionModLog'];
      const ledgers = optional.map(key => G[key]);
      optional.forEach(key => { delete G[key]; });
      const beforeFeuds = JSON.stringify(G.feuds);
      killGen(oldRuler, '无名敌将');
      const after = {
        dead: G.deadGenerals.has(oldRuler),
        stillOnRoster: hasFacGen('wei', oldRuler),
        oldChronicle: Object.hasOwn(G.genChronicle, oldRuler),
        feudsUnchanged: JSON.stringify(G.feuds) === beforeFeuds,
        ruler: getFactionRuler('wei'),
        role: GEN_MAP[survivor].role,
        offices: [G.cities.luoyang.prefect, G.factions.wei.strategist, G.genPost[survivor] ?? null],
        loyalty: [G.genLoyalty[survivor], G.genLoyalty[witness]],
        missing: optional.every(key => !(key in G)),
        chronicle: G.genChronicle[survivor].at(-1).text,
      };
      optional.forEach((key, i) => { G[key] = ledgers[i]; });
      return { survivor, oldRuler, after };
    });
    assert.match(turnover.after.chronicle, /以宗亲之身继位/);
    assert.deepEqual({ ...turnover.after, chronicle: null }, {
      dead: true, stillOnRoster: false, oldChronicle: false, feudsUnchanged: true, ruler: turnover.survivor, role: 'ruler',
      offices: [null, null, null], loyalty: [100, 75], missing: true, chronicle: null,
    });

    await saveSlot(page, 1);
    const reopened = await reopenSlot(page, 1);
    const restored = await reopened.evaluate(({ survivor, oldRuler, companion }) => ({
      ruler: getFactionRuler('wei'), indexed: G.generals.wei.some(g => g.name === survivor && GEN_MAP[survivor] === g),
      dead: G.deadGenerals.has(oldRuler), stillOnRoster: hasFacGen('wei', oldRuler),
      offices: [G.cities.luoyang.prefect, G.factions.wei.strategist, G.genPost[survivor] ?? null],
      troops: G.units.flatMap(unit => unit.squads).find(sq => sq.genName === companion)?.troops,
    }), { ...turnover, companion: people.companion });
    assert.deepEqual(restored, {
      ruler: turnover.survivor, indexed: true, dead: true, stillOnRoster: false, offices: [null, null, null], troops: 257,
    });

    const departures = await reopened.evaluate(() => {
      const name = '赵云';
      const fighter = G.generals.shu.find(g => g.name === name);
      const city = G.cities.chengdu;
      const wild = getAllWildGenDefs().find(g => !getGenOrigFac(g.name) && !G.wildPool.includes(g.name));
      G.wildPool.push(name);
      city.prefect = name;
      G.factions.shu.strategist = name;
      G.genPost[name] = ALL_POSTS[0].name;
      const optional = ['recruitableGens', 'genFactionMod', 'genFactionModLog'];
      optional.forEach(key => { delete G[key]; });
      const previousPool = [...G.wildPool];
      _removeGeneralToWild('shu', fighter);
      const dropped = {
        roster: hasFacGen('shu', name),
        offices: [city.prefect, G.factions.shu.strategist, G.genPost[name] ?? null],
        poolUnchanged: JSON.stringify(G.wildPool) === JSON.stringify(previousPool),
        missing: optional.every(key => !(key in G)),
        wildDef: [getWildGenDef(name)?.defectedFrom, getWildGenDef(name)?.defectedTurn],
      };
      setIntimacy(getFactionRuler('shu'), wild.name, 0);
      releaseGen(wild.name, 'shu');
      const once = G.wildPool.filter(name => name === wild.name).length;
      releaseGen(wild.name, 'shu');
      return {
        dropped, turn: G.turn, once, twice: G.wildPool.filter(name => name === wild.name).length,
        affiliation: Object.keys(G.generals).filter(fid => hasFacGen(fid, wild.name)),
      };
    });
    assert.deepEqual(departures.dropped, {
      roster: false, offices: [null, null, null], poolUnchanged: true, missing: true,
      wildDef: ['shu', departures.turn],
    });
    assert.deepEqual([departures.once, departures.twice, departures.affiliation], [1, 1, []]);
    consoleCollector.assertClean();
    console.log('PASS personnel eligibility, prisoner release, and legacy succession persisted after loading');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
