'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page } = await launchGame('r8-ai-orders');
  try {
    await start214ShuDirect(page);
    const rejected = await page.evaluate(()=>{
      const snapshot=()=>JSON.stringify([G.factions.wei.res,G.diplo]);
      const initial=snapshot();
      return [[0,4,'2',null].map(level=>_execDiploGift('wei',{target:'shu',level})),snapshot()===initial];
    });
    assert.deepEqual(rejected,[[false,false,false,false],true]);
    const result = await page.evaluate(() => {
      const fid = 'wei', target = 'shu';
      const fac = G.factions[fid];
      const run = (type, fields = {}) => executeClaudeActions(fid, [{ type, ...fields }]).executed;
      const unit = G.units.find(u => u.fac === fid);
      const army_leader = unit.squads[0].genName;
      const location = G.cities.xuchang;
      const { q, r } = CITY_MAP[location.id];
      Object.assign(unit, { hq: q, hr: r, status: 'siege', siegeTarget: 'chengdu', _siegeTurnCount: 4,
        mobilizingTurns: 0, campMobilizeTurns: 0 });
      const cancelled = run('cancel_siege', { army_leader });
      const released = [unit.status, unit.siegeTarget, unit._siegeTurnCount];
      const repeatSiege = run('cancel_siege', { army_leader });
      const destination = Object.values(CITY_MAP).find(city => city.id !== location.id &&
        hexAstar(unit.hq, unit.hr, city.q, city.r, getMainTroopType(unit), fid)?.path.length > 1);
      const marched = run('attack', { army_leader, target_city: destination.id });
      const march = { destination: unit.movePath.at(-1), role: unit._aiRole, path: unit.hexPath.length };
      const forest = Object.keys(HEX_TERRAIN).find(key => HEX_TERRAIN[key] === 'forest').split(',').map(Number);
      [unit.hq, unit.hr] = forest;
      const ambushed = run('set_ambush', { army_leader });
      const ambush = [unit.status, unit.hexPath.length];
      const cancelledAmbush = run('cancel_special', { army_leader });
      const halted = unit.status;
      Object.assign(unit, { hq: q, hr: r, status: 'garrison' });
      const beforePop = location.pop;
      const troops = getUnitTroops(unit);
      const disbanded = run('disband', { army_leader });
      const disband = [G.units.some(u => u.id === unit.id), location.pop - beforePop];

      const generals = G.generals[fid].filter(g => g.role !== 'ruler' && !G.genPost[g.name] &&
        !hasChangedDutyThisTurn(g.name) && fac.strategist !== g.name);
      const [strategist, official] = generals;
      const rival = G.generals[target].find(g => g.role !== 'ruler' && g.name !== G.factions[target].strategist);
      const foreignStrategist = run('set_strategist', { general: rival.name });
      const installed = run('set_strategist', { general: strategist.name });
      const selected = fac.strategist;
      const repeatStrategist = run('set_strategist', { general: strategist.name });
      const slots = getPostSlots(fid);
      const occupied = G.generals[fid].map(g => ALL_POSTS.find(p => p.name === G.genPost[g.name])).filter(Boolean);
      const post = ALL_POSTS.find(p => slots[p.track][3 - p.tier] >
        occupied.filter(office => office.track === p.track && office.tier === p.tier).length);
      G.genMerit[official.name] = post.merit;
      const appointed = run('appoint_post', { general: official.name, post: post.name });
      const repeatAppoint = run('appoint_post', { general: official.name, post: post.name });

      G.recruitableGens[rival.name] = { fid: target };
      fac.res.gold = 10000;
      G.genLoyalty[rival.name] = 20;
      const stale = run('poach', { general: rival.name });
      const afterStale = fac.res.gold;
      G.turn = 12;
      G.genJoinTurn[rival.name] = 1;
      G.genLoyalty[rival.name] = 35;
      fac.res.gold = 10000;
      const topStat = Math.max(rival.com, rival.war, rival.int, rival.pol, rival.cha);
      const poachCost = Math.floor((topStat >= 90 ? 3000 : 1500) * (1 + getTechEffect(fid, 'poachCostMult')));
      Math.random = () => 0;
      const poached = run('poach', { general: rival.name });
      const recruit = [fac.res.gold, _genInFac(rival.name, fid), _genInFac(rival.name, target),
        G.genJoinSource[rival.name], typeof G.recruitableGens[rival.name]];
      const early = run('enthrone');
      G.turn = 24;
      G.reputation[fid] = 60;
      fac.ethos.mandate = 29;
      const opposed = run('enthrone');
      fac.ethos.mandate = 40;
      const enthroned = run('enthrone');
      return { stale, afterStale, cancelled, released, repeatSiege, marched, march, dest: destination.id, ambushed, ambush,
        cancelledAmbush, halted, disbanded, disband, troops, foreignStrategist, installed, selected,
        strategist: strategist.name, repeatStrategist, appointed, post: post.name,
        officialPost: G.genPost[official.name], repeatAppoint, poachCost, poached, recruit,
        early, opposed, enthroned, identity: getFactionIdentity(fid).type };
    });
    assert.deepEqual([result.cancelled, result.repeatSiege, result.released], [1, 0, ['halt', null, 0]]);
    assert.equal(result.marched, 1);
    assert.equal(result.march.destination, result.dest);
    assert.equal(result.march.role, 'attack');
    assert.ok(result.march.path > 0);
    assert.deepEqual([result.ambushed, result.ambush, result.cancelledAmbush, result.halted],
      [1, ['ambush', 0], 1, 'halt']);
    assert.deepEqual([result.disbanded, result.disband], [1, [false, Math.floor(result.troops * 0.6)]]);
    assert.deepEqual([result.foreignStrategist, result.installed, result.selected, result.repeatStrategist],
      [0, 1, result.strategist, 0]);
    assert.deepEqual([result.appointed, result.officialPost, result.repeatAppoint], [1, result.post, 0]);
    assert.deepEqual([result.stale, result.afterStale], [0, 10000]);
    assert.deepEqual([result.poached, result.recruit], [1, [10000 - result.poachCost, true, false, 'poach', 'undefined']]);
    assert.deepEqual([result.early, result.opposed, result.enthroned, result.identity], [0, 0, 1, 'emperor']);
    console.log('PASS AI military orders, appointments, poaching and enthronement update game state');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
