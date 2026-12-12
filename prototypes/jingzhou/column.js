// Unit meshes face south (+y). Positions are relative to the formation's ground center.
function buildColumn(tri, mounted, palette, phase) {
  function blend(a, b, amount) {
    const channels = [1, 3, 5].map(index => {
      const first = parseInt(a.slice(index, index + 2), 16);
      const second = parseInt(b.slice(index, index + 2), 16);
      return Math.round(first + (second - first) * amount).toString(16).padStart(2, '0');
    });
    return '#' + channels.join('');
  }

  const cloth = blend(palette, '#625345', 0.27);
  const clothShadow = blend(cloth, '#302722', 0.30);
  const clothEdge = blend(cloth, '#c2ab7d', 0.19);
  const iron = '#565751';
  const ironLight = '#686b63';
  const ironDark = '#393b36';
  const leather = '#463931';
  const boots = '#332a25';
  const skin = '#a68061';
  const brass = '#a19165';
  const horseCoats = ['#725649', '#67534a', '#857064', '#65524a', '#766456', '#846e5b'];
  const rowCount = mounted ? 2 : 3;
  const columnCount = mounted ? 3 : 4;
  const columnSpacing = mounted ? 1.732 : 1.026;
  const rowSpacing = mounted ? 1.33 : 1.066;
  const centerX = mounted ? 0 : .022;
  const centerY = mounted ? .055 : -.031;

  function shell(rings, colors, emit) {
    const sides = rings[0].length;
    for (let band = 0; band < rings.length - 1; band++) {
      const low = rings[band];
      const high = rings[band + 1];
      const shade = colors[band];
      for (let i = 0; i < sides; i++) {
        const next = (i + 1) % sides;
        const color = Array.isArray(shade) ? shade[i % shade.length] : shade;
        emit(low[i], low[next], high[next], color);
        emit(low[i], high[next], high[i], color);
      }
    }
    const first = rings[0];
    const last = rings[rings.length - 1];
    const bottom = Array.isArray(colors[0]) ? colors[0][0] : colors[0];
    const lastColor = colors[colors.length - 1];
    const top = Array.isArray(lastColor) ? lastColor[0] : lastColor;
    for (let i = 1; i < sides - 1; i++) {
      emit(first[0], first[i + 1], first[i], bottom);
      emit(last[0], last[i], last[i + 1], top);
    }
  }

  for (let row = 0; row < rowCount; row++) {
    for (let col = 0; col < columnCount; col++) {
      const x = centerX + (col - (columnCount - 1) / 2) * columnSpacing + (row % 2 - 0.5) * .045;
      const y = centerY + (row - (rowCount - 1) / 2) * rowSpacing + ((col * 3 + row) % 5 - 2) * .019;
      const turn = ((col + row * 2) % 5 - 2) * 0.028;
      const swing = (phase + row + col) % 2 ? 1 : -1;
      const emit = (a, b, c, color) => {
        const place = ([u, v, w]) => [x + u + turn * v, y + v - turn * u, w];
        tri(place(a), place(b), place(c), color);
      };

      function profile(axis, rings, sides, colors, angle = Math.PI / sides) {
        const vertices = rings.map(([x, y, z, width, depth]) => {
          return Array.from({ length: sides }, (_, i) => {
            const theta = angle + i * Math.PI * 2 / sides;
            const u = x + Math.cos(theta) * width;
            const v = Math.sin(theta) * depth;
            return axis === 'z' ? [u, y + v, z] : [u, y, z - v];
          });
        });
        shell(vertices, colors, emit);
      }

      function beam(start, end, first, last, color) {
        const [dx, dy, dz] = end.map((value, i) => value - start[i]);
        const length = Math.hypot(dx, dy, dz);
        const direction = [dx / length, dy / length, dz / length];
        const reference = Math.abs(direction[0]) < 0.85 ? [1, 0, 0] : [0, 1, 0];
        const horizontal = cross(reference, direction);
        const scale = Math.hypot(...horizontal);
        const u = horizontal.map(value => value / scale);
        const v = cross(direction, u);
        const rings = [start, end].map((center, index) => {
          const [width, depth] = index === 0 ? first : last;
          return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) =>
            center.map((value, i) => value + u[i] * a * width + v[i] * b * depth));
        });
        shell(rings, [color, color], emit);
      }

      function cross(a, b) {
        return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      }

      if (mounted) {
        const coat = horseCoats[row * columnCount + col];
        const darkCoat = blend(coat, '#302923', 0.30);
        const mane = blend(coat, '#292320', 0.70);
        profile('y', [[0, -0.50, .60, .13, .15], [0, -.35, .62, .265, .218],
          [0, -.04, .60, .235, .23], [0, .26, .625, .24, .225],
          [0, .40, .68, .15, .18]], 8, [darkCoat, coat, coat, coat, darkCoat]);
        profile('z', [[0, .27, .62, .159, .208], [0, .34, .77, .149, .214],
          [0, .42, .93, .096, .158], [0, .49, 1.05, .069, .119]],
        6, [darkCoat, coat, coat, coat]);
        profile('y', [[0, .397, 1.00, .081, .103], [0, .51, .99, .103, .12],
          [0, .62, .925, .072, .085], [0, .741, .887, .075, .053]],
        6, [coat, coat, darkCoat, darkCoat]);
        profile('z', [[0, .136, .78, .073, .083], [0, .24, .91, .072, .156],
          [0, .34, 1.025, .064, .103], [0, .445, 1.103, .058, .072]],
        6, [mane, [mane, darkCoat, mane], mane, darkCoat]);
        for (const side of [-1, 1]) {
          beam([side * .065, .466, 1.047], [side * .092, .492, 1.178], [.035, .040], [.008, .016], coat);
          emit([side * .101, .514, .984], [side * .097, .548, .994], [side * .099, .543, .966], boots);
          beam([side * .09, .58, .887], [side * .085, .595, 1.006], [.017, .013], [.017, .013], leather);
          for (const fore of [-1, 1]) {
            const reach = side * fore * swing;
            const shoulderY = fore === 1 ? .27 : -.35;
            const kneeY = shoulderY + (fore === 1 ? .022 : -.105) + reach * .105;
            const hoofY = shoulderY + reach * .219;
            const lifted = reach === 1 ? .063 : 0;
            const shoulder = [side * .156, shoulderY, .598];
            const knee = [side * .165, kneeY, .283 + lifted];
            const fetlock = [side * .171, hoofY, .087 + lifted];
            beam(knee, shoulder, [.048, .052], [.084, .087], darkCoat);
            beam(fetlock, knee, [.039, .040], [.048, .052], coat);
            profile('z', [[side * .171, hoofY + .018, lifted, .057, .076],
              [side * .171, hoofY + .009, lifted + .09, .044, .056]], 4, [boots, darkCoat]);
          }
        }
        const tailBend = swing * .073;
        profile('z', [[tailBend, -.81, .21, .041, .038], [tailBend * .65, -.723, .4, .068, .059],
          [0, -.63, .6, .073, .074], [0, -.481, .742, .085, .068]], 6, [mane, mane, darkCoat, mane]);
        profile('z', [[0, -.08, .61, .259, .219], [0, -.08, .792, .247, .223],
          [0, -.08, .86, .16, .16]], 4, [clothShadow, cloth, leather]);
      }

      const height = mounted ? .459 + swing * .012 : swing * .008;
      const seatY = mounted ? -.064 : 0;
      const body = (u, v, w) => [u, v + seatY, w + height];
      const armorProfile = (rings, sides, colors) => profile('z', rings.map(([u, v, w, rx, ry]) =>
        [u, v + seatY, w + height, rx, ry]), sides, colors);

      if (mounted) {
        for (const side of [-1, 1]) {
          const hip = body(side * .103, 0, .466);
          const knee = body(side * .232, .101, .3);
          const heel = body(side * .239, .056, .083);
          beam(knee, hip, [.054, .062], [.069, .075], leather);
          beam(heel, knee, [.045, .052], [.055, .058], boots);
        }
      } else {
        for (const side of [-1, 1]) {
          const step = side * swing;
          const ankleX = side * .094;
          const lifted = step > 0 ? .042 : 0;
          const ankleY = step * .164;
          const hip = body(side * .082, 0, .446);
          const knee = [side * .092, step * .092 + .042, .248 + lifted];
          const ankle = [ankleX, ankleY, .086 + lifted];
          beam(knee, hip, [.049, .055], [.064, .071], leather);
          beam(ankle, knee, [.037, .047], [.043, .049], ironDark);
          profile('z', [[ankleX, ankleY + .032, lifted, .059, .091],
            [ankleX, ankleY + .012, lifted + .09, .052, .076]], 4, [boots, leather]);
        }
      }

      armorProfile([[0, -.012, mounted ? .404 : .325, .208, .132], [0, 0, .459, .154, .114],
        [0, 0, .489, .157, .117]], 8, [[ironDark, iron, iron, leather], leather, leather]);
      armorProfile([[0, 0, .481, .147, .113], [0, .006, .555, .168, .129],
        [0, .011, .577, .170, .132], [0, .015, .658, .182, .124],
        [0, .004, .725, .146, .107]], 6,
      [iron, ironDark, [iron, ironLight, iron, ironDark, iron, ironLight], iron, ironLight]);
      armorProfile([[0, .011, .704, .105, .085], [0, .021, .757, .109, .098]], 4, [clothEdge, cloth]);
      armorProfile([[0, .022, .754, .077, .072], [0, .032, .861, .111, .089]], 4, [skin, skin]);
      armorProfile([[0, -.012, .793, .106, .085], [0, .005, .846, .129, .116],
        [0, .003, .877, .126, .113], [0, -.008, .961, .095, .088],
        [0, -.021, .991, .044, .042]], 6, [ironDark, brass, iron, ironLight, ironLight]);
      const crest = body(0, -.021, 1.011);
      emit(body(-.036, -.058, .967), body(.036, -.058, .967), crest, clothShadow);
      emit(body(.036, -.058, .967), body(0, .009, .987), crest, cloth);
      emit(body(0, .009, .987), body(-.036, -.058, .967), crest, clothEdge);

      const leftGrip = body(-.168, .189, .506 + swing * .02);
      const rightGrip = body(.21, .145, .567 - swing * .027);
      for (const side of [-1, 1]) {
        const shoulder = body(side * .155, -.001, .664);
        const outer = body(side * .202, -.008, .641);
        const elbow = body(side * .208, .007, .501);
        beam(elbow, shoulder, [.053, .06], [.071, .065], ironDark);
        beam(shoulder, outer, [.084, .057], [.068, .051], [iron, ironLight, iron, ironDark]);
        beam(elbow, side < 0 ? leftGrip : rightGrip, [.053, .042], [.037, .033], leather);
      }

      const capeBottom = mounted ? .3 : .275;
      const capeMotion = swing * .062;
      const shoulders = [body(-.128, -.091, .71), body(0, -.136, .725), body(.129, -.087, .71)];
      const fold = [body(-.137, -.243, .458), body(.021, -.285, .468), body(.151, -.214, .435)];
      const hem = [body(-.121 + capeMotion, -.295, capeBottom + .028),
        body(.037 + capeMotion, -.364, capeBottom), body(.169 + capeMotion, -.301, capeBottom + .043)];
      for (let panel = 0; panel < 2; panel++) {
        emit(shoulders[panel], fold[panel], fold[panel + 1], panel === 0 ? clothShadow : cloth);
        emit(shoulders[panel], fold[panel + 1], shoulders[panel + 1], cloth);
        emit(fold[panel], hem[panel], hem[panel + 1], panel === 0 ? cloth : clothShadow);
        emit(fold[panel], hem[panel + 1], fold[panel + 1], cloth);
      }

      if (mounted) {
        beam(leftGrip, [-.087, .55, .892], [.011, .015], [.010, .013], leather);
      } else {
        const [shieldX, shieldY, shieldZ] = leftGrip;
        profile('y', [[shieldX, shieldY + .01, shieldZ, .139, .159],
          [shieldX, shieldY + .038, shieldZ, .141, .162],
          [shieldX, shieldY + .069, shieldZ, .127, .147]], 8, [leather, brass, clothShadow]);
        profile('y', [[shieldX, shieldY + .07, shieldZ, .057, .059],
          [shieldX, shieldY + .106, shieldZ, .029, .033]], 4, [iron, ironLight]);
      }

      const [gripX, gripY, gripZ] = rightGrip;
      const rise = mounted ? .38 : .58;
      const lean = mounted ? .79 : .42;
      const spearStart = [gripX + .024, gripY - lean * .49, gripZ - .49];
      const spearTop = [gripX - .05 * rise, gripY + lean * rise, gripZ + rise];
      const spearTip = [spearTop[0] - .006, spearTop[1] + lean * .12, spearTop[2] + .12];
      beam(spearStart, spearTop, [.013, .014], [.012, .012], '#887359');
      beam(spearTop, spearTip, [.031, .018], [.003, .003], ironLight);
    }
  }
}
