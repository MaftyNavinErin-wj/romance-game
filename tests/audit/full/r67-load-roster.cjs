'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

async function start(page, scenario, faction) {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]:visible`).click();
  await page.locator(`[onclick="startAs('${faction}','${scenario}')"]:visible`).click();
  const skip = page.locator('.tut-skip');
  if (await skip.isVisible()) await skip.click();
}

async function inspectOpening(page) {
  return page.evaluate(() => {
    const scenario = SCENARIOS[G.scenarioId];
    const active = Object.values(G.generals).flat();
    const pending = G.genPendingPool;
    const wild = getAllWildGenDefs();
    const activeNames = new Set(active.map(g => g.name));
    const deployed = new Set(G.units.flatMap(unit => unit.squads.map(squad => squad.genName)).filter(Boolean));
    const opening = { active: 0, pending: 0, wild: 0, deployedRetainer: 0, idleRetainer: 0 };
    const problems = [];
    const check = (condition, description) => { if (!condition) problems.push(description); };
    const all = [...active, ...pending, ...wild];
    check(new Set(all.map(g => g.name)).size === all.length, 'roles have disjoint, unique names');
    check(all.length === Object.keys(scenario.generals).length, 'every scenario general has a roster entry');
    for (const [name, definition] of Object.entries(scenario.generals)) {
      if (definition.status === 'active') {
        opening.active++;
        const live = G.generals[definition.fac].find(g => g.name === name);
        const faction = scenario.factions[definition.fac];
        const base = FACTION_BASE[definition.fac];
        const title = faction.declared ? (base.chronicleName || base.name) : faction.ruler;
        check(live && GEN_MAP[name] === live, `${name}: active object identity`);
        check(G.genOrigFac[name] === definition.fac && G.genJoinTurn[name] === 0, `${name}: joining record`);
        check(G.genMerit[name] === (definition.merit ?? 20), `${name}: opening merit`);
        check(G.genPost[name] === definition.gamePost, `${name}: opening post`);
        check(G.genChronicle[name]?.length === 1 && G.genChronicle[name][0].text.startsWith('仕于' + title), `${name}: single opening biography`);
        check(G.genLoyalty[name] === G.loyaltyAccum[name], `${name}: opening loyalty ledger`);
        check(G.genNaturalDeathTurn[name] >= 2, `${name}: death turn after opening`);
        if (definition.retainer?.count > 0) {
          const billets = Object.values(G.cities).flatMap(city =>
            (city.billetPool || []).filter(billet => billet.genName === name).map(billet => [city, billet]));
          if (deployed.has(name)) {
            opening.deployedRetainer++;
            check(billets.length === 0 && G.genRetainers[name]?.count === definition.retainer.count, `${name}: deployed retainer stays on ledger`);
          } else {
            opening.idleRetainer++;
            check(billets.length === 1 && billets[0][0].isCapital && billets[0][0].fac === definition.fac
              && billets[0][1].troops === definition.retainer.count && billets[0][1].type === definition.retainer.type
              && getRetainers(name) === 0, `${name}: idle retainer moves to capital once`);
          }
        }
      } else if (definition.pendingFac) {
        opening.pending++;
        const future = pending.find(g => g.name === name);
        const expectedTurn = (definition.availableYear - scenario.startYear) * 36 + 1;
        check(future?.minTurn === expectedTurn && GEN_MAP[name] === future, `${name}: pending lookup and arrival turn`);
        check(!activeNames.has(name) && !G.wildPool.includes(name) && !getWildGenDef(name)
          && !G.genChronicle[name] && !G.genPost[name], `${name}: ineligible before debut`);
      } else {
        opening.wild++;
        check(getWildGenDef(name)?.name === name, `${name}: wild definition`);
        check(G.genMerit[name] === (definition.wildData?.merit ?? 10), `${name}: wild opening merit`);
        check(G.genChronicle[name]?.length === 1 && G.genChronicle[name][0].text.startsWith('仕于在野'), `${name}: wild opening biography`);
        if (definition.status === 'pending') check(!G.wildPool.includes(name), `${name}: future wild recruit unavailable`);
      }
    }
    return { opening, problems };
  });
}

async function main() {
  const { browser, page, consoleCollector } = await launchGame('r67-load-roster');
  page.on('dialog', dialog => dialog.accept());
  try {
    await start(page, '190', 'caocao');
    const opening190 = await inspectOpening(page);
    assert.deepEqual(opening190.problems, [], '190 opening roster');
    assert.ok(opening190.opening.active && opening190.opening.pending && opening190.opening.wild);
    assert.equal(await page.evaluate(() => getWildGenMeta('档案中不存在的武将')), null);
    assert.equal(await page.evaluate(() => Boolean(getWildGenMeta('陈宫'))), true);

    // Preserve a modern slot and derive a legacy slot from it with no backing
    // objects or death schedule. A late turn forces expired windows to move forward.
    const fixture = await page.evaluate(async () => {
      G.generals.caocao.find(g => g.name === '曹操').com--;
      setFactionIdentity('caocao', 'stage', 'regime');
      // Recruit through the game action. The wild definition remains available
      // for lookup, while the active copy must win the name lookup after load.
      const recruit = G.wildPool[0];
      const random = Math.random;
      try {
        Math.random = () => 0;
        if (!_doRecruitWild(recruit, 'caocao', true)) throw Error('opening recruit failed');
      } finally {
        Math.random = random;
      }
      const original = G.generals.caocao.find(g => g.name === '曹操');
      const snapshot = JSON.parse(_serializeG());
      delete snapshot.scenarioId;
      delete snapshot.facIdentity;
      delete snapshot._wildGenDefs;
      delete snapshot.genNaturalDeathTurn;
      snapshot.turn = 2500;
      if (!await _store.set(SAVE_KEY_PREFIX + 2, JSON.stringify(snapshot))) throw Error('legacy fixture failed to save');
      return { recruit, com: original.com, deathTurn: G.genNaturalDeathTurn['曹操'] };
    });
    await saveSlot(page, 1);
    await page.locator('button[title="返回主菜单"]').click();
    await start(page, '214', 'shu');
    const opening214 = await inspectOpening(page);
    assert.deepEqual(opening214.problems, [], '214 opening roster');
    assert.ok(opening214.opening.deployedRetainer && opening214.opening.idleRetainer);
    assert.deepEqual(await page.evaluate(async () => {
      if (!await loadFromSlot(1)) throw Error('cross-scenario slot failed to load');
      return [G.scenarioId, getFactionDef('caocao')?.ruler, getFactionDef('shu')];
    }), ['190', '曹操', null]);
    const cold = await reopenSlot(page, 1);
    const restored = await cold.evaluate(recruit => {
      const ruler = G.generals.caocao.find(g => g.name === '曹操');
      const recruited = Object.values(G.generals).flat().filter(g => g.name === recruit);
      return {
        year: G.scenarioId,
        stage: getFactionIdentity('caocao').stage,
        rosterReference: GEN_MAP['曹操'] === ruler,
        com: ruler.com,
        deathTurn: G.genNaturalDeathTurn['曹操'],
        pendingReference: GEN_MAP['荀彧'] === G.genPendingPool.find(g => g.name === '荀彧'),
        promoted: [G.genOrigFac['田丰'], G.genChronicle['田丰'].length, getWildGenDef('田丰')],
        recruitState: [recruited.length, GEN_MAP[recruit] === recruited[0],
          Boolean(getWildGenDef(recruit) && getWildGenDef(recruit) !== recruited[0]), G.wildPool.includes(recruit)],
      };
    }, fixture.recruit);
    assert.deepEqual(restored, {
      year: '190', stage: 'regime', rosterReference: true, com: fixture.com, deathTurn: fixture.deathTurn,
      pendingReference: true, promoted: ['hanfu', 1, null], recruitState: [1, true, true, false],
    });

    const legacy = await cold.evaluate(async () => {
      if (!await loadFromSlot(2)) throw Error('legacy slot failed to load');
      const active = Object.values(G.generals).flat();
      const deathTimes = Object.values(G.genNaturalDeathTurn);
      return {
        year: G.scenarioId,
        caocao: getFactionDef('caocao')?.ruler,
        wei: getFactionDef('wei'),
        activeReferences: active.every(g => GEN_MAP[g.name] === g),
        pending: G.genPendingPool.some(g => g.name === '荀彧'),
        pendingDeath: G.genNaturalDeathTurn['荀彧'] ?? null,
        royalDeath: G.genNaturalDeathTurn['曹操'] - G.turn,
        rescheduled: deathTimes.filter(t => t > G.turn && t <= G.turn + 36).length,
        wild: getWildGenDef('王朗')?.name,
      };
    });
    assert.equal(legacy.year, '190');
    assert.equal(legacy.caocao, '曹操');
    assert.equal(legacy.wei, null);
    assert.ok(legacy.activeReferences && legacy.pending && legacy.rescheduled > 0);
    assert.equal(legacy.pendingDeath, null);
    assert.ok(legacy.royalDeath >= 1 && legacy.royalDeath <= 36);
    assert.equal(legacy.wild, '王朗');
    consoleCollector.assertClean();
    console.log('PASS r67-load-roster', { opening190: opening190.opening, opening214: opening214.opening, legacy });
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
