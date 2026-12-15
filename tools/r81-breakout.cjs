'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {createRequire} = require('node:module');
const fixture = path.resolve('tests/audit/full/r78-siege-capture.cjs');
const source = fs.readFileSync(fixture,'utf8');
const {fight,win,captureRolls} = vm.compileFunction(source+'\nreturn {fight,win,captureRolls};',['require','module'],{filename:fixture})(createRequire(fixture),{exports:{}});
async function run(launch) {
  for (const lead of [0,1]) {
    const {browser,page,consoleCollector} = await launch('r81-breakout-'+lead);
    try {
      const seq = [...captureRolls];
      seq[13] = .98; // 马谡突围失败
      seq[14] = .01; // 若重复抽俘获，此次会中签。王平应使用这次抽样突围。
      const res = await fight(page,{...win,lead,seq,dispose:true});
      console.log(JSON.stringify([res.queue,res.report.breakoutReports,res.afterRelease.queue,res.story?.slice(-3)]));
      assert.deepEqual(res.queue,[{name:'马谡',capturerFid:'wei'}]);
      assert.deepEqual(res.afterRelease,{remaining:res.remaining,queue:[]});
      assert.deepEqual(res.remaining.filter(u=>u.faction==='shu').map(u=>res.initialNames[u.id]),['王平']);
      assert.deepEqual(res.report.breakoutReports.map(r=>[r.name,r.success]),[['马谡',false],['王平',true]]);
      assert.deepEqual(res.report.siegeCaptureReports.map(r=>r.name),['马谡']);
      assert.match(res.rendered,/马谡突围失败/);
      consoleCollector.assertClean();
    } finally {await browser.close();}
  }
}
module.exports={run};
