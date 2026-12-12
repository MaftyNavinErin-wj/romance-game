'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r19-diplomacy-intel');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await start214ShuViaClicks(page);
    const staged = await page.evaluate(() => {
      const capital = CITY_MAP.jianye;
      const field = hexNeighbors(capital.q, capital.r).find(({ col, row }) =>
        !HEX_CITY[hkey(col, row)] && !isWaterHex(col, row));
      const unit = createUnit({ fac: 'wu', spawnCityId: 'jianye',
        squads: [{ genName: '甘宁', type: 'heavy', troops: 42000, maxTroops: 42000, morale: 80 }] });
      Object.assign(unit, { hq: field.col, hr: field.row, status: 'halt' });
      G.units = G.units.filter(u => u.fac !== 'wu');
      G.units.push(unit);
      G.cities.jianye.storage = 0;
      for (const key of ['shu-wu', 'wu-shu']) G.diplo[key] = { status: 'neutral', rel: 40 };
      G.factions.shu.res.gold = 600;
      G.scoutReveals = [];
      G._pendingEnvoyIntel = [];
      Math.random = () => 0;
      updateFog('shu');
      window.r19 = { unit, capital };
      return { turn: G.turn, name: capital.name, visible: G.fog.shu[hkey(capital.q, capital.r)] === FOG_VISIBLE };
    });
    assert.equal(staged.visible, false);
    await page.locator('.tab[onclick="switchTab(\'scheme\')"]').click();
    await page.locator('button[onclick="stratEnvoy(\'wu\')"]').click();

    const report = await page.evaluate(() => {
      const { unit, capital } = window.r19;
      const key = hkey(capital.q, capital.r);
      const node = getUnitNodeId(unit);
      const text = _buildEnvoyIntel('shu', 'wu');
      const before = { relation: G.diplo['shu-wu'].rel, gold: G.factions.shu.res.gold,
        cd: G.strategyCD.shu.envoy, reveal: structuredClone(G.scoutReveals), queue: structuredClone(G._pendingEnvoyIntel),
        snapshot: G.fogSnap.shu.jianye, visible: G.fog.shu[key] === FOG_VISIBLE };
      G.turn = before.reveal[0].expiresAt - 1;
      updateFog('shu');
      const stillVisible = G.fog.shu[key] === FOG_VISIBLE;
      G.turn++;
      updateFog('shu');
      const expiredVisible = G.fog.shu[key] === FOG_VISIBLE;
      const lastSeen = G.fogSnap.shu.jianye;
      return { node, text, before, stillVisible, expiredVisible, lastSeen };
    });
    assert.equal(report.node, null);
    assert.ok(report.text.includes(staged.name + '附近'), report.text);
    assert.match(report.text, /兵力雄厚|部队众多/);
    assert.match(report.text, /粮草告急/);
    assert.deepEqual(report.before, {
      relation: 48, gold: 0, cd: 8,
      reveal: [{ fid: 'shu', cityId: 'jianye', expiresAt: staged.turn + 4 }],
      queue: [{ targetFid: 'wu', turn: staged.turn }], snapshot: { fac: 'wu', turn: staged.turn }, visible: true,
    });
    assert.deepEqual([report.stillVisible, report.expiredVisible], [true, false]);
    assert.deepEqual(report.lastSeen, { fac: 'wu', turn: staged.turn + 3 });

    const scouts = await page.evaluate(() => {
      const issuer = 'wei';
      const cities = Object.values(G.cities);
      const ours = cities.filter(c => c.fac === issuer);
      const near = cities.find(city => city.fac === 'shu' && ours.some(own => (ROAD_ADJ[own.id] || []).includes(city.id)));
      G.strategyCD[issuer].scout = 0;
      G.factions[issuer].res.gold = 800;
      const check = id => executeClaudeActions(issuer, [{ type: 'scheme_scout', city: id }]).executed;
      const invalid = [check(undefined), check('not-a-city'), check(ours[0].id)];
      const before = G.factions[issuer].res.gold;
      const legal = check(near.id);
      const { q, r } = CITY_MAP[near.id];
      return { invalid, before, legal, gold: G.factions[issuer].res.gold, cd: G.strategyCD[issuer].scout,
        reveal: G.scoutReveals.find(record => record.fid === issuer),
        lastSeen: G.fogSnap[issuer][near.id], visible: G.fog[issuer][hkey(q, r)] === FOG_VISIBLE, turn: G.turn };
    });
    assert.deepEqual(scouts.invalid, [0, 0, 0]);
    assert.deepEqual([scouts.before, scouts.legal, scouts.gold, scouts.cd, scouts.visible], [800, 1, 0, 6, true]);
    assert.deepEqual(scouts.lastSeen, { fac: 'shu', turn: scouts.turn });
    assert.equal(scouts.reveal.expiresAt, scouts.turn + 3);
    assert.deepEqual(errors, []);
    console.log('PASS field-level envoy report, sight expiration and AI scout validation', JSON.stringify({ report, scouts }));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
