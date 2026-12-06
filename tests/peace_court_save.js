'use strict';

const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('./visual_common');

async function peaceState(page) {
  return page.evaluate(() => ({
    turn: G.turn,
    wuGold: G.factions.wu.res.gold,
    rel: G.diplo['wei-wu'].rel,
    status: G.diplo['wei-wu'].status,
    proposals: window._pendingCourtCouncil?.map(p => p.proposal.name),
  }));
}

async function saveBeforePeaceOpens(page, natural, withEnvoy) {
  return page.evaluate(async ({ natural, withEnvoy }) => {
    let offer;
    const normalAI = runAI;
    const normalProposals = _generateCourtProposals;
    const normalEvents = rollEventsV2;
    if (natural) {
      startAs('wei', '214');
      if (document.getElementById('tutOverlay')) closeTutorial();
      await fastForwardTurns(8);
      document.getElementById('titleScreen')?.remove();
    } else {
      // Reproduce the same quarterly popup order while controlling why Wu attempts peace.
      G.turn = 9;
      if (withEnvoy) G._pendingEnvoyIntel = [{ targetFid: 'shu', turn: 9 }];
      G.diplo['wei-wu'].status = 'enemy';
      G.diplo['wu-wei'].status = 'enemy';
      // Keep the cross-chain save focused on the peace and court popup pair.
      rollEventsV2 = () => {};
      runAI = async () => {
        const units = G.units;
        const wuFog = G.fog.wu;
        const random = Math.random;
        const beforeGold = G.factions.wu.res.gold;
        G.units = units.filter(unit => unit.fac !== 'wu');
        delete G.fog.wu;
        for (const faction of getScenarioFactions()) {
          if (faction !== 'wu') G[`_diploCD_wu_${faction}`] = faction === 'wei' ? 0 : 1;
        }
        Math.random = () => 0;
        try {
          aiDoDiplo('wu');
          offer = { spent: beforeGold - G.factions.wu.res.gold, queued: _pendingPeaceOffer };
        } finally {
          Math.random = random;
          G.units = units;
          G.fog.wu = wuFog;
        }
      };
      _generateCourtProposals = faction => {
        if (faction !== 'wei') return normalProposals(faction);
        const random = Math.random;
        const shuffle = _shuffleFY;
        const draws = [0.99, 0.99, 0.60, 0];
        Math.random = () => draws.shift() ?? random();
        _shuffleFY = entries => entries.slice();
        try {
          return normalProposals(faction);
        } finally {
          Math.random = random;
          _shuffleFY = shuffle;
        }
      };
    }
    try {
      await nextTurn();
      const active = _activePeaceOffer;
      const visible = document.getElementById('genericModal').dataset.peaceOffer || null;
      const saved = await saveToSlot(2);
      return { offer, active, visible, saved };
    } finally {
      runAI = normalAI;
      _generateCourtProposals = normalProposals;
      rollEventsV2 = normalEvents;
    }
  }, { natural, withEnvoy });
}

async function main() {
  const { browser, page: first } = await launchGame('peace_court_save');
  try {
    let page = first;
    // Run --natural with the game files at 128d16a to replay the standalone #16 case.
    const natural = process.argv.includes('--natural');
    if (!natural) {
      await page.locator('#titleScreen .primary').click();
      await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
      await page.locator('[onclick="startAs(\'wei\',\'214\')"]').click();
      await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
    }
    const withEnvoy = !natural && process.argv.includes('--with-envoy');
    const scheduled = await saveBeforePeaceOpens(page, natural, withEnvoy);
    const offer = { from: 'wu', to: 'wei' };
    if (!natural) assert.deepEqual(scheduled.offer, { spent: 1000, queued: offer });
    assert.equal(scheduled.saved, true);
    assert.deepEqual(scheduled.active, offer);
    assert.equal(scheduled.visible, null);
    const peace = '#genericModal';
    await page.locator(peace).getByText('拒绝，继续征战').waitFor();
    const before = await peaceState(page);
    assert.equal(before.turn, 10);
    assert.equal(before.status, 'enemy');
    assert.deepEqual([...before.proposals].sort(), ['军防工程', '安民策', '充员令', '劝农令'].sort());
    await saveSlot(page, 1);

    page = await reopenSlot(page, 1);
    assert.deepEqual(await peaceState(page), before);
    await page.locator(peace).getByText('拒绝，继续征战').click();
    const rejected = await peaceState(page);
    assert.equal(rejected.status, 'enemy');
    assert.equal(rejected.rel, before.rel - 5);
    assert.equal(rejected.wuGold, before.wuGold + 700);

    const court = '#courtModal';
    await page.locator(court).waitFor();
    const cards = () => page.locator(`${court} .court-card`);
    assert.equal(await cards().count(), 4);
    await cards().filter({ hasText: '军防工程' }).click();
    await saveSlot(page, 3);

    page = await reopenSlot(page, 3);
    const approve = page.locator('#_courtBtnOk');
    assert.equal(await approve.textContent(), '批准（1/2）');
    await cards().filter({ hasText: '充员令' }).click();
    await approve.click();
    assert.equal(await page.locator(court).isVisible(), false);
    assert.deepEqual(await page.evaluate(() => G.courtDecrees
      .filter(d => d.fid === 'wei' && d.expiresAt === 13).map(d => d.name)), ['军防工程', '充员令']);
    if (withEnvoy) {
      assert.deepEqual(await page.evaluate(() => G._pendingEnvoyIntel), [{ targetFid: 'shu', turn: 9 }]);
      assert.equal(await page.locator('#_envoyModal').count(), 0);
      // The next turn has no competing decision. A delayed report is now due.
      await page.evaluate(() => { runAI = async () => {}; rollEventsV2 = () => {}; });
    }
    await page.locator('#btnTurn').click();
    await page.waitForFunction(() => G.turn === 11);
    if (withEnvoy) {
      const report = page.locator('#_envoyModal');
      await report.waitFor({ timeout: 4000 });
      assert.match(await report.innerText(), /蜀.*情报/);
      await report.getByRole('button', { name: '知悉' }).click();
      assert.equal(await page.evaluate(() => G.logs.filter(row => row.msg.includes('的使者归来')).length), 1);
      console.log('PASS peace and council resolved on turn 10; Shu envoy delivered once on turn 11');
    }
    console.log(`拒绝求和：吴金 ${before.wuGold} → ${rejected.wuGold}，友好度 ${before.rel.toFixed(2)} → ${rejected.rel.toFixed(2)}；朝议恢复已选 1/2，批准两项后推进至第 11 旬。`);

    page = await reopenSlot(page, 2);
    assert.deepEqual(await peaceState(page), before);
    await page.locator(peace).getByRole('button', { name: '接受停战', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => ({
      status: G.diplo['wei-wu'].status, relation: G.diplo['wei-wu'].rel,
      otherRelation: G.diplo['wu-wei'].rel, cooldown: G._diploCD_wei_wu,
      otherCooldown: G._diploCD_wu_wei, wuGold: G.factions.wu.res.gold,
    })), {
      status: 'neutral', relation: 45, otherRelation: 45, cooldown: 15,
      otherCooldown: 15, wuGold: before.wuGold,
    });
    await page.locator(court).waitFor();
    assert.equal(await cards().count(), 4);
    console.log('求和窗显示前所存档案亦能接受停战，双向中立 45、冷却 15，待开朝议仍为四项。');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
