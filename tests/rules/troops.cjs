'use strict';

const assert = require('node:assert/strict');
const { launchGame } = require('../visual_common');

const clickAction = (page, action) => page.locator(`[onclick="${action}"]:visible`).first().click();

async function clickHex(page, col, row) {
  const point = await page.evaluate(([q, r]) => {
    const svg = document.getElementById('mapSvg');
    const center = hexToPixel(q, r);
    const point = svg.createSVGPoint();
    point.x = center.x * _mapScale + _mapTx;
    point.y = center.y * _mapScale + _mapTy;
    const screen = point.matrixTransform(svg.getScreenCTM());
    if (G.selUnitId) {
      for (const dy of [0, 2, -2, 4, -4, 6, -6]) {
        for (const dx of [0, 2, -2, 4, -4, 6, -6]) {
          const x = screen.x + dx;
          const y = screen.y + dy;
          const { mx, my } = svgEventCoords({ clientX: x, clientY: y });
          const hex = pixelToHex(mx, my);
          const target = document.elementFromPoint(x, y);
          if (hex.col === q && hex.row === r && svg.contains(target) &&
              !target?.closest('.unit-g,.city-g')) return [x, y];
        }
      }
    }
    return [screen.x, screen.y];
  }, [col, row]);
  await page.waitForFunction(([x, y]) => document.elementFromPoint(x, y)?.closest('#mapSvg'), point);
  await page.mouse.click(...point);
}

async function advance(page) {
  const turn = await page.evaluate(() => G.turn);
  await page.locator('#btnTurn').click();
  await page.waitForFunction(t => G.turn === t + 1 && !document.getElementById('btnTurn').disabled, turn);
  const choices = page.locator('#eventModalBody [onclick^="resolveEventChoice"]:visible');
  for (let count = 0; count < 12; count++) {
    if (!await page.evaluate(() => !!G._pendingEvent || G._eventQueue.length > 0)) return;
    await choices.first().waitFor();
    const defer = (await choices.allTextContents()).findIndex(label => /暂缓|不干涉/.test(label));
    await choices.nth(defer < 0 ? 0 : defer).click();
  }
  assert.fail('推进后仍有未处理的事件');
}

const snapshot = page => page.evaluate(() => {
  const u = G.units.find(unit => unit.fac === 'wei' && unit.squads[0]?.genName === '贾诩');
  const s = u?.squads[0];
  return {
    turn: G.turn, gold: G.factions.wei.res.gold, iron: G.factions.wei.res.iron,
    position: u ? [u.hq, u.hr] : null, ap: u?._apRemaining ?? null,
    status: u?.status ?? null, mobilizing: u?.mobilizingTurns ?? null,
    troops: s?.troops ?? null, capacity: s?.maxTroops ?? null,
    target: s?._musterTarget ?? null, assembled: s?._mustered ?? null,
  };
});

async function recruit(page) {
  await page.locator('#titleScreen .primary').click();
  await clickAction(page, "onScenarioSelect('214')");
  await clickAction(page, "startAs('wei','214')");
  if (await page.locator('.tut-skip').isVisible()) await page.locator('.tut-skip').click();
  await clickHex(page, 8, 18);
  await clickAction(page, "openRecruitModal('liangzhou')");
  await clickAction(page, "rmPickGen('main','贾诩')");
  await clickAction(page, "rmPickType('main','light')");
  await page.locator('#recruitModal input[type=number]:visible').first().fill('7000');

  const before = await snapshot(page);
  await clickAction(page, 'confirmRecruit()');
  const paid = await snapshot(page);
  assert.deepEqual([before.gold - paid.gold, before.iron - paid.iron], [1590, 63]);
  assert.deepEqual([paid.capacity, paid.target, paid.troops, paid.assembled], [7000, 7000, 2500, 2500]);

  await advance(page);
  const ready = await snapshot(page);
  assert.deepEqual([ready.turn, ready.status, ready.mobilizing], [2, 'garrison', 0]);
  assert.deepEqual([ready.troops, ready.assembled, ready.target], [5000, 5000, 7000]);
  return ready;
}

async function orderMove(page, destination) {
  const id = await page.evaluate(() => G.units.find(unit => unit.squads[0]?.genName === '贾诩').id);
  await clickAction(page, `onUnitLeftClick('${id}',event)`);
  assert.equal(await page.evaluate(() => G.selUnitId), id);
  await page.evaluate(() => {
    const issue = window.issueUnitMove;
    window.issueUnitMove = function (...args) {
      const result = issue.apply(this, args);
      window.troopOrderAudit = { destination: args.slice(1, 3), result };
      return result;
    };
  });
  await page.waitForFunction(() => !_marchAnimating);
  await clickHex(page, ...destination);
  if (!await page.evaluate(() => !!window.troopOrderAudit)) await clickHex(page, ...destination);
  await page.waitForFunction(() => !!window.troopOrderAudit && !_marchAnimating);
  return page.evaluate(() => window.troopOrderAudit);
}

