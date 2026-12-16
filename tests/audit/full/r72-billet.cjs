'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r72-billet', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    async function exercise(auxAboveRoom) {
      await start214ShuDirect(page);
      return page.evaluate(async ({ auxAboveRoom }) => {
        const fid = 'shu', cityId = 'chengdu', commander = '赵云', auxiliaryCommander = '张飞';
        const troops = 600, type = 'light';
        const cityDef = CITY_MAP[cityId];
        const squadMax = getSquadMax(fid);
        const auxiliaries = auxAboveRoom ? squadMax : squadMax - troops;
        const remote = Object.keys(HEX_TERRAIN).map(hparse).find(({ col, row }) =>
          hexDist(col, row, cityDef.q, cityDef.r) === 6 && !HEX_CITY[hkey(col, row)] &&
          getTerrainAt(col, row) === 'plain');
        const city = () => G.cities[cityId];
        const read = () => ({
          turn: G.turn,
          resources: structuredClone(G.factions[fid].res),
          morale: city().morale,
          quality: city().popQuality,
          recruited: !!city().recruitedThisTurn,
          held: getRetainers(commander),
          type: getRetainerType(commander),
          pool: structuredClone(city().billetPool),
          squads: G.units.filter(u => u.fac === fid).flatMap(u => u.squads
            .filter(squad => squad.genName === commander)
            .map(({ troops, type, maxTroops }) => ({ troops, type, maxTroops, mobilizing: u.mobilizingTurns }))),
        });
        const click = (scope, handler) => {
          const button = document.querySelector(scope + ' [onclick="' + handler + '"]');
          if (!button) throw Error('Missing player control: ' + handler);
          button.click();
        };
        const openCity = () => {
          G.selCity = cityId;
          G.selUnitId = null;
          switchTab('city');
          renderAllLight();
        };
        const spawn = (genName, count) => createUnit({ fac: fid, spawnCityId: cityId, squads: [
          { genName, troops: count, maxTroops: count, morale: 80, type },
        ] });
        const turn = G.turn;
        const source = spawn(commander, troops);
        Object.assign(source, { hq: remote.col, hr: remote.row, status: 'halt', level: 8 });
        const local = spawn(auxiliaryCommander, auxiliaries);
        local.level = 8;
        // A depleted auxiliary squad may still record its original full capacity.
        local.squads[0].maxTroops = squadMax;
        for (const c of Object.values(G.cities)) c.billetPool = [];
        G.units = [source, local];
        setRetainers(commander, troops, type);
        setRetainers(auxiliaryCommander, 0);
        for (const unit of [source, local]) {
          onUnitLeftClick(unit.id, null);
          click('#rightContent', "billetUnit('" + unit.id + "')");
          click('#genericModal', "_confirmBillet('" + unit.id + "','" + cityId + "')");
        }
        openCity();
        const transit = read();
        const transitHasRedeploy = !!document.querySelector(
          "#rightContent [onclick=\"openRedeployModal('chengdu',0)\"]");
        const readyAuxHasRedeploy = !!document.querySelector(
          "#rightContent [onclick=\"openRedeployModal('chengdu',1)\"]");
        if (!await saveToSlot(3)) throw Error('Cannot save the in-transit billet');
        city().billetPool = [];
        if (!await loadFromSlot(3)) throw Error('Cannot reload the in-transit billet');
        const afterLoad = read();
        const recruit = () => {
          openCity();
          click('#rightContent', "openRecruitModal('" + cityId + "')");
          click('#recruitModal', "rmPickGen('main','" + commander + "')");
          const input = document.querySelector('#recruitModal .rm-num-input');
          input.value = String(troops);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          document.querySelector('#recruitModal .rm-btn.confirm').click();
          const snapshot = read();
          closeRecruitModal();
          return snapshot;
        };
        const rejectedRecruit = recruit();

        // Run one full turn so salary, cooldowns, and the city's arrival UI advance together.
        await nextTurn();
        G.factions[fid].res.gold = 0;
        openCity();
        const beforeRecruit = read();
        if (!await saveToSlot(3)) throw Error('Cannot save the arrived billet');
        const afterRecruit = recruit();
        if (!await loadFromSlot(3)) throw Error('Cannot reload the arrived billet');
        openCity();
        const beforeRedeploy = read();
        click('#rightContent', "openRedeployModal('" + cityId + "',0)");
        const aux = document.querySelector('#genericModal [onclick="_rdpPickAux(0,1)"]');
        if (!aux) throw Error('Missing same-type auxiliary option');
        aux.click();
        const confirm = document.querySelector('#genericModal .rm-btn.confirm');
        if (confirm.disabled !== auxAboveRoom) throw Error('Wrong limit preview');
        confirm.click();
        if (auxAboveRoom) _confirmRedeploy(); // Also check the commit guard independently.
        const afterRedeploy = read();
        closeModal();
        let retainerOnly = null;
        if (auxAboveRoom) {
          openCity();
          const ownEntry = document.querySelector("#rightContent [onclick=\"openRedeployModal('chengdu',0)\"]");
          // A rejected combination leaves the original owner free to re-form the retainers alone.
          if (ownEntry && afterRedeploy.squads.length === 0) {
            ownEntry.click();
            document.querySelector('#genericModal .rm-btn.confirm').click();
            retainerOnly = read();
          }
          closeModal();
        }
        return {
          squadMax, auxiliaries, turn, troops, type, transit, transitHasRedeploy, readyAuxHasRedeploy,
          afterLoad, rejectedRecruit, beforeRecruit, afterRecruit, beforeRedeploy, afterRedeploy, retainerOnly,
        };
      }, { auxAboveRoom });
    }

    const exact = await exercise(false);
    const over = await exercise(true);
    for (const result of [exact, over]) {
      const { turn, troops, auxiliaries, type, transit } = result;
      assert.deepEqual(transit.pool.map(entry => [entry.genName ?? null, entry.troops, entry.type, entry.readyTurn]), [
        ['赵云', troops, type, turn + 1], [null, auxiliaries, type, turn],
      ]);
      assert.deepEqual([transit.held, transit.type, transit.squads], [0, null, []]);
      assert.equal(result.transitHasRedeploy, false);
      assert.equal(result.readyAuxHasRedeploy, true);
      assert.deepEqual(result.afterLoad, transit);
      assert.deepEqual(result.rejectedRecruit, transit);
      assert.equal(result.beforeRecruit.turn, turn + 1);
      assert.deepEqual(result.beforeRedeploy, result.beforeRecruit);
      assert.deepEqual(result.afterRecruit, {
        ...result.beforeRecruit, recruited: true, held: troops, type,
        pool: result.beforeRecruit.pool.filter(entry => !entry.genName),
        squads: [{ troops, type, maxTroops: troops, mobilizing: 1 }],
      });
    }
    assert.deepEqual(exact.afterRedeploy, {
      ...exact.beforeRedeploy, held: exact.troops, type: exact.type, pool: [],
      squads: [{ troops: exact.squadMax, type: exact.type, maxTroops: exact.squadMax, mobilizing: 2 }],
    });
    assert.deepEqual(over.afterRedeploy, over.beforeRedeploy,
      `Merging ${over.troops} retainers and ${over.auxiliaries} auxiliaries must respect the ${over.squadMax}-soldier squad cap`);
    assert.deepEqual(over.retainerOnly, {
      ...over.beforeRedeploy, held: over.troops, type: over.type,
      pool: over.beforeRedeploy.pool.filter(entry => !entry.genName),
      squads: [{ troops: over.troops, type: over.type, maxTroops: over.troops, mobilizing: 2 }],
    });
    consoleCollector.assertClean();
    console.log('PASS billet transit and arrival survive reload, and redeployment respects the squad cap');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
