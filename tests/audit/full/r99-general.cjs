'use strict';
const assert = require('node:assert/strict');
const { battleCase } = require('../r20-battle-fixture.cjs');

const run = battleCase('r99-general', async page => {
  const result = await page.evaluate(() => {
    const fid = 'wei';
    const officer = G.generals[fid].find(g => g.role !== 'ruler' && g.apt &&
      Object.entries(g.apt).some(([type, grade]) => TROOP_TYPES[type] &&
        !TROOP_TYPES[type].baseType && APT_GROW_THRESHOLD[grade]));
    const [type, grade] = Object.entries(officer.apt).find(([type, grade]) =>
      TROOP_TYPES[type] && !TROOP_TYPES[type].baseType && APT_GROW_THRESHOLD[grade]);
    const threshold = APT_GROW_THRESHOLD[grade];
    G.genAptExp[officer.name] = {};
    const below = addAptExp(officer.name, type, (threshold - 1) / (1 + getTechEffect(fid, 'aptExpMult')));
    const unchanged = officer.apt[type] === grade;
    const crossed = addAptExp(officer.name, type, 2);
    const aptitude = [below, unchanged, crossed, officer.apt[type] === APT_GRADES[APT_GRADES.indexOf(grade) + 1]];

    const factionLabels = ['noble', 'gentry'].map(origin => {
      const match = Object.entries(G.generals).flatMap(([fac, roster]) =>
        roster.map(g => ({ fac, g }))).find(({ fac, g }) => g.role !== 'ruler' &&
          GEN_TAGS[g.name]?.origin === origin && !_isClanRoyalty(g.name, fac));
      const { fac, g: { name } } = match;
      G.genJoinSource[name] = 'founding';
      const tags = GEN_TAGS[name];
      const label = origin === 'noble' ? 'noble' :
        tags.clique === 'dongzhou' ? 'gentry_dongzhou' :
        tags.clique === 'huaisi' ? 'gentry_huaisi' : STATE_TO_GENTRY_FAC[tags.state] || 'gentry_zhongyuan';
      const founding = getGenFactions(name, fac);
      G.genJoinSource[name] = 'member';
      return [founding, getGenFactions(name, fac), label];
    });

    const lossRoster = G.generals[fid];
    for (const general of lossRoster) {
      G.genLoyalty[general.name] = G.loyaltyAccum[general.name] = 80;
    }
    const logsBefore = G.logs.length;
    applyLoyaltyEvent(fid, 'battle_loss', { lostRatio: 0.5 });
    const battleLoss = lossRoster.every(g => {
      const expected = g.role === 'ruler' ? 80 : getGenMeta(g.name).values?.includes('忠义') ? 78 : 76;
      return G.genLoyalty[g.name] === expected && G.loyaltyAccum[g.name] === expected;
    }) && G.logs.length === logsBefore + 1;

    const name = officer.name;
    G.turn = 20;
    G.genJoinTurn[name] = 12;
    G.genLoyalty[name] = 30;
    checkLoyaltyThresholds();
    const protectedFromPoach = !G.recruitableGens[name];
    G.turn++;
    checkLoyaltyThresholds();
    const available = getPoachableRecord(name, 'shu')?.since === G.turn;
    const ownFactionBlocked = getPoachableRecord(name, fid) === null;
    G.genLoyalty[name] = getPoachLoyaltyThreshold(name, fid);
    checkLoyaltyThresholds();
    const recovered = !G.recruitableGens[name] && G.generals[fid].includes(officer);

    const existingWild = getWildGenDef(name);
    const oldPool = Object.keys(GEN_MAP).filter(n => n !== name).slice(0, WILD_POOL_SIZE);
    G.wildPool = [...oldPool];
    G.factions[fid].strategist = name;
    G.genLoyalty[name] = 24;
    const unit = battleFixture.army(fid, name, 100);
    battleFixture.stage(unit);
    G.selUnitId = unit.id;
    checkLoyaltyThresholds();
    const wild = getWildGenDef(name);
    const departure = [
      !G.generals[fid].includes(officer), G.units.length === 0, G.selUnitId === null,
      G.factions[fid].strategist === null, wild.defectedFrom === fid, wild.minTurn === G.turn,
      G.wildPool.length === WILD_POOL_SIZE, !G.wildPool.includes(oldPool[0]),
      G.wildPool.at(-1) === name, existingWild ? wild === existingWild : wild !== officer,
    ];

    const resources = G.factions[fid].res;
    resources.gold = 2000;
    battleFixture.roll(0);
    const hired = _doRecruitWild(name, fid, true);
    const hiredRoster = G.generals[fid].filter(g => g.name === name);
    const retainedAptitude = hiredRoster[0]?.apt[type] === officer.apt[type];
    const recruitment = [hired, resources.gold, hiredRoster.length, retainedAptitude];
    G.turn += 9;
    G.genLoyalty[name] = 24;
    checkLoyaltyThresholds();
    const secondDeparture = [
      getWildGenDef(name) === wild, wild.defectedFrom === fid, wild.defectedTurn === G.turn,
      wild.minTurn === G.turn, G.wildPool.filter(n => n === name).length === 1,
    ];

    const wu = G.generals.wu;
    const transfer = wu.find(g => g.role !== 'ruler');
    const transferred = transfer.name;
    G.genMerit[transferred] = 19;
    G.factions.wu.strategist = transferred;
    const origApt = transfer.apt;
    surrenderGen(transferred, fid);
    const incoming = G.generals[fid].filter(g => g.name === transferred);
    const surrender = [
      incoming.length, G.generals.wu.some(g => g.name === transferred),
      G.factions.wu.strategist, GEN_MAP[transferred] === incoming[0],
      !origApt || incoming[0].apt !== origApt, G.genJoinSource[transferred],
      G.genJoinTurn[transferred] === G.turn, G.genMerit[transferred],
    ];

    const ruler = G.generals[fid].find(g => g.role === 'ruler').name;
    const ceremony = ceremonyCandidates(fid, [ruler, transferred, transferred, name]);
    const minister = Object.keys(GEN_CLASS).find(n => GEN_CLASS[n].includes('minister'));
    const commanders = Object.keys(GEN_CLASS).filter(n => n !== minister && GEN_CLASS[n].includes('commander')).slice(0, 2);
    const ministerSquad = { genName: minister, _classChoice: 'minister' };
    const commanderSquads = commanders.map(genName => ({ genName, _classChoice: 'commander' }));
    const classes = [[], commanderSquads.slice(0, 1), commanderSquads].map(squads => {
      const buffs = getUnitClassBuffs({ squads: [ministerSquad, ...squads] });
      return [buffs.ministers, buffs.morale, buffs.supplyRange, buffs.cmdConflict];
    });
    return {
      aptitude, factionLabels, battleLoss, loyalty: [protectedFromPoach, available, ownFactionBlocked, recovered],
      departure, recruitment, secondDeparture, surrender, ceremony, transferred, classes,
    };
  });

  console.log(JSON.stringify(result));
  assert.deepEqual(result.aptitude, [false, true, true, true]);
  for (const [founding, member, label] of result.factionLabels) {
    assert.deepEqual(founding, ['founding', label]);
    assert.deepEqual(member, [label]);
  }
  assert.equal(result.battleLoss, true);
  assert.deepEqual(result.loyalty, [true, true, true, true]);
  assert.deepEqual(result.departure, Array(10).fill(true));
  assert.deepEqual(result.recruitment, [true, 500, 1, true]);
  assert.deepEqual(result.secondDeparture, Array(5).fill(true));
  assert.deepEqual(result.surrender, [1, false, null, true, true, 'capture', true, 9]);
  assert.deepEqual(result.ceremony, { allCands: [result.transferred], isWuhu: false, isWuzi: false });
  assert.deepEqual(result.classes, [[1, 0, 1, false], [1, 5, 2, false], [1, 0, 1, true]]);
});
module.exports = { run };
