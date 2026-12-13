'use strict';

const { launchGame } = require('../visual_common');

async function auditEvent(name, launch, audit) {
  const { browser, page, consoleCollector } = await launch(name, context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '', contentType: 'text/css' })));
  try {
    await page.evaluate(() => {
      const assert = (actual, expected, label) => {
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
          throw new Error(`${label}: got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
        }
      };
      window.eventAudit = {
        assert,
        init(fid = 'wei', scenario = '214') {
          G.playerFac = fid;
          initGame(scenario);
          G._pendingEvent = null;
          _fastForward = false;
          Math.random = () => 0;
        },
        def: id => EVENT_DEFS.find(event => event.id === id),
        isolate(id) {
          G._eventCooldown = Object.fromEntries(EVENT_DEFS.filter(event => event.id !== id)
            .map(event => [event.id, 100]));
          G._eventCatCooldown = {};
          for (const faction of getScenarioFactions()) G.factions[faction]._eliminated = faction !== G.playerFac;
        },
        show(id, ctx, fid = G.playerFac) {
          const def = EVENT_DEFS.find(event => event.id === id);
          const event = { def, ctx: { ...ctx, fid }, fid, forPlayer: true };
          _showEventToPlayer(event);
          return event;
        },
        click(index) {
          const option = document.querySelector(`#eventModal [onclick="resolveEventChoice(${index})"]`);
          if (!option) throw new Error(`Choice ${index} was not rendered`);
          option.click();
        },
        close() {
          G._pendingEvent = null;
          G._eventQueue = [];
          document.getElementById('eventModal').style.display = 'none';
        },
      };
    });
    await page.evaluate(audit);
    consoleCollector.assertClean();
    console.log(`PASS ${name}`);
  } finally {
    await browser.close();
  }
}

module.exports = { auditEvent };
