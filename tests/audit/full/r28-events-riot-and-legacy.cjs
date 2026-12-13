'use strict';

const { auditEvent } = require('../event-branches.cjs');
const { launchGame } = require('../../visual_common');

function run(launch = launchGame) {
  return auditEvent('r28-events-riot-and-legacy', launch, async () => {
    const { assert, click, init, show } = eventAudit;
    init();
    const fid = 'wei';
    const city = G.cities.ye;
    const other = Object.values(G.cities).find(c => c.fac === fid && c !== city);
    const silentlyRiot = Object.values(G.cities).find(c => c.fac === 'wu');
    G.turn = 40;
    for (const target of [city, other, silentlyRiot]) {
      Object.assign(target, { morale: 17, garrison: 300, pop: 10001, gentry: 29 });
      target.counties.forEach(c => { c.loyalty = 29; });
      const ctx = { city: target, localGentryGens: [], fid: target.fac };
      if (target.fac === fid) {
        show('gentry_unrest', ctx);
        click(2);
      } else {
        eventAudit.def('gentry_unrest').choices(ctx)[2].effect();
      }
    }
    const cityPromises = G._eventPromises.slice();
    assert(cityPromises.map(p => [p.fid, p._c4data.cityId, p.deadline]),
      [[fid, city.id, 46], [fid, other.id, 46], ['wu', silentlyRiot.id, 46]], 'distinct civil promises');
    G.turn = 45;
    other.fac = 'wu';
    checkEventPromises();
    const evt = G._pendingEvent;
    assert([evt?.def.id, evt?.ctx.genName, G._eventQueue.length, G._eventPromises.length],
      ['_promise_reminder', city.name, 0, 2], 'lost city cancels pledge, AI city does not alert player');
    assert(evt.ctx.reminderText.includes(city.name), true, 'reminder describes affected city');
    const id = '_promise_reminder';
    const legacy = (name, contextFac = fid, eventFac = fid) => ({ def: { id }, fid: eventFac, ctx: { fid: contextFac, genName: name } });
    const restored = _restoreSavedEvent(legacy(city.name));
    assert([restored?.ctx.reminderText, restored?.def.id], [evt.ctx.reminderText, id], 'legacy name resolves a unique current pledge');
    for (const rejected of [legacy(other.name), legacy(city.name, 'wu'), legacy(city.name, fid, 'wu')]) {
      assert(_restoreSavedEvent(rejected), null, 'legacy reminder rejects stale or foreign record');
    }
    click(0);
    G.turn = 47;
    checkEventPromises();
    assert([city.garrison, city.morale, city.pop, city.gentry, city.counties.every(c => c.loyalty === 0)],
      [0, 0, 9500, 0, true], 'expiration is applied to counties and resources');
    assert([silentlyRiot.garrison, silentlyRiot.morale, silentlyRiot.pop, G._eventQueue.length, G._eventPromises.length],
      [0, 0, 9500, 0, 0], 'AI riot effects do not add a second notice');
    const notice = G._pendingEvent;
    assert([notice?.def.id, notice?.ctx.cityId], ['_c4_riot', city.id], 'player sees the riot');
    const saved = JSON.parse(_serializeG())._pendingEvent;
    const rehydrated = _restoreSavedEvent(saved);
    assert([rehydrated?.def.id, rehydrated?.ctx.cityId], ['_c4_riot', city.id], 'riot round-trip reconstructs original city');
    for (const rejected of [
      { ...saved, fid: 'wu' },
      { ...saved, ctx: { ...saved.ctx, fid: 'wu' } },
      { ...saved, ctx: { ...saved.ctx, cityId: 'removed-city' } },
    ]) assert(_restoreSavedEvent(rejected), null, 'foreign or missing riot target rejected');
    click(0);
    assert(G._pendingEvent, null, 'notice acknowledgement');
  });
}

module.exports = { run };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
