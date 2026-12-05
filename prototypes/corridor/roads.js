// 固定底图道路按两城间登记的路序绘制。城郊也享受 HEX_ROAD 折扣，
// 故不能把每一条由 A* 找到的低耗相邻边都画作官道。
function drawCorridorRoads(svgGroup, project) {
  const ns = 'http://www.w3.org/2000/svg';
  const pairs = [['changan', 'luoyang'], ['luoyang', 'hedong'], ['shangdang', 'hedong']];
  svgGroup.replaceChildren();
  svgGroup.setAttribute('pointer-events', 'none');

  function pathFromCenters(points) {
    if (points.length < 2) return '';
    const [start] = points;
    let d = `M ${start.x} ${start.y}`;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const mid = `${(a.x + b.x) / 2} ${(a.y + b.y) / 2}`;
      d += i === 1 ? ` L ${mid}` : ` Q ${a.x} ${a.y} ${mid}`;
    }
    const end = points[points.length - 1];
    return `${d} L ${end.x} ${end.y}`;
  }

  for (const [a, b] of pairs) {
    const road = ROADS.find(([from, to]) =>
      (from === a && to === b) || (from === b && to === a));
    if (!road) continue;
    const runPaths = [];
    let run = [];
    // roadHexPath 使用登记时的方向，确保有途经点的道路顺序也一致。
    for (const p of roadHexPath(...road)) {
      if (HEX_ROAD[hkey(p.col, p.row)]) {
        run.push(project(p.col, p.row));
      } else {
        runPaths.push(pathFromCenters(run));
        run = [];
      }
    }
    runPaths.push(pathFromCenters(run));
    const d = runPaths.filter(Boolean).join(' ');
    if (!d) continue;
    for (const [color, width, opacity] of [
      ['#71654e', 6.5, .42], ['#d4c29b', 4.7, .7], ['#a99b77', 1.6, .75]
    ]) {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', width);
      path.setAttribute('stroke-opacity', opacity);
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svgGroup.append(path);
    }
  }

  // 城形已绘入地形。城郊逐步淡去道路笔触，城内留给底图的街巷。
  const defs = document.createElementNS(ns, 'defs');
  const terrainMask = document.createElementNS(ns, 'mask');
  terrainMask.id = 'corridor-road-outskirts';
  terrainMask.setAttribute('maskUnits', 'userSpaceOnUse');
  const region = svgGroup.ownerSVGElement.viewBox.baseVal;
  const keys = [...new Set(pairs.flat())].map(id => CITY_MAP[id]).filter(Boolean);
  const centers = keys.map(c => project(c.q, c.r));
  const xmin = Math.min(region.x, ...centers.map(p => p.x)) - 220;
  const ymin = Math.min(region.y, ...centers.map(p => p.y)) - 220;
  const xmax = Math.max(region.x + region.width, ...centers.map(p => p.x)) + 220;
  const ymax = Math.max(region.y + region.height, ...centers.map(p => p.y)) + 220;
  const bounds = {x: xmin, y: ymin, width: xmax - xmin, height: ymax - ymin};
  const ground = document.createElementNS(ns, 'rect');
  for (const [key, value] of Object.entries(bounds)) {
    terrainMask.setAttribute(key, value);
    ground.setAttribute(key, value);
  }
  ground.setAttribute('fill', 'white');
  terrainMask.append(ground);
  const fade = document.createElementNS(ns, 'radialGradient');
  fade.id = 'corridor-road-city-fade';
  for (const [offset, color] of [['0%', 'black'], ['72%', 'black'], ['100%', 'white']]) {
    const stop = document.createElementNS(ns, 'stop');
    stop.setAttribute('offset', offset);
    stop.setAttribute('stop-color', color);
    fade.append(stop);
  }
  keys.forEach((city, i) => {
    const {x, y} = centers[i];
    const ellipse = document.createElementNS(ns, 'ellipse');
    ellipse.setAttribute('cx', x);
    ellipse.setAttribute('cy', y - 12);
    const large = city === CITY_MAP.changan || city === CITY_MAP.luoyang;
    ellipse.setAttribute('rx', large ? 120 : 78);
    ellipse.setAttribute('ry', large ? 56 : 48);
    ellipse.setAttribute('fill', 'url(#corridor-road-city-fade)');
    terrainMask.append(ellipse);
  });
  // 彩绘渡口两岸为 (1119,444) 与 (1133,452)，两端土路沿同一轴各延伸约 30px。
  // 水面和紧邻岸边处完全交给底图，在引道外段逐渐接回官道。
  const fordFade = document.createElementNS(ns, 'linearGradient');
  fordFade.id = 'corridor-road-ford-fade';
  for (const [offset, color] of [['0%', 'white'], ['25%', 'black'], ['75%', 'black'], ['100%', 'white']]) {
    const stop = document.createElementNS(ns, 'stop');
    stop.setAttribute('offset', offset);
    stop.setAttribute('stop-color', color);
    fordFade.append(stop);
  }
  const crossing = document.createElementNS(ns, 'rect');
  crossing.setAttribute('transform', 'translate(1126 448) rotate(29.745)');
  crossing.setAttribute('x', -38);
  crossing.setAttribute('y', -12);
  crossing.setAttribute('width', 76);
  crossing.setAttribute('height', 24);
  crossing.setAttribute('fill', 'url(#corridor-road-ford-fade)');
  terrainMask.append(crossing);
  defs.append(fade, fordFade, terrainMask);
  svgGroup.prepend(defs);
  svgGroup.setAttribute('mask', 'url(#corridor-road-outskirts)');
}
