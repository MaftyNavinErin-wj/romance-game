(() => {
  'use strict';
  const {cities, roads, tiles, march, proof} = ATLAS;
  const $ = id => document.getElementById(id);
  const ns = 'http://www.w3.org/2000/svg';
  const all = {x:0, y:0, width:960, height:740};
  const shown = {route:true, cities:true, roads:false, seams:false};
  let detail = false;
  let timer, step=0;

  function draw(group, tag, attrs, content) {
    const el = document.createElementNS(ns,tag);
    for (const [key,val] of Object.entries(attrs)) el.setAttribute(key,val);
    if (content !== undefined) el.textContent = content;
    group.append(el);
    return el;
  }
  function polyline(group, points, style) {
    return draw(group,'polyline',{points:points.map(p=>p.join(',')).join(' '), fill:'none',
      'stroke-linejoin':'round', 'stroke-linecap':'round', ...style});
  }
  function refresh() {
    const rect = detail ? proof.rect : all;
    const unit = rect.width / 960;
    const narrow = window.innerWidth < 600;
    const textScale = unit * (narrow ? 1.5 : 1);
    const bounds = [rect.x,rect.y,rect.width,rect.height].join(' ');
    $('map').setAttribute('viewBox',bounds);
    for(const [k,v] of Object.entries(rect)) $('viewClip').setAttribute(k,v);
    $('map').style.setProperty('--label-outline',2.4*textScale+'px');
    $('national').setAttribute('aria-pressed',String(!detail));
    $('local').setAttribute('aria-pressed',String(detail));
    for (const id of ['proof','roads','seams','zones','route','cities']) $(id).replaceChildren();
    if(detail) draw($('proof'),'image',{href:'crossing.webp',...proof.rect,preserveAspectRatio:'none'});
    if(shown.roads) for(const pts of roads) polyline($('roads'),pts,{stroke:'#765e40','stroke-width':1.65*unit,opacity:.82});
    if(shown.seams){
      if(detail) {
        const {north,south}=proof.band;
        draw($('seams'),'rect',{x:rect.x,y:north,width:rect.width,height:south-north,fill:'#bb9867',opacity:.09});
        for(const [y,n] of [[north,'共享带北缘'],[south,'共享带南缘']]){
          draw($('seams'),'line',{x1:rect.x,x2:rect.x+rect.width,y1:y,y2:y,stroke:'#796952','stroke-width':unit,'stroke-dasharray':2*unit+' '+4*unit});
          draw($('seams'),'text',{x:rect.x+2,y:y+3*textScale,class:'place','font-size':10*textScale},n);
        }
      }
      for(const v of tiles.x) draw($('seams'),'line',{x1:v,x2:v,y1:0,y2:740,stroke:'#4a4841','stroke-width':1.4*unit,'stroke-dasharray':6*unit+' '+4*unit});
      for(const v of tiles.y) draw($('seams'),'line',{x1:0,x2:960,y1:v,y2:v,stroke:'#4a4841','stroke-width':1.4*unit,'stroke-dasharray':6*unit+' '+4*unit});
      if(detail) {
        const y=proof.seam;
        for (const [name,off] of [['T02',-7],['T06',16]]) draw($('seams'),'text',{x:rect.x+2,y:y+off*textScale,class:'place','font-size':13*textScale},name);
      } else {
        const x=[0,...tiles.x],y=[0,...tiles.y];
        y.forEach((py,i)=>x.forEach((px,j)=>draw($('seams'),'text',{x:px+6,y:py+16,class:'place','font-size':12},'T'+String(i*4+j+1).padStart(2,'0'))));
      }
    }
    if(!detail) {
      const regions=[['河西',111,124],['关中',266,211],['中原',487,228],['巴蜀',161,385],['江汉',441,395],['江东',695,421],['岭南',437,606]];
      for(const [name,x,y] of regions) draw($('zones'),'text',{class:'zone',x,y,'text-anchor':'middle','font-size':14*textScale},name);
    }
    if(shown.route) {
      const pts=march.path.map(p=>[p.x,p.y]);
      polyline($('route'),pts,{stroke:'#fff1ce','stroke-width':6.4*unit});
      polyline($('route'),pts,{stroke:'#933e2d','stroke-width':3.1*unit});
      for(const p of [pts[0],pts.at(-1)]) draw($('route'),'circle',{cx:p[0],cy:p[1],r:3.8*unit,fill:'#943d2c',stroke:'#fff0d4','stroke-width':1.6*unit});
      if(detail){
        const mid=march.path[march.stopIndex];
        draw($('route'),'circle',{cx:mid.x,cy:mid.y,r:4*unit,fill:'#fff1ce',stroke:'#933e2d','stroke-width':2*unit});
        draw($('route'),'text',{class:'place',x:mid.x+8*textScale,y:mid.y+4*textScale,'font-size':12*textScale},'第 2 旬止');
        const end=pts.at(-1);
        draw($('route'),'text',{class:'place',x:end[0]+7*textScale,y:end[1]-7*textScale,'font-size':15*textScale},'实走终点');
        const p=march.path[step];
        draw($('route'),'circle',{cx:p.x,cy:p.y,r:6.8*unit,fill:'#f9e8b7',stroke:'#82372b','stroke-width':2.5*unit});
      }
    }
    if(shown.cities) {
      const names=new Set((narrow?'changan hanzhong luoyang chengdu jianye jingzhou youzhou panyu':'changan hanzhong luoyang chengdu jianye xiangyang jingzhou panyu liangzhou youzhou qingzhou xuchang huiji jiaozhou changsha tianshui').split(' '));
      for(const c of cities) {
        if(c.x<rect.x||c.x>rect.x+rect.width||c.y<rect.y||c.y>rect.y+rect.height) continue;
        const group=draw($('cities'),'g',{});
        draw(group,'title',{},c.name+' · 格 '+c.q+'，'+c.r);
        draw(group,'circle',{cx:c.x,cy:c.y,r:(names.has(c.id)||detail?3.1:1.9)*textScale,fill:'#324238',stroke:'#fff0d1','stroke-width':1*textScale});
        if(names.has(c.id)||detail) {
          const left=c.id==='hanzhong'||c.id==='tianshui';
          draw(group,'text',{class:'place',x:c.x+(left?-6:6)*textScale,y:c.y+3.5*textScale,'font-size':12*textScale,'stroke-width':2.5*textScale,'text-anchor':left?'end':'start'},c.name);
        }
      }
    }
    $('head').textContent=detail?'长安南下':'山系与平原';
    $('summary').textContent=detail?ATLAS.localNote:ATLAS.nationalNote;
    $('leg').textContent=ATLAS.legTitle;
    $('army').textContent=ATLAS.legNote;
    $('timeline').replaceChildren();
    for(const text of (detail?ATLAS.steps:ATLAS.overviewNotes)){const li=document.createElement('li');li.textContent=text;$('timeline').append(li)}
    $('boundary').textContent=detail?ATLAS.proofNote:'55 座城按游戏坐标落位，素纸为外围封锁区。12 块裁幅按既有比例换算到游戏画布，虚线是相邻裁幅重叠带的检查中线。';
    $('replay').hidden=!detail||!shown.route;
    const p=march.path[step];
    $('step').value=step;
    $('stepInfo').textContent=step===0?'长安出发 · 第 2 旬，6 AP':('第 '+step+' 步 · '+(p.terrain==='mountain'?'山地':'平原')+'（'+p.col+'，'+p.row+'）· '+p.entryCost+' AP');
  }
  function pause(){clearInterval(timer);timer=null;$('play').textContent='回放行军'}
  $('step').oninput=e=>{pause();step=Number(e.target.value);refresh()};
  $('play').onclick=()=>{
    if(timer){pause();return}
    if(step===march.path.length-1)step=0;
    $('play').textContent='暂停回放';refresh();
    timer=setInterval(()=>{step++;if(step===march.path.length-1)pause();refresh()},680);
  };
  function mode(next) {
    if(detail===next)return;
    pause();step=0;
    detail=next;
    shown.seams=next;
    document.querySelector('[data-show="seams"]').setAttribute('aria-pressed',String(shown.seams));
    refresh();
  }
  $('national').onclick=()=>mode(false);
  $('local').onclick=()=>mode(true);
  for(const button of document.querySelectorAll('[data-show]')){
    button.onclick=()=>{const id=button.dataset.show;shown[id]=!shown[id];if(id==='route'&&!shown.route)pause();button.setAttribute('aria-pressed',String(shown[id]));refresh()};
  }
  window.addEventListener('resize',refresh);
  refresh();
})();
