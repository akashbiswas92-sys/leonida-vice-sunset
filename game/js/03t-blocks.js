/* =========================================================================
   LVS.Blocks — 🏢 real buildings, every storey of them
   ---------------------------------------------------------------------------
   The seafront row, the islands' apartment blocks and office towers are
   built here, storey by storey:
   - outer walls with real window openings: a glazed pane in an aluminium
     frame, a sill outside, balconies on the upper floors of homes;
   - a main door (a real leaf on a hinge, js/03k-doors.js) into the stair
     hall, the shop's open front with its shutter rolled up and its sign;
   - a staircase that turns at every landing, from the ground floor up to
     the roof terrace (and a lift, 🛗 js/03m-storeys.js, in the wide ones);
   - floors with tiles, ceilings with lights, and on every storey a flat:
     a front door off the stair hall, a living room, a bedroom and a
     kitchen, furnished (or open-plan offices with desks).
   Far away a block is one simple mesh (its outside, windows dark); near
   it, its storeys (each storey is its own few meshes, so when you look
   down from above, 📷 Top, the ones over your storey lift away).
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.Blocks = (function () {
  var all = [], M = null, cur = null, acc = 0, nid = 0;
  var T = 0.25;                                // outer wall thickness

  /* ---------------- materials ---------------- */
  function canvasTex(w, h, draw, rep) {
    var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  function mats() {
    if (M) return M;
    var r = 9; function R() { r = (r * 16807) % 2147483647; return r / 2147483647; }
    // a plaster grain: everything opaque is vertex colour × this
    var grain = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = "#f2f2f2"; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 9000; i++) { var v = 200 + Math.floor(R() * 55); g.fillStyle = "rgba(" + v + "," + v + "," + v + "," + (0.25 + R() * 0.3) + ")"; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
      for (var k = 0; k < 14; k++) { g.fillStyle = "rgba(120,110,100," + (0.03 + R() * 0.04) + ")"; g.beginPath(); g.arc(R() * w, R() * h, 10 + R() * 40, 0, 7); g.fill(); }     // weathering
    });
    var tiles = canvasTex(256, 256, function (g, w, h) {
      var s = w / 4;
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var v = 225 + Math.floor(R() * 25); g.fillStyle = "rgb(" + v + "," + v + "," + (v - 6) + ")"; g.fillRect(i * s, j * s, s, s);
        for (var q = 0; q < 40; q++) { g.fillStyle = "rgba(150,140,130,0.12)"; g.fillRect(i * s + R() * s, j * s + R() * s, 2 + R() * 6, 1); } }
      g.strokeStyle = "rgba(70,60,50,0.55)"; g.lineWidth = 2; for (var k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * s, 0); g.lineTo(k * s, h); g.stroke(); g.beginPath(); g.moveTo(0, k * s); g.lineTo(w, k * s); g.stroke(); }
    });
    M = {
      op: new THREE.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 0.86 }),
      fl: new THREE.MeshStandardMaterial({ vertexColors: true, map: tiles, roughness: 0.5 }),
      gl: new THREE.MeshStandardMaterial({ color: 0xa9c1cf, roughness: 0.04, metalness: 0.7, transparent: true, opacity: 0.3, depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide }),
      lamp: new THREE.MeshBasicMaterial({ color: 0xfff4dc })
    };
    M.gl.userData.glass = true; M.gl.name = "block-glass";
    return M;
  }
  var signCache = {};
  function signMat(text, bg, fg) {
    var k = text + bg + fg; if (signCache[k]) return signCache[k];
    var t = canvasTex(512, 96, function (g, w, h) {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(255,255,255,0.14)"; g.fillRect(0, 0, w, 10);
      g.fillStyle = fg; g.font = "bold 46px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h / 2 + 3, w - 30);
    });
    return (signCache[k] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0x222222, emissiveMap: t }));
  }

  /* ---------------- geometry: boxes in the building's own frame (front at +z) ---------------- */
  var col = null;
  function Acc() { return { p: [], n: [], c: [], u: [] }; }
  // faces: "+x-x+y-y+z-z" (all by default)
  function box(A, hex, x0, x1, y0, y1, z0, z1, faces, uvS) {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    faces = faces || "+x-x+y-y+z-z"; uvS = uvS || 0.5;
    if (!col) col = new THREE.Color();
    col.setHex(hex);
    var F = [
      ["+x", [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]],
      ["-x", [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]],
      ["+z", [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
      ["-z", [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
      ["+y", [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]],
      ["-y", [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]]
    ];
    for (var f = 0; f < 6; f++) {
      var F1 = F[f]; if (faces.indexOf(F1[0]) < 0) continue;
      var nn = F1[5];
      for (var q = 0; q < 6; q++) {
        var v = F1[1 + [0, 1, 2, 0, 2, 3][q]];
        A.p.push(v[0], v[1], v[2]); A.n.push(nn[0], nn[1], nn[2]); A.c.push(col.r, col.g, col.b);
        // uv: metres, from the face's own plane
        if (nn[1]) A.u.push(v[0] * uvS, v[2] * uvS); else if (nn[0]) A.u.push(v[2] * uvS, v[1] * uvS); else A.u.push(v[0] * uvS, v[1] * uvS);
      }
    }
  }
  function cyl(A, hex, x, y0, y1, z, r, seg) {
    var g = new THREE.CylinderGeometry(r, r, y1 - y0, seg || 12).toNonIndexed(); g.translate(x, (y0 + y1) / 2, z);
    if (!col) col = new THREE.Color(); col.setHex(hex);
    var P = g.attributes.position, N = g.attributes.normal;
    for (var i = 0; i < P.count; i++) { A.p.push(P.getX(i), P.getY(i), P.getZ(i)); A.n.push(N.getX(i), N.getY(i), N.getZ(i)); A.c.push(col.r, col.g, col.b); A.u.push(P.getX(i) * 0.5, P.getY(i) * 0.5); }
  }
  function geo(A) {
    if (!A.p.length) return null;
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(A.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(A.n, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(A.c, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(A.u, 2));
    g.computeBoundingSphere(); return g;
  }
  function mesh(A, m, shadow) { var g = geo(A); if (!g) return null; var o = new THREE.Mesh(g, m); o.castShadow = !!shadow; o.receiveShadow = true; o.userData.noEdit = true; return o; }
  function joinAcc(list) { var o = Acc(); list.forEach(function (A) { if (!A) return; o.p.push.apply(o.p, A.p); o.n.push.apply(o.n, A.n); o.c.push.apply(o.c, A.c); o.u.push.apply(o.u, A.u); }); return o; }

  /* ---------------- the building's frame -> the world ---------------- */
  function toW(B, lx, lz) { return { x: B.x + lx * B.c + lz * B.s, z: B.z - lx * B.s + lz * B.c }; }
  function rectW(B, x0, x1, z0, z1) { var a = toW(B, x0, z0), b = toW(B, x1, z1); return [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z)]; }
  function solid(B, x0, x1, z0, z1, lv, cat, h) { var r = rectW(B, x0, x1, z0, z1); B.cols.push(LVS.Physics.addRect(r[0], r[1], r[2], r[3], cat || "building", h || 0, lv || 0)); }
  function floorAt(B, x0, x1, z0, z1, y, lv) {
    var r = rectW(B, x0, x1, z0, z1);
    if (!lv && B.o.ground0) B.o.ground0(r[0], r[1], r[2], r[3], y);
    else if (!lv && B.isl && LVS.Settlements && LVS.Settlements.addGround) B.grounds.push(LVS.Settlements.addGround(r[0], r[1], r[2], r[3], y));
    else B.floors.push(LVS.Physics.addFloor(r[0], r[1], r[2], r[3], y, lv || 0));
  }
  function ramp(B, x0, x1, z0, z1, dirLocal, y0, y1, lo, hi, steps) {
    var r = rectW(B, x0, x1, z0, z1), ax = B.q % 2 === 0 ? "z" : "x", flip = B.q === 2 || B.q === 3;
    B.ramps.push(LVS.Physics.addRamp(r[0], r[1], r[2], r[3], ax, flip ? -dirLocal : dirLocal, y0, y1, lo, hi, steps));
  }
  // a door leaf on a hinge (js/03k-doors.js): local hinge point, the way it runs shut (unit, local), the way it swings (local)
  function door(B, hx, hz, rx, rz, sx, sz, w, h, y, front, colr, lv) {
    var hw = toW(B, hx, hz), run = [rx * B.c + rz * B.s, -rx * B.s + rz * B.c], sw = [sx * B.c + sz * B.s, -sx * B.s + sz * B.c];
    B.doors.push({ kind: "door", b: null, x: hw.x, z: hw.z, y0: y, h: h, w: w, yaw: Math.atan2(-run[1], run[0]), swing: (run[0] * sw[1] - run[1] * sw[0]) > 0 ? -1 : 1, col: colr || "#6b4428", front: !!front, block: B.id, lv: lv || 0 });
  }
  function rectMinus(x0, x1, z0, z1, holes) {
    var xs = [x0, x1], zs = [z0, z1];
    holes.forEach(function (h) { [h[0], h[1]].forEach(function (v) { if (v > x0 && v < x1) xs.push(v); }); [h[2], h[3]].forEach(function (v) { if (v > z0 && v < z1) zs.push(v); }); });
    xs.sort(function (a, b) { return a - b; }); zs.sort(function (a, b) { return a - b; });
    var out = [];
    for (var i = 0; i < xs.length - 1; i++) for (var j = 0; j < zs.length - 1; j++) {
      var cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      if (holes.some(function (h) { return cx > h[0] && cx < h[1] && cz > h[2] && cz < h[3]; })) continue;
      out.push([xs[i], xs[i + 1], zs[j], zs[j + 1]]);
    }
    return out;
  }
  function rnd(seed) { var s = (Math.floor(seed) % 2147483646) + 1; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

  /* ---------------- a wall with its openings ---------------- */
  // along local x (at z = zf, outward +1/-1) or along local z (at x = xf); openings [{a, b, y0, y1, kind: "win"|"door"|"open"}]
  function wallRun(B, S, axis, fixed, out, a0, a1, y, top, ops, lv, paint, trim) {
    var t0 = out > 0 ? fixed : fixed - T, t1 = out > 0 ? fixed + T : fixed;
    function bx(A, hex, u0, u1, v0, v1, w0, w1, faces) { if (axis === "x") box(A, hex, u0, u1, v0, v1, w0, w1, faces); else box(A, hex, w0, w1, v0, v1, u0, u1, faces); }
    function sol(u0, u1) { if (u1 - u0 < 0.02) return; if (axis === "x") solid(B, u0, u1, t0, t1, lv); else solid(B, t0, t1, u0, u1, lv); }
    ops = ops.slice().sort(function (p, q) { return p.a - q.a; });
    var at = a0, run0 = a0;
    ops.forEach(function (o) {
      bx(S.ext, paint, at, o.a, y, top, t0, t1);
      bx(S.ext, paint, o.a, o.b, o.y1, top, t0, t1);
      if (o.kind === "win") {
        bx(S.ext, paint, o.a, o.b, y, o.y0, t0, t1);
        sol(run0, o.b); run0 = o.b;                                     // a window: still a wall to walk into
        // the pane, set back in the reveal; the frame; the sill outside
        var gm = out > 0 ? fixed + T * 0.45 : fixed - T * 0.45;
        bx(S.gl, 0xffffff, o.a, o.b, o.y0, o.y1, gm - 0.01, gm + 0.01);
        bx(B.farGl, 0x2a3642, o.a, o.b, o.y0, o.y1, out > 0 ? fixed + T - 0.02 : fixed - T, out > 0 ? fixed + T : fixed - T + 0.02);
        var fr = B.o.frame || 0xdcdcd8, e = 0.05, f0 = gm - 0.04, f1 = gm + 0.04;
        bx(S.ext, fr, o.a, o.b, o.y0, o.y0 + e, f0, f1); bx(S.ext, fr, o.a, o.b, o.y1 - e, o.y1, f0, f1);
        bx(S.ext, fr, o.a, o.a + e, o.y0, o.y1, f0, f1); bx(S.ext, fr, o.b - e, o.b, o.y0, o.y1, f0, f1);
        if (o.b - o.a > 1.1) bx(S.ext, fr, (o.a + o.b) / 2 - e / 2, (o.a + o.b) / 2 + e / 2, o.y0, o.y1, f0, f1);     // the middle mullion: two casements
        var so = out > 0 ? [fixed + T, fixed + T + 0.08] : [fixed - T - 0.08, fixed - T];
        bx(S.ext, trim, o.a - 0.08, o.b + 0.08, o.y0 - 0.07, o.y0, so[0], so[1]);
        bx(S.ext, trim, o.a - 0.06, o.b + 0.06, o.y1, o.y1 + 0.1, out > 0 ? fixed + T : fixed - T - 0.04, out > 0 ? fixed + T + 0.04 : fixed - T);   // the lintel
      } else {
        sol(run0, o.a); run0 = o.b;                                     // a door or an open front: a gap
      }
      at = o.b;
    });
    bx(S.ext, paint, at, a1, y, top, t0, t1);
    sol(run0, a1);
  }
  // windows along a stretch, missing the points to keep clear (partitions, doors)
  function windows(a0, a1, y, fh, keep, wide) {
    var len = a1 - a0, n = Math.max(1, Math.floor(len / (wide ? 2.0 : 2.8))), ww = wide ? Math.min(1.8, len / n - 0.25) : Math.min(1.5, len / n - 0.9), out = [];
    for (var i = 0; i < n; i++) {
      var c = a0 + (i + 0.5) * len / n, a = c - ww / 2, b = c + ww / 2;
      if (a < a0 + 0.35 || b > a1 - 0.35) continue;
      if (keep.some(function (k) { return k[0] < b + 0.3 && k[1] > a - 0.3; })) continue;
      out.push({ a: a, b: b, y0: y + (wide ? 0.55 : 0.9), y1: y + Math.min(fh - 0.45, wide ? fh - 0.4 : 2.35), kind: "win" });
    }
    return out;
  }

  /* ---------------- making one ---------------- */
  /* o: { x, z: its middle; y: the ground there; w: across its front, d: front to back; floors: storeys
     (the ground floor counts); fh: storey height; face: "+x" | "-x" | "+z" | "-z" (where the front looks);
     paint, trim; ground: "shop" | "home" | "office"; style: "flats" | "office"; shop: [name, bg, fg];
     awning: colour; balconies: true; lift: true | false (auto); ground0: f(x0, x1, z0, z1, y) for the
     ground floor's footing; scene: where it goes (default the game's scene) } */
  function make(o) {
    mats();
    var q = { "+z": 0, "+x": 1, "-z": 2, "-x": 3 }[o.face || "+z"], yaw = q * Math.PI / 2;
    var B = { id: ++nid, o: o, x: o.x, z: o.z, y0: o.y || 0, q: q, yaw: yaw, c: Math.cos(yaw), s: Math.sin(yaw), isl: o.z < -211 || o.x > 55,
      cols: [], floors: [], grounds: [], ramps: [], doors: [], st: [], farGl: Acc(), hw: o.w / 2, hd: o.d / 2 };
    var R = rnd((o.seed || 1) * 977 + 13);
    var n = Math.max(1, o.floors | 0), fh = o.fh || 3.1, office = o.style === "office";
    var paint = o.paint === undefined ? 0xe8dcc6 : o.paint, trim = o.trim === undefined ? 0xf3efe6 : o.trim;
    var I = { x0: -o.w / 2 + T, x1: o.w / 2 - T, z0: -o.d / 2 + T, z1: o.d / 2 - T }, W = I.x1 - I.x0, D = I.z1 - I.z0;
    B.I = I; B.n = n; B.fh = fh;
    var ys = []; for (var k = 0; k <= n; k++) ys.push(B.y0 + 0.15 + k * fh); B.ys = ys;      // ys[n]: the roof terrace
    // the stair core, back left: two flights side by side, a landing behind them
    var sw = W < 9 ? 1.0 : 1.1, landing = 1.15, run = Math.min(fh / 0.6, D - landing - 2.6);
    var C = { ax0: I.x0 + 0.12, ax1: I.x0 + 0.12 + sw, bx0: I.x0 + 0.22 + sw, bx1: I.x0 + 0.22 + 2 * sw, zb: I.z0 + landing, zf: I.z0 + landing + run };
    var wantLift = o.lift !== undefined ? o.lift : (n >= 5 && W >= 12);
    var lift = wantLift ? { x0: C.bx1 + 0.3, x1: C.bx1 + 2.1, z0: I.z0 + 0.15, z1: I.z0 + 1.95 } : null;
    var S0 = (lift ? lift.x1 + 0.2 : C.bx1 + 0.15);                 // the stair hall's side wall (the flat beyond)
    var hall = { x0: I.x0, x1: S0 };
    B.core = C; B.lift = null;
    var flat = { x0: S0 + 0.06, x1: I.x1 }, zm = I.z0 + D * 0.52, xm = flat.x0 + (flat.x1 - flat.x0) * 0.45;
    var mainX = (I.x0 + Math.min(S0, I.x0 + 2.6)) / 2;                // the main door: at the hall's front
    var flatDoorZ = Math.min(I.z1 - 1.0, C.zf + 0.7);                // the flat's door: off the landing in front of the stairs
    var shopFront = o.ground === "shop";
    var outRoof = ys[n];

    for (k = 0; k <= n; k++) {
      var S = { ext: Acc(), inn: Acc(), fl: Acc(), gl: Acc(), ce: Acc(), lamps: Acc() }, y = ys[k], top = k < n ? ys[k + 1] - 0.25 : y;
      B.st.push(S);
      var holes = [];
      if (k > 0) holes.push((k - 1) % 2 === 0 ? [C.ax0 - 0.02, C.ax1 + 0.02, C.zb, C.zf] : [C.bx0 - 0.02, C.bx1 + 0.02, C.zb, C.zf]);
      if (k > 0 && lift && k < n) holes.push([lift.x0, lift.x1, lift.z0, lift.z1]);
      // the floor: tiles on a slab (the slab's underside is the ceiling of the storey below)
      rectMinus(I.x0, I.x1, I.z0, I.z1, holes).forEach(function (r) {
        box(S.fl, k === n ? 0xb9b2a6 : (k === 0 && shopFront ? 0xd9d4c8 : 0xf1ece2), r[0], r[1], y - 0.03, y, r[2], r[3], "+y");
        if (k > 0) box(B.st[k - 1].ce, 0xf4f2ec, r[0], r[1], y - 0.25, y - 0.03, r[2], r[3], "-y+x-x+z-z");
      });
      if (k === 0) box(S.ext, 0x9c968c, -o.w / 2 - 0.3, o.w / 2 + 0.3, B.y0 - 2.0, y - 0.03, -o.d / 2 - 0.3, o.d / 2 + 0.3, "+x-x+z-z+y");        // the plinth
      floorAt(B, I.x0, I.x1, I.z0, I.z1, y, k);
      if (k === n) {
        // ---- the roof terrace: a parapet, the water tank, the stair head ----
        box(S.ext, 0xb5aea2, -o.w / 2, o.w / 2, y - 0.25, y - 0.03, -o.d / 2, o.d / 2, "+x-x+z-z");
        box(B.st[n - 1].ce, 0xf4f2ec, I.x0, I.x1, y - 0.25, y - 0.24, I.z0, I.z1, "-y");
        [[-o.w / 2, o.w / 2, -o.d / 2, -o.d / 2 + 0.2], [-o.w / 2, o.w / 2, o.d / 2 - 0.2, o.d / 2], [-o.w / 2, -o.w / 2 + 0.2, -o.d / 2, o.d / 2], [o.w / 2 - 0.2, o.w / 2, -o.d / 2, o.d / 2]].forEach(function (p) {
          box(S.ext, paint, p[0], p[1], y - 0.25, y + 1.0, p[2], p[3]); box(S.ext, trim, p[0] - 0.04, p[1] + 0.04, y + 1.0, y + 1.08, p[2] - 0.04, p[3] + 0.04); solid(B, p[0], p[1], p[2], p[3], n, "building", 1.05);
        });
        // the stair head: a room over the stairs with its door to the terrace
        var hx1 = C.bx1 + 0.15, hz1 = C.zf + 0.9, hh = 2.5;
        box(S.ext, paint, I.x0 - 0.05, hx1 + 0.12, y, y + hh, I.z0 - 0.05, I.z0 + 0.07); solid(B, I.x0, hx1 + 0.12, I.z0 - 0.05, I.z0 + 0.07, n);
        box(S.ext, paint, I.x0 - 0.05, I.x0 + 0.07, y, y + hh, I.z0, hz1); solid(B, I.x0 - 0.05, I.x0 + 0.07, I.z0, hz1, n);
        box(S.ext, paint, hx1, hx1 + 0.12, y, y + hh, I.z0, hz1); solid(B, hx1, hx1 + 0.12, I.z0, hz1, n);
        box(S.ext, paint, I.x0 - 0.05, hx1 + 0.12, y + 2.15, y + hh, hz1 - 0.12, hz1);
        box(S.ext, paint, I.x0 - 0.05, I.x0 + 0.35, y, y + 2.15, hz1 - 0.12, hz1); solid(B, I.x0 - 0.05, I.x0 + 0.35, hz1 - 0.12, hz1, n);
        box(S.ext, 0x8f897f, I.x0 - 0.15, hx1 + 0.22, y + hh, y + hh + 0.15, I.z0 - 0.15, hz1 + 0.1);
        door(B, hx1, hz1 - 0.06, -1, 0, 0, 1, hx1 - I.x0 - 0.4, 2.1, y, false, "#5b5f66", n);
        var tx = Math.min(I.x1 - 1.2, hx1 + 2.2 + R() * Math.max(0.1, I.x1 - hx1 - 4)), tz = I.z0 + 1.3 + R() * 1.5;
        cyl(S.ext, 0x1c1c1c, tx, y, y + 1.4, tz, 0.75, 14); B.cols.push(LVS.Physics.addCircle(toW(B, tx, tz).x, toW(B, tx, tz).z, 0.8, "prop", 1.4));
        if (I.x1 - I.x0 > 7) for (var ac2 = 0; ac2 < 2; ac2++) { var acx = I.x1 - 1.0 - ac2 * 1.3; box(S.ext, 0xd9d9d6, acx - 0.45, acx + 0.45, y, y + 0.65, I.z1 - 1.2, I.z1 - 0.6); }
        // a clothes line, a chair (people use their roofs)
        box(S.ext, 0x777777, I.x1 - 5.5, I.x1 - 5.46, y, y + 1.7, I.z1 - 2.5, I.z1 - 2.46); box(S.ext, 0x777777, I.x1 - 1.04, I.x1 - 1.0, y, y + 1.7, I.z1 - 2.5, I.z1 - 2.46);
        box(S.ext, 0xdddddd, I.x1 - 5.46, I.x1 - 1.04, y + 1.66, y + 1.68, I.z1 - 2.49, I.z1 - 2.47);
        continue;
      }
      // ---- the outer walls ----
      var front = [], keepF = [[S0 - 0.05, S0 + 0.1]];
      if (k === 0) {
        front.push({ a: mainX - 0.6, b: mainX + 0.6, y0: y, y1: y + 2.2, kind: "door" });
        if (shopFront) front.push({ a: S0 + 0.45, b: I.x1 - 0.45, y0: y, y1: y + 2.75, kind: "open" });
        else front = front.concat(windows(S0 + 0.2, I.x1, y, fh, keepF.concat([[xm - 0.1, xm + 0.1]]), office));
      } else front = windows(I.x0 - T, I.x1 + T, y, fh, keepF, office);
      wallRun(B, S, "x", I.z1, 1, I.x0 - T, I.x1 + T, y - (k ? 0 : 0.03), top, front, k, paint, trim);
      wallRun(B, S, "x", I.z0, -1, I.x0 - T, I.x1 + T, y - (k ? 0 : 0.03), top, windows(I.x0 - T, I.x1 + T, y, fh, [[S0 - 0.05, S0 + 0.1], [xm - 0.06, xm + 0.06], [C.ax0 - 0.2, C.bx1 + 0.2]], office), k, paint, trim);
      wallRun(B, S, "z", I.x0, -1, I.z0, I.z1, y - (k ? 0 : 0.03), top, windows(I.z0, I.z1, y, fh, [[C.zb - 0.4, C.zf + 0.3]], office), k, paint, trim);
      wallRun(B, S, "z", I.x1, 1, I.z0, I.z1, y - (k ? 0 : 0.03), top, windows(I.z0, I.z1, y, fh, [[zm - 0.06, zm + 0.06]], office), k, paint, trim);
      // the band between storeys, outside
      box(S.ext, trim, -o.w / 2 - 0.08, o.w / 2 + 0.08, top - 0.05, top + 0.22, -o.d / 2 - 0.08, o.d / 2 + 0.08, "+x-x+z-z-y+y");
      // ---- the stairs: flight k rises from storey k to k + 1 ----
      var A2 = k % 2 === 0, sx0 = A2 ? C.ax0 : C.bx0, sx1 = A2 ? C.ax1 : C.bx1, steps = Math.max(8, Math.round(fh / 0.17)), sd = run / steps, rise = fh / steps;
      for (var s = 0; s < steps; s++) {
        var za = A2 ? C.zf - (s + 1) * sd : C.zb + s * sd;
        box(S.inn, 0xcfc8bb, sx0, sx1, y + s * rise, y + (s + 1) * rise, za, za + sd);
        box(S.inn, 0x6e6255, sx0, sx1, y + (s + 1) * rise - 0.012, y + (s + 1) * rise + 0.004, A2 ? za : za + sd - 0.035, A2 ? za + 0.035 : za + sd);
      }
      ramp(B, sx0, sx1, C.zb, C.zf, A2 ? -1 : 1, y, ys[k + 1], k, k + 1, steps);
      [sx0 + 0.03, sx1 - 0.03].forEach(function (hx) {
        var a = [hx, y + 0.95, A2 ? C.zf : C.zb], b = [hx, ys[k + 1] + 0.95, A2 ? C.zb : C.zf], m = 12;
        for (var i = 0; i < m; i++) { var t = i / m, t2 = (i + 1) / m; box(S.inn, 0x3d3f43, hx - 0.025, hx + 0.025, a[1] + (b[1] - a[1]) * t - 0.02, a[1] + (b[1] - a[1]) * t2 + 0.02, Math.min(a[2] + (b[2] - a[2]) * t, a[2] + (b[2] - a[2]) * t2), Math.max(a[2] + (b[2] - a[2]) * t, a[2] + (b[2] - a[2]) * t2)); }
      });
      // the guards (no walking off the landing into a flight): as in the civic buildings
      var activeFront = k === 0 || k % 2 === 0, gz = activeFront ? [C.zb - 0.12, C.zb] : [C.zf, C.zf + 0.12];
      solid(B, C.ax0, C.bx1, gz[0], gz[1], k);
      solid(B, C.ax1 + 0.01, C.bx0 - 0.01, C.zb + 0.25, C.zf - 0.25, k);
      box(S.inn, 0x8a847a, C.ax1 + 0.01, C.bx0 - 0.01, y, y + 1.0, C.zb + 0.25, C.zf - 0.25);
      solid(B, C.bx1, C.bx1 + 0.1, C.zb + 0.2, C.zf, k);
      box(S.inn, 0x8a847a, C.bx1, C.bx1 + 0.08, y, y + 1.0, C.zb + 0.2, C.zf); box(S.inn, 0x3d3f43, C.bx1 - 0.02, C.bx1 + 0.1, y + 0.98, y + 1.04, C.zb + 0.2, C.zf);
      if (k > 0) { box(S.inn, 0x3d3f43, C.ax0, C.bx1, y + 0.98, y + 1.04, gz[0], gz[1]); for (var bxp = C.ax0; bxp <= C.bx1; bxp += 0.22) box(S.inn, 0x3d3f43, bxp, bxp + 0.02, y, y + 1.0, gz[0], gz[1]); }
      // the lift shaft
      if (lift) {
        var lw = 0xa7aeb6;
        box(S.inn, lw, lift.x0 - 0.1, lift.x0, y, top, lift.z0, lift.z1); box(S.inn, lw, lift.x1, lift.x1 + 0.1, y, top, lift.z0, lift.z1); box(S.inn, lw, lift.x0 - 0.1, lift.x1 + 0.1, y, top, lift.z0 - 0.1, lift.z0);
        box(S.inn, lw, lift.x0, lift.x0 + 0.35, y, top, lift.z1, lift.z1 + 0.1); box(S.inn, lw, lift.x1 - 0.35, lift.x1, y, top, lift.z1, lift.z1 + 0.1); box(S.inn, lw, lift.x0, lift.x1, y + 2.4, top, lift.z1, lift.z1 + 0.1);
        box(S.inn, 0xdfe3e6, lift.x1 + 0.12, lift.x1 + 0.15, y + 1.1, y + 1.3, lift.z1 - 0.05, lift.z1 + 0.05);
        solid(B, lift.x0 - 0.1, lift.x0, lift.z0, lift.z1, k); solid(B, lift.x1, lift.x1 + 0.1, lift.z0, lift.z1, k); solid(B, lift.x0, lift.x1, lift.z0 - 0.1, lift.z0, k);
        solid(B, lift.x0, lift.x0 + 0.35, lift.z1, lift.z1 + 0.1, k); solid(B, lift.x1 - 0.35, lift.x1, lift.z1, lift.z1 + 0.1, k);
      }
      // ---- the hall's wall, and what's beyond it ----
      var pw = 0xf1ede4, ph = top - y;
      if (!office) {
        var dz0 = flatDoorZ - 0.5, dz1 = flatDoorZ + 0.5, isShop = k === 0 && shopFront;
        // hall | flat (or shop): a door off the landing to the flat; the shop is its own (no door)
        box(S.inn, pw, S0, S0 + 0.12, y, top, I.z0, isShop ? I.z1 : dz0); solid(B, S0, S0 + 0.12, I.z0, isShop ? I.z1 : dz0, k);
        if (!isShop) {
          box(S.inn, pw, S0, S0 + 0.12, y, top, dz1, I.z1); solid(B, S0, S0 + 0.12, dz1, I.z1, k);
          box(S.inn, pw, S0, S0 + 0.12, y + 2.1, top, dz0, dz1);
          box(S.inn, 0x5a3a22, S0 - 0.02, S0 + 0.14, y + 2.1, y + 2.16, dz0, dz1);
          door(B, S0 + 0.06, dz0, 0, 1, 1, 0, 1.0, 2.1, y, true, ["#6b4428", "#7a2a14", "#4f5a35", "#2f4a63"][(k + B.id) % 4], k);
          // a name plate and a bell
          box(S.inn, 0xd8c070, S0 - 0.02, S0, y + 1.45, y + 1.6, dz1 + 0.1, dz1 + 0.35);
          flatRooms(B, S, k, y, top, flat, zm, xm, R);
        } else shopRoom(B, S, y, top, { x0: S0 + 0.12, x1: I.x1, z0: I.z0, z1: I.z1 }, R);
      } else officeFloor(B, S, k, y, top, { x0: S0 + 0.12, x1: I.x1, z0: I.z0, z1: I.z1 }, R, C);
      if (office) { box(S.inn, 0xd4d7da, S0, S0 + 0.1, y, top, I.z0, C.zf + 0.3); solid(B, S0, S0 + 0.1, I.z0, C.zf + 0.3, k); }
      // lights in the ceiling
      for (var lx = I.x0 + 1.6; lx < I.x1 - 0.8; lx += 3.2) for (var lz = I.z0 + 1.6; lz < I.z1 - 0.8; lz += 3.2) {
        if (lx < S0 + 0.4 && lz < C.zf + 0.6) continue;
        box(S.lamps, 0xffffff, lx - 0.3, lx + 0.3, top - 0.27, top - 0.25, lz - 0.3, lz + 0.3, "-y");
      }
    }
    // ---- the ground floor's front: the main door's frame and canopy, the shop's shutter and sign, an awning ----
    var G = B.st[0], y0 = ys[0];
    box(G.ext, 0x5a3a22, mainX - 0.7, mainX + 0.7, y0 + 2.2, y0 + 2.3, I.z1 + T, I.z1 + T + 0.05);
    box(G.ext, 0x8f897f, mainX - 0.9, mainX + 0.9, y0 + 2.5, y0 + 2.62, I.z1 + T, I.z1 + T + 0.9);
    box(G.ext, 0xb9b2a6, mainX - 0.8, mainX + 0.8, B.y0 - 0.2, y0 - 0.03, I.z1 + T, I.z1 + T + 0.6);
    door(B, mainX - 0.6, I.z1, 1, 0, 0, -1, 1.2, 2.2, y0, true, "#4a2f1c");
    if (shopFront) {
      var sx0b = S0 + 0.45, sx1b = I.x1 - 0.45;
      box(G.ext, 0x8c9196, sx0b, sx1b, y0 + 2.75, y0 + 3.1, I.z1 + T, I.z1 + T + 0.12);                  // the rolled-up shutter
      for (var gg = 0; gg < 4; gg++) box(G.ext, 0x6f757a, sx0b, sx1b, y0 + 2.8 + gg * 0.08, y0 + 2.81 + gg * 0.08, I.z1 + T + 0.12, I.z1 + T + 0.13);
      if (o.shop) {
        var sg = new THREE.PlaneGeometry(Math.min(sx1b - sx0b + 0.6, 9), 0.7); sg.translate((sx0b + sx1b) / 2, y0 + 3.45, I.z1 + T + 0.06);
        var sm = new THREE.Mesh(sg, signMat(o.shop[0], o.shop[1] || "#1f5f8b", o.shop[2] || "#ffffff")); sm.userData.noEdit = true; B.sign = sm;
      }
      if (o.awning !== undefined && o.awning !== null) {
        var aw = Acc(), AD = 1.9, ay = y0 + 2.95, ay2 = ay - 0.65;
        for (var ai = 0; ai < 10; ai++) {               // canvas in stripes, sloping out over the shop
          var a0 = sx0b + (sx1b - sx0b) * ai / 10, a1 = sx0b + (sx1b - sx0b) * (ai + 1) / 10, c0 = ai % 2 ? 0xf4f0e6 : o.awning;
          var pz = I.z1 + T + 0.05;
          var P = [a0, ay, pz, a1, ay, pz, a1, ay2, pz + AD, a0, ay, pz, a1, ay2, pz + AD, a0, ay2, pz + AD];
          col.setHex(c0);
          for (var vi = 0; vi < 6; vi++) { aw.p.push(P[vi * 3], P[vi * 3 + 1], P[vi * 3 + 2]); aw.n.push(0, 0.95, 0.3); aw.c.push(col.r, col.g, col.b); aw.u.push(P[vi * 3] * 0.5, P[vi * 3 + 2] * 0.5); }
          for (vi = 5; vi >= 0; vi--) { aw.p.push(P[vi * 3], P[vi * 3 + 1] - 0.01, P[vi * 3 + 2]); aw.n.push(0, -0.95, -0.3); aw.c.push(col.r * 0.8, col.g * 0.8, col.b * 0.8); aw.u.push(P[vi * 3] * 0.5, P[vi * 3 + 2] * 0.5); }     // its underside
          box(aw, c0, a0, a1, ay2 - 0.3, ay2, pz + AD - 0.01, pz + AD);
        }
        for (var rb = 0; rb <= 4; rb++) { var rx = sx0b + (sx1b - sx0b) * rb / 4; box(aw, 0x4a4d52, rx - 0.025, rx + 0.025, ay2 - 0.04, ay, I.z1 + T, I.z1 + T + AD); }
        G.awn = aw;
      }
      // the shop's door point (residents and the shopkeeper)
      B.shopDoor = toW(B, (sx0b + sx1b) / 2, I.z1 + 0.6);
    }
    // a name across the front (offices)
    if (o.sign && !shopFront) {
      var sg2 = new THREE.PlaneGeometry(Math.min(o.w - 1.5, 12), 0.6); sg2.translate(0, ys[1] - 0.62, I.z1 + T + 0.1);
      var sm2 = new THREE.Mesh(sg2, signMat(o.sign, "#14324a", "#e8f4ff")); sm2.userData.noEdit = true; B.sign = sm2;
    }
    // steps down to the street where the ground in front lies lower (a sloping plot)
    var fg = null, I2 = LVS.Islands;
    if (B.isl && I2 && I2.islandY) { var fw = toW(B, 0, o.d / 2 + 2.5); fg = I2.islandY(fw.x, fw.z); }
    if (o.frontY !== undefined) fg = o.frontY;
    if (fg !== null && fg !== undefined && y0 - fg > 0.25) {
      var drop = Math.min(4, y0 - fg), nst = Math.max(2, Math.round(drop / 0.17)), sdp = 0.3, zz0 = o.d / 2 + 0.3, zz1 = zz0 + nst * sdp;
      for (var si = 0; si < nst; si++) box(G.ext, 0xb3ada2, -o.w / 2, o.w / 2, y0 - drop - 1, y0 - (si + 1) * drop / nst + drop / nst - 0.03, zz0 + si * sdp, zz0 + (si + 1) * sdp, "+y+z-x+x");
      box(G.ext, 0xb3ada2, -o.w / 2, o.w / 2, y0 - drop - 1, y0 - 0.03, o.d / 2, zz0, "+y-x+x");
      floorAt(B, -o.w / 2, o.w / 2, o.d / 2, zz0, y0, 0);
      ramp(B, -o.w / 2, o.w / 2, zz0, zz1, 1, y0, y0 - drop, 0, 0, nst);
    }
    B.mainDoor = toW(B, mainX, I.z1 + 1.2);
    B.shopRect = rectW(B, S0 + 0.12, I.x1, I.z0, I.z1);
    // the lift (🛗 js/03m-storeys.js) — it goes from the ground floor to the top storey
    if (lift && LVS.Storeys && LVS.Storeys.addLift) {
      var lc = toW(B, (lift.x0 + lift.x1) / 2, (lift.z0 + lift.z1) / 2), lr = rectW(B, lift.x0, lift.x1, lift.z0, lift.z1);
      B.lift = LVS.Storeys.addLift({ b: { idx: "block-" + B.id }, lift: { minX: lr[0], maxX: lr[1], minZ: lr[2], maxZ: lr[3], x: lc.x, z: lc.z }, ys: ys.slice(0, n), up: n - 1, yaw: yaw });
    }
    build3d(B);
    if (LVS.Doors && LVS.Doors.add) LVS.Doors.add(B.doors);
    all.push(B);
    return B;
  }

  /* ---------------- a flat: living room in front, a bedroom and the kitchen behind ---------------- */
  function flatRooms(B, S, k, y, top, F, zm, xm, R) {
    var I = B.I, A = S.inn, pw = 0xf1ede4, w = F.x1 - F.x0;
    var tints = [0xe9dcc4, 0xd8e4dc, 0xe7d6d6, 0xdcdfe8, 0xefe4c8], wall = tints[(k + B.id) % tints.length];
    // painted inside walls (a skin on the outer walls' inner faces)
    box(A, wall, F.x0, F.x1, y, top, I.z1 - 0.01, I.z1, "-z"); box(A, wall, F.x0, F.x1, y, top, I.z0, I.z0 + 0.01, "+z"); box(A, wall, I.x1 - 0.01, I.x1, y, top, I.z0, I.z1, "-x");
    if (w < 3.2) return;
    // the wall between the living room and the rooms behind, with two doorways
    var d1 = (F.x0 + xm) / 2, d2 = (xm + F.x1) / 2, dw = 0.9;
    [[F.x0, d1 - dw / 2], [d1 + dw / 2, d2 - dw / 2], [d2 + dw / 2, F.x1]].forEach(function (p) { box(A, pw, p[0], p[1], y, top, zm - 0.06, zm + 0.06); solid(B, p[0], p[1], zm - 0.06, zm + 0.06, k); });
    [d1, d2].forEach(function (d) { box(A, pw, d - dw / 2, d + dw / 2, y + 2.1, top, zm - 0.06, zm + 0.06); });
    // kitchen | bedroom
    box(A, pw, xm - 0.06, xm + 0.06, y, top, I.z0, zm); solid(B, xm - 0.06, xm + 0.06, I.z0, zm, k);
    // the living room: sofa, coffee table, a TV on its unit, a dining table
    var lz = (zm + I.z1) / 2, cx = (F.x0 + F.x1) / 2;
    var sofaC = [0x7a4a3a, 0x3a5a7a, 0x5a6b3a, 0x8a6a3a][(B.id + k) % 4];
    box(A, sofaC, I.x1 - 0.85, I.x1 - 0.05, y, y + 0.42, lz - 1.0, lz + 1.0); box(A, sofaC, I.x1 - 0.25, I.x1 - 0.05, y + 0.42, y + 0.85, lz - 1.0, lz + 1.0);
    box(A, sofaC, I.x1 - 0.85, I.x1 - 0.05, y + 0.42, y + 0.62, lz - 1.0, lz - 0.85); box(A, sofaC, I.x1 - 0.85, I.x1 - 0.05, y + 0.42, y + 0.62, lz + 0.85, lz + 1.0);
    solid(B, I.x1 - 0.85, I.x1 - 0.05, lz - 1.0, lz + 1.0, k, "prop", 0.5);
    box(A, 0x6b4a2e, I.x1 - 2.0, I.x1 - 1.3, y + 0.38, y + 0.42, lz - 0.5, lz + 0.5); box(A, 0x4a3220, I.x1 - 1.95, I.x1 - 1.35, y, y + 0.38, lz - 0.45, lz + 0.45);
    if (w > 4.5) {
      box(A, 0x5a3e28, F.x0 + 0.15, F.x0 + 0.55, y, y + 0.5, lz - 0.8, lz + 0.8); box(A, 0x111111, F.x0 + 0.3, F.x0 + 0.36, y + 0.55, y + 1.2, lz - 0.6, lz + 0.6);
      solid(B, F.x0 + 0.15, F.x0 + 0.55, lz - 0.8, lz + 0.8, k, "prop", 0.5);
      // the dining table, near the kitchen door
      var tx = d1, tz = zm + 1.2;
      if (tz < I.z1 - 0.8) { box(A, 0x8a6440, tx - 0.6, tx + 0.6, y + 0.72, y + 0.76, tz - 0.4, tz + 0.4); [[-0.5, -0.32], [0.5, -0.32], [-0.5, 0.32], [0.5, 0.32]].forEach(function (l) { box(A, 0x5a3e28, tx + l[0] - 0.03, tx + l[0] + 0.03, y, y + 0.72, tz + l[1] - 0.03, tz + l[1] + 0.03); });
        [[-0.85, 0], [0.85, 0]].forEach(function (c2) { box(A, 0x6b4a2e, tx + c2[0] - 0.2, tx + c2[0] + 0.2, y + 0.44, y + 0.47, tz - 0.2, tz + 0.2); box(A, 0x4a3220, tx + c2[0] - 0.18, tx + c2[0] + 0.18, y, y + 0.44, tz - 0.18, tz + 0.18); });
        solid(B, tx - 0.6, tx + 0.6, tz - 0.4, tz + 0.4, k, "prop", 0.76); }
    }
    box(A, [0xb03a2e, 0x2e6ab0, 0xc9a227][(B.id + k) % 3], cx - 1.0, cx + 1.0, y, y + 0.012, lz - 0.7, lz + 0.7);     // a rug
    // the kitchen: a counter along the back wall, the stove, a sink, the fridge
    var k0 = F.x0 + 0.1, k1 = xm - 0.1;
    if (k1 - k0 > 1.4) {
      box(A, 0x8a7a68, k0, k1, y, y + 0.85, I.z0, I.z0 + 0.6); box(A, 0x2a2a2a, k0 - 0.02, k1 + 0.02, y + 0.85, y + 0.9, I.z0, I.z0 + 0.64);
      box(A, 0x3a3a3a, k0 + 0.3, k0 + 0.9, y + 0.9, y + 0.97, I.z0 + 0.1, I.z0 + 0.5); [0.45, 0.75].forEach(function (b) { cyl(A, 0x111111, k0 + b, y + 0.97, y + 0.99, I.z0 + 0.3, 0.1, 10); });
      box(A, 0xc8ccd0, k1 - 0.8, k1 - 0.3, y + 0.82, y + 0.9, I.z0 + 0.12, I.z0 + 0.5);
      box(A, 0xe9e9e6, k1 - 0.65, k1, y, y + 1.75, zm - 0.75, zm - 0.12);
      solid(B, k0, k1, I.z0, I.z0 + 0.6, k, "prop", 0.9);
      box(A, 0xe9e9e6, k0, k1, y + 1.5, y + 2.1, I.z0, I.z0 + 0.35);          // cupboards over it
    }
    // the bedroom: a bed, a wardrobe
    var b0 = xm + 0.1, b1 = F.x1 - 0.05, bz = I.z0 + 0.05;
    if (b1 - b0 > 2.0) {
      var bx = (b0 + b1) / 2, bl = Math.min(2.0, zm - I.z0 - 1.0);
      box(A, 0x5a3e28, bx - 0.8, bx + 0.8, y, y + 0.35, bz, bz + bl); box(A, 0xf4f1ea, bx - 0.75, bx + 0.75, y + 0.35, y + 0.55, bz + 0.05, bz + bl - 0.05);
      box(A, [0x8a2a3a, 0x2a4a8a, 0x3a6a4a][(B.id + k) % 3], bx - 0.76, bx + 0.76, y + 0.5, y + 0.58, bz + 0.55, bz + bl - 0.02);
      box(A, 0xffffff, bx - 0.6, bx + 0.6, y + 0.55, y + 0.68, bz + 0.1, bz + 0.45); box(A, 0x4a3220, bx - 0.8, bx + 0.8, y, y + 1.0, bz, bz + 0.08);
      solid(B, bx - 0.8, bx + 0.8, bz, bz + bl, k, "prop", 0.6);
      box(A, 0x6b4a2e, b1 - 0.6, b1, y, y + 2.0, zm - 1.4, zm - 0.1); solid(B, b1 - 0.6, b1, zm - 1.4, zm - 0.1, k);
    }
    // a ceiling fan in the living room
    cyl(A, 0x8a8a8a, cx, top - 0.35, top - 0.25, lz, 0.1, 8); box(A, 0x5a5a5a, cx - 0.7, cx + 0.7, top - 0.37, top - 0.35, lz - 0.06, lz + 0.06); box(A, 0x5a5a5a, cx - 0.06, cx + 0.06, top - 0.37, top - 0.35, lz - 0.7, lz + 0.7);
  }
  // a shop on the ground floor: shelves, a counter, sacks (the islands' shops furnish their own: js/03h-settlements.js)
  function shopRoom(B, S, y, top, F, R) {
    var A = S.inn, I = B.I;
    box(A, 0xe6dfcf, F.x0, F.x1, y, top, I.z0, I.z0 + 0.01, "+z"); box(A, 0xe6dfcf, I.x1 - 0.01, I.x1, y, top, I.z0, I.z1, "-x");
    if (B.o.furnishShop === false) return;
    var cols = [0xc0392b, 0x2e86c1, 0xf1c40f, 0x27ae60, 0xe67e22, 0x8e44ad, 0xecf0f1];
    for (var sx = F.x0 + 0.3; sx < F.x1 - 1.0; sx += 1.6) {
      box(A, 0x6b5a48, sx, sx + 1.4, y, y + 2.2, I.z0 + 0.05, I.z0 + 0.45);
      for (var r = 0; r < 4; r++) { box(A, 0x8a7560, sx, sx + 1.4, y + 0.3 + r * 0.5, y + 0.33 + r * 0.5, I.z0 + 0.05, I.z0 + 0.5);
        for (var q = 0; q < 4; q++) box(A, cols[Math.floor(R() * cols.length)], sx + 0.08 + q * 0.33, sx + 0.3 + q * 0.33, y + 0.33 + r * 0.5, y + 0.6 + r * 0.5, I.z0 + 0.12, I.z0 + 0.4); }
    }
    solid(B, F.x0 + 0.3, F.x1 - 0.3, I.z0 + 0.05, I.z0 + 0.5, 0);
    var cz = I.z0 + 2.0, c0 = F.x0 + 0.6, c1 = Math.min(F.x1 - 1.2, c0 + 3.0);
    box(A, 0x7a5a3a, c0, c1, y, y + 0.95, cz, cz + 0.6); box(A, 0x2a2a2a, c0 - 0.02, c1 + 0.02, y + 0.95, y + 1.0, cz - 0.02, cz + 0.62);
    solid(B, c0, c1, cz, cz + 0.6, 0, "prop", 1.0);
    B.shopPost = toW(B, (c0 + c1) / 2, cz - 0.6);
    for (var sk = 0; sk < 3; sk++) { var px = F.x1 - 0.8 - sk * 0.7; box(A, 0xd9c9a0, px - 0.3, px + 0.3, y, y + 0.65, I.z1 - 1.3, I.z1 - 0.8); }
  }
  // an open-plan office floor: rows of desks with screens and chairs, a meeting table by the windows
  function officeFloor(B, S, k, y, top, F, R, C) {
    var A = S.inn, I = B.I;
    if (k === 0) {
      var rx = (F.x0 + F.x1) / 2;
      box(A, 0x8a6440, rx - 1.6, rx + 1.6, y, y + 1.05, I.z1 - 3.2, I.z1 - 2.6); box(A, 0xeeeeee, rx - 1.65, rx + 1.65, y + 1.05, y + 1.1, I.z1 - 3.25, I.z1 - 2.55);
      solid(B, rx - 1.6, rx + 1.6, I.z1 - 3.2, I.z1 - 2.6, 0, "prop", 1.1);
      B.shopPost = toW(B, rx, I.z1 - 3.7);
      return;
    }
    for (var dz = I.z0 + 1.6; dz < I.z1 - 1.5; dz += 2.6) for (var dx = F.x0 + 1.0; dx < F.x1 - 1.2; dx += 2.8) {
      if (dx < C.bx1 + 2 && dz < C.zf + 0.8) continue;
      box(A, 0xf2f2ee, dx - 0.7, dx + 0.7, y + 0.73, y + 0.77, dz - 0.4, dz + 0.4); box(A, 0x2a2e33, dx - 0.04, dx + 0.04, y, y + 0.73, dz - 0.04, dz + 0.04);
      box(A, 0x15181c, dx - 0.3, dx + 0.3, y + 0.8, y + 1.15, dz - 0.25, dz - 0.22); box(A, 0x2a2e33, dx - 0.03, dx + 0.03, y + 0.77, y + 0.8, dz - 0.25, dz - 0.2);
      box(A, 0x222831, dx - 0.25, dx + 0.25, y + 0.45, y + 0.5, dz + 0.45, dz + 0.95); box(A, 0x222831, dx - 0.25, dx + 0.25, y + 0.5, y + 1.0, dz + 0.9, dz + 0.95);
      solid(B, dx - 0.7, dx + 0.7, dz - 0.4, dz + 0.4, k, "prop", 0.77);
    }
  }

  /* ---------------- meshes: storeys near, one shape far ---------------- */
  function build3d(B) {
    var g = new THREE.Group(); g.name = "block-" + B.id; g.position.set(B.x, 0, B.z); g.rotation.y = B.yaw; g.userData.noEdit = true;
    var near = new THREE.Group(); near.visible = false; g.add(near);
    B.levels = [];
    B.st.forEach(function (S, k) {
      var L = new THREE.Group(); L.name = "storey-" + k;
      var op = mesh(joinAcc([S.ext, S.inn, S.awn]), M.op, true); if (op) L.add(op);
      var fl = mesh(S.fl, M.fl); if (fl) L.add(fl);
      var gl = mesh(S.gl, M.gl); if (gl) { gl.castShadow = false; gl.renderOrder = 2; L.add(gl); }
      var ce = mesh(joinAcc([S.ce]), M.op); var lm = mesh(S.lamps, M.lamp);
      var Cg = new THREE.Group(); if (ce) Cg.add(ce); if (lm) Cg.add(lm); L.add(Cg); L.userData.ceil = Cg;
      near.add(L); B.levels.push(L);
    });
    // far: the outside only, the windows dark
    var far = mesh(joinAcc(B.st.map(function (S) { return S.ext; }).concat(B.st.map(function (S) { return S.awn; })).concat([B.farGl])), M.op, true);
    if (far) g.add(far);
    if (B.sign) g.add(B.sign);
    B.group = g; B.near = near; B.far = far;
    // the accumulators aren't needed now
    B.st.forEach(function (S) { delete S.ext; delete S.inn; delete S.fl; delete S.gl; delete S.ce; delete S.lamps; delete S.awn; }); B.farGl = null;
    if (B.o.scene !== false) (B.o.scene || LVS.State.state.scene).add(g);
  }
  function unmake(B) {
    if (!B) return;
    B.cols.forEach(function (c) { if (c) LVS.Physics.remove(c); });
    B.floors.forEach(function (c) { LVS.Physics.remove(c); });
    B.ramps.forEach(function (c) { LVS.Physics.remove(c); });
    B.grounds.forEach(function (f) { if (LVS.Settlements && LVS.Settlements.removeGround) LVS.Settlements.removeGround(f); });
    if (B.lift && LVS.Storeys && LVS.Storeys.removeLift) LVS.Storeys.removeLift(B.lift);
    if (LVS.Doors && LVS.Doors.remove) LVS.Doors.remove(B.id);
    if (B.group.parent) B.group.parent.remove(B.group);
    B.group.traverse(function (m) { if (m.isMesh && m.geometry) m.geometry.dispose(); });
    all = all.filter(function (q) { return q !== B; });
    if (cur === B) cur = null;
  }

  /* ---------------- which storeys show ---------------- */
  function inside(B, x, z, y) {
    var dx = x - B.x, dz = z - B.z, lx = dx * B.c - dz * B.s, lz = dx * B.s + dz * B.c;
    return lx > B.I.x0 - 0.05 && lx < B.I.x1 + 0.05 && lz > B.I.z0 - 0.05 && lz < B.I.z1 + 0.1 && y > B.ys[0] - 1.2 && y < B.ys[B.n] + 2.6;
  }
  function update(dt) {
    var st = LVS.State && LVS.State.state; if (!st || !st.camera || !all.length) return;
    var p = st.player, cam = st.camera.position;
    var inB = null;
    if (!p.inVehicle) for (var i = 0; i < all.length; i++) if (Math.abs(all[i].x - p.x) < 30 && Math.abs(all[i].z - p.z) < 30 && inside(all[i], p.x, p.z, p.y)) { inB = all[i]; break; }
    cur = inB;
    acc += dt;
    var lv = p.lv || 0, top = st.camMode === 3;
    for (var j = 0; j < all.length; j++) {
      var B = all[j];
      if (B !== inB && acc < 0.25 && !B.was) continue;
      var d = Math.hypot(B.x - cam.x, B.z - cam.z) - Math.max(B.hw, B.hd), dq = LVS.Quality ? LVS.Quality.draw() : 1;
      var near = d < 55 * Math.max(0.7, Math.min(1.4, dq)) || B === inB;
      B.near.visible = near; if (B.far) B.far.visible = !near; if (B.sign) B.sign.visible = d < 260;
      B.group.visible = d < 1400 * dq;
      if (near) B.levels.forEach(function (L, k) {
        var show = B !== inB || !top || k <= lv;          // from above (📷 Top) the storeys over you lift away
        L.visible = show;
        if (L.userData.ceil) L.userData.ceil.visible = !(B === inB && k === lv && top);
      });
      B.was = B === inB;
    }
    if (acc >= 0.25) acc = 0;
  }

  return { make: make, unmake: unmake, update: update, indoor: function () { return cur; }, list: function () { return all; } };
})();
