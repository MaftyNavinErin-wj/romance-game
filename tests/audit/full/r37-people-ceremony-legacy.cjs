'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

async function run(launch = launchGame) {
  const { browser, page, consoleCollector } = await launch('r37-people-ceremony-legacy', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const fixture = await page.evaluate(() => {
      const def = EVENT_DEFS.find(event => event.id === 'general_ceremony');
      const fid = G.playerFac;
      delete G.genPost['董允'];
      const random = Math.random;
      let ctx;
      let rejected;
      try {
        Math.random = () => 0.30;
        rejected = def.condition(fid);
        Math.random = () => 0.29;
        ctx = def.condition(fid);
      } finally {
        Math.random = random;
      }
      const names = ctx.allCands.slice(0, 6);
      for (const name of names) {
        G.genLoyalty[name] = 70;
        G.genStatExp[name] = { com: 0, war: 0 };
      }
      delete G.genLoyalty[names[0]];
      G.genLoyalty[names[1]] = 96;
      delete G.loyaltyAccum;
      delete G._eventFired;
      const create = (fac, spawnCityId, genName, morale) => {
        const unit = createUnit({ fac, spawnCityId, squads: [{ genName, troops: 300, maxTroops: 300,
          morale, type: 'heavy' }] });
        G.units.push(unit);
        return unit;
      };
      const friendly = create(fid, 'chengdu', names[0], 97);
      const enemy = create('wei', 'luoyang', '夏侯惇', 60);
      window.readCeremonyLedger = () => ({
        loyalty: names.map(name => G.genLoyalty[name] ?? null),
        absentLoyalty: !Object.hasOwn(G.genLoyalty, names[0]),
        accumulatorExists: Object.hasOwn(G, 'loyaltyAccum'),
        experience: names.map(name => [G.genStatExp[name].com, G.genStatExp[name].war]),
        morale: [friendly.squads[0].morale, enemy.squads[0].morale],
        fired: G._eventFired?.general_ceremony ?? null,
      });
      _showEventToPlayer({ def, ctx: { ...ctx, fid }, fid, forPlayer: true });
      return { fid, names, rejected, before: window.readCeremonyLedger(), turn: G.turn };
    });
    assert.equal(fixture.rejected, false);
    assert.equal(fixture.names.length, 6);
    await page.locator('#eventModal [onclick="resolveEventChoice(0)"]').click();
    const boxes = page.locator('#ceremonyModal .crm-cb');
    for (let index = 0; index < 4; index++) await boxes.nth(index).check();
    const confirm = page.locator('#crm-confirm');
    assert.equal(await confirm.isDisabled(), true);
    await page.evaluate(fid => _confirmCeremony(fid), fixture.fid);
    assert.deepEqual(await page.evaluate(() => window.readCeremonyLedger()), fixture.before);

    await boxes.nth(4).check();
    assert.equal(await confirm.isEnabled(), true);
    assert.equal(await boxes.nth(5).isDisabled(), true);
    await confirm.click();
    await page.locator('#ceremonyModal').waitFor({ state: 'detached' });
    const settled = await page.evaluate(() => window.readCeremonyLedger());
    assert.deepEqual(settled, {
      loyalty: [null, 100, 80, 80, 80, 70], absentLoyalty: true, accumulatorExists: false,
      experience: [[25, 25], [25, 25], [25, 25], [25, 25], [25, 25], [0, 0]],
      morale: [100, 60], fired: fixture.turn,
    });
    const replay = await page.evaluate(({ fid, names }) => {
      G.turn++;
      const def = EVENT_DEFS.find(event => event.id === 'general_ceremony');
      _showCeremonyPicker(names, fid, '五大将军');
      _confirmCeremony(fid);
      return { eligible: def.condition(fid), open: !!document.getElementById('ceremonyModal'),
        ledger: window.readCeremonyLedger() };
    }, fixture);
    assert.deepEqual(replay, { eligible: false, open: false, ledger: settled });
    consoleCollector.assertClean();
    console.log('PASS ceremony checks four versus five selections, legacy loyalty and one-time settlement');
  } finally {
    await browser.close();
  }
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
