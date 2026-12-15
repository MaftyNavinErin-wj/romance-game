'use strict';

const { auditEvent } = require('../event-branches.cjs');

function run(launch) {
  return auditEvent('r91-event', launch, async () => {
    const { assert, click, def, init } = eventAudit;
    const prompt = () => [
      G._pendingEvent?.def.id ?? null,
      G._eventQueue.map(event => event.def.id),
      document.getElementById('eventModal').style.display === 'flex',
    ];
    const flushQueue = () => new Promise(resolve => setTimeout(resolve, 180));


    for (const kind of ['flood_siege', 'lure_ambush']) {
      for (const placement of ['active', 'queued']) {
        for (const replay of [false, true]) {
          const changes = kind === 'lure_ambush' ? ['none', 'capture', 'hidden'] : ['none', 'capture'];
          for (const change of changes) {
            const stale = change !== 'none';
            init();
            const queued = placement === 'queued';
            const allowed = queued ? ['plague', kind] : [kind];
            G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(event => !allowed.includes(event.id))
              .map(event => [event.id, 100]));
            G._eventCatCooldown = {};
            G.seasonIdx = SEASONS.indexOf('夏');
            const forests = Object.entries(HEX_TERRAIN).filter(([, terrain]) => terrain === 'forest')
              .map(([key]) => hparse(key));
            const nearbyForest = cell => forests.find(p => hexDist(cell.q, cell.r, p.col, p.row) <= 4);
            const city = kind === 'flood_siege' ? G.cities.xiangyang
              : Object.values(G.cities).find(place => place.fac === 'shu' && !place.isCapital &&
                nearbyForest(CITY_MAP[place.id]));
            Object.assign(city, { fac: 'shu', pop: 10000, morale: 60, siegeDecay: 0, garrison: 0 });
            invalidateCityCache();
            G.diplo['wei-shu'].status = G.diplo['shu-wei'].status = 'enemy';
            const cell = CITY_MAP[city.id];
            const forest = nearbyForest(cell) ?? { col: cell.q, row: cell.r };
            const spawn = (fac, genName, troops, status, hq, hr) => Object.assign(createUnit({
              fac, spawnCityId: city.id,
              squads: [{ genName, troops, maxTroops: troops, morale: 100, type: 'heavy' }],
            }), { status, hq, hr, mobilizingTurns: 0 });
            const siegeTile = hexNeighbors(cell.q, cell.r).find(p =>
              !isWaterHex(p.col, p.row) && (p.col !== forest.col || p.row !== forest.row));
            const attacker = spawn('wei', '张辽', 18000, 'siege', siegeTile.col, siegeTile.row);
            attacker.siegeTarget = city.id;
            const enemyTile = change === 'hidden'
              ? forests.find(p => {
                const distance = hexDist(forest.col, forest.row, p.col, p.row);
                return distance >= 2 && distance <= 4;
              })
              : { col: cell.q, row: cell.r };
            const enemy = spawn('shu', change === 'hidden' ? '马谡' : null, 1,
              change === 'hidden' ? 'halt' : 'garrison', enemyTile.col, enemyTile.row);
            const advisor = spawn('wei', '曹仁', 5000, 'halt', forest.col, forest.row);
            G.units = kind === 'lure_ambush' ? [attacker, enemy, advisor] : [attacker, enemy];
            G.fog.wei[hkey(enemy.hq, enemy.hr)] = FOG_VISIBLE;
            const initial = queued ? ['plague', [kind], true] : [kind, [], true];
            rollEventsV2();
            assert(prompt(), initial, 'the real roll puts the event in position: ' + kind);

            if (change === 'hidden') {
              assert(_execSetAmbush('shu', { leader: '马谡' }), true, 'AI executes the ambush order');
              assert(isEnemyAmbushHidden(enemy), true, 'the live enemy becomes hidden');
            }
            if (change === 'capture') {
              const report = resolveSiegeBattle([attacker], [enemy], city, city.name);
              assert([report.atkWins, city.fac], [true, 'wei'], 'the real siege transfers the event city');
              assert(G.units.some(unit => unit.id === enemy.id && getUnitTroops(unit) > 0), false,
                'the same battle removes the target army or leaves it with zero troops');
            }

            const state = () => {
              const liveCity = G.cities[city.id];
              const liveAdvisor = G.units.find(unit => unit.id === advisor.id);
              return [liveCity.pop, liveCity.morale, liveCity.siegeDecay,
                liveAdvisor?.status ?? null, Boolean(liveAdvisor?._advisedAmbush),
                G._eventCooldown[kind] ?? null];
            };

            if (replay) {
              assert(await saveToSlot(1), true, 'save the rolled event');
              assert(await loadFromSlot(1), true, 'load the rolled event and battle result');
              assert(prompt(), stale
                ? (queued ? ['plague', [], true] : [null, [], false])
                : initial, 'restored prompt and queue validity: ' + kind);
            }

            const category = def(kind).category;
            const logCount = () => G.logs.filter(item => item.msg.includes(def(kind).name + '——')).length;
            const eventLedger = () => [G._eventCatCooldown[category] ?? null, logCount()];
            const before = state();
            const beforeLedger = eventLedger();
            if (queued) {
              click(0);
              await flushQueue();
              assert(prompt(), stale ? [null, [], false] : [kind, [], true],
                'the queue advances past an invalidated event: ' + kind);
            }
            if (G._pendingEvent?.def.id === kind) click(0);
            const after = state();
            const expected = stale ? before : kind === 'flood_siege'
              ? [before[0] - Math.floor(before[0] * 0.1), before[1] - 15, before[2] + 0.4, null, false, 24]
              : [before[0], before[1], before[2], 'ambush', true, 8];
            assert(after, expected, 'settlement: ' + JSON.stringify({ kind, placement, replay, change }));
            assert(prompt(), [null, [], false], 'event modal and queue are clear');
            assert(eventLedger(), stale ? beforeLedger : [EVENT_CAT_COOLDOWN, beforeLedger[1] + 1],
              'category cooldown and decision log: ' + kind);
          }
        }
      }
    }

  });
}

module.exports = { run };
