'use strict';
// Run the unmodified R133 diplomacy and decision cases. R138 supersedes its separate ethos test.
const src=require('node:fs').readFileSync(require.resolve('./r133-tabs.cjs'),'utf8').replace(/\r\n/g,'\n');
require('node:assert/strict').equal(require('node:crypto').createHash('sha256').update(src).digest('hex'),
  'b0881daecf39c4faf5e9db58767369ddcef7fe897dc6b3233e3fc6d20b29b14c');
const {diplomacy,decisions}=require('node:vm').compileFunction(src+'\nreturn {diplomacy,decisions};',['require','module'])(require,{});
async function run(launch){
  await diplomacy(launch);
  await decisions(launch);
}
module.exports={run};
