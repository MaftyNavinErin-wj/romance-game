'use strict';

const assert = require('node:assert/strict');
const { CASES, prepare } = require('../../player_event_matrix');
const { launchGame } = require('../../visual_common');

const selections = [
  ['gen_restless', 2],
  ['gen_overpowered', 0], ['gen_overpowered', 1], ['gen_overpowered', 2],
  ['warrior_rivalry', 1], ['warrior_rivalry', 2],
  ['defector_test', 1], ['defector_test', 2],
  ['gentry_pressure', 0], ['gentry_pressure', 1], ['gentry_pressure', 3],
  ['gentry_pressure', 1, 'capped'], ['gentry_pressure', 1, 'full'],
  ['general_ceremony', 1],
];

function arrange({ id, index, openingNames, variant }) {
  const event = G._pendingEvent;
  const { fid, ctx, def } = event;
  if (id === 'gen_overpowered') {
    G.genLoyalty[ctx.genName] = 70;
    G.loyaltyAccum[ctx.genName] = 70;
    if (index === 0) {
      const post = [...MIL_POSTS.tier3, ...CIV_POSTS.tier3]
        .find(candidate => !Object.values(G.genPost).includes(candidate.name));
      if (!post) throw Error('Fixture requires a vacant office');
      G.genPost[ctx.genName] = post.name;
    }
    if (index === 1) {
      const { unit } = ctx;
      const tile = hexNeighbors(unit.hq, unit.hr).find(({ col, row }) =>
        ['plain', 'forest', 'hill'].includes(HEX_TERRAIN[hkey(col, row)]) &&
        !Object.values(CITY_MAP).some(c => c.q === col && c.r === row) &&
        !G.units.some(u => u.hq === col && u.hr === row));
      if (!tile) throw Error('Fixture requires an unoccupied land tile');
      Object.assign(unit, { hq: tile.col, hr: tile.row, status: 'halt' });
      unit.squads.forEach(squad => { squad.morale = 70; });
    }
  }
  if (id === 'warrior_rivalry') {
    for (const name of [ctx.genA, ctx.genB]) {
      G.genLoyalty[name] = 70;
      G.loyaltyAccum[name] = 70;
    }
  }
  if (id === 'gentry_pressure') {
    const outsider = openingNames.map(name => GEN_MAP[name]).find(g =>
      g.role !== 'ruler' && !getGenFactions(g.name, fid).includes(ctx.facId));
    if (!outsider) throw Error('Fixture requires an opening general from another faction');
    if (!G.generals[fid].includes(outsider)) G.generals[fid].push(outsider);
    for (const name of [...ctx.noOfficeGens, outsider.name]) {
      G.genLoyalty[name] = 70;
      G.loyaltyAccum[name] = 70;
    }
  }
  if (id === 'defector_test') G.loyaltyAccum[ctx.genName] = 60;

  const fresh = def.condition(fid);
  if (!fresh) throw Error('Adjusted fixture no longer triggers');
  event.ctx = { ...fresh, fid };
  if (variant === 'capped') {
    const name = fresh.noOfficeGens[0];
    G.genLoyalty[name] = 90;
    G.loyaltyAccum[name] = 90;
  } else if (variant === 'full') {
    const slots = getPostSlots(fid);
    const posts = getFacPosts(fid);
    const tier3Posts = [...MIL_POSTS.tier3, ...CIV_POSTS.tier3];
    for (const track of ['mil', 'civ']) {
      const taken = posts.filter(({ postDef }) => postDef.tier === 3 && postDef.track === track);
      const vacant = tier3Posts.filter(post => post.track === track && !taken.some(({ postDef }) => postDef.name === post.name));
      const available = openingNames.map(name => GEN_MAP[name]).filter(g =>
        g.role !== 'ruler' && !G.genPost[g.name] && !fresh.noOfficeGens.includes(g.name));
      const needed = slots[track][0] - taken.length;
      if (vacant.length < needed || available.length < needed) throw Error('Fixture cannot fill all three-rank offices');
      for (let i = 0; i < needed; i++) {
        if (!G.generals[fid].includes(available[i])) G.generals[fid].push(available[i]);
        G.genPost[available[i].name] = vacant[i].name;
      }
    }
  }
  _showEventToPlayer(event);
}

