'use strict';

const assert = require('node:assert/strict');
const { prepare } = require('../../player_event_matrix');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');

async function start(scenario, faction) {
  const game = await launchGame('../../audit/full/round2-events-browser');
  const { page } = game;
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('${scenario}')"]`).click();
  await page.locator(`[onclick="startAs('${faction}','${scenario}')"]`).click();
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
  return game;
}

async function clickChoice(page, index) {
  const button = page.locator(`#eventModal [onclick="resolveEventChoice(${index})"]`);
  const preview = (await button.innerText()).trim().replace(/\s+/g, ' ');
  await button.click();
  return preview;
}

async function referral() {
  const outcomes = [];
  for (const accept of [false, true]) {
    const { browser, page } = await start('214', 'shu');
    try {
      await page.evaluate(prepare, { id: 'gen_referral', choiceIndex: 0 });
      const ctx = await page.evaluate(() => {
        const { wildName, referrerName } = G._pendingEvent.ctx;
        return { wildName, referrerName };
      });
      const state = () => page.evaluate(({ wildName, referrerName }) => ({
        loyalty: G.genLoyalty[referrerName],
        accumulation: G.loyaltyAccum[referrerName],
        wild: G.wildPool.includes(wildName),
        joined: G.generals.shu.some(g => g.name === wildName),
        theirLoyalty: G.genLoyalty[wildName] ?? null,
        relation: getIntimacy(referrerName, wildName),
        promises: G._eventPromises.length,
        turn: G.turn,
      }), ctx);
      const before = await state();
      const preview = await clickChoice(page, accept ? 0 : 1);
      const after = await state();
      assert.match(preview, accept ? /初始忠诚64.*忠\+3.*亲密\+15/ : /忠-8/);
      assert.equal(after.loyalty, accept ? 83 : 72);
      assert.equal(after.accumulation, after.loyalty);
      assert.equal(after.wild, !accept);
      assert.equal(after.joined, accept);
      assert.equal(after.theirLoyalty, accept ? 64 : before.theirLoyalty);
      assert.equal(after.relation, before.relation + (accept ? 15 : 0));
      assert.equal(after.promises, before.promises);
      assert.equal(after.turn, before.turn);
      outcomes.push({ accept, ctx, preview, before, after });
    } finally {
      await browser.close();
    }
  }
  console.log(JSON.stringify({ referral: outcomes }));
}

async function poachThreshold() {
  const outcomes = [];
  for (const speculator of [false, true]) {
    const game = await start(speculator ? '190' : '214', speculator ? 'dongzhuo' : 'wei');
    const { browser, page } = game;
    try {
      if (speculator) {
        await page.evaluate(() => {
          const fid = G.playerFac;
          const def = EVENT_DEFS.find(e => e.id === 'gen_overpowered');
          const unit = G.units.find(u => u.fac === fid && u.squads.some(s => s.genName === '吕布'));
          if (!unit) throw Error('Expected opening unit of Lü Bu');
          unit.squads.sort((a, b) => Number(b.genName === '吕布') - Number(a.genName === '吕布'));
          G.turn = 13;
          G.genJoinTurn['吕布'] = 1;
          Math.random = () => 0;
          const ctx = def.condition(fid);
          if (ctx?.genName !== '吕布') throw Error('Expected Lü Bu from the original condition');
          ctx.fid = fid;
          G._eventQueue.push({ def, ctx, fid, forPlayer: true });
          if (!_popEventQueue()) throw Error('Event did not open');
        });
      } else {
        await page.evaluate(prepare, { id: 'gen_overpowered', choiceIndex: 0 });
      }
      const fixture = await page.evaluate(() => {
        const { genName } = G._pendingEvent.ctx;
        return { genName, speculator: getGenMeta(genName).values.includes('投机') };
      });
      assert.equal(fixture.speculator, speculator);
      const stored = () => page.evaluate(name => G._poachVulnerable?.[name]?.threshold ?? null, fixture.genName);
      const before = await stored();
      assert.equal(before, null);
      const preview = await clickChoice(page, 3);
      const shown = Number(preview.match(/忠诚阈值提至(\d+)/)?.[1]);
      const after = await stored();
      assert.ok(Number.isFinite(shown));
      assert.ok(Number.isFinite(after));
      if (!speculator) assert.equal(after, shown);
      const eligibility = await page.evaluate(name => {
        // Hold loyalty between the displayed and the actual threshold.
        G.genLoyalty[name] = 70;
        G.loyaltyAccum[name] = 70;
        checkLoyaltyThresholds();
        return G.recruitableGens[name] || null;
      }, fixture.genName);
      if (!speculator) assert.equal(eligibility, null);
      outcomes.push({ ...fixture, preview, shown, after, loyaltyForEligibility: 70, eligibility });
    } finally {
      await browser.close();
    }
  }
  console.log(JSON.stringify({ poachThreshold: outcomes }));
  return outcomes.every(o => o.shown === o.after && Boolean(o.eligibility) === (o.loyaltyForEligibility < o.shown));
}

