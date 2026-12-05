'use strict';

const assert = require('node:assert/strict');
const { launchGame, start214ShuViaClicks } = require('./visual_common');

async function prepareAlert(page, stock) {
  await page.evaluate(stock => {
    G.resupplyOn = true;
    G.supplyLines = {};
    G.foodAlertCards = [];
    G.transfers = [];
    G.logs = G.logs.filter(entry => !entry.msg.includes('夷陵→汉中'));
    for (const city of Object.values(G.cities)) {
      if (city.fac === 'shu') city.transferCD = 6;
    }
    Object.assign(G.cities.yiling, { storage: stock, transferCD: 0 });
    Object.assign(G.cities.hanzhong, { storage: 0, transferCD: 0 });
    checkResupply();
  }, stock);
}

async function observeShipment(page, stock, label) {
  const shipment = await page.evaluate(stock => {
    const from = G.cities.yiling;
    const to = G.cities.hanzhong;
    const sent = stock - from.storage;
    const queued = G.transfers.map(t => [t.from, t.to, t.amount, t.turnsLeft]);
    const cooldown = from.transferCD;
    const line = G.supplyLines.hanzhong?.fromId || null;
    const logs = G.logs.map(entry => entry.msg).filter(msg => msg.includes('夷陵→汉中 调粮'));
    const arrivals = [];
    for (let i = 0; i < 3; i++) {
      const before = to.storage;
      processTransfers();
      arrivals.push(to.storage - before);
    }
    const received = to.storage;
    return {
      source: from.storage, sent, received, loss: sent - received, queued, cooldown, line, logs,
      arrivals, remaining: G.transfers.length,
    };
  }, stock);
  console.log(`${label}: 夷陵 ${stock} → ${shipment.source}，实发 ${shipment.sent}，`
    + `入库 ${shipment.arrivals.join('/')}，途损 ${shipment.loss}，在途 ${shipment.remaining}`);
  return shipment;
}

function assertShipment(shipment, { source, sent, received, loss, line = null, logCount = 0 }) {
  const { logs, ...actual } = shipment;
  assert.deepEqual(actual, {
    source, sent, received, loss, line,
    queued: sent > 0 ? [['yiling', 'hanzhong', received, 2]] : [],
    cooldown: sent > 0 ? 6 : 0,
    arrivals: [0, received, 0],
    remaining: 0,
  });
  assert.equal(logs.length, logCount);
  for (const log of logs) assert.ok(log.includes(`调粮${sent}石`), log);
}

async function nextLineShipment(page, stock) {
  await page.evaluate(stock => {
    G.logs = G.logs.filter(entry => !entry.msg.includes('夷陵→汉中'));
    G.cities.hanzhong.storage = 0;
    G.cities.yiling.storage = stock;
    while (G.cities.yiling.transferCD > 0) processTransfers();
    checkResupply();
  }, stock);
}

async function run() {
  const { browser, page, consoleCollector } = await launchGame('grain_transfer');
  try {
    await start214ShuViaClicks(page);
    const once = page.locator('#foodAlerts [onclick="confirmFAOnce(\'hanzhong\')"]');
    const long = page.locator('#foodAlerts [onclick="confirmFALong(\'hanzhong\')"]');

    await prepareAlert(page, 430);
    const lowPreview = await once.locator('../..').textContent();
    await once.click();
    const onceLow = await observeShipment(page, 430, '仅此一次，低库存');

    await prepareAlert(page, 430);
    await long.click();
    const longLow = await observeShipment(page, 430, '长期补给，首单低库存');

    await nextLineShipment(page, 430.5);
    const lineLow = await observeShipment(page, 430.5, '长期补给，续单低库存');
    await nextLineShipment(page, 0);
    const lineEmpty = await observeShipment(page, 0, '长期补给，空仓');
    await nextLineShipment(page, 1000);
    const lineFull = await observeShipment(page, 1000, '长期补给，补货后');

    await prepareAlert(page, 430);
    await page.evaluate(() => { G.cities.yiling.storage = 0; });
    await once.click();
    const onceEmpty = await observeShipment(page, 0, '仅此一次，点确认前耗空');

    await prepareAlert(page, 1000);
    const fullPreview = await once.locator('../..').textContent();
    await once.click();
    const onceFull = await observeShipment(page, 1000, '仅此一次，库存充足');

    await prepareAlert(page, 430);
    await page.evaluate(() => aiDoTransfer('shu'));
    const aiLow = await observeShipment(page, 430, 'AI 调粮，低库存');

    const low = { source: 0, sent: 430, received: 404, loss: 26 };
    const empty = { source: 0, sent: 0, received: 0, loss: 0 };
    const full = { source: 356, sent: 644, received: 605, loss: 39 };
    console.log('#28 告急卡预览', lowPreview.replace(/\s+/g, ' ').trim(), fullPreview.replace(/\s+/g, ' ').trim());
    assert.match(lowPreview, /途损6%.*?调430石→实收404石，2旬抵达/s);
    assert.match(fullPreview, /途损6%.*?调644石→实收605石，2旬抵达/s);
    assertShipment(onceLow, { ...low, logCount: 1 });
    assertShipment(longLow, { ...low, line: 'yiling', logCount: 1 });
    assertShipment(lineLow, { ...low, sent: 430.5, loss: 26.5, line: 'yiling' });
    assertShipment(lineEmpty, { ...empty, line: 'yiling' });
    assertShipment(lineFull, { ...full, line: 'yiling' });
    assertShipment(onceEmpty, empty);
    assertShipment(onceFull, { ...full, logCount: 1 });
    assertShipment(aiLow, { ...low, logCount: 2 });
    const errors = consoleCollector.issues.filter(issue =>
      issue !== '[console.error] Failed to load resource: net::ERR_NAME_NOT_RESOLVED');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