function capture() {
  const { def, ctx, fid } = G._pendingEvent;
  const names = ctx.noOfficeGens || (ctx.genA ? [ctx.genA, ctx.genB] : [ctx.genName].filter(Boolean));
  const outsider = def.id === 'gentry_pressure' ? G.generals[fid].find(g =>
    g.role !== 'ruler' && !getGenFactions(g.name, fid).includes(ctx.facId))?.name : null;
  const slots = getPostSlots(fid);
  const free = slots.mil[0] + slots.civ[0] - getFacPosts(fid).filter(p => p.postDef.tier === 3).length;
  const read = () => ({
    turn: G.turn,
    loyalty: names.map(name => G.genLoyalty[name]),
    accumulation: names.map(name => G.loyaltyAccum[name]),
    posts: names.map(name => getGenPostDef(name)?.name ?? null),
    outsider: outsider ? G.genLoyalty[outsider] : null,
    relation: ctx.genA ? getIntimacy(ctx.genA, ctx.genB) : null,
    politicsExp: ctx.genName ? G.genStatExp[ctx.genName]?.pol ?? 0 : null,
    chronicle: ctx.genName ? (G.genChronicle[ctx.genName] ?? []).length : null,
    promises: G._eventPromises.filter(promise => names.includes(promise.genName)),
    decay: G._factionLoyaltyDecay?.[ctx.facId + '_' + fid] ?? null,
    gold: G.factions[fid].res.gold,
    power: G.factions[fid].ethos.power,
    movement: ctx.unit ? {
      morale: ctx.unit.squads.map(squad => squad.morale),
      path: ctx.unit.movePath,
      hexSteps: ctx.unit.hexPath?.length ?? 0,
      status: ctx.unit.status,
      ownDestination: G.cities[ctx.unit.movePath?.at(-1)]?.fac === fid,
    } : null,
    ceremony: {
      picker: Boolean(document.getElementById('ceremonyModal')),
      fired: Boolean(G._eventFired.general_ceremony),
      cooldown: G._eventCooldown.general_ceremony ?? 0,
      candidates: ctx.allCands?.map(name => [G.genLoyalty[name], G.genStatExp[name]?.com ?? 0,
        G.genStatExp[name]?.war ?? 0]),
      morale: ctx.allCands ? G.units.filter(u => u.fac === fid).flatMap(u => u.squads.map(s => s.morale)) : null,
    },
  });
  window.readPersonnelEffect = read;
  return {
    names, fid, free, outsider,
    ambitious: ctx.genName ? getGenMeta(ctx.genName).values.includes('野心') : false,
    speculator: ctx.genName ? getGenMeta(ctx.genName).values.includes('投机') : false,
    before: read(),
  };
}

