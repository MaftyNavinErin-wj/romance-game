'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r31-events-personnel', launch, () => {
    const { assert, click, init, isolate } = eventAudit;
    const fid = 'wei';

    function commander(gold) {
      init(fid);
      isolate('gen_overpowered');
      const city = G.cities.ye;
      const general = G.generals[fid].find(g => g.role !== 'ruler' && g.war + g.com > 170 &&
        !getGenMeta(g.name).values.includes('忠义'));
      const { name } = general;
      G.turn = 20;
      G.factions[fid].res.gold = gold;
      G.genLoyalty[name] = G.loyaltyAccum[name] = 70;
      G.genJoinTurn[name] = 9;
      delete G.genPost[name];
      for (const place of Object.values(G.cities)) if (place.prefect === name) place.prefect = null;
      G.units = G.units.filter(unit => unit.fac !== fid);
      const army = createUnit({ fac: fid, spawnCityId: city.id,
        squads: [{ genName: name, type: 'light', troops: 250, maxTroops: 250, morale: 14 }] });
      G.units.push(army);
      rollEventsV2();
      assert(G._pendingEvent, null, 'commander in service for 11 turns is ineligible');
      G.genJoinTurn[name]--;
      return { army, city, name, gain: getGenMeta(name).values.includes('野心') ? 3 : 8 };
    }

    for (const fulfill of [false, true]) {
      const { name, gain } = commander(199);
      rollEventsV2();
      assert(G._pendingEvent?.ctx.genName, name, 'commander qualifies after 12 turns');
      resolveEventChoice(1);
      assert([G._pendingEvent?.def.id, G.genLoyalty[name], G._eventPromises.length],
        ['gen_overpowered', 70, 0], 'recall is disabled when the commander is already in the city');
      click(0);
      assert(G._eventPromises, [{ genName: name, fid, type: 'B3_office',
        promisedAt: 20, deadline: 23, penalty: -12 }], 'appointment terms originate from actual offer');
      const rewarded = 70 + gain;
      assert([G.genLoyalty[name], G.loyaltyAccum[name]], [rewarded, rewarded], 'initial favor applies to both ledgers');
      G.turn = 22;
      checkEventPromises();
      assert(G._pendingEvent?.def.id, '_promise_reminder', 'the palace warns one turn before expiry');
      click(0);
      G.turn = 23;
      let loyalty = rewarded;
      if (fulfill) {
        const used = new Set(getFacPosts(fid).map(({ postDef }) => postDef.name));
        const post = MIL_POSTS.tier3.find(p => !used.has(p.name));
        assert(appointGenPost(name, post.name, fid), true, 'grant a vacant third-tier post on deadline');
        loyalty += POST_APPOINTMENT_LOYALTY;
      }
      checkEventPromises();
      assert([G._eventPromises.length, G.genLoyalty[name]], [fulfill ? 0 : 1, loyalty],
        'deadline remains eligible and the timely appointment clears the pledge');
      G.turn = 24;
      checkEventPromises();
      checkEventPromises();
      if (!fulfill) loyalty -= 12;
      assert([G._eventPromises.length, G.genLoyalty[name], G.loyaltyAccum[name]],
        [0, loyalty, loyalty], 'only an unfulfilled pledge charges a single late penalty');
    }

    {
      const { army, name } = commander(300);
      const enemy = G.cities.xiangyang;
      const enemyHex = CITY_MAP[enemy.id];
      const outside = hexNeighbors(enemyHex.q, enemyHex.r)
        .find(n => !HEX_CITY[hkey(n.col, n.row)] && getHexMoveCost(n.col, n.row, 'light') < 999);
      Object.assign(army, { hq: outside.col, hr: outside.row,
        status: 'siege', siegeTarget: enemy.id, _siegeTurnCount: 2 });
      rollEventsV2();
      assert(G._pendingEvent?.ctx.genName, name, 'commander qualifies while besieging another city');
      click(1);
      assert([army.status, army.siegeTarget, army._siegeTurnCount, army.squads[0].morale,
        G.genLoyalty[name], G.loyaltyAccum[name], G._eventPromises.length],
      ['march', null, 0, 10, 65, 65, 0], 'recall ends siege and sends troops home with morale floor');
      assert([army.hexPath.length > 0, G.cities[army.movePath[0]].fac], [true, fid], 'recall chooses a reachable own city');
    }

    for (const [gold, option, paid] of [[299, 2, 200], [300, 0, 300]]) {
      const { name, gain } = commander(gold);
      const used = new Set(getFacPosts(fid).map(({ postDef }) => postDef.name));
      const post = MIL_POSTS.tier3.find(p => !used.has(p.name));
      assert(appointGenPost(name, post.name, fid), true, 'office holder has a valid initial post');
      const before = G.genLoyalty[name];
      rollEventsV2();
      if (gold === 299) {
        resolveEventChoice(0);
        assert([G._pendingEvent?.def.id, G.factions[fid].res.gold, G.genLoyalty[name]],
          ['gen_overpowered', 299, before], 'cash award refuses an unaffordable choice without partial settlement');
      }
      click(option);
      assert([G.factions[fid].res.gold, G.genLoyalty[name], G.loyaltyAccum[name], G._eventPromises.length],
        [gold - paid, before + (option === 0 ? gain : 5), before + (option === 0 ? gain : 5), 0],
        'the two payouts debit only their own cost and do not create an office pledge');
    }

    for (const [rival, tale] of [['赵云', '校场偶遇'], ['魏延', '威望日隆']]) {
      init('shu');
      isolate('warrior_rivalry');
      const roster = G.generals.shu;
      const rivalName = '关羽';
      G.generals.shu = roster.filter(g => g.role === 'ruler' || g.name === rivalName);
      rollEventsV2();
      assert(G._pendingEvent, null, 'one eligible warrior cannot generate a rivalry');
      const second = roster.find(g => g.name === rival);
      G.generals.shu.push(second);
      if (rival === '魏延') addStatExp(rivalName, 'war', 2 * STAT_GROW_THRESHOLD);
      setIntimacy(rivalName, rival, 50);
      rollEventsV2();
      assert(G._pendingEvent, null, 'intimacy of 50 exceeds upper limit for rivalry');
      setIntimacy(rivalName, rival, 49);
      G.genLoyalty[rivalName] = G.loyaltyAccum[rivalName] = 2;
      G.genLoyalty[rival] = G.loyaltyAccum[rival] = 80;
      rollEventsV2();
      assert(document.getElementById('eventModal').textContent.includes(tale), true,
        'the real warrior pair chooses the expected narration by strength gap');
      click(1);
      assert([getIntimacy(rivalName, rival), G.genLoyalty[rivalName], G.loyaltyAccum[rivalName],
        G.genLoyalty[rival], G.loyaltyAccum[rival], G._eventCooldown.warrior_rivalry],
      [54, 0, 0, 77, 77, 24], 'reprimand improves relations and floors both loyalty ledgers');
    }
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
