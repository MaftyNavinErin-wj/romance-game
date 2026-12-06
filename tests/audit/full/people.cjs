'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const { start214ShuViaClicks } = require('../../visual_common');
const verify = process.argv.includes('--verify');

async function appoint(page, name) {
  await page.locator('#rightContent [onclick^="openPostAppoint("]').first().click();
  const candidate = page.locator('#postModal [onclick^="appointGenPostWithPreview("]')
    .filter({ hasText: name });
  await candidate.hover();
  const preview = await page.locator('#_tip').innerText();
  const previewDelta = preview.match(/本人忠诚\s*\+(\d+)/);
  assert.ok(previewDelta, preview);
  await candidate.click();
  return { preview, predicted: Number(previewDelta[1]) };
}

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.PR_CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const entry = path.resolve(__dirname, '../../../project_romance_v181.html');
    await page.route(/^https?:/, route => route.abort());
    const start = async () => {
      await page.goto(pathToFileURL(entry).href, { waitUntil: 'domcontentloaded' });
      await start214ShuViaClicks(page);
      await page.locator("[onclick=\"switchTab('post')\"]").click();
    };
    await start();
    const naturalCandidates = await page.evaluate(() => {
      const vacancies = [...document.querySelectorAll('#rightContent [onclick^="openPostAppoint("]')]
        .map(node => node.getAttribute('onclick').split("'")[1]);
      return G.generals[G.playerFac].filter(g =>
        g.role !== 'ruler' && !G.genPost?.[g.name] && G.genLoyalty[g.name] > 92
      ).map(g => ({
        name: g.name,
        loyal: G.genLoyalty[g.name],
        merit: G.genMerit[g.name] || 0,
        eligibleVacancies: vacancies.filter(name =>
          ALL_POSTS.find(post => post.name === name).merit <= (G.genMerit[g.name] || 0)
        ),
      }));
    });
    console.log('214 shu unmodified near-cap candidates', JSON.stringify(naturalCandidates));
    const naturalName = '关平';
    const natural = naturalCandidates.find(candidate => candidate.name === naturalName);
    assert.ok(natural?.eligibleVacancies.includes('校尉'));
    const naturalPreview = await appoint(page, naturalName);
    const naturalAfter = await page.evaluate(name => ({
      loyal: G.genLoyalty[name],
      accumulated: G.loyaltyAccum[name],
      office: G.genPost[name],
    }), naturalName);
    const naturalResult = {
      name: naturalName, ...naturalPreview, actual: naturalAfter.loyal - natural.loyal, after: naturalAfter,
    };
    console.log('214 shu unmodified appointment', JSON.stringify(naturalResult));
    assert.equal(naturalAfter.office, '校尉');
    assert.equal(naturalAfter.loyal, 100);
    await start();
    const fixture = await page.evaluate(() => {
      const fid = G.playerFac;
      const eligible = G.generals[fid].filter(g => g.role !== 'ruler' && !G.genPost?.[g.name]);
      const cases = [
        { member: eligible.find(g => GEN_TAGS[g.name]?.origin === 'gentry'), initial: 80 },
        { member: eligible.find(g => ['humble', 'clan'].includes(GEN_TAGS[g.name]?.origin)), initial: 98 },
      ];
      G.factions[fid].ethos.power = 0;
      return cases.map(({ member, initial }) => {
        const name = member.name;
        G.genMerit[name] = Math.max(...ALL_POSTS.map(post => post.merit));
        G.genLoyalty[name] = initial;
        G.loyaltyAccum[name] = initial + 0.2;
        return { name, initial, origin: GEN_TAGS[name].origin };
      });
    });
    const results = [];
    for (const { name, initial, origin } of fixture) {
      const { preview, predicted } = await appoint(page, name);
      const read = () => page.evaluate(name => ({
        office: G.genPost[name],
        loyal: G.genLoyalty[name],
        accumulated: G.loyaltyAccum[name],
        power: G.factions[G.playerFac].ethos.power,
        locked: hasChangedDutyThisTurn(name),
      }), name);
      const after = await read();
      const filled = page.locator('#rightContent [onclick^="openPostAction("]').filter({ hasText: name });
      await filled.click();
      await page.locator('#postModal button[onclick*="dismissGenPost"]').click();
      const afterDismiss = await read();
      const actual = after.loyal - initial;
      results.push({ name, origin, initial, preview, predicted, actual, after, afterDismiss });
      assert.ok(after.office);
      assert.equal(after.loyal, Math.min(100, initial + 8));
      assert.equal(after.accumulated, Math.min(100, initial + 8.2));
      assert.equal(after.locked, true);
      assert.deepEqual(afterDismiss, after);
      await page.evaluate(() => closeModal());
    }
    console.log(JSON.stringify(results, null, 2));
    assert.deepEqual(results.map(result => result.after.power), [-2, 0]);
    assert.deepEqual(errors, []);
    if (verify) {
      const comparison = [naturalResult, ...results].map(({ name, predicted, actual }) =>
        ({ name, predicted, actual }));
      assert.deepEqual(comparison, comparison.map(row => ({ ...row, predicted: row.actual })));
    }
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