async function promiseReminder() {
  const { browser, page } = await start('214', 'wei');
  try {
    await page.evaluate(prepare, { id: 'gen_restless', choiceIndex: 0 });
    const preview = await clickChoice(page, 1);
    assert.match(preview, /忠诚\+5.*3旬内须任命官职或太守.*忠诚-10/);
    const afterChoice = await page.evaluate(() => {
      // Leave the turn pipeline active while preventing unrelated random events from taking the modal.
      for (const def of EVENT_DEFS) G._eventCooldown[def.id] = 100;
      Math.random = () => 0.95;
      return { promise: G._eventPromises.at(-1), loyalty: G.genLoyalty['乐进'] };
    });
    assert.deepEqual(afterChoice, {
      loyalty: 65,
      promise: { genName: '乐进', fid: 'wei', type: 'B1_office', promisedAt: 7, deadline: 10, penalty: -10 },
    });
    const secondName = await page.evaluate(() => {
      const second = G.generals.wei.find(g => g.role !== 'ruler' && g.name !== '乐进' &&
        !getGenPostDef(g.name) && !Object.values(G.cities).some(c => c.fac === 'wei' && c.prefect === g.name));
      G._eventPromises.push({ ...G._eventPromises.at(-1), genName: second.name });
      return second.name;
    });
    const names = ['乐进', secondName];
    const state = p => p.evaluate(names => ({
      turn: G.turn,
      promises: G._eventPromises.filter(p => names.includes(p.genName)),
      reminder: document.getElementById('eventModal').style.display === 'flex'
        ? document.getElementById('eventModalBody').innerText.trim().replace(/\s+/g, ' ') : null,
      pendingId: G._pendingEvent?.def.id ?? null,
      confirmations: G.logs.filter(entry => entry.msg.includes('承诺到期提醒——知道了')).length,
    }), names);
    const advance = async (p, turn) => {
      await p.locator('#btnTurn').click();
      await p.waitForFunction(n => G.turn === n && !document.getElementById('btnTurn').disabled, turn);
    };
    await advance(page, 8);
    await advance(page, 9);
    const live = await state(page);
    assert.equal(live.pendingId, '_promise_reminder');
    assert.deepEqual(live.promises, [afterChoice.promise, { ...afterChoice.promise, genName: secondName }]);
    assert.ok(live.reminder.includes(names.join('、')));
    assert.match(live.reminder, /任命官职或太守.*期限还剩1旬.*忠诚-10/);
    await page.locator('#btnTurn').press('Enter');
    assert.deepEqual(await state(page), live);
    await saveSlot(page, 1);

    let reopened = await reopenSlot(page, 1);
    assert.deepEqual(await state(reopened), live);
    await reopened.locator('#btnTurn').press('Enter');
    assert.deepEqual(await state(reopened), live);

    // Keep the genuine save contents and remove only the fields absent in old reminder snapshots.
    await reopened.evaluate(async () => {
      const { value } = await _store.get(SAVE_KEY_PREFIX + 1);
      const old = JSON.parse(value);
      delete old._pendingEvent.fid;
      delete old._pendingEvent.ctx.reminderText;
      await _store.set(SAVE_KEY_PREFIX + 2, JSON.stringify(old));
    });
    reopened = await reopenSlot(reopened, 2);
    assert.deepEqual(await state(reopened), live);

    await clickChoice(reopened, 0);
    const acknowledged = await state(reopened);
    assert.deepEqual(acknowledged, { ...live, reminder: null, pendingId: null, confirmations: 1 });
    await saveSlot(reopened, 3);
    reopened = await reopenSlot(reopened, 3);
    assert.deepEqual(await state(reopened), acknowledged);

    await reopened.evaluate(() => {
      Math.random = () => 0.95;
      // The scheduled turn 10 council is independent of promise settlement.
      triggerCourtCouncil = () => {};
    });
    await advance(reopened, 10);
    const due = await state(reopened);
    assert.equal(due.pendingId, null);
    assert.deepEqual(due.promises, acknowledged.promises);
    await reopened.evaluate(names => {
      const original = checkEventPromises;
      window.promiseSettlement = [];
      checkEventPromises = () => {
        const before = names.map(name => G.genLoyalty[name]);
        original();
        window.promiseSettlement = names.map((name, idx) => ({
          before: before[idx], after: G.genLoyalty[name], accumulated: G.loyaltyAccum[name],
        }));
      };
    }, names);
    await advance(reopened, 11);
    const expired = await state(reopened);
    assert.deepEqual(expired.promises, []);
    assert.equal(expired.pendingId, null);
    const settlement = await reopened.evaluate(() => window.promiseSettlement);
    assert.equal(settlement.length, names.length);
    for (const { before, after, accumulated } of settlement) {
      assert.equal(after, Math.max(0, before - 10));
      assert.equal(accumulated, after);
    }
    console.log(JSON.stringify({ reminder: { preview, live, acknowledged, expired, settlement } }));
  } finally {
    await browser.close();
  }
}

