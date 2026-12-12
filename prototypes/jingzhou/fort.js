// Xiangyang at map scale. Coordinates are east, south, and up.
function buildFort(tri) {
  const stone = '#77766a';
  const cap = '#898678';
  const mortar = '#626154';
  const plinth = '#8b8371';
  const earth = '#9a8a70';
  const road = '#aa997b';
  const timber = '#70493a';
  const darkWood = '#463631';
  const plaster = '#ad9677';
  const slate = '#535d5d';
  const bronze = '#9d8356';

  let seed = 0x5849414e;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function tint(color, amount) {
    const rgb = parseInt(color.slice(1), 16);
    const channel = shift => Math.max(0, Math.min(255, ((rgb >> shift) & 255) + amount));
    return '#' + ((1 << 24) | (channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).slice(1);
  }

  function vary(color, amount) {
    return tint(color, Math.round((random() * 2 - 1) * amount));
  }

  function quad(a, b, c, d, color) {
    tri(a, b, c, color);
    tri(a, c, d, color);
  }

  function rect(x0, x1, y0, y1, z) {
    return [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
  }

  function ground(x0, x1, y0, y1, z, color) {
    const points = rect(x0, x1, y0, y1, z);
    quad(...points, color);
  }

  function shell(lower, upper, side, top) {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(lower[i], lower[j], upper[j], upper[i], side);
    }
    if (top) quad(...upper, top);
  }

  function box(x0, x1, y0, y1, z0, z1, side, top = side) {
    const lower = rect(x0, x1, y0, y1, z0);
    const upper = rect(x0, x1, y0, y1, z1);
    shell(lower, upper, side, top);
  }

  function lerp(a, b, p) {
    return a + (b - a) * p;
  }

  function mix(a, b, p) {
    return a.map((v, i) => lerp(v, b[i], p));
  }

  function courses(lower, upper, side, rows, stoneWidth, color, contrast = 8) {
    const j = (side + 1) % 4;
    const a = lower[side];
    const b = lower[j];
    const c = upper[j];
    const d = upper[side];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(1, Math.round(length / stoneWidth));
    const nx = ((b[1] - a[1]) / length) * 0.008;
    const ny = ((a[0] - b[0]) / length) * 0.008;
    function face(u, v) {
      const p = mix(mix(a, b, u), mix(d, c, u), v);
      return [p[0] + nx, p[1] + ny, p[2]];
    }
    for (let row = 0; row < rows; row++) {
      const v0 = (row + 0.024) / rows;
      const v1 = (row + 0.975) / rows;
      const offset = row % 2 ? 0.5 : 0;
      for (let col = -1; col < count; col++) {
        const start = (col + offset) / count;
        const end = (col + offset + 1) / count;
        const u0 = Math.max(0, start + 0.019 / count);
        const u1 = Math.min(1, end - 0.019 / count);
        if (u1 <= u0) continue;
        quad(face(u0, v0), face(u1, v0), face(u1, v1), face(u0, v1), vary(color, contrast));
      }
    }
  }

  function masonry(x0, x1, y0, y1, z0, z1, rows, color = stone) {
    const lower = rect(x0, x1, y0, y1, z0);
    const upper = rect(x0, x1, y0, y1, z1);
    shell(lower, upper, mortar, cap);
    for (let side = 0; side < 4; side++) courses(lower, upper, side, rows, 0.58, color);
  }

  function rampart(x0, x1, y0, y1, height, outerSide) {
    const longX = outerSide % 2 === 0;
    const ax = longX ? 0 : 1;
    const cross0 = longX ? y0 : x0;
    const cross1 = longX ? y1 : x1;
    const along0 = longX ? x0 : y0;
    const along1 = longX ? x1 : y1;
    const sign = outerSide === 0 || outerSide === 3 ? -1 : 1;
    const outer = sign < 0 ? cross0 : cross1;
    const inner = sign < 0 ? cross1 : cross0;
    function band(inset, z) {
      return rect(x0 + ax * inset, x1 - ax * inset, y0 + (1 - ax) * inset, y1 - (1 - ax) * inset, z);
    }
    function rail(a, b, c, d, z0, z1, color, top = color) {
      if (longX) box(a, b, c, d, z0, z1, color, top);
      else box(c, d, a, b, z0, z1, color, top);
    }
    const base = band(0, 0);
    const foot = band(0, 0.16);
    const shoulder = band(0.15, height - 0.1);
    const coping = band(0.13, height);
    shell(base, foot, '#797364');
    shell(foot, shoulder, mortar);
    courses(foot, shoulder, outerSide, 5, 0.68, stone, 9);
    courses(foot, shoulder, (outerSide + 2) % 4, 4, 0.76, '#827e6d');
    shell(shoulder, coping, cap, '#a09986');

    const outerEdge = outer - sign * 0.13;
    const innerEdge = inner + sign * 0.13;
    const c0 = Math.min(outerEdge, outerEdge - sign * 0.22);
    const c1 = Math.max(outerEdge, outerEdge - sign * 0.22);
    rail(along0, along1, c0, c1, height, height + 0.16, '#747267', cap);
    rail(along0, along1, Math.min(innerEdge, innerEdge + sign * 0.13), Math.max(innerEdge, innerEdge + sign * 0.13), height, height + 0.11, '#838072', cap);

    const count = Math.max(1, Math.round((along1 - along0) / 0.61));
    const pitch = (along1 - along0) / count;
    for (let i = 0; i < count; i++) {
      const a = along0 + (i + 0.17) * pitch;
      const b = along0 + (i + 0.81) * pitch;
      rail(a, b, c0, c1, height + 0.16, height + 0.405, vary(stone, 4), '#969083');
    }
  }

  function roof(place, w, d, base, rise, color, ornate) {
    const ridgeX = w * (ornate ? 0.27 : 0.32);
    const bands = ornate ? [0, 0.18, 0.44, 0.72, 1] : [0, 0.28, 0.65, 1];
    function surface(side, u, v) {
      const s = lerp(w / 2, ridgeX, v);
      const t = (d / 2) * (1 - v);
      const corners = [[-s, -t], [s, -t], [s, t], [-s, t]];
      const [x0, y0] = corners[side];
      const [x1, y1] = corners[(side + 1) % 4];
      // A shallow eave, a steeper crown, and small lifted corners.
      const corner = Math.pow(Math.abs(2 * u - 1), 5) * Math.pow(1 - v, 3);
      const z = base + rise * (0.47 * v + 0.53 * v * v) + rise * 0.13 * corner;
      return place(lerp(x0, x1, u), lerp(y0, y1, u), z);
    }
    for (let side = 0; side < 4; side++) {
      const short = side % 2 !== 0;
      const cols = Math.max(short ? 2 : 3, Math.round((short ? d : w) * (ornate ? 4.2 : 2.25)));
      for (let col = 0; col < cols; col++) {
        const u0 = col / cols;
        const u1 = (col + 1) / cols;
        const tile = vary(color, ornate ? 7 : 5);
        for (let i = 0; i < bands.length - 1; i++) {
          const v0 = bands[i];
          const v1 = bands[i + 1];
          const a = surface(side, u0, v0);
          const b = surface(side, u1, v0);
          const c = surface(side, u1, v1);
          if (short && v1 === 1) tri(a, b, c, tile);
          else quad(a, b, c, surface(side, u0, v1), tint(tile, i % 2 ? -2 : 0));
        }
        const a = surface(side, u0, 0);
        const b = surface(side, u1, 0);
        const low = ornate ? 0.082 : 0.055;
        quad([a[0], a[1], a[2] - low], [b[0], b[1], b[2] - low], b, a, tint(tile, -16));

        if (ornate && col % 3 === 0) {
          const center = (u0 + u1) / 2;
          const left = center - 0.13 / cols;
          const right = center + 0.13 / cols;
          for (let i = 0; i < bands.length - 1; i++) {
            const v0 = bands[i];
            const v1 = bands[i + 1];
            const rib = (u, v) => {
              const p = surface(side, u, v);
              p[2] += 0.009;
              return p;
            };
            if (short && v1 === 1) tri(rib(left, v0), rib(right, v0), rib(right, v1), tint(tile, 8));
            else quad(rib(left, v0), rib(right, v0), rib(right, v1), rib(left, v1), tint(tile, 8));
          }
        }
      }
    }
    const ridge = base + rise;
    const halfRidge = ridgeX + 0.025;
    const keelColor = tint(color, -10);
    const ridgeMesh = [
      [-halfRidge, ridge + 0.11], [-halfRidge + 0.15, ridge + 0.071],
      [halfRidge - 0.15, ridge + 0.071], [halfRidge, ridge + 0.11],
    ];
    const gauge = ornate ? 0.055 : 0.041;
    for (let i = 0; i < ridgeMesh.length - 1; i++) {
      const [x0, z0] = ridgeMesh[i];
      const [x1, z1] = ridgeMesh[i + 1];
      quad(place(x0, -gauge, ridge - 0.015), place(x1, -gauge, ridge - 0.015), place(x1, 0, z1), place(x0, 0, z0), keelColor);
      quad(place(x1, gauge, ridge - 0.015), place(x0, gauge, ridge - 0.015), place(x0, 0, z0), place(x1, 0, z1), tint(color, 6));
    }
    tri(place(-halfRidge, gauge, ridge - 0.015), place(-halfRidge, -gauge, ridge - 0.015), place(-halfRidge, 0, ridgeMesh[0][1]), keelColor);
    tri(place(halfRidge, -gauge, ridge - 0.015), place(halfRidge, gauge, ridge - 0.015), place(halfRidge, 0, ridgeMesh[3][1]), keelColor);
  }

  function hall(x, y, z, w, d, h, options = {}) {
    const { rotate = false, ornate = false, tower = false, color = plaster, tiles = slate } = options;
    const place = (a, b, c) => rotate ? [x - b, y + a, z + c] : [x + a, y + b, z + c];
    const localBox = (x0, x1, y0, y1, z0, z1, wall, top = wall) => {
      if (rotate) box(x - y1, x - y0, y + x0, y + x1, z + z0, z + z1, wall, top);
      else box(x + x0, x + x1, y + y0, y + y1, z + z0, z + z1, wall, top);
    };
    const face = (x0, x1, y, z0, z1, color) => {
      quad(place(x1, y, z0), place(x0, y, z0), place(x0, y, z1), place(x1, y, z1), color);
    };
    const halfW = w / 2;
    const halfD = d / 2;
    const rise = Math.min(tower ? 0.59 : 0.78, d * (ornate ? 0.35 : 0.39));
    const extend = ornate ? 0.23 : 0.14;
    const sill = ornate ? 0.115 : 0.076;
    const post = ornate ? 0.058 : 0.045;
    localBox(-halfW - 0.085, halfW + 0.085, -halfD - 0.078, halfD + 0.094, 0, sill, plinth, cap);

    if (ornate && !tower) {
      // The roof eave shelters a recessed facade and a row of timber columns.
      localBox(-halfW + 0.07, halfW - 0.07, -halfD, halfD - 0.19, sill, h - 0.11, color);
    } else {
      localBox(-halfW, halfW, -halfD, halfD, sill, h - 0.11, color);
    }
    localBox(-halfW - 0.045, halfW + 0.045, -halfD - 0.042, halfD + 0.042, h - 0.16, h - 0.055, darkWood);
    localBox(-halfW - 0.067, halfW + 0.067, -halfD - 0.072, halfD + 0.079, h - 0.079, h, timber);
    const bays = ornate ? Math.max(3, Math.min(7, 2 * Math.floor(w / 1.5) + 1)) : (w > 1.45 ? 3 : 2);
    const facade = ornate && !tower ? halfD - 0.19 : halfD;
    const bay = (w - 0.16) / bays;
    for (let i = 0; i <= bays; i++) {
      const a = -halfW + 0.08 + bay * i;
      localBox(a - post, a + post, halfD - 0.05, halfD + 0.056, sill, h - 0.069, timber);
      if (ornate) {
        localBox(a - post * 1.47, a + post * 1.47, halfD - 0.065, halfD + 0.073, sill, sill + 0.065, plinth);
        localBox(a - post * 1.7, a + post * 1.7, halfD - 0.096, halfD + 0.13, h - 0.24, h - 0.163, timber);
        localBox(a - post * 2.13, a + post * 2.13, halfD - 0.115, halfD + 0.14, h - 0.183, h - 0.12, darkWood);
      }
    }
    for (let i = 0; i < bays; i++) {
      const a = -halfW + 0.08 + bay * (i + 0.5);
      const width = bay * (ornate ? 0.32 : 0.27);
      const doorway = !tower && i === Math.floor(bays / 2);
      const bottom = doorway ? sill : h * (tower ? 0.34 : 0.4);
      const top = h * (tower ? 0.78 : 0.79);
      face(a - width, a + width, facade + 0.015, bottom, top, darkWood);
      if (doorway) {
        face(a - width * 0.85, a - 0.013, facade + 0.02, bottom, top - 0.035, timber);
        face(a + 0.013, a + width * 0.85, facade + 0.02, bottom, top - 0.035, tint(timber, 5));
      } else if (ornate) {
        for (let slat = -1; slat <= 1; slat++) {
          const v = a + slat * width * 0.52;
          face(v - 0.014, v + 0.014, facade + 0.02, bottom, top, timber);
        }
        localBox(a - width - 0.024, a + width + 0.024, facade + 0.016, facade + 0.061, bottom - 0.025, bottom + 0.01, timber);
      }
    }
    for (const side of [-1, 1]) {
      const edge = side * halfW;
      for (const u of [-halfD + 0.062, halfD - 0.06]) {
        localBox(edge - 0.024, edge + 0.024, u - 0.052, u + 0.052, sill, h - 0.068, timber);
      }
      const u = halfD * 0.42;
      const right = edge + side * 0.016;
      quad(place(right, -side * u, h * 0.43), place(right, side * u, h * 0.43), place(right, side * u, h * 0.77), place(right, -side * u, h * 0.77), darkWood);
      if (ornate) {
        for (const slat of [-0.52, 0, 0.52]) {
          const a = u * slat - side * 0.019;
          const b = u * slat + side * 0.019;
          const faceX = edge + side * 0.02;
          quad(place(faceX, a, h * 0.43), place(faceX, b, h * 0.43), place(faceX, b, h * 0.77), place(faceX, a, h * 0.77), timber);
        }
      }
    }

    roof(place, w + 2 * extend, d + 2 * extend, h, rise, tiles, ornate);
  }

  function arch(x, y0, y1, w, jamb, rise, top, portalHeight) {
    const left = x - w / 2;
    const right = x + w / 2;
    const outline = [];
    const rim = [];
    const count = 10;
    for (let i = 0; i <= count; i++) {
      const a = (1 - i / count) * Math.PI;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      outline.push([x + (w / 2) * cos, jamb + rise * sin]);
      rim.push([x + (w / 2 + 0.136) * cos, jamb + (rise + 0.136) * sin]);
    }
    const profile = (p, y) => [p[0], y, p[1]];
    for (let i = 0; i < count; i++) {
      const a = outline[i];
      const b = outline[i + 1];
      const c = rim[i];
      const d = rim[i + 1];
      quad(profile(b, y0), profile(a, y0), profile(a, y1), profile(b, y1), vary('#625a49', 6));
      quad(profile(c, y0), profile(d, y0), [d[0], y0, top], [c[0], y0, top], vary(stone, 6));
      quad(profile(d, y1), profile(c, y1), [c[0], y1, top], [d[0], y1, top], vary(stone, 6));
      quad(profile(a, y0 - 0.016), profile(b, y0 - 0.016), profile(d, y0 - 0.016), profile(c, y0 - 0.016), vary(cap, 10));
      quad(profile(b, y1 + 0.016), profile(a, y1 + 0.016), profile(c, y1 + 0.016), profile(d, y1 + 0.016), vary(cap, 10));
    }
    box(left - 0.136, left, y0 - 0.018, y1 + 0.018, 0, jamb, cap);
    box(right, right + 0.136, y0 - 0.018, y1 + 0.018, 0, jamb, cap);
    box(left - 0.17, left + 0.008, y1 - 0.035, y1 + 0.038, jamb - 0.031, jamb + 0.019, plinth);
    box(right - 0.008, right + 0.17, y1 - 0.035, y1 + 0.038, jamb - 0.031, jamb + 0.019, plinth);
    box(left - 0.136, right + 0.136, y0, y1, top, portalHeight, stone, cap);
  }

  function gate(x, y0, y1, halfW, opening, height, jamb, rise) {
    const gap = opening / 2 + 0.136;
    masonry(x - halfW, x - gap, y0, y1, 0, height, 5);
    masonry(x + gap, x + halfW, y0, y1, 0, height, 5);
    arch(x, y0, y1, opening, jamb, rise, height - 0.096, height);
    box(x - halfW - 0.04, x + halfW + 0.04, y0 - 0.054, y1 + 0.045, height - 0.051, height + 0.021, cap, '#a69c86');
  }

  function turret(x, y, height, larger) {
    const size = larger ? 1.86 : 1.64;
    const r = size / 2;
    const lower = rect(x - r, x + r, y - r, y + r, 0);
    const upper = rect(x - r + 0.13, x + r - 0.13, y - r + 0.13, y + r - 0.13, height);
    shell(lower, upper, mortar, cap);
    for (let side = 0; side < 4; side++) courses(lower, upper, side, 6, 0.53, '#7c796a');
    box(x - r + 0.063, x + r - 0.063, y - r + 0.063, y + r - 0.063, height - 0.09, height + 0.018, cap);
    hall(x, y, height, size - 0.29, size - 0.39, larger ? 0.8 : 0.68, { ornate: true, tower: true, color: '#756154' });
  }

  function roundTrunk(a, b, widthA, widthB, color) {
    for (let i = 0; i < 6; i++) {
      const t0 = Math.PI * i / 3;
      const t1 = Math.PI * (i + 1) / 3;
      const offset = ([x, y, z], w, t) => [x + w * Math.cos(t), y + w * Math.sin(t), z];
      quad(offset(a, widthA, t0), offset(a, widthA, t1), offset(b, widthB, t1), offset(b, widthB, t0), vary(color, 7));
    }
  }

  function foliage(x, y, z, w, h, color) {
    const edges = 6;
    const rotation = random() * Math.PI * 2;
    const rings = [];
    for (const [height, spread, drift] of [[-0.39, 0.81, 0], [0.26, 0.87, 0.2]]) {
      const layer = [];
      for (let i = 0; i < edges; i++) {
        const a = (i + drift) * 2 * Math.PI / edges + rotation;
        const radius = w * spread * (0.79 + random() * 0.31);
        layer.push([x + Math.cos(a) * radius, y + Math.sin(a) * radius, z + h * (height + (random() - 0.5) * 0.15)]);
      }
      rings.push(layer);
    }
    const bottom = [x + w * 0.11, y, z - h * 0.81];
    const top = [x - w * 0.12, y + w * 0.18, z + h * 0.81];
    for (let i = 0; i < edges; i++) {
      const j = (i + 1) % edges;
      tri(rings[0][j], rings[0][i], bottom, vary(color, 5));
      quad(rings[0][i], rings[0][j], rings[1][j], rings[1][i], vary(color, 6));
      tri(rings[1][i], rings[1][j], top, vary(color, 6));
    }
  }

  function tree(x, y, height, color, narrow = false) {
    const fork = [x + height * 0.04, y - height * 0.02, height * 0.53];
    roundTrunk([x, y, 0.021], fork, height * 0.036, height * 0.019, '#61503a');
    const crown = narrow ? 0.2 : 0.31;
    const spread = narrow ? 0.09 : 0.23;
    const blobs = 3;
    for (let i = 0; i < blobs; i++) {
      const angle = i * Math.PI * 2 / blobs;
      const a = x + height * spread * Math.cos(angle);
      const b = y + height * spread * Math.sin(angle);
      const c = height * (0.62 + 0.11 * random());
      roundTrunk(fork, [a, b, c], height * 0.023, height * 0.011, '#60503a');
      foliage(a, b, c, height * crown * (0.63 + 0.19 * random()), height * 0.3, vary(color, 6));
    }
    foliage(x + height * 0.03, y - height * 0.04, height * 0.84, height * crown * 0.8, height * 0.34, vary(color, 7));
  }

  function shape(x, y, rx, ry, z, color, corners = 8) {
    const center = [x, y, z];
    const edge = [];
    for (let i = 0; i < corners; i++) {
      const a = i * Math.PI * 2 / corners;
      const r = 0.87 + random() * 0.14;
      edge.push([x + rx * Math.cos(a) * r, y + ry * Math.sin(a) * r, z]);
    }
    for (let i = 0; i < corners; i++) tri(center, edge[i], edge[(i + 1) % corners], color);
  }

  // Packed earth, wall shadows, the main street, cross lanes, and surfaced courtyards.
  ground(-8.47, 8.47, -5.57, 5.57, 0.001, earth);
  ground(-8.35, 8.34, 3.93, 5.48, 0.002, '#90816a');
  ground(-8.35, 8.34, 4.48, 5.49, 0.003, '#867860');
  ground(-8.35, 8.34, 4.9, 5.5, 0.004, '#786c59');
  ground(7.28, 8.41, -5.45, 4.92, 0.005, '#8b7e67');
  ground(7.61, 8.42, -5.46, 4.93, 0.006, '#7d715c');
  ground(-7.9, 7.9, 1.2, 1.88, 0.011, '#a59375');
  ground(-7.85, -4.05, -1.8, -1.41, 0.011, '#a18e72');
  ground(4.08, 7.83, -1.92, -1.52, 0.011, '#a79273');
  ground(-4.69, -4.08, -4.83, 4.78, 0.012, '#a89778');
  ground(4.08, 4.6, -4.83, 4.78, 0.012, '#aa9876');
  ground(-0.91, 0.91, -4.49, 8.16, 0.016, road);
  ground(-2.54, 2.38, 6.06, 8.12, 0.011, '#968769');
  ground(-1.19, 0.2, 7.93, 8.65, 0.013, '#a18c6d');
  ground(-3.46, 3.43, -4.66, 0.74, 0.021, '#9d9078');
  ground(-2.39, 2.39, -2.22, 0.55, 0.022, '#9a8f79');
  ground(-0.64, 0.64, -2.35, 0.84, 0.025, '#b0a083');

  for (let i = 0; i < 27; i++) {
    const y = 1.03 + i * 0.19;
    const x = (i % 2 ? -0.79 : 0.74) + (random() - 0.5) * 0.17;
    shape(x, y, 0.07 + random() * 0.11, 0.041 + random() * 0.025, 0.019, vary(road, 12), 5);
  }
  for (let i = 0; i < 11; i++) {
    const y = -2.17 + i * 0.24;
    ground(-0.61, 0.61, y, y + 0.014, 0.027, '#998d75');
  }

  // Four walls. The south span is interrupted by the gate and its lower outer court.
  rampart(-8.08, 8.08, -6, -4.93, 1.96, 0);
  rampart(-9, -7.9, -5.08, 5.08, 1.89, 3);
  rampart(7.9, 9, -5.08, 5.08, 1.89, 1);
  rampart(-8.08, -1.77, 4.92, 6, 1.8, 2);
  rampart(1.77, 8.08, 4.92, 6, 1.8, 2);
  turret(-8.07, -5.07, 2.02, true);
  turret(8.07, -5.07, 2.02, true);
  turret(-8.18, 5.18, 1.88, false);
  turret(8.18, 5.18, 1.88, false);

  gate(0, 4.77, 6.03, 1.78, 1.47, 1.95, 0.86, 0.54);
  hall(0, 5.37, 1.97, 3.28, 1.69, 0.66, { ornate: true, tower: true, color: '#786454' });
  hall(0, 5.29, 3.04, 2.51, 1.31, 0.61, { ornate: true, tower: true, color: '#826955', tiles: '#505a5b' });
  box(-0.36, 0.36, 5.951, 5.977, 3.132, 3.28, darkWood);
  box(-0.3, 0.3, 5.975, 5.985, 3.168, 3.216, bronze);

  rampart(-2.72, -2.09, 5.82, 8.08, 1.12, 3);
  rampart(2.12, 2.75, 5.85, 8.08, 1.12, 1);
  rampart(-2.72, -1.43, 7.7, 8.23, 1.12, 2);
  rampart(0.44, 2.75, 7.7, 8.23, 1.12, 2);
  gate(-0.495, 7.68, 8.23, 0.935, 0.92, 1.29, 0.65, 0.29);
  hall(-0.495, 7.98, 1.31, 1.62, 0.64, 0.4, { color: '#8c725c', tiles: '#59605e' });

  // The magistrate's courtyard faces the south gate across the main street.
  masonry(-3.58, 3.58, -4.78, -4.59, 0.021, 0.68, 3, '#938774');
  masonry(-3.61, -3.39, -4.59, 0.77, 0.021, 0.64, 3, '#958776');
  masonry(3.39, 3.61, -4.59, 0.77, 0.021, 0.64, 3, '#958776');
  masonry(-3.61, -0.85, 0.62, 0.82, 0.021, 0.60, 3, '#978976');
  masonry(0.85, 3.61, 0.62, 0.82, 0.021, 0.60, 3, '#978976');
  box(-2.81, 2.81, -4.35, -2.55, 0.02, 0.31, '#827969', '#a09885');
  box(-2.86, 2.86, -4.38, -2.51, 0.274, 0.321, cap, '#a9a08c');
  box(-1.23, 1.23, -2.53, -2.14, 0.021, 0.112, plinth, '#aca087');
  box(-1.18, 1.18, -2.53, -2.27, 0.111, 0.202, plinth, '#aba08b');
  box(-1.13, 1.13, -2.53, -2.39, 0.201, 0.277, plinth, '#afa48c');
  hall(0, -3.39, 0.321, 4.83, 1.56, 1.3, { ornate: true, color: '#b49a7a', tiles: '#4f5a5b' });
  hall(-2.63, -1.16, 0.023, 1.75, 0.99, 0.87, { ornate: true, rotate: true, color: '#a99074' });
  hall(2.63, -1.19, 0.023, 1.78, 1.07, 0.9, { ornate: true, rotate: true, color: '#ae9576' });
  hall(0, 0.72, 0.5, 1.73, 0.59, 0.36, { ornate: true, tower: true, color: '#846b54' });
  // Entrance pillars keep the courtyard gate open at street level.
  for (const x of [-0.65, 0.65]) {
    for (const y of [0.48, 0.95]) {
      box(x - 0.07, x + 0.07, y - 0.05, y + 0.05, 0.026, 0.58, timber);
      box(x - 0.095, x + 0.095, y - 0.07, y + 0.07, 0.026, 0.101, plinth);
    }
  }

  const houses = [
    [-6.79, -4.2, 1.45, 0.91, 0.61], [-5.16, -4.17, 1.28, 0.81, 0.69],
    [-6.51, -2.81, 1.93, 0.96, 0.73], [-5.13, -2.76, 1.44, 0.79, 0.61, true],
    [-7.04, -0.97, 1.52, 0.71, 0.67, true], [-5.83, -0.68, 1.46, 0.88, 0.72],
    [-6.95, 0.67, 1.4, 0.75, 0.59], [-5.15, 0.58, 1.61, 0.77, 0.65],
    [-7.02, 2.64, 1.73, 1.03, 0.71, true], [-5.35, 2.64, 1.54, 0.84, 0.74],
    [-5.72, 4.00, 1.8, 0.89, 0.7], [-3.66, 3.32, 1.23, 0.86, 0.63, true],
    [-2.63, 1.99, 1.85, 0.91, 0.84], [-2.30, 3.63, 1.35, 0.83, 0.66, true],
    [5.32, -4.14, 1.48, 0.9, 0.78], [6.94, -4.14, 1.43, 0.77, 0.63],
    [5.15, -2.8, 1.42, 0.77, 0.62, true], [6.55, -2.75, 1.92, 0.92, 0.72],
    [5.31, -0.85, 1.67, 0.89, 0.76], [7.03, -0.52, 1.39, 0.83, 0.62, true],
    [5.37, 0.57, 1.64, 0.81, 0.67], [6.84, 0.78, 1.42, 0.72, 0.57],
    [5.77, 2.56, 1.72, 0.96, 0.75], [7.05, 2.63, 1.47, 0.75, 0.63, true],
    [5.52, 4.11, 1.44, 0.8, 0.69], [3.33, 2.26, 1.18, 0.74, 0.6, true],
    [2.14, 2.04, 1.53, 0.87, 0.78, true], [2.92, 3.94, 2.08, 1.11, 0.84],
  ];
  const roofColors = ['#555f60', '#5a605b', '#61635b', '#4f595b', '#65645b', '#5c6161'];
  houses.forEach(([x, y, w, d, h, rotate], i) => {
    shape(x + 0.22, y - 0.19, (rotate ? d : w) * 0.65, (rotate ? w : d) * 0.72, 0.014, '#897b65');
    hall(x, y, 0.016, w, d, h, { rotate, color: vary(plaster, 12), tiles: roofColors[i % roofColors.length] });
  });

  // Shop tables and covered stalls make the space beside the gate read as a street.
  function stall(x, y, color) {
    box(x - 0.31, x + 0.31, y - 0.22, y + 0.18, 0.036, 0.23, timber);
    box(x - 0.36, x + 0.36, y - 0.25, y + 0.22, 0.218, 0.264, '#8f7458');
    for (const a of [-0.29, 0.29]) {
      box(x + a - 0.019, x + a + 0.019, y - 0.21, y - 0.173, 0.018, 0.62, darkWood);
      box(x + a - 0.019, x + a + 0.019, y + 0.14, y + 0.177, 0.018, 0.514, darkWood);
    }
    quad([x - 0.41, y - 0.29, 0.64], [x + 0.41, y - 0.29, 0.64], [x + 0.41, y + 0.25, 0.51], [x - 0.41, y + 0.25, 0.51], color);
    quad([x + 0.41, y + 0.25, 0.465], [x - 0.41, y + 0.25, 0.465], [x - 0.41, y + 0.25, 0.51], [x + 0.41, y + 0.25, 0.51], tint(color, -12));
  }

  stall(-1.38, 2.87, '#8f775b');
  stall(1.35, 3.27, '#a28d69');
  stall(-1.42, 3.76, '#897b60');
  stall(1.42, 1.21, '#97765b');
  for (const [x, y] of [[-3.93, 3.9], [-5.21, 3.22], [4.99, 3.21], [3.9, 3.65], [-2.17, 4.41], [1.45, 4.30], [2.19, 5.04]]) {
    box(x - 0.095, x + 0.095, y - 0.081, y + 0.081, 0.021, 0.185, '#80634c', '#aa8e68');
    box(x + 0.112, x + 0.245, y - 0.05, y + 0.083, 0.021, 0.143, '#8c7156', '#a38964');
  }

  const groves = [
    [-7.31, -3.33, 1.33, '#5a634b'], [-5.86, -0.06, 1.13, '#61694a'],
    [-6.92, 3.93, 1.46, '#62664b'], [-4.93, -1.13, 1.14, '#5a634d'],
    [-3.02, -4.18, 1.13, '#575f48', true], [3.06, -4.17, 1.19, '#5c644b', true],
    [-2.71, 0.13, 1.1, '#666b51'], [2.76, 0.12, 1.16, '#60684b'],
    [5.82, -3.09, 1.33, '#5f664b'], [6.41, -0.65, 1.35, '#626747'],
    [6.74, 3.84, 1.42, '#60664b'], [4.97, -0.10, 1.14, '#656b50'],
    [-10.3, 2.46, 1.25, '#5e6649'], [9.85, 3.99, 1.36, '#59634b'],
    [-4.45, 7.05, 1.32, '#626b50'], [4.82, 7.78, 1.31, '#62674b'],
    [7.32, 7.05, 1.2, '#676947'], [-7.36, 7.44, 1.17, '#62664b'],
  ];
  for (const [x, y, h, color, narrow] of groves) {
    if (Math.abs(x) < 8.0 && y < 4.8) shape(x + 0.18, y - 0.14, h * 0.38, h * 0.28, 0.028, '#84765f');
    tree(x, y, h, color, narrow);
  }

  // Sparse houses outside the enclosure, with individual earthen foundations.
  for (const [x, y, w, d, h, rotate] of [
    [-10.14, 0.58, 1.63, 0.89, 0.63, true], [10.23, 2.07, 1.47, 0.87, 0.69, true],
    [-5.92, 7.43, 1.49, 0.77, 0.61], [6.12, 7.76, 1.65, 0.84, 0.63],
  ]) {
    shape(x + 0.03, y + 0.06, (rotate ? d : w) * 0.69, (rotate ? w : d) * 0.68, 0.001, '#9a8a70');
    hall(x, y, 0.006, w, d, h, { rotate, color: vary(plaster, 8), tiles: '#646359' });
  }

  // Small blue command pennants on the ramparts.
  for (const [x, y] of [[-6.20,5.55],[-2.9,5.55],[2.9,5.55],[6.20,5.55],[-6.18,-5.55],[6.18,-5.55]]) {
    box(x-.039,x+.039,y-.04,y+.04,1.6,3.62,'#926539','#d8ac67');
    quad([x,y,3.51],[x+.62,y+.16,3.44],[x+.60,y+.16,2.61],[x,y,2.69],'#32506a');
    quad([x+.6,y+.16,3.44],[x+1.06,y+.07,3.52],[x+1.1,y+.07,2.69],[x+.60,y+.16,2.61],'#28445b');
    quad([x,y,3.51],[x+1.08,y+.1,3.52],[x+1.08,y+.1,3.45],[x,y,3.44],'#d3ae70');
  }
}