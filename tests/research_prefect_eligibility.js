'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkScenario(page, scenario, faction, cityId, host) {
  const outcome = await page.evaluate(async ({ scenario, faction, cityId, host }) => {
    startAs(faction, scenario);
    if (document.getElementById('tutOverlay')) closeTutorial();
    const city = G.cities[cityId];
    const fac = G.factions[faction];
    const gen = G.generals[faction].find(item => item.name === host);
    const modal = document.getElementById('genericModalBody');
    const pick = `[onclick="confirmSetPrefect('${cityId}','${host}')"]`;
    const approve = `[onclick="setPrefect('${cityId}','${host}')"]`;
    const balance = [fac.res.gold, fac.res.wood];

    openTechResearchPicker('econ1');
    modal.querySelector(`[onclick="confirmTechResearch('econ1','${host}')"]`).click();
    const followingOrder = {
      host: fac._tech.current?.genName,
      paid: [balance[0] - fac.res.gold, balance[1] - fac.res.wood],
    };

    openPrefectModal(cityId);
    const candidate = modal.querySelector(pick);
    followingOrder.offered = !!candidate;
    if (candidate) {
      candidate.click();
      modal.querySelector(approve).click();
    } else {
      setPrefect(cityId, host);
    }
    followingOrder.afterPlayer = city.prefect;
    followingOrder.aiAccepted = _execSetPrefect(faction, { city: cityId, general: host });
    if (city.prefect) setPrefect(cityId, null);
    closeModal();

    const gens = G.generals[faction];
    G.generals[faction] = [gen];
    try {
      aiDoAppointments(faction);
      followingOrder.afterAuto = Object.values(G.cities).find(c => c.prefect === host)?.id || null;
    } finally {
      G.generals[faction] = gens;
    }
    if (followingOrder.afterAuto) G.cities[followingOrder.afterAuto].prefect = null;
    const ctx = { city, fid: faction, localGentryGens: [gen] };
    followingOrder.eventBlocked = ['gentry_offer', 'gentry_unrest'].map(id =>
      EVENT_DEFS.find(def => def.id === id).choices(ctx)[1].disabled);

    // 快进会让规则 AI 代管玩家势力。保留本轮玩家任命位供下面验证。
    const appoint = aiDoAppointments;
    aiDoAppointments = fid => { if (fid !== faction) appoint(fid); };
    try {
      await fastForwardTurns(fac._tech.current.turnsLeft);
    } finally {
      aiDoAppointments = appoint;
    }
    followingOrder.turn = G.turn;
    followingOrder.completed = fac._tech.researched.has('econ1');
    openPrefectModal(cityId);
    followingOrder.availableAfter = !!modal.querySelector(pick);
    modal.querySelector(pick)?.click();
    modal.querySelector(approve)?.click();
    followingOrder.appointedAfter = city.prefect;
    followingOrder.researchWhilePrefect = startTechResearch(faction, 'civ1', host);
    if (scenario === '190') {
      // 写入修复前允许的状态，验证读档后本次研究可继续完成。
      fac._tech.current = { techId: 'civ1', genName: host, turnsLeft: 1, turnsTotal: 6 };
      const saved = await saveToSlot(1);
      const loaded = await loadFromSlot(1);
      await fastForwardTurns(1);
      followingOrder.legacy = {
        saved, loaded, turn: G.turn,
        stillPrefect: G.cities[cityId].prefect === host,
        completed: G.factions[faction]._tech.researched.has('civ1'),
      };
    }
    return followingOrder;
  }, { scenario, faction, cityId, host });

  console.log(scenario, cityId, JSON.stringify(outcome));
  return outcome;
}

async function main() {
  const { browser, page } = await launchGame('research_prefect_eligibility');
  try {
    const early = await checkScenario(page, '190', 'caocao', 'chenliu', '戏志才');
    const late = await checkScenario(page, '214', 'wei', 'xuchang', '贾诩');
    for (const row of [early, late]) {
      assert.deepEqual(row.paid, [600, 400]);
      assert.equal(row.offered, false);
      assert.equal(row.afterPlayer, null);
      assert.equal(row.aiAccepted, false);
      assert.equal(row.afterAuto, null);
      assert.deepEqual(row.eventBlocked, [true, true]);
      assert.equal(row.turn, 6);
      assert.equal(row.completed, true);
      assert.equal(row.availableAfter, true);
      assert.equal(row.appointedAfter, row.host);
      assert.equal(row.researchWhilePrefect, false);
    }
    assert.deepEqual(early.legacy, { saved: true, loaded: true, turn: 7, stillPrefect: true, completed: true });
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