async function watchReinforcement(page) {
  await page.evaluate(() => {
    const phase = window.processReinforcement;
    window.processReinforcement = function (...args) {
      const u = G.units.find(unit => unit.squads[0]?.genName === '贾诩');
      const before = u.squads[0].troops;
      const gold = G.factions.wei.res.gold;
      const result = phase.apply(this, args);
      window.troopReinforcementAudit = {
        addedToUnit: u.squads[0].troops - before,
        weiGoldSpent: Math.round((gold - G.factions.wei.res.gold) * 100) / 100,
      };
      return result;
    };
  });
}

async function verifyAssembly(page) {
  await watchReinforcement(page);
  await advance(page);
  const next = await snapshot(page);
  const paidReinforcement = await page.evaluate(() => window.troopReinforcementAudit);
  console.log(JSON.stringify({ next, paidReinforcement }));
  assert.deepEqual([next.turn, next.troops, next.target, next.assembled], [3, 7000, null, null]);
  assert.equal(paidReinforcement.addedToUnit, 0, '预付征兵由集结完成，本部队无需购买补员');
}

async function verifyRejectedOrder(page, ready) {
  const dest = [7, 19];
  assert.equal(await page.evaluate(([q, r]) => getHexMoveCost(q, r, 'light', false), dest), 999);
  const order = await orderMove(page, dest);
  assert.deepEqual(order, { destination: dest, result: false });
  const after = await snapshot(page);
  await watchReinforcement(page);
  await advance(page);
  const next = await snapshot(page);
  const paidReinforcement = await page.evaluate(() => window.troopReinforcementAudit);
  console.log(JSON.stringify({ ready, order, after, next, paidReinforcement }));
  assert.deepEqual({ after, nextTroops: next.troops, paidReinforcement }, {
    after: ready, nextTroops: 7000, paidReinforcement: { addedToUnit: 0, weiGoldSpent: 0 },
  }, '失败军令应保留已付费集结，下一旬继续到7000且无需购买补员');
}

async function nearbyDestination(page) {
  const dest = await page.evaluate(() => {
    const u = G.units.find(unit => unit.squads[0]?.genName === '贾诩');
    const territory = _buildTerritoryMap();
    const svg = document.getElementById('mapSvg');
    const point = svg.createSVGPoint();
    function isClickable(col, row) {
      const center = hexToPixel(col, row);
      point.x = center.x * _mapScale + _mapTx;
      point.y = center.y * _mapScale + _mapTy;
      const screen = point.matrixTransform(svg.getScreenCTM());
      const target = document.elementFromPoint(screen.x, screen.y);
      return svg.contains(target) && !target?.closest('.city-g,.unit-g');
    }
    const destination = hexNeighbors(u.hq, u.hr).find(({ col, row }) =>
      territory[hkey(col, row)]?.fac === u.fac && !HEX_CITY[hkey(col, row)] &&
      !G.units.some(other => other.hq === col && other.hr === row) &&
      !isWaterHex(col, row) && getHexMoveCost(col, row, 'light', false) <= u._apRemaining &&
      isClickable(col, row));
    return destination && [destination.col, destination.row];
  });
  assert.ok(dest, '试验需要一个能在本旬抵达的己方空格');
  return dest;
}

async function verifyAcceptedOrder(page, ready) {
  const dest = await nearbyDestination(page);
  const order = await orderMove(page, dest);
  assert.deepEqual(order, { destination: dest, result: true });
  await page.waitForFunction(([q, r]) => {
    const u = G.units.find(unit => unit.squads[0]?.genName === '贾诩');
    return !_marchAnimating && u.hq === q && u.hr === r;
  }, dest);
  const after = await snapshot(page);
  console.log(JSON.stringify({ ready, order, after }));
  assert.deepEqual(after.position, dest);
  assert.ok(after.ap < ready.ap);
  assert.deepEqual([after.troops, after.capacity, after.target, after.assembled], [5000, 7000, null, null]);
  assert.deepEqual([after.gold, after.iron], [ready.gold, ready.iron]);
}