function checkEffect(id, index, fixture, after) {
  const { before, names, free, fid, ambitious, speculator, outsider } = fixture;
  const loyalty = (...delta) => {
    const expected = before.loyalty.map((value, i) => Math.min(100, Math.max(0, value + delta[i])));
    assert.deepEqual(after.loyalty, expected);
    assert.deepEqual(after.accumulation, expected);
  };
  const promises = (recipients, type, penalty) => {
    assert.deepEqual(after.promises, [...before.promises, ...recipients.map(genName => ({
      genName, fid, type, promisedAt: before.turn, deadline: before.turn + 3, penalty,
    }))]);
  };
  assert.equal(after.turn, before.turn);
  switch (id) {
    case 'gen_restless':
      loyalty(speculator ? -10 : -5);
      promises([]);
      break;
    case 'gen_overpowered':
      promises([]);
      if (index === 0) {
        assert.ok(before.posts[0]);
        loyalty(ambitious ? 3 : 8);
        assert.equal(after.gold, before.gold - 300);
        assert.equal(after.power, before.power - 3);
      } else if (index === 1) {
        loyalty(-5);
        assert.equal(after.gold, before.gold);
        assert.equal(after.power, before.power + 4);
        assert.deepEqual(after.movement.morale, before.movement.morale.map(value => value - 8));
        assert.equal(after.movement.status, 'march');
        assert.equal(after.movement.ownDestination, true);
        assert.ok(after.movement.hexSteps > 0);
      } else {
        loyalty(5);
        assert.equal(after.gold, before.gold - 200);
        assert.equal(after.power, before.power);
      }
      break;
    case 'warrior_rivalry':
      assert.equal(after.relation, before.relation + (index === 1 ? 5 : -15));
      loyalty(index === 1 ? -3 : 0, index === 1 ? -3 : 0);
      break;
    case 'defector_test':
      if (index === 1) {
        loyalty(5);
        assert.equal(after.politicsExp, before.politicsExp + 30);
        assert.equal(after.chronicle, before.chronicle + 1);
        promises(names, 'G7_office', -10);
      } else {
        loyalty(-8);
        assert.equal(after.politicsExp, before.politicsExp);
        assert.equal(after.chronicle, before.chronicle);
        promises([]);
      }
      break;
    case 'gentry_pressure':
      if (index === 0) {
        assert.ok(outsider);
        assert.equal(after.outsider, before.outsider - 3);
        if (free >= 3) {
          loyalty(18, 18, 18);
          assert.equal(new Set(after.posts.filter(Boolean)).size, 3);
          promises([]);
        } else {
          loyalty(10, 10, 10);
          assert.deepEqual(after.posts, before.posts);
          promises(names, 'C2_office', -8);
        }
      } else if (index === 1) {
        assert.equal(after.outsider, before.outsider);
        loyalty(free >= 1 ? 16 : 8, -5, -5);
        assert.deepEqual(after.posts.slice(1), before.posts.slice(1));
        if (free >= 1) {
          assert.ok(after.posts[0]);
          promises([]);
        } else {
          assert.equal(after.posts[0], null);
          promises(names.slice(0, 1), 'C2_office', -5);
        }
      } else {
        loyalty(0, 0, 0);
        assert.equal(before.decay, null);
        assert.deepEqual(after.decay, { perTurn: -0.3, remaining: 12 });
        assert.deepEqual(after.posts, before.posts);
        promises([]);
      }
      break;
    case 'general_ceremony':
      assert.deepEqual(after.ceremony, { ...before.ceremony, cooldown: 18 });
      assert.equal(after.ceremony.picker, false);
      assert.equal(after.ceremony.fired, false);
      break;
  }
}

async function main() {
  const { browser, context, page: title } = await launchGame('personnel-options');
  const results = [];
  const selected = selections.filter(([id]) => !process.argv[2] || id === process.argv[2]);
  assert.ok(selected.length, 'No matching event');
  try {
    for (const [id, index, variant] of selected) {
      const [, fid, , baseline = 0] = CASES.find(([candidate]) => candidate === id);
      const page = await context.newPage();
      try {
        await page.goto(title.url(), { waitUntil: 'domcontentloaded' });
        await page.locator('#titleScreen .primary').click();
        await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
        await page.locator(`[onclick="startAs('${fid}','214')"]`).click();
        if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
        const openingNames = id === 'gentry_pressure'
          ? await page.evaluate(() => G.generals[G.playerFac].map(g => g.name)) : [];
        await page.evaluate(prepare, { id, choiceIndex: baseline });
        await page.evaluate(arrange, { id, index, variant, openingNames });
        const fixture = await page.evaluate(capture);
        const option = page.locator(`#eventModal [onclick="resolveEventChoice(${index})"]`);
        assert.equal(await option.evaluate(el => getComputedStyle(el).pointerEvents === 'none'), false);
        const preview = (await option.innerText()).trim().replace(/\s+/g, ' ');
        if (id === 'gentry_pressure' && index === 1) {
          assert.match(preview, /事件奖励 [+]8 忠诚.*其余二人忠诚各 −5/);
          if (variant === 'full') {
            assert.equal(fixture.free, 0);
            assert.match(preview, /三品官无空位.*3 旬内.*否则扣 5 忠诚.*70 → 78（事件 [+]8）/);
            assert.doesNotMatch(preview, /任官 [+]/);
          } else {
            assert.ok(fixture.free > 0);
            assert.match(preview, variant === 'capped'
              ? /90 → 100（事件 [+]8，任官 [+]2）/ : /70 → 86（事件 [+]8，任官 [+]8）/);
          }
        }
        await option.click();
        assert.equal(await page.locator('#eventModal').isVisible(), false);
        checkEffect(id, index, fixture, await page.evaluate(() => window.readPersonnelEffect()));
        results.push({ id, index, variant, preview, names: fixture.names, free: id === 'gentry_pressure' ? fixture.free : undefined });
      } catch (error) {
        console.error(id, index, variant, error);
        process.exitCode = 1;
      } finally {
        await page.close();
      }
    }
    console.log(JSON.stringify({ checked: selected.length, passed: results.length, results }));
    assert.equal(results.length, selected.length);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
