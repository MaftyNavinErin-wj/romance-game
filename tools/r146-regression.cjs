'use strict';
// Bind the original CLI cases to the paired launcher. Await and propagate all original assertions.
const assert=require('node:assert/strict');
const drivers={
  'r27-legacy-defaults':'f75841c37aedf2def98155de71e2beb5edc076e6529f6a7d61016cc2706e2312',
  'r27-legacy-identity':'d5bc954edd5fbf6944b20214e58242e59d1895393cb72cae7070693b9fbdce0d',
  'r32-diplo-vassal':'8d387f13c2d353aceff8d71adfb2c49ab912cf72d3bf0250f45ab5745f3ee035',
  'r32-diplo-ai':'5e1dfb5e0809b251f6b25b70d117b99d8b709c058220e247f0e6114cd6e810a8',
  'r36-dip-vassal-boundaries':'2ffbe3eeaa890932557ee2a90a679192b5b746dc12297c29da16eb2dd3e99a14',
  'r8-ai-vassal':'24bc6097a12aad19566ed0f238e8ca015472250df1e7d50d009681ba172f48cc',
};
async function run(launch){
  for(const [name,hash] of Object.entries(drivers)){
    const filename=require.resolve('../tests/audit/full/'+name+'.cjs');
    const src=require('node:fs').readFileSync(filename,'utf8').replace(/\r\n/g,'\n');
    assert.equal(require('node:crypto').createHash('sha256').update(src).digest('hex'),hash);
    const load=require('node:module').createRequire(filename);
    const deps=id=>id==='../../visual_common'?{...load(id),launchGame:n=>launch(n)}:load(id);
    const i=src.search(/^(?:main\(\)|\(async\s*\(\)\s*=>)/m);
    assert(i>0);
    const body=src.slice(0,i)+'return '+src.slice(i);
    await require('node:vm').compileFunction(body,['require'],{filename})(deps);
    assert(!process.exitCode,name);
  }
}
module.exports={run};
