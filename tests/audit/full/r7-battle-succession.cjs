'use strict';
const assert = require('node:assert/strict');
const { launchGame, saveSlot, reopenSlot } = require('../../visual_common');
const { setup } = require('./r4-battles.cjs');

function state(page, heir) {
  return page.evaluate(heir => ({
    ruler: getFactionRuler('wei'), roles: G.generals.wei.filter(g => g.role === 'ruler').map(g => g.name),
    deadOnRoster: hasFacGen('wei', '曹操'), deadInArmy: G.units.some(u => u.squads.some(s => s.genName === '曹操')),
    prefect: G.cities.ye.prefect, loyalty: G.genLoyalty[heir], witness: G.genLoyalty['荀攸'],
    witnessAccum: G.loyaltyAccum['荀攸'],
    command: G.units.filter(u => u.squads.some(s => s.genName === heir)).map(u => [u.id, u.fac, getUnitTroops(u)]),
  }), heir);
}

async function run(launch = launchGame, only) {
  for (const mode of ['clan', 'founder', 'member']) {
    if (only && mode !== only) continue;
    const { browser, page } = await launch('r7-battle-succession');
    try {
      const { playerId, enemyId } = await setup(page, 'field');
      const heir = { clan: '曹丕', founder: '程昱', member: '贾诩' }[mode];
      await page.evaluate(({ mode, heir }) => {
        const { player, enemy } = window.battleAudit;
        player.squads[0].genName = '曹操';
        player.squads[0].troops = 50;
        enemy.squads[0].genName = '马谡';
        G.genWounded['曹操'] = G.turn + 2;
        const candidates = ['曹操', '程昱', '贾诩', '荀攸'];
        if (mode === 'clan') candidates.push('曹丕');
        G.generals.wei = G.generals.wei.filter(g => candidates.includes(g.name));
        for (const gen of G.generals.wei) {
          gen.cha = { '曹操': 100, '曹丕': 65, '程昱': 85, '贾诩': 99, '荀攸': 60 }[gen.name];
          G.genJoinSource[gen.name] = gen.name === '程昱' && mode !== 'member' ? 'founding' : 'member';
          G.genJoinTurn[gen.name] = 1;
        }
        // A small positive loyalty becomes zero from the battle loss before succession.
        G.genLoyalty['荀攸'] = G.loyaltyAccum['荀攸'] = 1;
        G.cities.ye.prefect = heir;
        const general = createUnit({ fac: 'wei', spawnCityId: 'ye',
          squads: [{ genName: heir, type: 'heavy', troops: 800, maxTroops: 800, morale: 80 }] });
        Object.assign(general, { hq: CITY_MAP.ye.q, hr: CITY_MAP.ye.r, status: 'garrison' });
        G.units = [player, enemy, general];
        const inherit = succeedRuler;
        succeedRuler = (fac, name) => {
          window.witnessBeforeSuccession = G.genLoyalty['荀攸'];
          return inherit(fac, name);
        };
        renderAll();
      }, { mode, heir });
      const original = await state(page, heir);
      assert.equal(original.command.length, 1);
      const unit = id => page.locator(`#unitsLayer g[onclick^="onUnitLeftClick('${id}',"]`);
      await unit(playerId).click();
      await unit(enemyId).click();
      await page.locator('#bcBtnFight').waitFor();
      await page.evaluate(() => {
        Math.random = () => 0.01; // Death check on a general already wounded.
        const losses = applyBattleLoss;
        applyBattleLoss = (...args) => {
          const dice = Math.random;
          Math.random = () => 0.99; // Force the high end of the normal squad casualty roll.
          try { return losses(...args); } finally { Math.random = dice; }
        };
      });
      await page.locator('#bcBtnFight').click();
      const close = page.locator('#battleModal button[onclick="closeBattleModal()"]');
      await close.waitFor({ timeout: 25000 });
      assert.match(await page.locator('#battleModal').innerText(), /曹操 阵亡/);
      const inherited = await state(page, heir);
      console.log(mode, JSON.stringify(inherited));
      assert.equal(await page.evaluate(() => window.witnessBeforeSuccession), 0);
      assert.deepEqual(inherited, { ruler: heir, roles: [heir], deadOnRoster: false, deadInArmy: false,
        prefect: null, loyalty: 100, witness: 0, witnessAccum: 0, command: original.command });
      await close.click();
      assert.equal(await page.locator('.fc.wei .fc-r').innerText(), heir);
      await saveSlot(page, 1);
      const next = await reopenSlot(page, 1);
      assert.deepEqual(await state(next, heir), inherited);
      await next.locator('#btnTurn').click();
      await next.waitForFunction(() => G.turn === 2 && !document.getElementById('btnTurn').disabled);
      assert.equal(await next.locator('.fc.wei .fc-r').innerText(), heir);
    } finally { await browser.close(); }
  }
}
module.exports = { run };
if (require.main === module) run(launchGame, process.argv[2]).catch(e => { console.error(e); process.exitCode = 1; });
