'use strict';

const { auditEvent } = require('../event-branches.cjs');

function run(launch) {
  return auditEvent('r100-events', launch, async () => {
    const { assert, click, init, isolate } = eventAudit;
    const pending = () => G._pendingEvent?.def.id ?? null;
    const roll = id => {
      isolate(id);
      rollEventsV2();
      assert(pending(), id, 'rolled ' + id);
      return G._pendingEvent.ctx;
    };
    const spawn = (fid, city, name, status, point = CITY_MAP[city.id]) =>
      Object.assign(createUnit({
        fac: fid, spawnCityId: city.id,
        squads: [{ genName: name, troops: 5000, maxTroops: 5000, morale: 60, type: 'heavy' }],
      }), { status, hq: point.q, hr: point.r, mobilizingTurns: 0 });

    const testedThresholds = new Set();
    for (const opportunist of [false, true]) {
      const fid = opportunist ? 'caocao' : 'wei';
      init(fid, opportunist ? '190' : '214');
      const name = Object.keys(GEN_MAP).find(name => {
        const g = GEN_MAP[name];
        const values = getGenMeta(name).values || [];
        return g && g.role !== 'ruler' && g.war + g.com > 170 &&
          !values.includes('忠义') && values.includes('投机') === opportunist;
      });
      assert(Boolean(name), true, 'a qualifying historical general exists for ' + opportunist);
      if (!G.generals[fid].some(g => g.name === name)) G.generals[fid].push(GEN_MAP[name]);
      const city = Object.values(G.cities).find(city => city.fac === fid);
      G.turn = 20;
      G.genJoinTurn[name] = 0;
      G.units = [spawn(fid, city, name, 'halt')];
      const ctx = roll('gen_overpowered');
      assert(ctx.genName, name, 'powerful general');
      click(3);
      testedThresholds.add(opportunist ? 75 : 65);
      assert(G._poachVulnerable[name]?.threshold, opportunist ? 75 : 65, 'poaching threshold');
    }

    assert([...testedThresholds].sort(), [65, 75], 'both possible poaching thresholds ran');

    for (const [index, capacity] of [[0, 'open'], [0, 'full'], [1, 'open'], [1, 'full']]) {
      init('wu');
      const roster = G.generals.wu;
      const petitionRoster = ['陆逊', '顾雍', '全琮', '朱桓', '骆统'];
      G.generals.wu = roster.filter(g => g.role === 'ruler' || petitionRoster.includes(g.name));
      G.genPost = {};
      G.units = [];
      for (const city of Object.values(G.cities)) if (city.fac === 'wu') city.prefect = null;
      G.turn = 7;
      const ctx = roll('gentry_pressure');
      const names = ctx.noOfficeGens;
      assert(names.length, 3, 'three actual petitioners');
      if (capacity === 'full') {
        const slots = getPostSlots('wu');
        const posts = [...MIL_POSTS.tier3.slice(0, slots.mil[0]), ...CIV_POSTS.tier3.slice(0, slots.civ[0])];
        const holders = roster.filter(g => g.role !== 'ruler' && !petitionRoster.includes(g.name));
        assert(holders.length >= posts.length, true, 'enough eligible officers to fill the chairs');
        for (const [i, post] of posts.entries()) {
          G.generals.wu.push(holders[i]);
          assert(appointGenPost(holders[i].name, post.name, 'wu'), true, 'fill chair ' + post.name);
        }
      }
      names.forEach(name => { G.genLoyalty[name] = G.loyaltyAccum[name] = 60; });
      click(index);
      const selected = index === 0 ? names : names.slice(0, 1);
      const granted = index === 0 ? [70, 70, 70] : [68, 55, 55];
      const loyalty = () => names.map(name => G.genLoyalty[name]);
      if (capacity === 'open') {
        assert(names.map(name => Boolean(getGenPostDef(name))), names.map(name => selected.includes(name)),
          'appointments follow the chosen count');
        assert(loyalty(), granted.map((value, i) =>
          value + (selected.includes(names[i]) ? POST_APPOINTMENT_LOYALTY : 0)), 'appointment and event rewards');
        assert(G._eventPromises.length, 0, 'open posts settle without promises');
      } else {
        const penalty = index === 0 ? -8 : -5;
        assert(loyalty(), granted, 'full posts pay the choice reward only');
        assert(G._eventPromises.map(p => [p.genName, p.type, p.deadline, p.penalty]),
          selected.map(name => [name, 'C2_office', 10, penalty]), 'full posts create named promises');
        G.turn = 10;
        checkEventPromises();
        assert(loyalty(), granted, 'deadline turn is still available');
        G.turn++;
        checkEventPromises();
        assert(loyalty(), granted.map((value, i) => value + (selected.includes(names[i]) ? penalty : 0)),
          'unfulfilled promises expire once');
        assert(G._eventPromises.length, 0, 'expired promises removed');
      }
    }

    for (const branch of ['punish', 'protect', 'lost']) {
      init('shu');
      const city = Object.values(G.cities).find(city => city.fac === 'shu');
      const name = G.generals.shu.find(g => g.role !== 'ruler' &&
        GEN_TAGS[g.name]?.temperament === 'reckless').name;
      G.units = [spawn('shu', city, name, 'garrison')];
      for (const place of Object.values(G.cities)) {
        if (place.fac === 'shu') place.prefect = null;
      }
      const ctx = roll('reckless_trouble');
      assert([ctx.cityId, ctx.genName], [city.id, name], 'garrison trouble context');
      city.morale = 60;
      city.gentry = 50;
      city.counties.forEach(county => { county.loyalty = 50; });
      G.genLoyalty[name] = 70;
      G.factions.shu.res.gold = 1000;
      if (branch === 'lost') city.fac = 'wei';
      const snapshot = () => [city.morale, G.genLoyalty[name], G.factions.shu.res.gold, city.gentry];
      const before = snapshot();
      click(branch === 'protect' ? 1 : 0);
      if (branch === 'lost') {
        assert(snapshot(), before, 'lost city invalidates the active choice');
        assert(G._eventCooldown.reckless_trouble ?? null, null, 'cancellation skips cooldown');
      } else {
        assert(snapshot().slice(0, 3), branch === 'punish' ? [63, 65, 800] : [57, 75, 1000],
          'trouble settlement ' + branch);
      }
      assert(city.counties.map(county => county.loyalty),
        city.counties.map(() => branch === 'protect' ? 45 : 50), 'county support by trouble choice');
      assert(pending(), null, 'trouble prompt closes');
    }

    for (const recent of [false, true]) {
      init('shu');
      const fid = 'shu';
      G.turn = 20;
      G.reputation[fid] = 100;
      const hawk = G.generals[fid].find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.combat === 'hawk').name;
      const gentry = G.generals[fid].find(g => g.role !== 'ruler' && GEN_TAGS[g.name]?.politics === 'uniHan' &&
        GEN_TAGS[g.name]?.origin === 'gentry').name;
      const target = getScenarioFactions().find(f => f !== fid &&
        Object.values(G.cities).filter(city => city.fac === f).length >= 3 && !isSuzerain(fid, f));
      for (const other of getScenarioFactions()) {
        if (G.diplo[fid + '-' + other]) G.diplo[fid + '-' + other].rel = 0;
      }
      const out = G.diplo[fid + '-' + target];
      const incoming = G.diplo[target + '-' + fid];
      out.status = incoming.status = 'neutral';
      out.rel = incoming.rel = 45;
      out._brokenAllyTurn = recent ? 14 : 13;
      out._peaceTurn = recent ? 17 : 16;
      const city = Object.values(G.cities).find(city => city.fac === fid);
      const army = spawn(fid, city, null, 'garrison');
      G.units = [army];
      assert(roll('envoy_visit').targetFid, target, 'qualified envoy');
      click(2);
      assert([out.status, incoming.status, out._warDeclaredTurn, incoming._warDeclaredTurn,
        G['_diploCD_' + fid + '_' + target], G['_diploCD_' + target + '_' + fid], army.squads[0].morale],
      ['enemy', 'enemy', 20, 20, 15, 15, 65], 'envoy war effects');
      assert([Boolean(out._betrayal), Boolean(incoming._betrayal)], [recent, recent], 'betrayal window');
      assert(G.reputation[fid], 100 + CLAIM_EFFECTS.none.repCost - (recent ? 35 : 0), 'envoy reputation');
      const factionDeltas = (name, event) => (G.genFactionModLog[name] || [])
        .filter(item => item.turn === G.turn && item.event === event).map(item => item.delta);
      assert(factionDeltas(hawk, '宣战'), [2], 'war declaration reaches the hawk faction');
      assert(factionDeltas(gentry, '外交背刺'), recent ? [-4] : [], 'betrayal reaches Han loyalist gentry');
    }

    for (const count of [4, 5]) {
      init('wei');
      const five = ['张辽', '乐进', '于禁', '张郃', '徐晃'];
      const roster = G.generals.wei.filter(g => five.slice(0, count).includes(g.name));
      assert(roster.length, count, 'starting roster includes the five generals');
      G.generals.wei = roster;
      isolate('general_ceremony');
      rollEventsV2();
      assert(pending(), count === 4 ? null : 'general_ceremony', 'ceremony minimum');
      if (count === 5) {
        assert(G._pendingEvent.ctx.isWuzi, true, 'Five Elite Generals');
        assert(document.getElementById('eventModal').textContent.includes('五子良将'), true, 'ceremony narrative');
        click(1);
        assert([pending(), G._eventCooldown.general_ceremony, Boolean(G._eventFired.general_ceremony)],
          [null, 18, false], 'defer ceremony');
      }
    }

    for (const mode of ['dry', 'historical', 'ordinary', 'ordinary-miss', 'ai-refuse', 'ai-flood', 'missing']) {
      init();
      const wet = city => {
        const p = CITY_MAP[city.id];
        return hexNeighbors(p.q, p.r).some(n => {
          const t = HEX_TERRAIN[hkey(n.col, n.row)];
          return WATER_TERRAINS.has(t) || t === 'river';
        });
      };
      const ai = mode.startsWith('ai-');
      const fid = ai ? 'shu' : 'wei';
      const city = mode === 'historical' ? G.cities.xiangyang : Object.values(G.cities)
        .find(c => !['xiangyang', 'xiapi'].includes(c.id) && wet(c) === (mode !== 'dry'));
      city.fac = fid === 'wei' ? 'shu' : 'wei';
      Object.assign(city, { pop: 10000, morale: 60, siegeDecay: 0 });
      invalidateCityCache();
      G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
      G.seasonIdx = SEASONS.indexOf('夏');
      const p = CITY_MAP[city.id];
      const tile = hexNeighbors(p.q, p.r).find(n => !isWaterHex(n.col, n.row));
      const army = spawn(fid, city, null, 'siege', { q: tile.col, r: tile.row });
      army.siegeTarget = city.id;
      G.units = [army];
      isolate('flood_siege');
      if (ai) {
        G.factions[fid]._eliminated = false;
        G.factions[fid].ethos.civil = mode === 'ai-refuse' ? -31 : -30;
      }
      Math.random = () => ['ordinary', 'missing', 'ai-refuse', 'ai-flood'].includes(mode) ? 0.19 : 0.25;
      rollEventsV2();
      const shouldPrompt = ['historical', 'ordinary', 'missing'].includes(mode);
      assert(pending(), shouldPrompt ? 'flood_siege' : null, 'flood trigger ' + mode);
      if (shouldPrompt) {
        assert(G._pendingEvent.ctx.hist, mode === 'historical', 'historical narrative context');
        assert(document.getElementById('eventModal').textContent.includes('昔日水淹之法'),
          mode === 'historical', 'flood narrative');
        if (mode === 'missing') delete G.cities[city.id];
        click(0);
      }
      const flooded = ['historical', 'ordinary', 'ai-flood'].includes(mode);
      assert([city.pop, city.morale, city.siegeDecay], flooded ? [9000, 45, 0.4] : [10000, 60, 0],
        'flood settlement ' + mode);
      assert(G._eventCooldown.flood_siege ?? null, flooded || ai ? 24 : null, 'flood cooldown ' + mode);
    }
  });
}

module.exports = { run };
