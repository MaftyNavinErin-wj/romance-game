// The regional plate and the national map share world coordinates and the current game.
// Only the camera is saved when switching views.
let mapRegionView = null;
let showOriginalQinling = false;
const MAP_REGIONS = {
  jianghan: {name:'江汉',image:'prototypes/corridor/jianghan-plain.webp',aspect:1536/1024,
    cityIds:['xiangyang','jingzhou','wuchang'],rect:jianghanRect},
  hanvalley: {name:'汉水谷地',image:'prototypes/atlas/han-valley.webp',aspect:208/82,
    rect:()=>({x:232,y:310,width:208,height:82})},
  qinling: {name:'秦岭',image:'prototypes/atlas/qinling-muted.webp',originalImage:'prototypes/atlas/qinling.webp',aspect:187/154,
    rect:()=>({x:193,y:193,width:187,height:154})}
};

function jianghanRect() {
  const city = CITY_MAP.xiangyang;
  const anchor = hexToPixel(city.q, city.r);
  const sx = (hexToPixel(city.q + 1, city.r).x - anchor.x) / 89;
  const sy = (hexToPixel(city.q, city.r + 1).y - anchor.y) / 94;
  return {x: anchor.x - 570*sx, y: anchor.y - 160*sy, width: 1536*sx, height: 1024*sy};
}

function toggleRegionMap(id) {
  if (!G.playerFac || _marchAnimating) return;
  setMapRegion(mapRegionView?.id === id ? null : id);
}

function setMapRegion(id) {
  const svg = document.getElementById('mapSvg');
  if (!svg) return;
  if (!id) {
    if (!mapRegionView) return;
    [_mapScale, _mapTx, _mapTy] = mapRegionView.previous;
    mapRegionView = null;
  } else {
    const region = MAP_REGIONS[id];
    const rect = region.rect();
    const previous = mapRegionView?.previous ?? [_mapScale, _mapTx, _mapTy];
    mapRegionView = {id, rect, previous};
    _mapScale = 960 / rect.width;
    _mapTx = -rect.x * _mapScale;
    _mapTy = -rect.y * _mapScale;
    svg.style.setProperty('--region-fit-width', 100*region.aspect + 'cqh');
    svg.style.setProperty('--region-fit-height', 100/region.aspect + 'cqw');
  }
  document.body.classList.toggle('map-region-open', !!mapRegionView);
  document.getElementById('qinling-palette').hidden = id !== 'qinling';
  for (const [key,region] of Object.entries(MAP_REGIONS)) {
    const button = document.getElementById('region-'+key);
    button.textContent = id === key ? '全国图' : region.name;
    button.setAttribute('aria-pressed', String(id === key));
  }
  svg.setAttribute('preserveAspectRatio', mapRegionView ? 'none' : 'xMidYMid meet');
  svg.replaceChildren();
  hideTip();
  renderMap();
  renderOverlay();
}

function regionTerrainLayer() {
  const {id,rect:{x,y,width,height}} = mapRegionView;
  return `<image id="${id}-ground" href="${regionImage(id)}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none" pointer-events="none"/>`;
}

function regionImage(id) {
  const region = MAP_REGIONS[id];
  return id === 'qinling' && showOriginalQinling ? region.originalImage : region.image;
}

function compareQinlingPalette(button) {
  if (mapRegionView?.id !== 'qinling') return;
  showOriginalQinling = !showOriginalQinling;
  document.getElementById('qinling-ground').setAttribute('href', regionImage('qinling'));
  button.textContent = showOriginalQinling ? '看新版底色' : '看原版底色';
}

function regionCityLabels() {
  const {id:regionId,rect} = mapRegionView;
  const cityIds = MAP_REGIONS[regionId].cityIds;
  return CITIES_DEF.map(def => {
    const id = def.id, city = G.cities[id];
    if (!city || (cityIds && !cityIds.includes(id))) return '';
    const {x,y} = hexToPixel(def.q,def.r);
    if (x < rect.x || x > rect.x+rect.width || y < rect.y || y > rect.y+rect.height) return '';
    const fog = G.fog?.[G.playerFac];
    const level = fog ? (fog[hkey(def.q,def.r)] ?? FOG_UNEXPLORED) : FOG_VISIBLE;
    const style = _cityRenderStyle(def,city,level);
    const click = style.fogKind === 'unexplored' ? 'pointer-events="none"' :
      `onclick="event.stopPropagation();handleCityClick('${id}')" style="cursor:pointer"`;
    // Leave Chang'an's south gate free for the marching column.
    const labelX = regionId === 'qinling' && id === 'changan' ? -9 : 0;
    return `<g class="city-g" data-city="${id}" transform="translate(${x},${y})" opacity="${style.opacity}" ${click}>
      <rect x="-6" y="-4" width="12" height="10" fill="transparent"/>
      <text x="${labelX}" y="5.8" text-anchor="middle" font-size="2.75" font-weight="700" stroke="#342e22" stroke-width=".55" paint-order="stroke" fill="${G.selCity===id?'#ffe19b':'#fff2d3'}">${city.name}</text></g>`;
  }).join('');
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
