'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

const CASES = [
  { name: '三品官位充足', loyalty: [80, 80, 80], expected: [98, 98, 98], posts: [true, true, true] },
  { name: '忠诚封顶', loyalty: [85, 95, 100], expected: [100, 100, 100], posts: [true, true, true] },
  { name: '仅剩两个三品空位', loyalty: [80, 95, 100], expected: [90, 100, 100], posts: [false, false, false], shortage: true },
  { name: '本旬已任免', loyalty: [80, 80, 80], expected: [90, 98, 98], posts: [false, true, true], blocked: true },
];

function prepare({ loyalty, shortage, blocked }) {
  const fid = G.playerFac;
  const candidates = ['陆逊', '顾雍', '全琮'];
  const fillers = ['朱桓', '骆统'];
  G.generals[fid] = G.generals[fid].filter(gen =>
    gen.role === 'ruler' || candidates.includes(gen.name) || fillers.includes(gen.name));
  Object.values(G.cities).forEach(city => {
    if (city.fac === fid && candidates.includes(city.prefect)) city.prefect = null;
  });
  G.turn = 2;
  if (blocked && !dismissGenPost(candidates[0], fid)) throw new Error('could not exercise this turn\'s dismissal');
  candidates.forEach((name, index) => {
    delete G.genPost[name];
    G.genLoyalty[name] = loyalty[index];
    G.loyaltyAccum[name] = loyalty[index];
  });
  if (shortage) {
    setFactionIdentity(fid, 'stage', 'warlord');
    const tier3 = [...MIL_POSTS.tier3, ...CIV_POSTS.tier3];
    fillers.forEach((name, index) => { G.genPost[name] = tier3[index].name; });
  }
  const slots = getPostSlots(fid);
  const free = slots.mil[0] + slots.civ[0] - getFacPosts(fid).filter(post => post.postDef.tier === 3).length;

  const def = EVENT_DEFS.find(event => event.id === 'gentry_pressure');
  const random = Math.random;
  Math.random = () => 0;
  let ctx;
  try { ctx = def.condition(fid); } finally { Math.random = random; }
  if (!ctx) throw new Error('士族逼宫 fixture did not trigger the event definition');
  G._eventQueue.push({ def, fid, ctx: { ...ctx, fid }, forPlayer: true });
  if (!_popEventQueue()) throw new Error('士族逼宫 did not appear through the event queue');
  return { names: ctx.noOfficeGens, free };
}

function readState(names) {
  return {
    loyalty: names.map(name => G.genLoyalty[name]),
    accumulated: names.map(name => G.loyaltyAccum[name]),
    posts: names.map(name => getGenPostDef(name)?.tier ?? null),
    promises: G._eventPromises.filter(promise => promise.type === 'C2_office')
      .map(({ genName, deadline, penalty }) => ({ genName, deadline, penalty })),
  };
}

async function checkCase(page, test) {
  await page.locator('#titleScreen .primary').click();
  await page.locator('[onclick="onScenarioSelect(\'214\')"]').click();
  await page.locator('[onclick="startAs(\'wu\',\'214\')"]').click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
  const { names, free } = await page.evaluate(prepare, test);
  assert.deepEqual(names, ['陆逊', '顾雍', '全琮']);
  if (test.shortage) assert.equal(free, 2);
  else assert.ok(free >= 3);
  const choice = page.locator('#eventModalBody [onclick="resolveEventChoice(0)"]');
  const preview = await choice.innerText();
  const before = await page.evaluate(readState, names);
  assert.deepEqual(before, {
    loyalty: test.loyalty, accumulated: test.loyalty, posts: [null, null, null], promises: [],
  });

  await choice.click();
  const after = await page.evaluate(readState, names);
  assert.deepEqual(after, {
    loyalty: test.expected, accumulated: test.expected, posts: test.posts.map(appointed => appointed ? 3 : null),
    promises: test.shortage ? names.map(genName => ({ genName, deadline: 5, penalty: -8 })) : [],
  });
  assert.equal(await page.locator('#eventModal').isVisible(), false);
  console.log(`${test.name}，原值 ${before.loyalty}，点击后 ${after.loyalty}，三品官 ${after.posts}，承诺 ${after.promises.length}\n${preview}`);

  assert.match(preview, /事件奖励各 \+10 忠诚/);
  assert.match(preview, /忠诚上限 100/);
  if (test.shortage) {
    assert.match(preview, /三品官空位不足 3 个/);
    assert.match(preview, /3 旬内须补齐官位/);
  } else {
    assert.match(preview, /实际授三品官另加 \+8 忠诚/);
  }
  if (test.blocked) assert.match(preview, /陆逊 · 本旬已任免/);
  test.loyalty.forEach((start, index) => {
    const end = test.expected[index];
    const eventGain = Math.min(100, start + 10) - start;
    const appointGain = test.posts[index] ? `，任官 +${end - start - eventGain}` : '';
    const row = preview.split('\n').find(line => line.startsWith(names[index]));
    assert.ok(row?.endsWith(`${start} → ${end}（事件 +${eventGain}${appointGain}）`), row);
  });
}

async function main() {
  const { browser, context, page: first } = await launchGame('gentry_batch_loyalty');
  try {
    const url = first.url();
    for (const test of CASES) {
      const page = await context.newPage();
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await checkCase(page, test);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
