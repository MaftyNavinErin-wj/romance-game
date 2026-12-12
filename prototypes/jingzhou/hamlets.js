// Rural houses, enclosed yards, and harvest stacks in design-pixel coordinates.
function buildHamlets(tri, z, mask, pad = () => {}) {
  const anchors = [
    [410,181,17],[284,446,5],[357,435,4],[220,247,7],[409,309,7],[605,404,8],
    [508,483,7],[760,442,5],[844,556,9],[945,444,6],[663,672,11],[430,671,12],
    [190,579,7],[1095,530,12],[917,141,11],[548,783,8],[1092,750,7],[965,852,13],
    [1011,67,7],[54,184,7],[1307,635,12],[345,969,11],[1345,877,9],[133,920,6],
    [-112,317,6],[633,924,12]
  ];
  const ferry = [[498,482],[510,480],[517,488],[533,484],[548,491],[506,464],[525,462]];
  const east = [[580,403],[592,408],[606,401],[621,410],[636,401],[588,378],[606,380],[623,375]];
  const hillside = [[973,421],[973,409],[983,417],[984,424]];
  const clay = ['#af9675','#b09b7d','#b8a287','#a48a68','#ad987a'];
  const tiles = ['#666861','#616562','#62625c','#736e64','#5c625f'];
  const occupied = [];
  const roads = lanes.flatMap(lane => {
    const line = curve(lane, 7);
    return line.slice(1).map(([x, y], i) => {
      const [ax, ay] = line[i];
      const dx = x - ax, dy = y - ay;
      return {x: ax, y: ay, dx, dy, length2: dx * dx + dy * dy};
    });
  });

  function quad(a, b, c, d, color) {
    tri(a, b, c, color);
    tri(c, d, a, color);
  }

  function shade(color, delta) {
    const rgb = parseInt(color.slice(1), 16);
    const component = shift => Math.min(255, Math.max(0, ((rgb >> shift) & 255) + delta));
    return '#' + (0x1000000 | component(16) << 16 | component(8) << 8 | component(0)).toString(16).slice(1);
  }

  function nearest(x, y, segments) {
    let best = {x, y, distance: Infinity, angle: 0};
    for (const line of segments) {
      const {dx, dy, length2} = line;
      const t = Math.max(0, Math.min(1, ((x - line.x) * dx + (y - line.y) * dy) / length2));
      const u = line.x + dx * t, v = line.y + dy * t;
      const distance = (x - u) ** 2 + (y - v) ** 2;
      if (distance < best.distance) {
        let angle = Math.atan2(dy, dx);
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle < -Math.PI / 2) angle += Math.PI;
        best = {x: u, y: v, distance, angle};
      }
    }
    return best;
  }

  function plan(x, y, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    return (u, v) => [x + u * c - v * s, y + u * s + v * c];
  }

  function clear(x, y) {
    const town = x > 393 && x < 563 && y > 337 && y < 430;
    const gate = x > 450 && x < 506 && y >= 430 && y < 443;
    const landing = x > 534 && x < 545 && y > 502 && y < 518;
    const oppositeLanding = x > 548 && x < 560 && y > 528 && y < 544;
    return !town && !gate && !landing && !oppositeLanding && mask(x, y, 0) <= 15 && mask(x, y, 1) <= 48;
  }

  function terrain(x, y) {
    // Match the rendered relief triangles under each foundation.
    const step = 4, a = Math.floor(x / step) * step, b = Math.floor(y / step) * step;
    const u = (x - a) / step, v = (y - b) / step;
    const east = z(a + step, b), south = z(a, b + step);
    return u + v <= 1
      ? (1 - u - v) * z(a, b) + u * east + v * south
      : (u + v - 1) * z(a + step, b + step) + (1 - v) * east + (1 - u) * south;
  }

  function lot(toMap, w, d, slope) {
    const corners = [[-w,-d],[w,-d],[w,d],[-w,d]].map(([u, v]) => toMap(u, v));
    const xs = corners.map(p => p[0]), ys = corners.map(p => p[1]);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (occupied.some(([a,b,c,e]) => a < box[2] + .65 && b < box[3] + .65 && c > box[0] - .65 && e > box[1] - .65)) return;
    const nx = Math.ceil(w * 1.7), ny = Math.ceil(d * 1.7);
    let low = Infinity, high = -Infinity;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const [x, y] = toMap(w * (2 * i / nx - 1), d * (2 * j / ny - 1));
      if (!clear(x, y)) return;
      const ground = terrain(x, y);
      low = Math.min(low, ground);
      high = Math.max(high, ground);
    }
    if (high - low > slope) return;
    occupied.push(box);
    return {base: high + .16, bottom: low - .42};
  }

  function house(toMap, {base, bottom}, w, d, h, wall, tile, detailed) {
    const p = (u, v, dz) => xy(...toMap(u, v), base + dz);
    const walls = [[-w,-d],[w,-d],[w,d],[-w,d]];
    const foot = walls.map(([u, v]) => [u * 1.03, v * 1.05]);
    const skirt = foot.map(([u, v]) => xy(...toMap(u, v), bottom));
    const sill = .37;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const capA = p(...foot[i], sill), capB = p(...foot[j], sill);
      quad(skirt[i], skirt[j], capB, capA, '#908677');
      quad(capA, capB, p(...walls[j], sill), p(...walls[i], sill), '#a19886');
      quad(p(...walls[i], sill), p(...walls[j], sill), p(...walls[j], h), p(...walls[i], h), wall);
    }

    const rw = w + .74, rd = d + .64, rise = 1.72 + .16 * w, eave = h + .18;
    const bands = [0, .38, .71, 1];
    const gable = [1 - d / rd, ...bands.slice(1)];
    const roofRise = t => rise * (.57 * t + .43 * t * t);
    for (const side of [-1, 1]) {
      const u = w * side;
      for (const slope of [-1, 1]) {
        for (let j = 1; j < gable.length; j++) {
          const a = gable[j - 1], b = gable[j];
          const av = slope * rd * (1 - a), bv = slope * rd * (1 - b);
          const face = [p(u,av,h-.05), p(u,bv,h-.05), p(u,bv,eave+roofRise(b)), p(u,av,eave+roofRise(a))];
          quad(...(slope * side < 0 ? face : face.reverse()), wall);
        }
      }
      const v = side * (d + .025);
      const panel = (u0, u1, z0, z1, color) => {
        const coords = [p(u0,v,z0), p(u1,v,z0), p(u1,v,z1), p(u0,v,z1)];
        quad(...(side === 1 ? coords : coords.reverse()), color);
      };
      if (!detailed && side === -1) {
        panel(-.43, .41, h * .57, h * .72, '#594b3b');
        continue;
      }
      panel(-w, w, h - .30, h - .015, '#665547');
      panel(-.67, .58, sill, h * .70, '#74624f');
      panel(-.49, .39, sill, h * .65, '#423a32');
      const window = w * (side === 1 ? .60 : -.57);
      panel(window - .58, window + .55, h * .49, h * .76, '#6d5a49');
      panel(window - .45, window + .41, h * .54, h * .72, '#4d4137');
      if (detailed) {
        panel(window - .10, window + .02, h * .54, h * .72, '#85705b');
        panel(-.47, .41, h * .59, h * .66, '#554637');
      }
    }

    const cols = detailed ? 8 : 4;
    function roof(u, s, t, offset = 0) {
      const corner = Math.abs(u) ** 6 * (1 - t) ** 2;
      return p(u * (rw - .43 * t), s * rd * (1 - t),
        eave + roofRise(t) + .27 * corner + offset);
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < cols; i++) {
        const left = -1 + 2 * i / cols, right = -1 + 2 * (i + 1) / cols;
        const variation = Math.floor(rnd() * 13) - 6;
        for (let j = 0; j < bands.length - 1; j++) {
          const a = bands[j], b = bands[j + 1];
          quad(roof(left,side,a), roof(right,side,a), roof(right,side,b), roof(left,side,b),
            shade(tile, variation + (j === 1 ? 2 : j === 2 ? -3 : 0)));
          if (detailed) {
            const seam = left + (right - left) * .12;
            quad(roof(left,side,a,.023), roof(seam,side,a,.023),
              roof(seam,side,b,.023), roof(left,side,b,.023), shade(tile, variation - 11));
          }
        }
        quad(roof(left,side,0), roof(right,side,0),
          roof(right,side,0,-.24), roof(left,side,0,-.24), '#4e4940');
      }
      if (detailed) for (const end of [-1, 1]) {
        for (let j = 0; j < bands.length - 1; j++) {
          const a = bands[j], b = bands[j + 1];
          quad(roof(end,side,a), roof(end,side,b),
            roof(end,side,b,-.19), roof(end,side,a,-.19), shade(tile, -14));
        }
      }
    }
    const ridge = eave + rise;
    const edges = [
      [-.34, ridge - .04],[-.25, ridge + .25],[0, ridge + .40],
      [.25, ridge + .25],[.34, ridge - .04]
    ];
    for (let i = 1; i < edges.length; i++) {
      const [a, az] = edges[i - 1], [b, bz] = edges[i];
      quad(p(-rw+.23,a,az), p(rw-.23,a,az), p(rw-.23,b,bz), p(-rw+.23,b,bz),
        shade(tile, i === 2 ? 14 : i === 3 ? 7 : -13));
    }
    for (const end of [-1, 1]) {
      const u = (rw - .23) * end;
      for (let i = 2; i < edges.length; i++) tri(p(u,...edges[0]), p(u,...edges[i - 1]), p(u,...edges[i]), shade(tile,-5));
    }
  }

  function yard(toMap, detailed) {
    const corners = [[-4.2,-2.55],[4.2,-2.55],[4.2,2.55],[-4.2,2.55]];
    const rails = [[corners[0],corners[1]],[corners[1],corners[2]],[corners[3],corners[0]],
      [corners[2],[1.2,2.55]],[[-1.2,2.55],corners[3]]];
    for (const [[a,b],[c,d]] of rails) {
      const length = Math.hypot(c - a, d - b);
      const count = Math.ceil(length / 3.1);
      for (let i = 0; i < count; i++) {
        const start = i / count, end = (i + 1) / count;
        const from = toMap(a + (c-a) * start, b + (d-b) * start);
        const to = toMap(a + (c-a) * end, b + (d-b) * end);
        const z0 = terrain(...from), z1 = terrain(...to);
        box3(tri, ...from, z0 - .14, .17, .15, 1.50, '#736046', '#958064');
        for (const level of [.40, .98]) {
          quad(xy(...from,z0 + level), xy(...to,z1 + level),
            xy(...to,z1 + level + .20), xy(...from,z0 + level + .20), '#8a7453');
        }
      }
    }
    const gate = toMap(1.2, 2.55);
    box3(tri, ...gate, terrain(...gate)-.14, .17, .15, 1.50, '#736046', '#958064');
    const stacks = detailed ? [[-2.2,.1,1.03],[.3,-.62,.84],[2.41,.26,.68]] : [[-1.9,.13,1.04],[.55,-.53,.77]];
    for (const [u,v,r] of stacks) {
      const at = toMap(u, v), ground = terrain(...at);
      const rings = [[.83,-.19],[1,.33],[.71,1.01],[.23,1.51]];
      function stalk(i, ring) {
        const [a, b] = rings[ring], angle = i * Math.PI / 3;
        return xy(...toMap(u + Math.cos(angle) * a * r, v + Math.sin(angle) * a * r * .82), ground + b * r);
      }
      for (let i = 0; i < 6; i++) {
        const color = shade('#a89262', (i % 3 - 1) * 8);
        for (let j = 1; j < rings.length; j++) {
          quad(stalk(i,j-1), stalk(i+1,j-1), stalk(i+1,j), stalk(i,j), color);
        }
        tri(stalk(i,3), stalk(i+1,3), xy(...at, ground + r * 1.61),'#bcab7c');
      }
    }
  }

  let yardCount = 0;
  for (const [x, y, count] of anchors) {
    const localRoads = roads.filter(road => Math.abs(road.x - x) < 111 && Math.abs(road.y - y) < 111);
    const planned = x === 508 ? ferry : x === 605 ? east : [];
    const close = planned.length > 0 || x === 357 || x === 409;
    const extent = 15 + 1.65 * count;
    let placed = 0, courtyards = 0;
    for (let attempt = 0; placed < count && attempt < count * 27; attempt++) {
      const spot = planned[attempt] ?? (x === 945 ? hillside[attempt] : undefined);
      const reach = !close && attempt > count * 13 ? extent + (x === 945 ? 25 : 16) : extent;
      const radius = Math.sqrt(rnd()) * reach, phi = rnd() * Math.PI * 2;
      const a = spot ? spot[0] : x + Math.cos(phi) * radius;
      const b = spot ? spot[1] : y + Math.sin(phi) * radius * .72;
      const road = nearest(a, b, localRoads);
      if (road.distance > 1300 && !spot && attempt < count * 12) continue;
      const angle = road.angle * .72 + (rnd() - .5) * .40;
      const size = .83 + rnd() * .31;
      const w = (4.15 + rnd() * 1.15) * size, d = (2.01 + rnd() * .52) * size;
      const toMap = plan(a, b, angle);
      const foundation = lot(toMap, w + 1.02, d + .91, close ? 2.3 : 2.9);
      if (foundation === undefined) continue;
      const wall = clay[Math.floor(rnd() * clay.length)], tile = tiles[Math.floor(rnd() * tiles.length)];
      house(toMap, foundation, w, d, (2.7 + rnd() * .94) * size, wall, tile, close);
      pad(a, b, road.x, road.y, w, d);
      placed++;
      if (yardCount < 14 && courtyards < (planned.length ? 2 : 1) && (close || placed % 3 === 2)) {
        const direction = (road.y - b) * Math.cos(angle) - (road.x - a) * Math.sin(angle) < 0 ? 1 : -1;
        const bias = (rnd() - .5) * 5;
        const offsets = [[bias, direction * (d + 5.85)],[-bias, -direction * (d + 5.85)],
          [w + 6.35, direction * 1.55],[-w - 6.35, -direction * 1.55]];
        for (const offset of offsets) {
          const [cx, cy] = toMap(...offset);
          const courtyard = plan(cx, cy, angle + (rnd() - .5) * .2);
          if (lot(courtyard, 4.48, 2.84, 2.2) === undefined) continue;
          yard(courtyard, close);
          courtyards++;
          yardCount++;
          break;
        }
      }
    }
  }
}
