'use strict';

const assert = require('node:assert/strict');
const { CASES, prepare } = require('../../player_event_matrix');
const { launchGame } = require('../../visual_common');

async function inFixture(context, url, id, fid, baseline, usePage) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator('#titleScreen .primary').click();
    await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
    await page.locator(`[onclick="startAs('${fid}','214')"]`).click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    const fixture = await page.evaluate(prepare, { id, choiceIndex: baseline });
    const result = await usePage(page, fixture);
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await page.close();
  }
}

function state(page, { id, category, name }) {
  return page.evaluate(({ id, category, name }) => ({
    turn: G.turn,
    pending: G._pendingEvent?.def.id || null,
    queue: G._eventQueue.map(event => event.def.id),
    cooldown: G._eventCooldown[id] || 0,
    categoryCooldown: G._eventCatCooldown[category] || 0,
    fired: G._eventFired[id] ?? null,
    logs: G.logs.filter(({ msg }) => msg.includes(name + '——')).map(({ msg }) => msg),
    ceremony: !!document.getElementById('ceremonyModal'),
    queuedBattles: _pendingBattleConfirms.length,
    currentBattle: Boolean(_currentBattleConfirm),
  }), { id, category, name });
}

async function adjustFixture(page, id, index, officeVariant) {
  return page.evaluate(({ id, index, officeVariant }) => {
    const evt = G._pendingEvent;
    const { def, ctx, fid } = evt;
    let adjustment;
    if (officeVariant) {
      // Garrison commander already has troops. Attach an actual vacant office entry.
      const post = [...MIL_POSTS.tier3, ...CIV_POSTS.tier3].find(p =>
        !Object.values(G.genPost).includes(p.name));
      if (!post) throw Error('No vacant office for the commander');
      G.genPost[ctx.genName] = post.name;
      adjustment = 'give the qualifying commander a vacant office';
    } else if (id === 'gen_overpowered' && index === 1) {
      const tile = hexNeighbors(ctx.unit.hq, ctx.unit.hr).find(({ col, row }) =>
        ['plain', 'forest', 'hill'].includes(HEX_TERRAIN[hkey(col, row)]) &&
        !Object.values(CITY_MAP).some(c => c.q === col && c.r === row) &&
        !G.units.some(u => u.hq === col && u.hr === row));
      if (!tile) throw Error('No adjacent unoccupied land tile');
      ctx.unit.hq = tile.col;
      ctx.unit.hr = tile.row;
      ctx.unit.status = 'halt';
      adjustment = 'move the qualifying commander to nearby open land';
    }
    if (!adjustment) return null;
    const fresh = def.condition(fid);
    if (!fresh) throw Error('Adjusted state no longer qualifies for the original event');
    evt.ctx = { ...fresh, fid };
    _showEventToPlayer(evt);
    return adjustment;
  }, { id, index, officeVariant });
}
async function main(launch = launchGame) {
  const { browser, context, page: title } = await launch('../../audit/full/event-options-browser');
  const url = title.url();
  const selected = process.env.PR_EVENT_OPTION_ID ? CASES.filter(([id]) => id === process.env.PR_EVENT_OPTION_ID) : CASES;
  assert.ok(selected.length, 'No matching event definitions');
  const report = { definitions: selected.length, shown: 0, original: 0, clicked: 0, blocked: [], failures: [], options: [], variants: 0 };
  try {
    const playerOnlyIds = await title.evaluate(() => EVENT_DEFS.filter(def => def.playerOnly).map(def => def.id));
    assert.deepEqual(CASES.map(([id]) => id).sort(), playerOnlyIds.sort());
    for (const [id, fid, , baseline = 0] of selected) {
      let catalog;
      await inFixture(context, url, id, fid, baseline, async (page, fixture) => {
        const modal = page.locator('#eventModal');
        assert.equal(await modal.isVisible(), true);
        assert.ok((await modal.locator('#eventModalTitle').textContent()).includes(fixture.name));
        catalog = await page.evaluate(() => {
          const { def, ctx } = G._pendingEvent;
          return def.choices(ctx).map(({ label, disabled }) => ({ label, disabled: Boolean(disabled) }));
        });
        assert.equal(catalog.length, fixture.optionCount);
        assert.equal(await modal.locator('[onclick^="resolveEventChoice"]').count(), catalog.length);
      });
      report.shown += catalog.length;
      report.original++;
      const alternatives = catalog.map((option, index) => ({ ...option, index })).filter(option => option.index !== baseline);
      if (id === 'gen_overpowered') alternatives.push({ index: 0, label: '① 赐金安抚', officeVariant: true });
      for (const option of alternatives) {
        const { index, officeVariant = false } = option;

        const record = { id, index, label: option.label };
        try {
          const result = await inFixture(context, url, id, fid, baseline, async (page, fixture) => {
            const modal = page.locator('#eventModal');
            const button = modal.locator(`[onclick="resolveEventChoice(${index})"]`);
            const disabled = () => button.evaluate(el => getComputedStyle(el).pointerEvents === 'none');
            const initiallyDisabled = await disabled();
            if (!officeVariant) assert.equal(initiallyDisabled, option.disabled);
            if (initiallyDisabled || officeVariant) {
              record.adjustment = await adjustFixture(page, id, index, officeVariant);
            }
            assert.equal((await button.locator('div').first().textContent()).trim(), option.label);
            if (await disabled()) {
              return { ...record, reason: (await button.innerText()).trim(), officeVariant };
            }
            const fields = { id, name: fixture.name, category: fixture.category };
            const before = await state(page, fields);
            assert.equal(before.pending, id);
            assert.deepEqual(before.queue, []);
            await button.click();
            assert.equal(await modal.isVisible(), false);
            const after = await state(page, fields);
            assert.equal(after.turn, before.turn);
            assert.equal(after.pending, null);
            assert.deepEqual(after.queue, []);
            assert.equal(after.cooldown, fixture.cooldown);
            assert.equal(after.categoryCooldown, 3);
            assert.equal(after.fired, fixture.oneTime ? before.turn : null);
            if (id === 'enemy_starving') assert.equal(after.currentBattle, index === 1);
            assert.deepEqual(after.logs.slice(0, before.logs.length), before.logs);
            assert.equal(after.logs.length, before.logs.length + 1);
            assert.ok(after.logs.at(-1).endsWith('——' + option.label));
            return { ...record, ceremony: after.ceremony, queuedBattles: after.queuedBattles, currentBattle: after.currentBattle };
          });
          if (result.reason) {
            report.blocked.push(result);
          } else {
            report.options.push(result);
            if (officeVariant) report.variants++;
            else report.clicked++;
          }
        } catch (error) {
          report.failures.push({ ...record, officeVariant, error: error.stack });
        }
      }
    }
    console.log(JSON.stringify(report, null, 2));
    const counts = [report.blocked, report.failures];
    const skipped = counts.flat().filter(option => !option.officeVariant).length;
    assert.equal(report.shown, report.original + report.clicked + skipped);
    if (selected.length === CASES.length) {
      assert.deepEqual([report.shown, report.original, report.clicked, report.variants], [73, 27, 46, 1]);
    }
    assert.deepEqual(report.failures, []);
  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}

module.exports = { run: main };
