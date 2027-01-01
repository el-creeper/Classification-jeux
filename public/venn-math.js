/**
 * Moteur géométrique exact du Diagramme de Venn à 3 cercles (Micro / Meso / Macro).
 * Version épurée : proportions plus aérées (740x640), anti-chevauchement renforcé
 * et correspondance exacte (micro, meso, macro) <-> (x, y).
 */

(function (global) {
  const THRESHOLD = 50;
  const WIDTH = 740;
  const HEIGHT = 640;
  const CX = 370;
  const CY = 342;
  const R = 176;
  const RC = 108;

  const SQRT3_2 = Math.sqrt(3) / 2;

  const CIRCLES = {
    micro: { id: "micro", x: CX, y: CY - RC, r: R },
    meso: { id: "meso", x: CX - RC * SQRT3_2, y: CY + RC * 0.5, r: R },
    macro: { id: "macro", x: CX + RC * SQRT3_2, y: CY + RC * 0.5, r: R },
  };

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function computeZone(micro, meso, macro) {
    const hiMi = micro >= THRESHOLD;
    const hiMe = meso >= THRESHOLD;
    const hiMa = macro >= THRESHOLD;
    if (hiMi && hiMe && hiMa) return "all";
    if (hiMi && hiMe) return "micro-meso";
    if (hiMi && hiMa) return "micro-macro";
    if (hiMe && hiMa) return "meso-macro";
    if (hiMi) return "micro";
    if (hiMe) return "meso";
    if (hiMa) return "macro";
    const maxV = Math.max(micro, meso, macro);
    if (maxV === micro) return "micro";
    if (maxV === meso) return "meso";
    return "macro";
  }

  function circleIntersections(c1, c2) {
    const d = dist(c1, c2);
    const a = (c1.r * c1.r - c2.r * c2.r + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, c1.r * c1.r - a * a));
    const xm = c1.x + (a * (c2.x - c1.x)) / d;
    const ym = c1.y + (a * (c2.y - c1.y)) / d;
    const rx = (-(c2.y - c1.y) * h) / d;
    const ry = ((c2.x - c1.x) * h) / d;
    return [
      { x: xm + rx, y: ym + ry },
      { x: xm - rx, y: ym - ry },
    ];
  }

  function splitInOut(pts, thirdCircle) {
    if (dist(pts[0], thirdCircle) < dist(pts[1], thirdCircle)) {
      return { inner: pts[0], outer: pts[1] };
    }
    return { inner: pts[1], outer: pts[0] };
  }

  function pickArc(c, p1, p2, predicate) {
    const a1 = Math.atan2(p1.y - c.y, p1.x - c.x);
    const a2 = Math.atan2(p2.y - c.y, p2.x - c.x);
    const candidates = [];

    let cw = a2 - a1;
    if (cw <= 0) cw += Math.PI * 2;
    candidates.push({
      largeArc: cw > Math.PI ? 1 : 0,
      sweep: 1,
      midAngle: a1 + cw / 2,
    });

    let ccw = a1 - a2;
    if (ccw <= 0) ccw += Math.PI * 2;
    candidates.push({
      largeArc: ccw > Math.PI ? 1 : 0,
      sweep: 0,
      midAngle: a1 - ccw / 2,
    });

    for (const cand of candidates) {
      const mid = {
        x: c.x + c.r * Math.cos(cand.midAngle),
        y: c.y + c.r * Math.sin(cand.midAngle),
      };
      if (predicate(mid)) {
        return `A ${c.r.toFixed(2)} ${c.r.toFixed(2)} 0 ${cand.largeArc} ${cand.sweep} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
      }
    }
    const best = candidates[0].largeArc === 0 ? candidates[0] : candidates[1];
    return `A ${c.r.toFixed(2)} ${c.r.toFixed(2)} 0 ${best.largeArc} ${best.sweep} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }

  function buildRegionPaths() {
    const A = CIRCLES.micro;
    const B = CIRCLES.meso;
    const C = CIRCLES.macro;

    const ab = splitInOut(circleIntersections(A, B), C);
    const bc = splitInOut(circleIntersections(B, C), A);
    const ca = splitInOut(circleIntersections(C, A), B);

    const inside = (c) => (pt) => dist(pt, c) < c.r;
    const outside = (c) => (pt) => dist(pt, c) > c.r;
    const both = (f, g) => (pt) => f(pt) && g(pt);
    const M = (p) => `M ${p.x.toFixed(2)} ${p.y.toFixed(2)}`;

    return {
      all: [
        M(ab.inner),
        pickArc(B, ab.inner, bc.inner, both(inside(A), inside(C))),
        pickArc(C, bc.inner, ca.inner, both(inside(A), inside(B))),
        pickArc(A, ca.inner, ab.inner, both(inside(B), inside(C))),
        "Z",
      ].join(" "),

      "micro-meso": [
        M(ab.outer),
        pickArc(A, ab.outer, ca.inner, both(inside(B), outside(C))),
        pickArc(C, ca.inner, bc.inner, both(inside(A), inside(B))),
        pickArc(B, bc.inner, ab.outer, both(inside(A), outside(C))),
        "Z",
      ].join(" "),

      "micro-macro": [
        M(ca.outer),
        pickArc(C, ca.outer, bc.inner, both(inside(A), outside(B))),
        pickArc(B, bc.inner, ab.inner, both(inside(A), inside(C))),
        pickArc(A, ab.inner, ca.outer, both(inside(C), outside(B))),
        "Z",
      ].join(" "),

      "meso-macro": [
        M(bc.outer),
        pickArc(B, bc.outer, ab.inner, both(inside(C), outside(A))),
        pickArc(A, ab.inner, ca.inner, both(inside(B), inside(C))),
        pickArc(C, ca.inner, bc.outer, both(inside(B), outside(A))),
        "Z",
      ].join(" "),

      micro: [
        M(ab.outer),
        pickArc(A, ab.outer, ca.outer, both(outside(B), outside(C))),
        pickArc(C, ca.outer, bc.inner, both(inside(A), outside(B))),
        pickArc(B, bc.inner, ab.outer, both(inside(A), outside(C))),
        "Z",
      ].join(" "),

      meso: [
        M(bc.outer),
        pickArc(B, bc.outer, ab.outer, both(outside(A), outside(C))),
        pickArc(A, ab.outer, ca.inner, both(inside(B), outside(C))),
        pickArc(C, ca.inner, bc.outer, both(inside(B), outside(A))),
        "Z",
      ].join(" "),

      macro: [
        M(ca.outer),
        pickArc(C, ca.outer, bc.outer, both(outside(A), outside(B))),
        pickArc(B, bc.outer, ab.inner, both(inside(C), outside(A))),
        pickArc(A, ab.inner, ca.outer, both(inside(C), outside(B))),
        "Z",
      ].join(" "),
    };
  }

  const ZONE_ANCHORS = {
    micro: { x: CX, y: CY - 208 },
    meso: { x: CX - 180, y: CY + 110 },
    macro: { x: CX + 180, y: CY + 110 },
    "micro-meso": { x: CX - 102, y: CY - 46 },
    "micro-macro": { x: CX + 102, y: CY - 46 },
    "meso-macro": { x: CX, y: CY + 136 },
    all: { x: CX, y: CY + 4 },
  };

  function scoresToPoint(micro, meso, macro) {
    const zone = computeZone(micro, meso, macro);
    const anchor = ZONE_ANCHORS[zone];

    const wMi = Math.max(4, micro);
    const wMe = Math.max(4, meso);
    const wMa = Math.max(4, macro);
    const sum = wMi + wMe + wMa;

    const pullX =
      (CIRCLES.micro.x * wMi + CIRCLES.meso.x * wMe + CIRCLES.macro.x * wMa) / sum;
    const pullY =
      (CIRCLES.micro.y * wMi + CIRCLES.meso.y * wMe + CIRCLES.macro.y * wMa) / sum;

    let x = anchor.x * 0.58 + pullX * 0.42;
    let y = anchor.y * 0.58 + pullY * 0.42;

    const wants = {
      micro: zone === "micro" || zone === "micro-meso" || zone === "micro-macro" || zone === "all",
      meso: zone === "meso" || zone === "micro-meso" || zone === "meso-macro" || zone === "all",
      macro: zone === "macro" || zone === "micro-macro" || zone === "meso-macro" || zone === "all",
    };

    const scoreMap = { micro, meso, macro };
    const marginIn = 18;
    const marginOut = 15;

    for (let iter = 0; iter < 28; iter++) {
      for (const key of ["micro", "meso", "macro"]) {
        const c = CIRCLES[key];
        const dx = x - c.x;
        const dy = y - c.y;
        const d = Math.hypot(dx, dy) || 0.001;
        const ux = dx / d;
        const uy = dy / d;

        if (wants[key]) {
          const maxAllowed = c.r - marginIn;
          if (d > maxAllowed) {
            x = c.x + ux * maxAllowed;
            y = c.y + uy * maxAllowed;
          } else {
            const desiredD =
              (1 - Math.min(99, Math.max(50, scoreMap[key]) - 50) / 50) * (c.r * 0.76);
            const nudge = (desiredD - d) * 0.08;
            x += ux * nudge;
            y += uy * nudge;
          }
        } else {
          const minAllowed = c.r + marginOut;
          if (d < minAllowed) {
            x = c.x + ux * minAllowed;
            y = c.y + uy * minAllowed;
          }
        }
      }

      const maxOuterR = R + RC - 22;
      const dCenter = Math.hypot(x - CX, y - CY);
      if (dCenter > maxOuterR) {
        x = CX + ((x - CX) / dCenter) * maxOuterR;
        y = CY + ((y - CY) / dCenter) * maxOuterR;
      }
    }

    return { x, y, zone };
  }

  function pointToScores(x, y) {
    const out = {};
    for (const key of ["micro", "meso", "macro"]) {
      const c = CIRCLES[key];
      const d = Math.hypot(x - c.x, y - c.y);
      if (d <= c.r) {
        const norm = Math.max(0, Math.min(1, 1 - d / c.r));
        out[key] = Math.min(99, Math.max(51, Math.round(50 + 49 * Math.pow(norm, 0.72))));
      } else {
        const over = (d - c.r) / (c.r * 0.85);
        out[key] = Math.max(4, Math.min(49, Math.round(49 * Math.max(0, 1 - over))));
      }
    }
    return {
      micro: out.micro,
      meso: out.meso,
      macro: out.macro,
      zone: computeZone(out.micro, out.meso, out.macro),
    };
  }

  function clampToVennUnion(x, y) {
    const insideAny =
      dist({ x, y }, CIRCLES.micro) <= R - 4 ||
      dist({ x, y }, CIRCLES.meso) <= R - 4 ||
      dist({ x, y }, CIRCLES.macro) <= R - 4;
    if (insideAny) return { x, y };

    let nearest = CIRCLES.micro;
    let bestD = Infinity;
    for (const c of [CIRCLES.micro, CIRCLES.meso, CIRCLES.macro]) {
      const d = dist({ x, y }, c);
      if (d < bestD) {
        bestD = d;
        nearest = c;
      }
    }
    const ux = (x - nearest.x) / (bestD || 1);
    const uy = (y - nearest.y) / (bestD || 1);
    return {
      x: nearest.x + ux * (R - 6),
      y: nearest.y + uy * (R - 6),
    };
  }

  function layoutPoints(items, minDist = 38) {
    const pts = items.map((item) => {
      const base = scoresToPoint(item.micro, item.meso, item.macro);
      return {
        id: item.id,
        x: base.x,
        y: base.y,
        bx: base.x,
        by: base.y,
        zone: base.zone,
      };
    });

    const isInsideZone = (x, y, zone) => {
      const inMi = dist({ x, y }, CIRCLES.micro) <= R - 13;
      const inMe = dist({ x, y }, CIRCLES.meso) <= R - 13;
      const inMa = dist({ x, y }, CIRCLES.macro) <= R - 13;
      const wantMi = zone === "micro" || zone === "micro-meso" || zone === "micro-macro" || zone === "all";
      const wantMe = zone === "meso" || zone === "micro-meso" || zone === "meso-macro" || zone === "all";
      const wantMa = zone === "macro" || zone === "micro-macro" || zone === "meso-macro" || zone === "all";
      const outMi = dist({ x, y }, CIRCLES.micro) >= R + 11;
      const outMe = dist({ x, y }, CIRCLES.meso) >= R + 11;
      const outMa = dist({ x, y }, CIRCLES.macro) >= R + 11;
      return (
        (wantMi ? inMi : outMi) &&
        (wantMe ? inMe : outMe) &&
        (wantMa ? inMa : outMa)
      );
    };

    for (let iter = 0; iter < 48; iter++) {
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const a = pts[i];
          const b = pts[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 0.01;
          if (d < minDist) {
            const push = (minDist - d) * 0.48;
            const ux = dx / d;
            const uy = dy / d;
            const nax = a.x - ux * push;
            const nay = a.y - uy * push;
            const nbx = b.x + ux * push;
            const nby = b.y + uy * push;
            if (isInsideZone(nax, nay, a.zone)) {
              a.x = nax;
              a.y = nay;
            }
            if (isInsideZone(nbx, nby, b.zone)) {
              b.x = nbx;
              b.y = nby;
            }
          }
        }
        const p = pts[i];
        const rx = p.x + (p.bx - p.x) * 0.04;
        const ry = p.y + (p.by - p.y) * 0.04;
        if (isInsideZone(rx, ry, p.zone)) {
          p.x = rx;
          p.y = ry;
        }
      }
    }

    const map = {};
    for (const p of pts) {
      map[p.id] = { x: p.x, y: p.y, zone: p.zone };
    }
    return map;
  }

  function affinityScore(profile, game) {
    const d = Math.sqrt(
      Math.pow(profile.micro - game.micro, 2) +
        Math.pow(profile.meso - game.meso, 2) +
        Math.pow(profile.macro - game.macro, 2)
    );
    const maxD = Math.sqrt(3) * 100;
    return Math.max(0, Math.min(100, Math.round((1 - d / (maxD * 0.78)) * 100)));
  }

  global.VennMath = {
    WIDTH,
    HEIGHT,
    CX,
    CY,
    R,
    RC,
    THRESHOLD,
    CIRCLES,
    ZONE_ANCHORS,
    REGION_PATHS: buildRegionPaths(),
    computeZone,
    scoresToPoint,
    pointToScores,
    clampToVennUnion,
    layoutPoints,
    affinityScore,
  };
})(window);
