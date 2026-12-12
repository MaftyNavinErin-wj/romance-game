function buildScarps(tri, z, mask) {
  // The strike lines climb across the west and northwest faces of the hills.
  const exposures = [
    [25, 14, [[890, 337], [906, 328], [928, 313], [939, 293], [947, 272], [965, 255]]],
    [21, 12, [[951, 331], [961, 312], [967, 283], [978, 264], [999, 247]]],
    [28, 17, [[1042, 415], [1045, 396], [1054, 373], [1073, 352], [1094, 332]]],
    [20, 13, [[1084, 424], [1081, 405], [1091, 381], [1110, 367], [1127, 351]]],
    [33, 19, [[1143, 232], [1160, 212], [1181, 194], [1204, 180], [1225, 166], [1244, 152]]],
    [27, 16, [[1183, 254], [1199, 242], [1215, 226], [1232, 207], [1249, 187], [1263, 171]]],
    [32, 18, [[1344, 206], [1362, 185], [1385, 164], [1409, 145], [1435, 129], [1463, 114]]],
    [22, 12, [[195, 114], [201, 94], [213, 76], [230, 60], [249, 48], [268, 40]]],
    [19, 11, [[265, 106], [278, 89], [292, 73], [309, 58], [327, 47], [348, 41]]],
    [30, 18, [[-487, -116], [-480, -139], [-466, -161], [-444, -177], [-418, -188], [-392, -196]]],
    [22, 13, [[6, -54], [12, -74], [26, -91], [46, -103], [69, -111], [92, -114]]]
  ];

  // Across each exposure, narrow risers follow wider shelves. Both edges sink into soil.
  const bedding = [
    [0, -.12, .30], [.075, .035, .34], [.155, .235, .61],
    [.25, .397, .72], [.325, .447, .84], [.355, .505, .94], [.389, .288, .22],
    [.462, .352, .65], [.503, .455, .85], [.54, .248, .28],
    [.61, .292, .64], [.666, .371, .75], [.708, .148, .24],
    [.766, .192, .54], [.819, .244, .62], [.864, .058, .27],
    [.934, -.018, .32], [1, -.12, .30]
  ];
  const shadow = [90, 93, 89], lit = [151, 142, 119], soil = [99, 103, 81];

  for (const [index, [span, rise, points]] of exposures.entries()) {
    const line = curve(points, 9);
    const distances = [0];
    for (let i = 1; i < line.length; i++) {
      distances.push(distances[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    }
    const length = distances.at(-1);
    const tag = 11.7 + index * 8.37;
    const joints = [];
    for (let distance = 6; distance < length - 6;) {
      joints.push([distance, (noise(distance / 7, tag + 3) - .5) * 9, 1.15 + 1.4 * noise(distance, tag)]);
      distance += 7 + 15 * noise(distance / 4, tag + 14);
    }

    const columns = Math.ceil(length / 1.65);
    let previous, segment = 1;
    for (let i = 0; i <= columns; i++) {
      const t = i / columns, distance = t * length;
      while (segment < line.length - 1 && distance > distances[segment]) segment++;
      const part = (distance - distances[segment - 1]) / (distances[segment] - distances[segment - 1]);
      const [ax, ay] = line[segment - 1], [bx, by] = line[segment];
      const [tx, ty] = line[Math.max(0, segment - 2)];
      const [ux, uy] = line[Math.min(line.length - 1, segment + 1)];
      const tangent = Math.hypot(ux - tx, uy - ty);
      const dx = (ux - tx) / tangent, dy = (uy - ty) / tangent;
      const x = mix(ax, bx, part), y = mix(ay, by, part);
      const taper = ramp(0, .17, t) * (1 - ramp(.79, 1, t));
      const width = span * (.31 + .69 * taper) * (.73 + .56 * noise(distance / 24, tag));
      const center = (noise(distance / 16, tag + 19) - .5) * 5.7;
      const fold = (noise(distance / 32, tag + 8) - .5) * .24;
      const slump = (noise(distance / 18, tag + 27) - .5) * .15;
      const slope = z(x - 7 * dy, y + 7 * dx) - z(x + 7 * dy, y - 7 * dx);
      const amplitude = rise * taper * (.73 + .57 * noise(distance / 20, tag + 6)) * mix(.56, 1, ramp(1, 13, slope));

      const column = bedding.map(([u, profile], bed) => {
        const interior = Math.sin(Math.PI * u);
        const across = (u - .51 + interior * fold + Math.sin(2 * Math.PI * u) * slump) * width + center;
        const along = (noise(distance / 5, tag + bed * .48) - .5) * 1.15;
        const px = x + dy * across + dx * along, py = y - dx * across + dy * along;
        const surface = z(px, py);
        let seam = 0;
        for (const [fault, lean, cut] of joints) {
          const gap = Math.abs(distance - fault - (u - .5) * lean);
          seam = Math.max(seam, 1 - ramp(.12, cut, gap));
        }
        const erosion = (noise(distance / 2.8, tag + bed * .64) - .5) * .10;
        const protrusion = amplitude * (profile + interior * (erosion - .12 * seam));
        const inset = mix(2.45, .58, interior * taper);
        return {vertex: xy(px, py, surface + protrusion - inset), px, py, surface, seam, protrusion};
      });

      if (previous) {
        for (let bed = 1; bed < bedding.length; bed++) {
          const a = previous[bed - 1], b = previous[bed], c = column[bed - 1], d = column[bed];
          const mx = (a.px + b.px + c.px + d.px) / 4, my = (a.py + b.py + c.py + d.py) / 4;
          if (mask(mx, my, 0) > 16 || mask(mx, my, 1) > 16) continue;
          if ([a, b, c, d].some(p => p.surface < 19 || mask(p.px, p.py, 0) > 16 || mask(p.px, p.py, 1) > 16)) continue;

          const fissure = (a.seam + b.seam + c.seam + d.seam) / 4;
          const mineral = noise(distance / 12, tag + bed * .39) - .5;
          const weathering = noise(mx / 2.9, my / 2.3) - .5;
          const stone = ramp(.25, 2.7, (a.protrusion + b.protrusion + c.protrusion + d.protrusion) / 4);
          const tone = clamp(bedding[bed][2] + mineral * .36 - fissure * .31, 0, 1);
          const hex = lit.map((component, channel) => {
            const value = mix(soil[channel], mix(shadow[channel], component, tone) + weathering * 12, stone);
            return Math.round(value).toString(16).padStart(2, '0');
          });
          const color = '#' + hex.join('');
          if ((i + bed) % 2) {
            tri(a.vertex, b.vertex, c.vertex, color);
            tri(c.vertex, b.vertex, d.vertex, color);
          } else {
            tri(a.vertex, b.vertex, d.vertex, color);
            tri(a.vertex, d.vertex, c.vertex, color);
          }
        }
      }
      previous = column;
    }
  }
}
