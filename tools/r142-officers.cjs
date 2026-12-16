'use strict';

const { battleCase } = require('../tests/audit/r20-battle-fixture.cjs');

const run = battleCase('r142-officers', async page => {
  await page.evaluate(() => {
    const check = (value, label) => { if (!value) throw Error(label); };
    const fid = G.playerFac;
    const ruler = G.generals[fid].find(g => g.role === 'ruler');
    const members = G.generals[fid].filter(g => g.role !== 'ruler');

    // The real class chooser's four valid labels all produce a preview.
    for (const cls of Object.keys(CLASS_META)) {
      const name = Object.keys(GEN_CLASS).find(who => GEN_CLASS[who].includes(cls));
      check(name, 'missing officer class ' + cls);
      check(genClassBuffsHtml(name, cls).includes('rm-buffs'), 'empty preview for ' + cls);
      if (cls === 'minister') {
        check(getUnitClassBuffs({ squads: [{ genName: name, _classChoice: cls }] }).supplyRange === 1,
          'minister supplies one extra hex');
      }
    }

    // Forward- or stale-definition state: the research record still completes without experience.
    G.units = [];
    const tech = G.factions[fid]._tech;
    const current = tech.current;
    const unknownTech = '__r142_missing_tech__';
    const xp = JSON.stringify(G.genStatExp);
    tech.current = { techId: unknownTech, genName: members[0].name, turnsLeft: 1 };
    processTechResearch();
    check(tech.current === null && tech.researched.has(unknownTech), 'stale technology completion');
    check(JSON.stringify(G.genStatExp) === xp, 'undefined technology awarded experience');
    tech.researched.delete(unknownTech);
    tech.current = current;

    // A stale roster can still carry an office for its ruler. The guard skips faction events.
    const post = ALL_POSTS.find(p => p.tier === 1 && p.track === 'mil');
    const savedPosts = G.genPost;
    const savedTrigger = triggerFactionEvent;
    let officerEvents = 0;
    try {
      G.genPost = {};
      triggerFactionEvent = (...args) => {
        officerEvents++;
        return savedTrigger(...args);
      };
      check(appointGenPost(ruler.name, post.name, fid), 'fixture office assignment');
      check(dismissGenPost(ruler.name, fid, true), 'stale ruler office clears');
      check(!G.genPost[ruler.name] && officerEvents === 0, 'no party event for ruler');
    } finally {
      triggerFactionEvent = savedTrigger;
      G.genPost = savedPosts;
    }

    // Legacy/overcapacity ledger; the valid cap is one tier-1 office per track at most.
    const originalRoll = Math.random;
    try {
      Math.random = () => 0;
      G.genPost = Object.fromEntries(members.slice(0, 5).map(g => [g.name, post.name]));
      check(Object.keys(G.genPost).length === 5, 'five military proposers required');
      const proposals = _generateCourtProposals(fid);
      check(proposals.length === COURT_PROPOSALS_MIL.length, 'stop when proposals run out');
      check(new Set(proposals.map(p => p.proposal.id)).size === proposals.length, 'no repeated proposals');
    } finally {
      Math.random = originalRoll;
      G.genPost = savedPosts;
    }

    // Recruit with no ruler in the roster, then re-use the existing wild definition on departure.
    const wild = Object.values(G._wildGenDefs).find(g => getGenMeta(g.name).clan);
    check(wild, 'a clan-tagged wild officer is required');
    G.generals[fid] = members;
    G.factions[fid].res.gold = 2000;
    G.wildPool = [wild.name];
    Math.random = () => 0;
    try {
      check(_doRecruitWild(wild.name, fid, true), 'rulerless roster recruitment');
    } finally {
      Math.random = originalRoll;
    }
    const recruit = G.generals[fid].find(g => g.name === wild.name);
    check(recruit && G.genJoinSource[wild.name] === 'recruit', 'recruit joined active roster');
    check(!G.genChronicle[wild.name].join('').includes('\u5b97\u4eb2'), 'no kinship without ruler');
    _removeGeneralToWild(fid, recruit);
    check(getWildGenDef(wild.name) === wild && wild.defectedFrom === fid &&
      wild.defectedTurn === G.turn && G.wildPool.includes(wild.name), 'existing wild definition is reused');
  });
});

module.exports = { run };
