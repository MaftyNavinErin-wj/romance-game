const assert = require('node:assert/strict');
const { launchGame } = require('./visual_common');
(async () => {
 const { page, browser } = await launchGame('tax-refresh');
 try {
  await page.locator('#titleScreen .primary').click();
  await page.locator(`[onclick="onScenarioSelect('214')"]`).click();
  await page.locator(`[onclick="startAs('shu','214')"]`).click();
  await page.evaluate(() => { if (document.getElementById('tutOverlay')) closeTutorial(); });
  const card = page.locator('#factionList .fc-netitem [onclick*="gold"][onclick*="shu"]');
  const before = await card.innerText();
  await page.locator('#taxRow').getByRole('button', {name:'重税', exact:true}).click();
  const immediate = await card.innerText();
  const turn = await page.evaluate(() => {invalidateLeftCache();renderLeft();return G.turn;});
  const refreshed = await card.innerText(); console.log({before,immediate,refreshed,turn});
  assert.equal(immediate, refreshed);assert.notEqual(before,immediate);assert.equal(turn,1);
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