async function verifyReinforcement(page, ready) {
  const result = await page.evaluate(() => {
    const u = G.units.find(unit => unit.squads[0]?.genName === '贾诩');
    const s = u.squads[0];
    G.units = [u];
    const resources = G.factions.wei.res;
    const read = () => [s.troops, resources.gold, s._mustered, s._musterTarget];
    const before = read();
    processReinforcement();
    const undamaged = read();
    s.troops -= 100;
    processReinforcement();
    return { before, undamaged, replenished: read() };
  });
  console.log(JSON.stringify(result));
  assert.deepEqual(result.before, [5000, ready.gold, 5000, 7000]);
  assert.deepEqual(result.undamaged, result.before);
  assert.deepEqual(result.replenished, [5000, ready.gold - 5, 5000, 7000]);
}

async function setAP(page, ap) {
  await page.evaluate(value => {
    G.units.find(unit => unit.squads[0]?.genName === '贾诩')._apRemaining = value;
  }, ap);
}

async function verifyNoAP(page, ready) {
  const dest = await nearbyDestination(page);
  await setAP(page, 0);
  assert.deepEqual(await orderMove(page, dest), { destination: dest, result: false });
  assert.deepEqual(await snapshot(page), { ...ready, ap: 0 });
  await verifyAssembly(page);
}

async function verifyQueued(page, ready, cancel) {
  const dest = await nearbyDestination(page);
  await setAP(page, 0.1);
  assert.deepEqual(await orderMove(page, dest), { destination: dest, result: true });
  assert.deepEqual(await snapshot(page), { ...ready, ap: 0.1, status: 'march' });
  if (cancel) {
    const id = await page.evaluate(() => G.units.find(unit => unit.squads[0]?.genName === '贾诩').id);
    await clickAction(page, `onUnitLeftClick('${id}',event)`);
    await clickAction(page, `cancelUnitMove('${id}')`);
    assert.deepEqual(await snapshot(page), { ...ready, ap: 0.1 });
    await verifyAssembly(page);
  } else {
    await advance(page);
    const moved = await snapshot(page);
    assert.deepEqual(moved.position, dest);
    assert.deepEqual([moved.target, moved.assembled], [null, null]);
    console.log(JSON.stringify(moved));
  }
}

async function verifyPreviewCancel(page, ready) {
  const { id, dest } = await page.evaluate(() => {
    const u = G.units.find(unit => unit.squads[0]?.genName === '贾诩');
    const svg = document.getElementById('mapSvg');
    const point = svg.createSVGPoint();
    for (let col = u.hq - 3; col <= u.hq + 3; col++) {
      for (let row = u.hr - 3; row <= u.hr + 3; row++) {
        if (hexDist(u.hq, u.hr, col, row) !== 3 || HEX_CITY[hkey(col, row)] ||
          G.units.some(unit => unit.hq === col && unit.hr === row) ||
          !hexAstar(u.hq, u.hr, col, row, 'light', u.fac)) continue;
        const center = hexToPixel(col, row);
        point.x = center.x * _mapScale + _mapTx;
        point.y = center.y * _mapScale + _mapTy;
        const screen = point.matrixTransform(svg.getScreenCTM());
        const target = document.elementFromPoint(screen.x, screen.y);
        if (!svg.contains(target) || target?.closest('.city-g,.unit-g')) continue;
        return { id: u.id, dest: [col, row] };
      }
    }
    return {};
  });
  assert.ok(dest);
  await clickAction(page, `onUnitLeftClick('${id}',event)`);
  await clickHex(page, ...dest);
  assert.deepEqual(await page.evaluate(() => {
    const preview = G._movePreview;
    return preview && [preview.destCol, preview.destRow];
  }), dest);
  assert.deepEqual(await snapshot(page), ready);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => G._movePreview), null);
  assert.deepEqual(await snapshot(page), ready);
  await verifyAssembly(page);
}

const cases = { assembly: verifyAssembly, accepted: verifyAcceptedOrder,
  noAP: verifyNoAP, queuedCancel: (page, ready) => verifyQueued(page, ready, true),
  queuedDeparture: (page, ready) => verifyQueued(page, ready, false), previewCancel: verifyPreviewCancel,
  rejected: verifyRejectedOrder, reinforcement: verifyReinforcement };

async function main() {
  const selected = process.argv.slice(2);
  for (const name of selected) assert.ok(Object.hasOwn(cases, name), `未知用例 ${name}`);
  for (const name of selected.length ? selected : Object.keys(cases)) {
    const { browser, page } = await launchGame('../../rules');
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    try {
      page.setDefaultTimeout(20000);
      const ready = await recruit(page);
      await cases[name](page, ready);
      assert.deepEqual(pageErrors, [], '游戏脚本错误');
      console.log(`PASS ${name}`);
    } catch (error) {
      console.error(`FAIL ${name}`, error);
      process.exitCode = 1;
    } finally {
      await browser.close();
    }
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
