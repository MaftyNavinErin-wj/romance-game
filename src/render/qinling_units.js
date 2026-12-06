// The flag bearer and the marching column share one map anchor. Playback state is local to this camera.
let qinlingTracks = new WeakMap();

function qinlingUnitDefs(){
  qinlingTracks = new WeakMap();
  const atlas = 'prototypes/atlas/qinling-figures.webp';
  let defs = `<image id="qinling-figures" href="${atlas}" width="144" height="192"/>`;
  for(const [type,y] of [['cavalry',0],['foot',96]]){
    for(const [face,x] of [['front',0],['back',72]]){
      defs += `<symbol id="ql-${type}-${face}" viewBox="${x} ${y} 72 96" overflow="hidden"><use href="#qinling-figures"/></symbol>`;
    }
  }
  return defs;
}

function qinlingUnitTrack(unit,pos,now){
  let track=qinlingTracks.get(unit);
  if(!track){
    track={pos,dx:-.8,dy:.6,queue:[]};
    qinlingTracks.set(unit,track);
  }
  if(track.pos.x!==pos.x || track.pos.y!==pos.y){
    // Only fly through cells that were actually consumed from this unit's previous queue.
    const index=track.queue.findIndex(p=>p.col===unit.hq&&p.row===unit.hr);
    const path=[track.pos];
    if(index>=0)path.push(...track.queue.slice(0,index+1).map(p=>hexToPixel(p.col,p.row)));
    else path.push(pos);
    const prev=path[path.length-2];
    track.dx=pos.x-prev.x;track.dy=pos.y-prev.y;
    track.motion=null;
    if(index>=0 || (_marchAnimating&&Math.hypot(track.dx,track.dy)<12)){
      const delta=path.map(p=>(p.x-pos.x).toFixed(3)+' '+(p.y-pos.y).toFixed(3));
      track.motion={path:'M '+delta.join(' L '),start:now,duration:Math.min(.8,.13*(path.length-1))};
    }
    track.pos=pos;
  }
  track.queue=unit.fac===G.playerFac?(unit.hexPath||[]).slice():[];
  return track;
}

function qinlingUnitGlyph(unit,pos,context){
  const {scale,now,selected,known,flagColor}=context;
  const track=qinlingUnitTrack(unit,pos,now);
  const motion=track.motion;
  let dx=track.dx,dy=track.dy;
  const planned=selected && unit.fac===G.playerFac && !_marchAnimating && G._movePreview?.hexPath?.[0];
  if(planned){
    const next=hexToPixel(planned.col,planned.row);
    dx=next.x-pos.x;dy=next.y-pos.y;
  }
  const length=Math.hypot(dx,dy)||1;
  dx/=length;dy/=length;
  const troop=getMainTroopType(unit);
  const type=known && (TROOP_TYPES[troop]?.baseType||troop)==='cavalry'?'cavalry':'foot';
  const height=type==='cavalry'?25:20;
  const sign=dx>.05?-1:1,face=dy<-.05?'back':'front';
  const rank=[];
  for(const [along,side] of [[-26,-12],[-13,-2],[-1,-5],[12,5],[24,10]]){
    rank.push({x:dx*along-dy*side-7,y:dy*along+dx*side});
  }
  rank.sort((a,b)=>a.y-b.y);
  const people=rank.map((p,i)=>`<g pointer-events="none" transform="translate(${p.x.toFixed(1)},${p.y.toFixed(1)})">
    <ellipse rx="4" ry="1.4" fill="#241e16" opacity=".42"/>
    <g transform="scale(${sign},1)" style="filter:brightness(${i%2?1.5:1.22}) saturate(1.15)"><use href="#ql-${type}-${face}" x="${-height*.375}" y="${-height}" width="${height*.75}" height="${height}"/></g></g>`).join('');
  const name=known?unit.squads[0]?.genName||'军':'？';
  const symbol=/^(诸葛|夏侯|司马|公孙|太史|鲜于|皇甫|尉迟)/.exec(name)?.[0]||name[0];
  // At a city the men assemble just outside its walls, leaving the gate and the name in view.
  const city=HEX_CITY[hkey(unit.hq,unit.hr)];
  const westEdge=pos.x-mapRegionView.rect.x;
  const outside=city?(westEdge<12?45:-45):0;
  const lowTop=Math.max(city?12:0,42-(pos.y-mapRegionView.rect.y)/scale);
  const poleX=HEX_CITY[hkey(unit.hq,unit.hr-1)]?16:11;
  const selection=selected?`<ellipse rx="12" ry="4.2" fill="none" stroke="#e5c990" stroke-width="1.25" opacity=".9"/>`:'';
  const ap=selected && unit.fac===G.playerFac?`<text x="${poleX+5}" y="0" font-size="8" font-weight="700" fill="#fff3d3" stroke="#433b2c" stroke-width="1.6" paint-order="stroke">${unit._apRemaining??calcUnitAP(unit)} AP</text>`:'';
  const move=motion && now<motion.start+motion.duration?`<animateMotion path="${motion.path}" begin="${motion.start}s" dur="${motion.duration}s" calcMode="paced" fill="remove"/>`:'';
  return `<g class="qinling-column" pointer-events="none">${move}<g transform="scale(${scale}) translate(${outside} ${lowTop})">
    <rect x="-9" y="-14" width="20" height="23" fill="transparent" pointer-events="all"/>
    ${selection}${people}
    <g class="qinling-banner" transform="translate(${poleX},0)">
      <ellipse cy="1" rx="2.2" ry=".85" fill="#332b21" opacity=".55"/>
      <path d="M0 1V-39" stroke="#4b3626" stroke-width="2.2"/><path d="M-.35 0V-39" stroke="#c4a06a" stroke-width=".9"/>
      <path d="M1 -35 Q11 -37 22 -34.8 L36 -35.2 L33.4 -28 35 -21 32.5 -13 34 -8.5 Q25 -6.8 17 -9 Q9 -10.8 1 -8.5Z" fill="${flagColor}" stroke="#c99d67" stroke-width="1.1" pointer-events="visiblePainted"/>
      <path d="M2 -33.6Q12 -35.3 20 -33.6 M2 -10Q11 -12 18 -10 M29 -34Q26 -24 29 -11" fill="none" stroke="#d8ac75" stroke-width=".8" opacity=".65"/>
      <text x="16" y="-13" text-anchor="middle" font-family="Microsoft YaHei, sans-serif" font-size="${symbol.length>1?13:22}" font-weight="500" fill="#fff1cf">${symbol}</text>
      <path d="M0 -42 L1.3 -38.6 L0 -37.5 L-1.2 -38.6Z" fill="#d3c4a0"/>
    </g>${ap}</g></g>`;
}
