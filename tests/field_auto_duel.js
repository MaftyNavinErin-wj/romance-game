'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');

async function checkFieldChallenge({ auto, playerAttacks }) {
  const { browser, page } = await launchGame('field_auto_duel');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.locator('#titleScreen .primary').click();
    await page.locator("[onclick=\"onScenarioSelect('214')\"]").click();
    await page.locator("[onclick=\"startAs('wei','214')\"]").click();
    if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
    if (auto) {
      await page.getByText('统计', { exact: true }).first().click();
      await page.getByText('最高勇武自动叫阵', { exact: true }).click();
    }

    const { weiId, shuId, candidates, mode } = await page.evaluate(({ playerAttacks }) => {
      const wei = G.units.find(unit => unit.squads[0]?.genName === '曹操');
      const shu = G.units.find(unit => unit.squads[0]?.genName === '赵云');
      const hanzhong = CITY_MAP.hanzhong;
      const territory = _buildTerritoryMap();
      const isLandOutsideCity = ({ col, row }) => {
        const key = hkey(col, row);
        return !HEX_CITY[key] && territory[key]?.fac === 'shu' &&
          !['water', 'river', 'deep_water', 'coastal_water', 'impassable'].includes(HEX_TERRAIN[key]);
      };
      const weiHex = hexNeighbors(hanzhong.q, hanzhong.r).find(isLandOutsideCity);
      const shuHex = hexNeighbors(weiHex.col, weiHex.row).find(isLandOutsideCity);
      Object.assign(wei, { hq: weiHex.col, hr: weiHex.row, status: 'halt' });
      Object.assign(shu, { hq: shuHex.col, hr: shuHex.row, status: 'halt' });
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.fog.wei[hkey(wei.hq, wei.hr)] = G.fog.wei[hkey(shu.hq, shu.hr)] = FOG_VISIBLE;
      renderMap();
      Math.random = () => 0.99;
      if (!playerAttacks && !aiInitiateBattle(shu)) throw new Error('Expected the Shu unit to initiate a field battle');
      return {
        weiId: wei.id,
        shuId: shu.id,
        candidates: getDuelCandidates([wei]).map(({ name, war }) => ({ name, war })),
        mode: G.autoDuelMode,
      };
    }, { playerAttacks });
    assert.equal(mode, auto ? 'best' : 'none');
    assert.deepEqual(candidates.map(candidate => candidate.name), ['曹操', '许褚']);
    assert.ok(candidates[1].war > candidates[0].war);

    if (playerAttacks) {
      await page.locator(".tab[onclick*='mil']").click();
      await page.locator(`.mil-unit-row[onclick*="onUnitLeftClick('${weiId}'"]`).click();
      await page.locator(`#mapRoot [onclick*="onUnitLeftClick('${shuId}'"]`).click();
    }
    const modal = page.locator('#battleConfirmModal');
    const selectedId = auto ? 'duelBtn_许褚' : 'duelBtn_none';
    await modal.locator(`[id="${selectedId}"].sel`).waitFor({ timeout: 4000 }).catch(error => {
      assert.deepEqual(errors, []);
      throw error;
    });
    assert.equal(await modal.isVisible(), true);
    assert.equal(await modal.locator('#bcDuelGenList .sel').count(), 1);
    assert.deepEqual(await page.evaluate(() => ({
      playerIsAttacker: _currentBattleConfirm.playerIsAttacker,
      pendingChallenger: _duelChallenger,
    })), { playerIsAttacker: playerAttacks, pendingChallenger: auto ? '许褚' : null });
    assert.deepEqual(errors, []);
    const candidateSummary = candidates.map(({ name, war }) => `${name}武${war}`).join('、');
    console.log(`PASS 214 魏${playerAttacks ? '进攻' : '防守'}，候选 ${candidateSummary}，战前窗选中${auto ? '许褚' : '不叫阵'}`);
  } finally {
    await browser.close();
  }
}

(async () => {
  await checkFieldChallenge({ auto: false, playerAttacks: true });
  await checkFieldChallenge({ auto: true, playerAttacks: true });
  await checkFieldChallenge({ auto: true, playerAttacks: false });
})().catch(error => { console.error(error); process.exitCode = 1; });
