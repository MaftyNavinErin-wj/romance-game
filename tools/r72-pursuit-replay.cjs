'use strict';
// Compare existing local smoke frames. This verifier launches no game, browser or sub-process.
// node tools/r72-pursuit-replay.cjs <R71 snapshots directory> <R72 snapshots directory>
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const [before='tests/artifacts/accept71',after='tests/artifacts/accept72'] = process.argv.slice(2);

for (const [id, name, home, index, from, to] of [
  ['190','雷薄','nanyang',23,[44,31],[43,29]],
  ['214','吕蒙','hefei',22,[64,29],[66,28]],
]){
  const read = dir => {
    const data=JSON.parse(fs.readFileSync(path.join(dir,'current'+id+'.json'),'utf8'));
    assert.equal(data.meta.scenario,id);
    assert.equal(data.meta.seed,'project_romance_test_seed_001');
    assert.equal(data.snapshots.length,51);
    return data.snapshots.map((frame,i)=>{assert.equal(frame.turn_index,i);return frame.state;});
  };
  const a=read(before), b=read(after);
  const changed=a.flatMap((state,i)=>JSON.stringify(state)===JSON.stringify(b[i])?[]:[i]);
  assert.equal(changed[0],index);
  const army=state=>state.units.find(u=>u.squads[0]?.genName===name);
  const pose=u=>[u.hq,u.hr,u.status];
  const start=army(a[index-1]), old=army(a[index]), current=army(b[index]);
  assert.deepEqual(pose(start),[...from,'garrison']);
  assert.deepEqual(pose(old),[...to,'halt']);
  assert.deepEqual(pose(current),[...from,'garrison']);
  assert.deepEqual(current.movePath,[home]);
  const corrected={...old,hq:from[0],hr:from[1],status:'garrison',movePath:[home]};
  assert.deepEqual(corrected,current);
  if(id==='214'){
    const foe=a[index-1].units.find(u=>u.squads[0]?.genName==='夏侯惇');
    assert.deepEqual([foe.hq,foe.hr],to);
    assert.ok(b[index].logs.some(l=>l.msg.includes('夏侯惇部撤退被追击，损失799人')));
    // All state outside the winner's position and garrison orders must match on this frame.
    const normalized=structuredClone(a[index]);
    normalized.units[normalized.units.findIndex(u=>u.id===old.id)]=corrected;
    assert.deepEqual(normalized,b[index]);
  }
  console.log(JSON.stringify({id,name,from,to,firstTurn:index+1,changed:changed.length}));
}
