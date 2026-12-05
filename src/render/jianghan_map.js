// The regional plate and the national map share world coordinates and the current game.
// Only the camera is saved when switching views.
let jianghanView = null;
const JIANGHAN_TERRAIN = 'prototypes/corridor/jianghan.webp';

function toggleJianghanMap() {
  const svg = document.getElementById('mapSvg');
  if (!svg || !G.playerFac || _marchAnimating) return;
  if (jianghanView) {
    [_mapScale, _mapTx, _mapTy] = jianghanView.previous;
    jianghanView = null;
  } else {
    const city = CITY_MAP.xiangyang;
    const anchor = hexToPixel(city.q, city.r);
    const sx = (hexToPixel(city.q + 1, city.r).x - anchor.x) / 89;
    const sy = (hexToPixel(city.q, city.r + 1).y - anchor.y) / 94;
    const rect = {x: anchor.x - 570*sx, y: anchor.y - 160*sy, width: 1536*sx, height: 1024*sy};
    jianghanView = {rect, previous: [_mapScale, _mapTx, _mapTy]};
    _mapScale = 960 / rect.width;
    _mapTx = -rect.x * _mapScale;
    _mapTy = -rect.y * _mapScale;
  }
  document.body.classList.toggle('map-region-open', !!jianghanView);
  const button = document.getElementById('region-jianghan');
  button.textContent = jianghanView ? '全国图' : '江汉';
  button.setAttribute('aria-pressed', String(!!jianghanView));
  svg.setAttribute('preserveAspectRatio', jianghanView ? 'none' : 'xMidYMid meet');
  svg.replaceChildren();
  hideTip();
  renderMap();
  renderOverlay();
}

function jianghanTerrainLayer() {
  const {x,y,width,height} = jianghanView.rect;
  return `<image id="jianghan-ground" href="${JIANGHAN_TERRAIN}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none" pointer-events="none"/>`;
}

function jianghanCityLabels() {
  return ['xiangyang', 'jingzhou', 'wuchang'].map(id => {
    const def = CITY_MAP[id], city = G.cities[id];
    const fog = G.fog?.[G.playerFac];
    const level = fog ? (fog[hkey(def.q,def.r)] ?? FOG_UNEXPLORED) : FOG_VISIBLE;
    const style = _cityRenderStyle(def,city,level);
    const {x,y} = hexToPixel(def.q,def.r);
    const click = style.fogKind === 'unexplored' ? 'pointer-events="none"' :
      `onclick="event.stopPropagation();handleCityClick('${id}')" style="cursor:pointer"`;
    return `<g class="city-g" data-city="${id}" transform="translate(${x},${y})" opacity="${style.opacity}" ${click}>
      <rect x="-6" y="-4" width="12" height="10" fill="transparent"/>
      <text y="5.8" text-anchor="middle" font-size="2.75" font-weight="700" stroke="#342e22" stroke-width=".55" paint-order="stroke" fill="${G.selCity===id?'#ffe19b':'#fff2d3'}">${city.name}</text></g>`;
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