async function mixedPromiseReminders() {
  const { browser, page } = await start('214', 'wei');
  try {
    await page.evaluate(prepare, { id: 'gen_restless', choiceIndex: 0 });
    await clickChoice(page, 1);
    const deployNames = await page.evaluate(() => {
      for (const def of EVENT_DEFS) G._eventCooldown[def.id] = 100;
      Math.random = () => 0.95;
      const names = G.generals.wei.filter(g => g.role !== 'ruler' && g.name !== '乐进' &&
        !G.units.some(unit => unit.fac === 'wei' && unit.squads.some(sq => sq.genName === g.name)))
        .slice(0, 2).map(g => g.name);
      const officePromise = G._eventPromises.at(-1);
      for (const genName of names) {
        G._eventPromises.push({ ...officePromise, genName, type: 'B1_deploy', penalty: -12 });
      }
      return names;
    });
    assert.equal(deployNames.length, 2);
    const state = p => p.evaluate(() => ({
      turn: G.turn,
      active: G._pendingEvent?.ctx.reminderText ?? null,
      queued: G._eventQueue.map(evt => evt.ctx.reminderText),
      confirmations: G.logs.filter(entry => entry.msg.includes('承诺到期提醒——知道了')).length,
    }));
    for (const turn of [8, 9]) {
      await page.locator('#btnTurn').click();
      await page.waitForFunction(n => G.turn === n && !document.getElementById('btnTurn').disabled, turn);
    }
    const both = await state(page);
    assert.match(both.active, /乐进.*任命官职或太守.*忠诚-10/);
    assert.equal(both.queued.length, 1);
    assert.ok(both.queued[0].includes(deployNames.join('、')));
    assert.match(both.queued[0], /编入部队.*忠诚-12/);
    await saveSlot(page, 1);
    const reopened = await reopenSlot(page, 1);
    assert.deepEqual(await state(reopened), both);

    await clickChoice(reopened, 0);
    await reopened.waitForFunction(() => G._pendingEvent?.ctx.reminderText?.includes('编入部队'));
    const second = await state(reopened);
    assert.deepEqual(second, { turn: 9, active: both.queued[0], queued: [], confirmations: 1 });
    assert.match(await reopened.locator('#eventModalBody').innerText(), /编入部队.*忠诚-12/);
    await reopened.locator('#btnTurn').press('Enter');
    assert.deepEqual(await state(reopened), second);
    await clickChoice(reopened, 0);
    const acknowledged = await state(reopened);
    assert.deepEqual(acknowledged, { turn: 9, active: null, queued: [], confirmations: 2 });
    await saveSlot(reopened, 2);
    const confirmed = await reopenSlot(reopened, 2);
    assert.deepEqual(await state(confirmed), acknowledged);
    await confirmed.locator('#btnTurn').click();
    await confirmed.waitForFunction(() => G.turn === 10 && !document.getElementById('btnTurn').disabled);
    console.log(JSON.stringify({ mixedReminders: { both, second, acknowledged } }));
  } finally {
    await browser.close();
  }
}

(async () => {
  const requested = process.argv[2] || 'all';
  switch (requested) {
    case 'all':
      await referral();
      await poachThreshold();
      await promiseReminder();
      await mixedPromiseReminders();
      break;
    case 'poach':
      assert.ok(await poachThreshold(), 'Displayed loyalty threshold must match the stored threshold');
      break;
    case 'reminder':
      await promiseReminder();
      await mixedPromiseReminders();
      break;
    default:
      throw Error('Expected all, poach, or reminder');
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
