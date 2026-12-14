'use strict';
const assert = require('node:assert/strict');
const { launchGame, start214ShuDirect } = require('../../visual_common');

(async () => {
  const { browser, page, consoleCollector } = await launchGame('r32-selection-guards', context =>
    context.route('https://fonts.googleapis.com/**', route => route.fulfill({ body: '' })));
  try {
    await start214ShuDirect(page);
    const views = await page.evaluate(() => {
      const {q,r}=CITY_MAP.chengdu;
      const unit=G.units.find(u=>u.fac==='shu');
      Object.assign(unit,{hq:q,hr:r,status:'garrison',mobilizingTurns:0,hexPath:[],movePath:[]});
      G.units=[unit];
      G.selUnitId=unit.id;
      const sq={...unit.squads[0],genName:'赵云',type:'light',troops:1000,maxTroops:2000,
        _musterTarget:0,_mustered:0,morale:39};
      unit.squads=[sq];
      const read=()=>{
        switchTab('mil');
        if (G.selUnitId!==unit.id) throw Error('lost selected unit');
        return document.getElementById('rightContent').innerText.replace(/\s+/g,'');
      };
      const garrison=read();
      Object.assign(sq,{_mustered:1000,_musterTarget:2000,morale:40});
      const muster=read();
      sq._mustered=2000;
      const ready=read();
      sq._musterTarget=0;
      const plain=hexNeighbors(q,r).find(h=>!HEX_CITY[hkey(h.col,h.row)]&&!isWaterHex(h.col,h.row));
      Object.assign(unit,{hq:plain.col,hr:plain.row,status:'halt',hexPath:[{col:q,row:r}]});
      const march=read();
      Object.assign(unit,{hexPath:[],status:'ambush'});
      const ambush=read();
      Object.assign(unit,{status:'camp',campMobilizeTurns:2});
      const camp=read();
      const classes=(choices)=>{
        unit.squads=[];
        for (const c of choices) {
          const gen=G.generals.shu.find(g=>GEN_CLASS[g.name]?.includes(c)
            && !unit.squads.some(s=>s.genName===g.name));
          if(!gen) throw Error('missing '+c);
          const next={...sq,genName:gen.name,_classChoice:c};
          unit.squads.push(next);
        }
        return read();
      };
      const mixed=classes(['commander','strategist','minister']);
      const conflict=classes(['commander','commander']);
      return {garrison,muster,ready,march,ambush,camp,mixed,conflict};
    });
    assert.match(views.garrison,/增编分队/);
    assert.doesNotMatch(views.garrison,/中伏率|扎营（金/);
    assert.match(views.muster,/50%.{0,4}约\d+旬/);
    assert.doesNotMatch(views.muster,/增编分队/);
    assert.match(views.ready,/100%/);
    assert.doesNotMatch(views.ready,/100%.{0,4}约\d+旬/);
    assert.match(views.march,/约1旬到达/);
    assert.match(views.march,/取消移动指令/);
    assert.match(views.ambush,/解除埋伏/);
    assert.doesNotMatch(views.ambush,/取消移动指令|点击目标出发/);
    assert.match(views.camp,/拔营中・还需2旬/);
    assert.match(views.mixed,/计谋\+5%.*补给\+2格/);
    assert.match(views.conflict,/双统帅冲突/);
    assert.doesNotMatch(views.conflict,/士气\+5|计谋\+5%|补给\+2格/);
    consoleCollector.assertClean();
    console.log('PASS garrison, muster, march, ambush, camp and squad roles');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
