'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r62-diplomacy', context =>
    context.route(/^https?:\/\//, route => route.abort()));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const result = await page.evaluate(() => {
      const baseline = _serializeG();
      const reload = () => _deserializeG(_serializeG());
      const reset = () => {
        _deserializeG(baseline);
        Math.random = () => 0;
        G.turn = 30;
      };
      const pair = (a, b, status, rel, extra = {}) => {
        for (const key of [a + '-' + b, b + '-' + a]) G.diplo[key] = { status, rel, ...extra };
      };
      const state = key => {
        const d = G.diplo[key];
        return d ? [d.status, d.rel, d.suzerain ?? null, d._warDeclaredTurn ?? null] : null;
      };
      const execute = (fid, act) => {
        const { executed, errors } = executeClaudeActions(fid, [act]);
        if (errors.some(message => message.startsWith('ERR:'))) throw Error(errors.join('\n'));
        return executed;
      };

      // Old saves have no diplomacy row repair. Keep the surviving side usable.
      reset();
      pair('shu', 'wei', 'neutral', 75);
      pair('wu', 'wei', 'neutral', 75);
      delete G.diplo['wei-shu'];
      delete G.diplo['wei-wu'];
      G.factions.shu.res.gold = G.factions.wu.res.gold = 1200;
      G._diploCD_wu_wei = 0;
      reload();
      const alliances = () => [
        state('shu-wei'), state('wei-shu'), state('wu-wei'), state('wei-wu'),
        G.factions.shu.res.gold, G.factions.wu.res.gold,
      ];
      diploAlly('wei');
      const aiAlly = () => execute('wu', { type: 'propose_alliance', target: 'wei' });
      const allied = aiAlly();
      const alliancesFirst = alliances();
      reload();
      diploAlly('wei');
      const allyReplay = aiAlly();
      const alliancesReloaded = alliances();

      const ruleWar = feud => {
        reset();
        const target = 'nanman';
        pair('wei', target, 'neutral', 30, { _brokenAllyTurn: 25 });
        delete G.diplo['nanman-wei'];
        delete G.diplo['wei-shu'];
        G._diploCD_wei_shu = 4;
        G._diploCD_wei_wu = 2;
        G._diploCD_wei_nanman = 1;
        G.reputation.wei = 85;
        G.facIdentity.wei.type = 'emperor_holder';
        G.facIdentity[target].type = 'han_royal';
        G.claims = {};
        G.cityHistory = {};
        G.feuds = feud ? { 'wei-nanman': { turn: G.turn } } : {};
        const loyal = Object.values(G.generals).flat().filter(g =>
          g.role !== 'ruler' && (getGenMeta(g.name).values || []).includes('汉室死忠'));
        const ruler = G.generals.wei.find(g => g.role === 'ruler');
        G.generals.wei = [ruler, ...loyal];
        delete G.genFactionMod;
        reload();
        const choices = getAvailableClaims('wei', target).map(c => c.id);
        aiDoDiplo('wei');
        const cooling = [state('wei-nanman'), G._diploCD_wei_nanman];
        G.turn++;
        aiDoDiplo('wei');
        return { choices, cooling, forward: state('wei-nanman'), reverse: state('nanman-wei'),
          betrayal: G.diplo['wei-nanman']._betrayal, absentCD: G._diploCD_wei_shu,
          cd: G._diploCD_wei_nanman, strength: G._warClaimStrength['wei-nanman'],
          gentry: G._claimGentryHook['wei-nanman'], rep: G.reputation.wei,
          loyalty: G.genFactionMod?.[loyal[0]?.name] ?? null };
      };
      const wars = [ruleWar(false), ruleWar(true)];

      reset();
      pair('wei', 'wu', 'neutral', 50);
      pair('wei', 'shu', 'neutral', 60);
      delete G.diplo['shu-wei'];
      G.factions.shu.res.gold = 3100;
      G.strategyCD.shu.driveWolf = 0;
      reload();
      const drive = () => stratDriveWolf('wei', 'wu');
      const schemeState = () => [state('wei-wu'), state('wu-wei'), state('wei-shu'), state('shu-wei'),
        G.factions.shu.res.gold, G.strategyCD.shu.driveWolf];
      drive();
      const wolf = schemeState();
      reload();
      drive();
      const wolfReplay = schemeState();

      reset();
      const victim = G.generals.wu.find(g => g.role !== 'ruler').name;
      G.genLoyalty[victim] = 70;
      delete G.loyaltyAccum;
      G.factions.shu.res.gold = G.factions.wei.res.gold = 2500;
      for (const fid of ['shu', 'wei']) G.strategyCD[fid].spy = 0;
      reload();
      const spyState = () => [G.genLoyalty[victim], G.loyaltyAccum?.[victim] ?? null,
        ...['shu', 'wei'].flatMap(fid => [G.factions[fid].res.gold, G.strategyCD[fid].spy])];
      const spy = () => stratSpy('wu', victim);
      const aiSpy = () => execute('wei', { type: 'scheme_spy', target: 'wu', general: victim });
      spy();
      const spyPlayer = spyState();
      const spyAI = aiSpy();
      const spyBoth = spyState();
      reload();
      spy();
      const spySkipped = aiSpy();
      const spyReplay = spyState();

      const vassalConflicts = (status, lordStatus) => {
        reset();
        pair('wu', 'shu', 'neutral', 50);
        pair('wu', 'wei', status, 55, status === 'vassal' ? { suzerain: 'wu' } : {});
        pair('shu', 'wei', lordStatus, 55);
        delete G.diplo['wei-wu'];
        delete G.diplo['shu-nanman'];
        delete G.diplo['shu-wu'];
        reload();
        acceptVassalOffer('wu', 'shu');
        const dependent = [state('wu-wei'), state('wei-wu'), state('wu-shu'), state('shu-wu'),
          G._diploCD_wu_shu, G._diploCD_shu_wu];
        reload();
        const released = playerReleaseVassal('shu', 'wu');
        const releasedAgain = playerReleaseVassal('shu', 'wu');
        return { dependent, released, releasedAgain, independent: state('wu-shu'), reverse: state('shu-wu') };
      };
      const vassals = [['ally', 'neutral'], ['vassal', 'neutral'], ['neutral', 'enemy']]
        .map(([status, lordStatus]) => vassalConflicts(status, lordStatus));

      reset();
      const emperorCity = G.emperor.cityId;
      const otherWeiCity = Object.values(G.cities).find(c => c.fac === 'wei' && c.id !== emperorCity).id;
      G.facIdentity.wei.type = 'warlord';
      G.facIdentity.shu.type = 'emperor';
      const succession = () => [G.emperor.holder, G.cities[emperorCity].fac,
        getFactionIdentity('wei').type, getFactionIdentity('shu').type];
      _triggerGentryBetray(otherWeiCity, 'shu');
      const ordinaryCity = succession();
      _triggerGentryBetray(emperorCity, 'shu');
      const emperorCityTaken = succession();
      reload();
      const emperorCityReloaded = succession();

      reset();
      pair('shu', 'wei', 'neutral', 45);
      const selfGuard = JSON.stringify(G.diplo);
      addDiplo('shu', 'shu', -20);
      addDiplo(null, 'wei', -20);
      const rejectedPair = selfGuard === JSON.stringify(G.diplo);
      addDiplo('shu', 'wei', -20);
      const validPair = [state('shu-wei'), state('wei-shu')];

      return { allied, allyReplay, alliancesFirst, alliancesReloaded, wars, wolf, wolfReplay, spyPlayer,
        spyAI, spyBoth, spySkipped, spyReplay, vassals, ordinaryCity, emperorCityTaken,
        emperorCityReloaded, rejectedPair, validPair };
    });

    const rel = (status, value, lord = null, turn = null) => [status, value, lord, turn];
    assert.deepEqual([result.allied, result.allyReplay], [1, 0]);
    assert.deepEqual(result.alliancesFirst, [rel('ally', 75), null, rel('ally', 75), null, 700, 700]);
    assert.deepEqual(result.alliancesReloaded, result.alliancesFirst);
    for (const [index, war] of result.wars.entries()) {
      assert.deepEqual(war.choices, index ? ['imperial_decree', 'blood_feud'] : ['imperial_decree']);
      assert.deepEqual(war.cooling, [rel('neutral', 30), 0]);
      assert.deepEqual(war.forward, rel('enemy', 15, null, 31));
      assert.deepEqual([war.reverse, war.betrayal, war.absentCD, war.cd], [null, true, 4, 15]);
      assert.deepEqual([war.strength, war.gentry, war.rep], index ? ['medium', 0, 75] : ['none', -25, 63]);
    }
    assert.ok(result.wars[0].loyalty < 0, JSON.stringify(result.wars));
    assert.deepEqual(result.wolf, [rel('enemy', 35, null, 30), rel('enemy', 35, null, 30),
      rel('neutral', 60), null, 1600, 12]);
    assert.deepEqual(result.wolfReplay, result.wolf);
    assert.deepEqual(result.spyPlayer, [55, null, 1300, 8, 2500, 0]);
    assert.deepEqual([result.spyAI, result.spySkipped], [1, 0]);
    assert.deepEqual(result.spyBoth, [40, null, 1300, 8, 1300, 8]);
    assert.deepEqual(result.spyReplay, result.spyBoth);
    for (const [index, vassal] of result.vassals.entries()) {
      const third = index === 2 ? rel('enemy', 45, null, 30) : rel('neutral', 55);
      assert.deepEqual(vassal.dependent, [third, null, rel('vassal', 60, 'shu'), null, 10, 10]);
      assert.deepEqual([vassal.released, vassal.releasedAgain, vassal.independent, vassal.reverse],
        [true, false, rel('neutral', 65), null]);
    }
    assert.deepEqual(result.ordinaryCity, ['wei', 'wei', 'warlord', 'emperor']);
    assert.deepEqual(result.emperorCityTaken, ['shu', 'shu', 'warlord', 'emperor']);
    assert.deepEqual(result.emperorCityReloaded, result.emperorCityTaken);
    assert.equal(result.rejectedPair, true);
    assert.deepEqual(result.validPair, [rel('neutral', 25), rel('neutral', 25)]);
    assert.deepEqual(errors, []);
    console.log('PASS diplomacy settlements, claim downgrade, schemes, vassal conflicts and capture across save reloads');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
