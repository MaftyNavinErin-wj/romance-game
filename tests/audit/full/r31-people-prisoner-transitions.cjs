'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r31-people-prisoner-transitions', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const names = await page.evaluate(() => {
      const nativeRoster = G.generals.wei.filter(g => g.role !== 'ruler' &&
        !G.units.some(u => u.squads.some(sq => sq.genName === g.name)));
      const transfer = nativeRoster.find(g => !_scenarioMaterialized.foundingCores.wei.has(g.name));
      const [companion, control, condemned, spared] = nativeRoster.filter(g => g !== transfer);
      G.turn = 18;
      const army = (fid, spawnCityId, officers) => {
        const unit = createUnit({
          fac: fid, spawnCityId,
          squads: officers.map(([genName, troops]) =>
            ({ genName, troops, maxTroops: troops, type: 'heavy', morale: 80 })),
        });
        G.units.push(unit);
        return unit;
      };
      const current = (name, fid) => G.generals[fid].find(g => g.name === name);
      const presence = name => Object.keys(G.generals).filter(fid => !!current(name, fid));
      const roll = (value, operation) => {
        const random = Math.random;
        try {
          Math.random = () => value;
          return operation();
        } finally {
          Math.random = random;
        }
      };
      const capture = unit => {
        let draw = 0;
        const random = Math.random;
        try {
          Math.random = () => [0, 0.99][draw++];
          return collectPrisoners([unit], 'field', 1, true, []);
        } finally {
          Math.random = random;
        }
      };
      window.peopleAudit = { army, current, presence, roll, capture };
      const detachment = army('wei', 'luoyang', [[transfer.name, 213], [companion.name, 377]]);
      G.genMerit[transfer.name] = 101;
      G.genLoyalty[transfer.name] = G.loyaltyAccum[transfer.name] = 80;
      const prisoners = capture(detachment);
      const seniorityBeforeCapture = seniority(transfer.name, 'wei');
      const queue = roll(0, () => resolvePrisoners(prisoners, 'wu', false));
      return { transfer: transfer.name, companion: companion.name, control: control.name,
        condemned: condemned.name, spared: spared.name, queue, seniorityBeforeCapture, detachment: detachment.id };
    });

    const prepared = await page.evaluate(({ transfer, detachment }) => {
      const { army, current, presence } = window.peopleAudit;
      const formerArmy = G.units.find(u => u.id === detachment);
      if (!current(transfer, 'wu')) return { holders: presence(transfer) };
      G.turn++;
      const appointed = setPrefect('jianye', transfer);
      G.turn++;
      const advised = setStrategist('wu', transfer);
      G.genPost[transfer] = ALL_POSTS[0].name;
      G.genFactionMod[transfer] = 5;
      G.genFactionModLog[transfer] = [];
      const transferArmy = army('wu', 'jianye', [[transfer, 241]]);
      G.selUnitId = transferArmy.id;
      setIntimacy(getFactionRuler('shu'), transfer, 10);
      const queued = resolvePrisoners([transfer], 'shu', true);
      const shown = showNextPrisonerModal();
      return { holders: presence(transfer), squads: formerArmy.squads.map(s => [s.genName, s.troops]),
        joined: G.genJoinSource[transfer], merit: G.genMerit[transfer], appointed, advised, queued, shown,
        transferArmy: transferArmy.id };
    }, names);
    assert.deepEqual(names.queue, [{ name: names.transfer, action: 'surrender' }]);
    assert.deepEqual(prepared, {
      holders: ['wu'], squads: [[names.companion, 377]], joined: 'capture', merit: 50,
      appointed: true, advised: true, queued: [{ name: names.transfer, action: 'pending' }],
      shown: true, transferArmy: prepared.transferArmy,
    });
    await page.locator('#prisonerModal button[onclick*="release"]').click();

    const released = await page.evaluate(({ transfer, detachment, transferArmy }) => {
      const { presence, current } = window.peopleAudit;
      return {
        holders: presence(transfer), index: GEN_MAP[transfer] === current(transfer, 'wei'),
        onField: G.units.some(u => u.id === transferArmy), selected: G.selUnitId,
        companionTroops: G.units.find(u => u.id === detachment).squads[0].troops,
        offices: [G.cities.jianye.prefect, G.factions.wu.strategist, G.genPost[transfer] ?? null],
        caches: [G.genFactionMod[transfer] ?? null, G.genFactionModLog[transfer] ?? null],
        wild: G.wildPool.includes(transfer), pending: G._pendingPrisoners.length,
        relationship: getIntimacy(getFactionRuler('shu'), transfer),
        source: G.genJoinSource[transfer], seniority: seniority(transfer, 'wei'),
      };
    }, { ...names, transferArmy: prepared.transferArmy });
    const { seniority: releasedSeniority, source: releaseSource, ...releaseState } = released;
    assert.deepEqual(releaseState, { holders: ['wei'], index: true, onField: false, selected: null,
      companionTroops: 377, offices: [null, null, null], caches: [null, null], wild: false,
      pending: 0, relationship: 35 });

    const returnBySurrender = await page.evaluate(transfer => {
      const { presence, roll } = window.peopleAudit;
      const changed = roll(0, () => resolvePrisoners([transfer], 'wu', false));
      const returned = roll(0, () => resolvePrisoners([transfer], 'wei', false));
      return { changed, returned, holders: presence(transfer), source: G.genJoinSource[transfer],
        seniority: seniority(transfer, 'wei'), merit: G.genMerit[transfer] };
    }, names.transfer);
    assert.deepEqual(returnBySurrender, {
      changed: [{ name: names.transfer, action: 'surrender' }],
      returned: [{ name: names.transfer, action: 'surrender' }],
      holders: ['wei'], source: 'member', seniority: 'member', merit: 12,
    });
    if (releasedSeniority !== names.seniorityBeforeCapture) {
      console.log('OBSERVED return by release preserves defector seniority', JSON.stringify({
        name: names.transfer, before: names.seniorityBeforeCapture, release: releasedSeniority, releaseSource,
        surrender: returnBySurrender.seniority,
      }));
    }

    const deaths = await page.evaluate(({ control, condemned, spared }) => {
      const { army, presence, roll } = window.peopleAudit;
      const capturer = getFactionRuler('wu');
      const witness = getFactionRuler('wei');
      const oldUnit = army('wei', 'luoyang', [[control, 232]]);
      setIntimacy(capturer, control, 0);
      const neutral = roll(0.99, () => resolvePrisoners([control], 'wu', false));
      const ordinaryRelease = [neutral[0].action, presence(control), oldUnit.squads[0].troops,
        getIntimacy(capturer, control)];
      G.turn++;
      setPrefect('luoyang', condemned);
      G.turn++;
      setStrategist('wei', condemned);
      G.genPost[condemned] = ALL_POSTS[0].name;
      G.genMerit[condemned] = 93;
      G.genFactionMod[condemned] = 6;
      setRetainers(condemned, 180, 'heavy');
      const lostUnit = army('wei', 'luoyang', [[condemned, 255]]);
      G.selUnitId = lostUnit.id;
      setIntimacy(witness, condemned, 80);
      setIntimacy(witness, capturer, 10);
      setIntimacy(capturer, condemned, -80);
      setIntimacy(capturer, spared, -80);
      const executed = roll(0.29, () => resolvePrisoners([condemned], 'wu', false));
      const sparedBeforeRelease = getIntimacy(capturer, spared);
      const sparedOutcome = roll(0.3, () => resolvePrisoners([spared], 'wu', false));
      return { ordinaryRelease, executed, sparedOutcome, spared: presence(spared),
        sparedBeforeRelease, sparedIntimacy: getIntimacy(capturer, spared),
        condemned: presence(condemned), dead: G.deadGenerals.has(condemned),
        lostUnit: G.units.some(u => u.id === lostUnit.id), selected: G.selUnitId,
        retainers: getRetainers(condemned),
        offices: [G.cities.luoyang.prefect, G.factions.wei.strategist, G.genPost[condemned] ?? null],
        remainingCommand: G.units.find(u => u.id === oldUnit.id)?.squads[0].troops,
        witness: getIntimacy(witness, capturer), chronicle: G.genChronicle[condemned].at(-1).text,
        merit: G.genMerit[condemned], cached: Object.hasOwn(G.genFactionMod, condemned),
        naturalDeath: Object.hasOwn(G.genNaturalDeathTurn, condemned) };
    }, names);
    assert.deepEqual(deaths.ordinaryRelease, ['release', ['wei'], 232, 25]);
    assert.deepEqual(deaths.executed, [{ name: names.condemned, action: 'execute' }]);
    assert.deepEqual(deaths.sparedOutcome, [{ name: names.spared, action: 'release' }]);
    assert.deepEqual(deaths.spared, ['wei']);
    assert.equal(deaths.sparedIntimacy, deaths.sparedBeforeRelease + 25);
    assert.deepEqual(deaths.condemned, []);
    assert.equal(deaths.dead, true);
    assert.equal(deaths.lostUnit, false);
    assert.equal(deaths.selected, null);
    assert.equal(deaths.retainers, 0);
    assert.deepEqual(deaths.offices, [null, null, null]);
    assert.equal(deaths.remainingCommand, 232);
    assert.equal(deaths.witness, -40);
    assert.match(deaths.chronicle, /殒命于/);
    assert.equal(deaths.merit, 93);
    assert.equal(deaths.cached, false);
    assert.equal(deaths.naturalDeath, false);
    consoleCollector.assertClean();
    console.log('PASS ordinary prisoner transfer, release, and execution boundaries');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
