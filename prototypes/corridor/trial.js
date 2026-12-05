(() => {
  'use strict';
  const base = 'prototypes/corridor/';
  startAs('dongzhuo','190');
  closeTutorial();
  const army = G.units.find(u => u.fac === G.playerFac && u.squads[0]?.genName === '董卓');
  const places = ['changan','luoyang','hedong','shangdang'].map(id => {
    const city = CITY_MAP[id];
    return { id, name:city.name, col:city.q, row:city.r };
  });
  const ford = {id:'ford',name:'长安东侧',col:33,row:21};
  // 该局部图的底图与所有动态标记使用同一 odd-q 格坐标投影。
  function project(col,row) {
    return {x:60+(col-27)*89, y:120+(row-16+(col%2)/2)*94};
  }
  const host=document.createElement('div');
  host.id='corridorTrial';
  document.body.append(host);
  const ui=host.attachShadow({mode:'open'});
  ui.innerHTML=`<link rel="stylesheet" href="${base}trial.css">
    <div class="shell"><header class="bar"><span class="seal">漢</span><div class="title">关中行军图</div><span class="date"></span>
    <div class="actions"><button class="quiet minor" id="reset">重试</button><button class="quiet minor" id="game">进入原地图</button></div></header>
    <main class="scene"><svg id="map" aria-label="关中至上党行军地图" viewBox="0 0 1536 1024">
    <defs>
      <clipPath id="viewport"><rect id="crop" width="1536" height="1024"/></clipPath>
      <linearGradient id="join" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="92">
        <stop stop-color="white"/><stop offset="1" stop-color="black"/>
      </linearGradient>
      <mask id="blend" maskUnits="userSpaceOnUse" x="0" y="-504" width="1536" height="720">
        <rect x="0" y="-504" width="1536" height="720" fill="url(#join)"/>
      </mask>
    </defs><g clip-path="url(#viewport)">
    <image id="overview" href="${base}terrain.webp" width="1536" height="1024"/>
    <image href="${base}north.webp" x="0" y="-504" width="1536" height="720" mask="url(#blend)"/>
    <image href="${base}crossings.webp" x="648" y="180" width="540" height="324" pointer-events="none"/>
    <g id="roads"></g><g id="field"><g id="route" pointer-events="none"></g><g id="cities"></g><g id="stop"></g>
    <g id="unit" class="unit" role="button" tabindex="0" aria-label="选择董卓部">
    <rect x="-35" y="-52" width="76" height="68" fill="transparent"/>
    <image id="riders" href="${base}cavalry.webp" x="-34" y="-21" width="68" height="40"/>
    <g id="standard" transform="translate(10,-4) scale(.7)"><path d="M0 0V-62" stroke="#48382a" stroke-width="3"/>
    <path d="M1 -60 Q18 -65 39 -59 L35 -48 L39 -35 Q18 -41 1 -35Z" fill="#873e30" stroke="#d4b382" stroke-width="1.4"/><text x="8" y="-41">董</text></g></g></g></g></svg>
    <nav class="views" aria-label="样区"><button data-view="south">关中</button><button data-view="north">河东以北</button></nav>
    <span class="compass">北<b>↑</b></span><p class="hint"></p></main>
    <footer><div class="panel"><div class="meta"><strong></strong><small></small></div><p class="reading" aria-live="polite"></p></div>
    <div class="controls"><button id="select" class="control">选择董卓部</button><div class="steps" aria-label="目的地"></div>
    <button class="control primary" id="go">下令行军</button><button class="control" id="turn">推进一旬</button></div></footer></div>`;
  const $=s=>ui.querySelector(s);
  let selected=false, destination=null, route=null, busy=false, advanced=false, note='';
  const startTurn=G.turn;
  const [changan,luoyang,hedong,shangdang]=places;
  const targets=[changan,ford,luoyang,hedong,shangdang];
  const views={south:[changan,ford,luoyang,hedong],north:[hedong,shangdang,luoyang]};
  let view='south';
  drawCorridorRoads($('#roads'),project);
  function at(p){return p.col===army.hq&&p.row===army.hr}
  function ap(){return army._apRemaining??calcUnitAP(army)}
  function current(){return targets.find(at)?.name??('格 '+army.hq+'，'+army.hr)}
  function pick(p){
    if(busy||advanced)return;
    selected=true; destination=p;note='';
    route=hexAstar(army.hq,army.hr,p.col,p.row,getMainTroopType(army),army.fac);
    render();
  }
  function select(){
    if(busy||advanced)return;
    if(selected){selected=false;destination=null;route=null;note='';render();return}
    if(view==='north')pick(at(hedong)?shangdang:hedong);
    else pick(at(changan)?luoyang:changan);
  }
  function marker(p){
    const {x,y}=project(p.col,p.row);
    const w=(p===hedong||p===shangdang)?155:225;
    const h=w*.48;
    return `<g transform="translate(${x} ${y})" class="target" data-place="${p.id}" role="button" tabindex="0" aria-label="${p.name}">
      <rect x="${-w/2}" y="${-h*.65}" width="${w}" height="${h}" fill="transparent"/>
      <text class="place" y="47">${p.name}</text></g>`;
  }
  $('#cities').innerHTML=places.map(marker).join('');
  for(const p of targets){
    const button=document.createElement('button');button.className='control minor';button.textContent=p.name;button.dataset.dest=p.id;
    button.onclick=()=>pick(p);$('.steps').append(button);
  }
  let previousCol=army.hq;
  function updateArmy(){
    const {x,y}=project(army.hq,army.hr);
    if(army.hq!==previousCol) $('#riders').setAttribute('transform',army.hq>previousCol?'scale(-1 1)':'scale(1)');
    previousCol=army.hq;
    $('#unit').style.transform='translate('+x+'px,'+y+'px)';
    $('.meta strong').textContent='董卓部 · '+current();
    $('.meta small').textContent='董卓、吕布　骑兵 '+getUnitTroops(army).toLocaleString('zh-CN')+'　行动力 '+ap()+' / '+calcUnitAP(army)+' AP';
    $('.date').textContent='初平元年 · 第 '+G.turn+' 旬';
  }
  // 相邻格心的中点落在公共边上。每段曲线留在实际经过的格内。
  function routeStroke(points){
    if(points.length<2)return '';
    let d='M '+points[0].x+' '+points[0].y;
    for(let i=0;i<points.length-1;i++){
      const a=points[i],b=points[i+1];
      d+=(i===0?' L':' Q '+a.x+' '+a.y)+' '+(a.x+b.x)/2+' '+(a.y+b.y)/2;
    }
    const end=points[points.length-1];
    return d+' L '+end.x+' '+end.y;
  }
  function drawPath(){
    const pathLayer=$('#route');pathLayer.replaceChildren();
    if(!selected||!route||busy||advanced)return;
    let remaining=ap(),last=0,onWater=isUnitOnWater(army);
    for(let i=1;i<route.path.length;i++){
      const p=route.path[i],cost=getHexMoveCost(p.col,p.row,getMainTroopType(army),onWater);
      if(cost>remaining)break;
      remaining-=cost;last=i;
      if(onWater!==isWaterHex(p.col,p.row))break;
    }
    const pts=route.path.map(p=>project(p.col,p.row));
    const currentLeg=routeStroke(pts.slice(0,last+1));
    const laterLeg=routeStroke(pts.slice(last));
    const end=pts[last];
    pathLayer.innerHTML=`<path class="wire" d="${laterLeg}" stroke="#594632" stroke-width="3" stroke-dasharray="5 8"/>
      <path class="wire" d="${currentLeg}" stroke="#f4dfb4" stroke-width="5" opacity=".9"/>
      <path class="wire" d="${currentLeg}" stroke="#904b36" stroke-width="2.5"/>
      <circle cx="${end.x}" cy="${end.y}" r="9" fill="none" stroke="#ffedac" stroke-width="2.5"/>`;
    $('.reading').textContent=destination.name+' · '+(pts.length-1)+' 步 / '+route.cost+' AP　'+(last===pts.length-1?'本旬可达':'本旬至格 '+route.path[last].col+'，'+route.path[last].row);
  }
  function render(){
    const y=view==='north'?-450:0;
    $('#crop').setAttribute('y',y);
    $('#map').setAttribute('viewBox','0 '+y+' 1536 1024');
    $('.title').textContent=view==='north'?'河东行军图':'关中行军图';
    $('.hint').textContent=view==='north'?'洛阳—河东—上党':'长安—洛阳走廊 · 北望河东';
    ui.querySelectorAll('[data-view]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.view===view));b.disabled=busy});
    ui.querySelectorAll('#cities [data-place]').forEach(g=>{
      g.style.display=views[view].some(p=>p.id===g.dataset.place)?'':'none';
    });
    $('#select').textContent=selected?'收起路线':'选择董卓部';
    $('#select').disabled=busy||advanced;
    $('.steps').style.display=selected?'flex':'none';
    $('.steps').querySelectorAll('button').forEach((b,i)=>{b.hidden=!views[view].includes(targets[i]);b.disabled=busy||advanced||at(targets[i]);b.setAttribute('aria-pressed',String(destination===targets[i]))});
    $('#go').hidden=!selected;$('#go').disabled=busy||advanced||!route||route.path.length<2||ap()<=0;
    $('#turn').disabled=busy||advanced;$('#game').disabled=busy;$('#reset').disabled=busy;
    $('.reading').textContent=note||(selected?'点选目的地查看本旬走法。':'先看山川，再点董字军旗调兵。');
    const pos=project(ford.col,ford.row);
    $('#stop').innerHTML=selected&&view==='south'?`<g class="target" data-place="ford" role="button" tabindex="0" aria-label="长安东侧" transform="translate(${pos.x} ${pos.y})"><circle r="12" fill="#2e493f" stroke="#e4d4ac" stroke-width="2"/><text class="place small" y="30">长安东侧</text></g>`:'';
    updateArmy();drawPath();
  }
  function placeClick(e){
    const place=e.target.closest('[data-place]');if(!place||busy||advanced)return;
    const p=targets.find(t=>t.id===place.dataset.place);
    if(p&&!at(p))pick(p);
    else if(p)select();
  }
  ui.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
    if(busy||view===b.dataset.view)return;
    view=b.dataset.view;selected=false;destination=null;route=null;note='';render();
  });
  $('#map').addEventListener('click',placeClick);
  $('#map').addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)&&e.target.matches('[role=button]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}});
  $('#unit').onclick=select;$('#select').onclick=select;
  $('#reset').onclick=()=>location.reload();
  $('#game').onclick=()=>{host.remove();history.replaceState(null,'',location.pathname+location.search);renderAll()};
  $('#go').onclick=async()=>{
    if(busy||!destination||!route)return;
    const before=ap(),target=destination;
    busy=true;note='董卓部行军中…';render();
    try{
      const ok=issueUnitMove(army,target.col,target.row,HEX_CITY[hkey(target.col,target.row)]||null,false);
      while(_marchAnimating){updateArmy();await new Promise(resolve=>setTimeout(resolve,55))}
      note=ok?'实到'+current()+' · 本次消耗 '+(before-ap())+' AP':'军令未执行，请检查部队状态。';
    }finally{busy=false;selected=false;route=null;destination=null;render()}
  };
  $('#turn').onclick=async()=>{
    if(busy||advanced)return;
    busy=true;selected=false;route=null;destination=null;note='正在结算下一旬…';render();
    try{await nextTurn();advanced=G.turn>startTurn;
      note=advanced?'已结算一旬，可进入原地图核对部队，或重试其他走法。':'当前有待处理事项，可进入原地图继续。';
    }finally{busy=false;render()}
  };
  render();
})();
