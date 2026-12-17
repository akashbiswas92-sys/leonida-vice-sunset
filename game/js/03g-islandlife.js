/* =========================================================================
   LVS.IslandLife — the Navadweep Islands made real
   The island model paints its forests and towns as lumps: cones for trees,
   raised blocks for buildings. Here those lumps are pressed flat and the
   land is dressed for real:
   - the ground: grass, sand, rock and snow detail textures on the model's
     own colours (so it reads as ground up close, the same from afar)
   - forests of broadleaf trees where the model had its tree cones, coconut
     palms on the beaches and round the oasis, pines below the snow, bushes,
     grass tufts and rocks: instanced, in chunks, near/far versions
   - towns and villages: js/03h-settlements.js builds them on the flat land
     this leaves (LVS.IslandLife.cells() tells it what is where)
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.IslandLife = (function () {
  var st = null, scene = null, root = null, built = false;
  var CELL = null;            // per height-grid cell: class (0 sea, 1 sand, 2 green, 3 snow, 4 grey, 5 water), flags
  var LUMP = null;            // how much was pressed flat there (m)
  var ROAD = null;            // near a track
  var RES = null;             // reserved for settlements
  var G = null;               // Islands.grid()
  var chunks = [], CH = 128, timeU = { value: 0 };
  var tex = {}, mats = {}, protos = {};

  function rnd(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  /* ---------------- canvas textures ---------------- */
  function canvas(w, h, draw) { var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
  function makeTextures() {
    var R = rnd(7);
    // a cluster of leaves: many small leaves in several greens, thinning to the edge
    tex.leaf = canvas(512, 512, function (g, w, h) {
      // a cluster of small leaves, darker and denser inside, sunlit yellow-greens on the outer ones
      var cx = w / 2, cy = h / 2, RR = w * 0.46;
      g.strokeStyle = "rgba(74,56,40,0.9)"; g.lineWidth = 3;
      for (var k = 0; k < 9; k++) { var a2 = R() * Math.PI * 2; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx + Math.cos(a2 + 0.3) * RR * 0.4, cy + Math.sin(a2 + 0.3) * RR * 0.4, cx + Math.cos(a2) * RR * 0.8, cy + Math.sin(a2) * RR * 0.8); g.stroke(); }
      for (var i = 0; i < 3400; i++) {
        var a = R() * Math.PI * 2, d = Math.pow(R(), 0.55) * RR, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.92;
        var l = 6 + R() * 6, edge = d / RR, sh = 0.55 + R() * 0.35 + edge * 0.35;
        var yel = R() < 0.25 ? 18 : 0;
        g.save(); g.translate(x, y); g.rotate(a + (R() - 0.5) * 1.6);
        g.fillStyle = "rgb(" + Math.round((40 + yel) * sh) + "," + Math.round((92 + yel * 0.8) * sh + R() * 16) + "," + Math.round(30 * sh) + ")";
        g.beginPath(); g.ellipse(0, 0, l, l * 0.38, 0, 0, Math.PI * 2); g.fill();
        if (l > 9) { g.strokeStyle = "rgba(15,35,10,0.35)"; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke(); }
        g.restore();
      }
    });
    // a coconut frond: the midrib, and leaflets both sides drooping towards the tip
    tex.frond = canvas(128, 512, function (g, w, h) {
      // a coconut frond: the midrib, and long narrow leaflets both sides drooping towards the tip
      var mid = w / 2;
      for (var y = 8; y < h - 6; y += 3) {
        var t = y / h, L = (w / 2 - 4) * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (1 - t * 0.25) + 4;
        var sh = 0.7 + R() * 0.45, yel = t > 0.8 || R() < 0.12 ? 30 : 0;
        g.strokeStyle = "rgb(" + Math.round((70 + yel) * sh) + "," + Math.round((112 + yel * 0.4) * sh) + "," + Math.round(38 * sh) + ")"; g.lineWidth = 2.2;
        [-1, 1].forEach(function (sd) {
          if (R() < 0.06) return;       // a torn gap here and there
          g.beginPath(); g.moveTo(mid, y); g.quadraticCurveTo(mid + sd * L * 0.45, y + 8, mid + sd * L, y + 26 + t * 18); g.stroke();
        });
      }
      g.strokeStyle = "#9a9250"; g.lineWidth = 4; g.beginPath(); g.moveTo(mid, 0); g.lineTo(mid, h); g.stroke();
    });
    // pine needles round a cone layer
    tex.pine = canvas(128, 128, function (g, w, h) {
      for (var i = 0; i < 1400; i++) {
        var x = R() * w, y = R() * h, sh = 0.6 + R() * 0.5 - (y / h) * 0.2;
        if (R() > 0.15 + (y / h) * 0.85) continue;        // the cone's skirt is ragged at the bottom edge
        g.strokeStyle = "rgb(" + Math.round(30 * sh) + "," + Math.round(72 * sh) + "," + Math.round(44 * sh) + ")"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 6, y + 7); g.stroke();
      }
    });
    tex.pine.wrapS = THREE.RepeatWrapping;
    // grass blades
    tex.grass = canvas(128, 64, function (g, w, h) {
      for (var i = 0; i < 70; i++) {
        var x = 6 + R() * (w - 12), tall = (0.45 + R() * 0.55) * h, lean = (R() - 0.5) * 22, sh = 0.7 + R() * 0.5;
        g.strokeStyle = "rgb(" + Math.round(88 * sh) + "," + Math.round(122 * sh) + "," + Math.round(46 * sh) + ")"; g.lineWidth = 2 + R() * 1.5;
        g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + lean * 0.3, h - tall * 0.6, x + lean, h - tall); g.stroke();
      }
    });
    tex.dry = canvas(128, 64, function (g, w, h) {
      for (var i = 0; i < 50; i++) {
        var x = 6 + R() * (w - 12), tall = (0.3 + R() * 0.6) * h, lean = (R() - 0.5) * 30, sh = 0.75 + R() * 0.4;
        g.strokeStyle = "rgb(" + Math.round(160 * sh) + "," + Math.round(138 * sh) + "," + Math.round(84 * sh) + ")"; g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + lean * 0.3, h - tall * 0.6, x + lean, h - tall); g.stroke();
      }
    });
    // bark: vertical streaks; the palm's: rings
    tex.bark = canvas(64, 128, function (g, w, h) {
      g.fillStyle = "#5e4a38"; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 160; i++) { var sh = R(); g.fillStyle = "rgba(" + (sh > 0.5 ? "30,22,16" : "120,100,80") + "," + (0.25 + R() * 0.35) + ")"; g.fillRect(R() * w, R() * h, 1 + R() * 2, 6 + R() * 30); }
    });
    tex.bark.wrapS = tex.bark.wrapT = THREE.RepeatWrapping;
    tex.palmBark = canvas(64, 128, function (g, w, h) {
      g.fillStyle = "#8a7a62"; g.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 8) { g.fillStyle = "rgba(60,48,36,0.7)"; g.fillRect(0, y, w, 2 + R() * 2); g.fillStyle = "rgba(170,156,130,0.35)"; g.fillRect(0, y + 3, w, 2); }
      for (var i = 0; i < 80; i++) { g.fillStyle = "rgba(50,40,30," + (0.2 + R() * 0.3) + ")"; g.fillRect(R() * w, R() * h, 1, 3 + R() * 5); }
    });
    tex.palmBark.wrapS = tex.palmBark.wrapT = THREE.RepeatWrapping;
  }

  /* ---------------- materials: alpha-cut foliage that sways ---------------- */
  function foliage(map, opts) {
    opts = opts || {};
    var m = new THREE.MeshStandardMaterial({ map: map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, color: opts.color || 0xffffff });
    var sway = opts.sway || 0.05;
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = timeU;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace("#include <begin_vertex>", [
          "#include <begin_vertex>",
          "#ifdef USE_INSTANCING",
          "vec2 ip = instanceMatrix[3].xz;",
          "#else",
          "vec2 ip = vec2(0.0);",
          "#endif",
          "float sw = " + sway.toFixed(3) + " * max(0.0, position.y);",
          "transformed.x += sin(uTime * 1.3 + ip.x * 0.21 + ip.y * 0.17) * sw;",
          "transformed.z += cos(uTime * 1.1 + ip.x * 0.13 - ip.y * 0.19) * sw * 0.7;"
        ].join("\n"));
    };
    m.customProgramCacheKey = function () { return "lvs-foliage-" + sway; };
    m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: map, alphaTest: 0.5, side: THREE.DoubleSide });
    return m;
  }
  function scan(m, id, rx, ry) {
    var tl = new THREE.TextureLoader();
    tl.load("assets/nature/" + id + "_diff.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.map = t; m.color.set(0xffffff); m.needsUpdate = true; });
    tl.load("assets/nature/" + id + "_nor.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); m.normalMap = t; m.needsUpdate = true; });
  }
  function makeMaterials() {
    mats.leaf = foliage(tex.leaf, { sway: 0.012 });
    mats.frond = foliage(tex.frond, { sway: 0.03 });
    mats.fern = foliage(tex.frond, { sway: 0.08, color: 0x8fc070 });
    mats.pine = foliage(tex.pine, { sway: 0.006 });
    mats.grass = foliage(tex.grass, { sway: 0.25 });
    mats.dry = foliage(tex.dry, { sway: 0.25 });
    mats.bark = new THREE.MeshStandardMaterial({ map: tex.bark, roughness: 0.95 });
    mats.palmBark = new THREE.MeshStandardMaterial({ map: tex.palmBark, roughness: 0.9 });
    // scanned bark and rock (Poly Haven, assets/nature/) replace the drawn ones as they load
    scan(mats.bark, "bark_brown_02", 2, 1);
    scan(mats.palmBark, "palm_bark", 1, 1);
    mats.nut = new THREE.MeshStandardMaterial({ color: 0x6d6a2a, roughness: 0.7 });
    mats.rock = new THREE.MeshStandardMaterial({ color: 0x8a857c, roughness: 0.95 });
    scan(mats.rock, "rock_face_03", 1.5, 1.5);
  }

  /* ---------------- geometry helpers ---------------- */
  // merge parts (each { geo, mat }) into one geometry with a group per material
  function merge(parts) {
    var byMat = [], order = [];
    parts.forEach(function (p) { var i = order.indexOf(p.mat); if (i < 0) { order.push(p.mat); byMat.push([]); i = order.length - 1; } byMat[i].push(p.geo.index ? p.geo.toNonIndexed() : p.geo); });
    var pos = [], nor = [], uv = [], col = [], groups = [], start = 0;
    var anyCol = byMat.some(function (list) { return list.some(function (g) { return !!g.attributes.color; }); });
    byMat.forEach(function (list, mi) {
      var cnt = 0;
      list.forEach(function (g) {
        var P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv ? g.attributes.uv.array : null, n = P.length / 3;
        var C = anyCol && g.attributes.color ? g.attributes.color : null;
        for (var i = 0; i < n; i++) {
          pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); nor.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); uv.push(U ? U[i * 2] : 0, U ? U[i * 2 + 1] : 0);
          if (anyCol) { if (C) col.push(C.getX(i), C.getY(i), C.getZ(i)); else col.push(1, 1, 1); }
        }
        cnt += n;
      });
      groups.push([start, cnt, mi]); start += cnt;
    });
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    if (anyCol) geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    groups.forEach(function (g) { geo.addGroup(g[0], g[1], g[2]); });
    geo.computeBoundingSphere();
    return { geo: geo, mats: order };
  }
  // a leaf card: a quad facing `n`, centred at c; its normals point out from `from` (soft, round lighting)
  function card(c, size, rot, from, R) {
    var g = new THREE.PlaneGeometry(size, size);
    g.rotateZ(R() * Math.PI * 2); g.rotateX(rot.x); g.rotateY(rot.y);
    g.translate(c.x, c.y, c.z);
    var P = g.attributes.position, N = g.attributes.normal;
    for (var i = 0; i < P.count; i++) {
      var dx = P.getX(i) - from.x, dy = (P.getY(i) - from.y) * 1.3 + 0.4, dz = P.getZ(i) - from.z, l = Math.hypot(dx, dy, dz) || 1;
      N.setXYZ(i, dx / l, dy / l, dz / l);
    }
    return g;
  }
  function trunk(h, r0, r1, sides, segs, bend, R, uvK) {
    var g = new THREE.CylinderGeometry(r1, r0, h, sides, segs, true);
    g.translate(0, h / 2, 0);
    var P = g.attributes.position, U = g.attributes.uv;
    var bx = (R() - 0.5) * bend, bz = (R() - 0.5) * bend;
    for (var i = 0; i < P.count; i++) { var t = P.getY(i) / h; P.setX(i, P.getX(i) + bx * t * t); P.setZ(i, P.getZ(i) + bz * t * t); U.setY(i, U.getY(i) * h * (uvK || 0.5)); }
    g.computeVertexNormals();
    return { g: g, top: new THREE.Vector3(bx, h, bz) };
  }

  /* ---------------- the plants ---------------- */
  function broadleaf(seed, far) {
    var R = rnd(seed), parts = [];
    var h = 3.2 + R() * 1.6, T = trunk(h, 0.32, 0.2, far ? 4 : 7, far ? 1 : 3, 0.8, R);
    parts.push({ geo: T.g, mat: mats.bark });
    var cy = h + 1.6, c0 = new THREE.Vector3(T.top.x, cy, T.top.z), rx = 2.6 + R() * 0.8, ry = 1.9 + R() * 0.5;
    if (!far) {   // a few limbs into the crown
      for (var b = 0; b < 3; b++) {
        var a = b * 2.1 + R(), L = trunk(2.2, 0.14, 0.06, 5, 1, 0, R);
        L.g.rotateZ(0.9); L.g.rotateY(a); L.g.translate(T.top.x * 0.8, h * 0.8, T.top.z * 0.8);
        parts.push({ geo: L.g, mat: mats.bark });
      }
    }
    var n = far ? 5 : 16;
    for (var i = 0; i < n; i++) {
      var u = R() * Math.PI * 2, v = Math.acos(2 * R() - 1) * (far ? 0.6 : 1);
      var p = far ? new THREE.Vector3(c0.x + Math.cos(i * 1.26) * rx * 0.35, cy + (i % 2 ? 0.4 : -0.3), c0.z + Math.sin(i * 1.26) * rx * 0.35)
        : new THREE.Vector3(c0.x + Math.sin(v) * Math.cos(u) * rx * 0.75, cy + Math.cos(v) * ry * 0.7, c0.z + Math.sin(v) * Math.sin(u) * rx * 0.75);
      var rot = far ? { x: 0, y: i * Math.PI / n } : { x: (R() - 0.5) * 1.6, y: R() * Math.PI };
      parts.push({ geo: card(p, far ? rx * 1.9 : 2.4 + R() * 1.0, rot, c0, R), mat: mats.leaf });
    }
    return merge(parts);
  }
  function palm(seed, far) {
    var R = rnd(seed), parts = [];
    var h = 8 + R() * 5, T = trunk(h, 0.26, 0.17, far ? 4 : 8, far ? 3 : 10, 3.5 + R() * 4.5, R, 0.6);    // coconut palms lean, some a long way
    parts.push({ geo: T.g, mat: mats.palmBark });
    var top = T.top, nf = far ? 6 : 15;
    for (var f = 0; f < nf; f++) {
      var a = f / nf * Math.PI * 2 + R() * 0.3, len = 4.2 + R() * 1.6, up = 0.45 + R() * 0.45, droop = 2.0 + R() * 1.2, wd = 1.15;
      var seg = far ? 2 : 5, pos = [], uv = [], idx = [];
      for (var s = 0; s <= seg; s++) {
        var t = s / seg, d = t * len, y = d * up - droop * t * t * len * 0.45;
        var cx = Math.cos(a) * d, cz = Math.sin(a) * d, px = -Math.sin(a) * wd / 2, pz = Math.cos(a) * wd / 2;
        var tilt = 0.25 * t;     // the leaflets fold down along the frond
        pos.push(top.x + cx - px, top.y + y - tilt, top.z + cz - pz, top.x + cx + px, top.y + y - tilt, top.z + cz + pz);
        uv.push(0, t, 1, t);
        if (s) { var k = s * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
      var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      g.computeVertexNormals();
      var N = g.attributes.normal; for (var q = 0; q < N.count; q++) { var ny = N.getY(q); if (ny < 0) N.setXYZ(q, -N.getX(q), -ny, -N.getZ(q)); }   // lit from above either way
      parts.push({ geo: g, mat: mats.frond });
    }
    if (!far) for (var c = 0; c < 5; c++) { var nut = new THREE.IcosahedronGeometry(0.16, 0); nut.translate(top.x + Math.cos(c * 1.3) * 0.28, top.y - 0.25 - (c % 2) * 0.12, top.z + Math.sin(c * 1.3) * 0.28); parts.push({ geo: nut, mat: mats.nut }); }
    return merge(parts);
  }
  // a fern: a rosette of arching fronds from the forest floor
  function fern(seed) {
    var R = rnd(seed), parts = [], nf = 9;
    for (var f = 0; f < nf; f++) {
      var a = f / nf * Math.PI * 2 + R() * 0.4, len = 0.9 + R() * 0.5, up = 1.1 + R() * 0.4, droop = 1.6 + R() * 0.6, wd = 0.42;
      var pos = [], uv = [], idx = [];
      for (var s = 0; s <= 4; s++) {
        var t = s / 4, d = t * len, y = 0.05 + d * up - droop * t * t * len * 0.55;
        var cx = Math.cos(a) * d, cz = Math.sin(a) * d, px = -Math.sin(a) * wd / 2, pz = Math.cos(a) * wd / 2;
        pos.push(cx - px, y, cz - pz, cx + px, y, cz + pz); uv.push(0, t, 1, t);
        if (s) { var k = s * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
      var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      g.computeVertexNormals();
      var N = g.attributes.normal; for (var q = 0; q < N.count; q++) N.setXYZ(q, 0, 1, 0);
      parts.push({ geo: g, mat: mats.fern });
    }
    return merge(parts);
  }
  function pine(seed, far) {
    var R = rnd(seed), parts = [], h = 7 + R() * 4;
    var T = trunk(h * 0.5, 0.22, 0.12, far ? 4 : 6, 1, 0.2, R); parts.push({ geo: T.g, mat: mats.bark });
    var layers = far ? 3 : 6;
    for (var l = 0; l < layers; l++) {
      var t = l / layers, r = (1 - t) * 2.4 + 0.4, ch = h * 0.32;
      var g = new THREE.ConeGeometry(r, ch, far ? 6 : 9, 1, true);
      g.translate(0, h * 0.25 + t * h * 0.68 + ch / 2, 0);
      parts.push({ geo: g, mat: mats.pine });
    }
    return merge(parts);
  }
  function bush(seed) {
    var R = rnd(seed), parts = [], c0 = new THREE.Vector3(0, 0.55, 0);
    for (var i = 0; i < 6; i++) { var a = R() * Math.PI * 2; parts.push({ geo: card(new THREE.Vector3(Math.cos(a) * 0.35, 0.5 + R() * 0.3, Math.sin(a) * 0.35), 1.3 + R() * 0.4, { x: (R() - 0.5) * 1.2, y: R() * Math.PI }, c0, R), mat: mats.leaf }); }
    return merge(parts);
  }
  function tuft(mat) {
    var parts = [];
    for (var i = 0; i < 3; i++) {
      var g = new THREE.PlaneGeometry(1.1, 0.55); g.translate(0, 0.27, 0); g.rotateY(i * Math.PI / 3);
      var N = g.attributes.normal; for (var q = 0; q < N.count; q++) N.setXYZ(q, 0, 1, 0);
      parts.push({ geo: g, mat: mat });
    }
    return merge(parts);
  }
  function rock(seed) {
    // a broken boulder of real-looking stone (js/03r-terrain.js), a metre and a bit across
    if (LVS.Terrain && LVS.Terrain.rockGeo) { var rg = LVS.Terrain.rockGeo(seed * 7 + 3); rg.scale(1.3, 1.1, 1.3); return merge([{ geo: rg, mat: LVS.Terrain.rockMat(0x8e8a84) }]); }
    var g = new THREE.SphereGeometry(1, 12, 9); g.translate(0, 0.3, 0);
    return merge([{ geo: g, mat: mats.rock }]);
  }
  /* ---------------- your own plant models (assets/veg/, made light by tools/prepare-veg.mjs) ----------------
     palm and coconut: the coconut palms; woodland and tropical: tree clusters for the forests (a small
     tropical cluster is the bush); grass, sod and golden meadow: the grasses. Each has a near model and
     (the trees) a far one; every plant gets its own turn, size and shade. Until they're in (or if one
     can't load), the drawn plants below stand in. */
  var VEG = { palm: { h: 10.5, sway: 0.012 }, coconut: { h: 8.8, sway: 0.012 }, woodland: { w: 13 }, tropical: { w: 14 },
    meadow: { h: 1.05, sway: 0.18 }, grass: { w: 0.95, sway: 0.15 }, sod: { w: 1.5, sink: 0.33 } };
  var vegState = 0, veg = {}, plantCbs = [];
  function sway(m, k) {
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uTime = timeU;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace("#include <begin_vertex>", ["#include <begin_vertex>", "#ifdef USE_INSTANCING", "vec2 ip = instanceMatrix[3].xz;", "#else", "vec2 ip = vec2(0.0);", "#endif",
          "float sw = " + k.toFixed(3) + " * max(0.0, position.y);",
          "transformed.x += sin(uTime * 1.3 + ip.x * 0.21 + ip.y * 0.17) * sw;", "transformed.z += cos(uTime * 1.1 + ip.x * 0.13 - ip.y * 0.19) * sw * 0.7;"].join("\n"));
    };
    m.customProgramCacheKey = function () { return "lvs-veg-" + k; };
  }
  function vegProto(root, sp) {
    root.updateMatrixWorld(true);
    var lods = {};
    ["near", "far"].forEach(function (nm) {
      var node = root.getObjectByName(nm); if (!node) return;
      var parts = [];
      node.traverse(function (o) {
        if (!o.isMesh) return;
        var g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
        if (!g.attributes.normal) g.computeVertexNormals();
        var m = o.material; m.side = THREE.DoubleSide; if (g.attributes.color) m.vertexColors = true; m.metalness = 0; if (m.roughness < 0.7) m.roughness = 0.85;
        if (sp.sway && !m.userData.sway) { m.userData.sway = true; sway(m, sp.sway); }
        parts.push({ geo: g, mat: m });
      });
      if (parts.length) lods[nm] = merge(parts);
    });
    if (!lods.near) throw new Error("no near model");
    // stand it on the ground at the origin, at its real size
    var bb = new THREE.Box3().setFromBufferAttribute(lods.near.geo.attributes.position), sz = bb.getSize(new THREE.Vector3());
    var k = sp.h ? sp.h / sz.y : sp.w / Math.max(sz.x, sz.z);
    var mtx = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y - (sp.sink || 0) / k, -(bb.min.z + bb.max.z) / 2));
    Object.keys(lods).forEach(function (nm) { lods[nm].geo.applyMatrix4(mtx); lods[nm].geo.computeBoundingSphere(); });
    // where its trunks meet the ground (for the colliders): the lowest metre and a half, clustered
    var P = lods.near.geo.attributes.position, cells = {}, trunks = [];
    for (var i = 0; i < P.count; i++) {
      if (P.getY(i) > 1.5) continue;
      var key = Math.round(P.getX(i) / 1.4) + "," + Math.round(P.getZ(i) / 1.4), c = cells[key] || (cells[key] = [0, 0, 0]);
      c[0] += P.getX(i); c[1] += P.getZ(i); c[2]++;
    }
    Object.keys(cells).forEach(function (key) { var c = cells[key]; if (c[2] >= 12) trunks.push([c[0] / c[2], c[1] / c[2]]); });
    // which way it leans (the top's centre against the foot's): city palms lean out over the sea
    var top = [0, 0, 0], h = sz.y * k;
    for (var j = 0; j < P.count; j++) if (P.getY(j) > h * 0.7) { top[0] += P.getX(j); top[1] += P.getZ(j); top[2]++; }
    if (top[2]) lods.near.lean = { x: top[0] / top[2], z: top[1] / top[2] };
    return { near: lods.near, far: lods.far || null, trunks: trunks, k: k };
  }
  function scaled(pr, f) {           // the same plant, smaller (a shrub from a tree cluster)
    var g = pr.geo.clone(); g.scale(f, f, f); g.computeBoundingSphere();
    return { geo: g, mats: pr.mats };
  }
  function loadVeg() {
    vegState = 1;
    var names = Object.keys(VEG), left = names.length, base = LVS.assetBase ? LVS.assetBase() : "";
    var give = setTimeout(function () { vegState = 2; }, 45000);          // never wait on them for ever
    function one() { if (--left === 0) { clearTimeout(give); vegState = 2; } }
    LVS.ensureGLTFLoader().then(function () {
      var L = new THREE.GLTFLoader();
      names.forEach(function (n) {
        L.load(base + "assets/veg/" + n + ".glb", function (gl) {
          try { veg[n] = vegProto(gl.scene, VEG[n]); } catch (e) { if (window.console) console.warn("IslandLife: " + n + ": " + e.message); }
          one();
        }, null, function () { one(); });
      });
    }).catch(function () { clearTimeout(give); vegState = 2; });
  }
  function useVeg() {
    function pick(list, lod) { return list.filter(function (n) { return veg[n]; }).map(function (n) { return lod === "far" ? (veg[n].far || veg[n].near) : veg[n].near; }); }
    var t = pick(["woodland", "tropical"]), tf = pick(["woodland", "tropical"], "far");
    if (t.length) { protos.tree = t; protos.treeFar = tf; protos.pine = t; protos.pineFar = tf; }
    var pl = pick(["palm", "coconut"]), pf = pick(["palm", "coconut"], "far");
    if (pl.length) { protos.palm = pl; protos.palmFar = pf; }
    if (veg.tropical) protos.bush = [scaled(veg.tropical.near, 0.3), scaled(veg.tropical.near, 0.22)];
    var gr = pick(["grass", "sod", "grass"]);
    if (gr.length) protos.grass = gr;
    if (veg.meadow) protos.dry = [veg.meadow.near];
  }
  // a plant's trunks in the world (its collider circles): its own model's, turned and sized with it
  function trunksOf(kind, it) {
    var names = kind === "palm" ? ["palm", "coconut"] : (kind === "tree" || kind === "pine") ? ["woodland", "tropical"] : null;
    if (!names) return null;
    var have = names.filter(function (n) { return veg[n]; }); if (!have.length) return null;
    var V = veg[have[it.v % have.length]], c = Math.cos(it.yaw), sn = Math.sin(it.yaw);
    return V.trunks.map(function (t) { var x = t[0] * it.s, z = t[1] * it.s; return [it.x + x * c + z * sn, it.z - x * sn + z * c]; });
  }
  function makeProtos() {
    protos.tree = [broadleaf(11), broadleaf(23), broadleaf(37)];
    protos.treeFar = [broadleaf(11, true), broadleaf(23, true), broadleaf(37, true)];
    protos.palm = [palm(5), palm(9)];
    protos.palmFar = [palm(5, true), palm(9, true)];
    protos.pine = [pine(3)]; protos.pineFar = [pine(3, true)];
    protos.bush = [bush(4), bush(8)];
    protos.fern = [fern(13), fern(29)];
    protos.grass = [tuft(mats.grass)]; protos.dry = [tuft(mats.dry)];
    protos.rock = [rock(2), rock(6)];
    useVeg();                                  // your models replace the hand-built ones they stand for
  }
  // near/far, how far each kind is drawn, whether it casts a shadow
  var KINDS = {
    tree: { far: "treeFar", near: 160, max: 1100, shadow: true, col: true },
    palm: { far: "palmFar", near: 200, max: 1100, shadow: true },
    pine: { far: "pineFar", near: 160, max: 1100, shadow: true },
    bush: { near: 160, max: 160 },
    fern: { near: 90, max: 90 },
    grass: { near: 70, max: 70 },
    dry: { near: 70, max: 70 },
    rock: { near: 420, max: 420, shadow: true }
  };

  /* ---------------- reading the land ---------------- */
  function cellOf(x, z) {
    var L = LVS.Islands.toL(x, z), N = G.N;
    var i = Math.floor((L.x - G.x0) / (G.x1 - G.x0) * N), j = Math.floor((L.z - G.z0) / (G.z1 - G.z0) * N);
    return (i < 0 || j < 0 || i >= N || j >= N) ? -1 : j * N + i;
  }
  function cellW(k) {   // a cell's centre in the world
    var N = G.N, i = k % N, j = (k - i) / N;
    return LVS.Islands.toW(G.x0 + (i + 0.5) / N * (G.x1 - G.x0), G.z0 + (j + 0.5) / N * (G.z1 - G.z0));
  }
  function metres(hm) { return (hm - G.SEA) * G.S - G.DROP; }
  function classify() {
    var I = LVS.Islands, img = LVS.WorldMap.islandImage(), r = I.mapRect, N = G.N;
    var px = img.getContext("2d").getImageData(0, 0, img.width, img.height).data;
    CELL = new Uint8Array(N * N);
    for (var k = 0; k < N * N; k++) {
      if (G.H[k] < -1) continue;
      var w = cellW(k), hm = metres(G.H[k]);
      if (hm < I.COAST) continue;
      var u = Math.floor((w.x - r.x0) / (r.x1 - r.x0) * img.width), v = Math.floor((w.z - r.z0) / (r.z1 - r.z0) * img.height);
      if (u < 0 || v < 0 || u >= img.width || v >= img.height) continue;
      var o = (v * img.width + u) * 4, R = px[o], Gc = px[o + 1], B = px[o + 2], mx = Math.max(R, Gc, B), mn = Math.min(R, Gc, B);
      var c;
      if (B > R + 22 && B > Gc - 8 && B > 70) c = 5;
      else if (mn > 175 && mx - mn < 34) c = 3;
      else if (R > 150 && R >= Gc && Gc > B && R - B > 38) c = 1;
      else if (Gc >= R - 4 && Gc > B + 4) c = 2;
      else if (mx - mn < 30) c = 4;
      else c = Gc > B ? 2 : 4;
      CELL[k] = c;
    }
  }
  // min / max over a square window, separable
  function filt(A, N, r, fn, init) {
    var T = new Float32Array(N * N), O = new Float32Array(N * N), i, j, q, m;
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) { m = init; for (q = Math.max(0, i - r); q <= Math.min(N - 1, i + r); q++) m = fn(m, A[j * N + q]); T[j * N + i] = m; }
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) { m = init; for (q = Math.max(0, j - r); q <= Math.min(N - 1, j + r); q++) m = fn(m, T[q * N + i]); O[j * N + i] = m; }
    return O;
  }
  /* Press the model's tree cones and building blocks flat: an "opening" of
     the height grid (the lowest point near, then the highest of those) keeps
     hills and drops lumps narrower than the window. */
  var TOWNS = [];          // world circles where the blocks are buildings
  var LAND = { x: 0, z: 0 }, SPIRES = [];
  function flatten() {
    var I = LVS.Islands, N = G.N, H = G.H, k;
    var Hm = new Float32Array(N * N);
    for (k = 0; k < N * N; k++) Hm[k] = H[k] < -1 ? -50 : metres(H[k]);
    var Of = filt(filt(Hm, N, 5, Math.min, 1e9), N, 5, Math.max, -1e9);       // forest cones (up to about 35 m across)
    var Ot = filt(filt(Hm, N, 9, Math.min, 1e9), N, 9, Math.max, -1e9);       // town blocks (up to 60 m)
    LUMP = new Float32Array(N * N);
    var SN = new Float32Array(N * N); for (k = 0; k < N * N; k++) SN[k] = CELL[k] === 3 ? 1 : 0;
    var SNOW = filt(SN, N, 6, Math.max, 0);
    var target = new Float32Array(N * N).fill(NaN);
    for (k = 0; k < N * N; k++) {
      var c = CELL[k]; if (!c || c === 5) continue;
      var w = cellW(k), town = inTown(w.x, w.z);
      if (Math.hypot(w.x - LAND.x, w.z - LAND.z) < 60) continue;           // where the sea link lands: its deck meets the ground as it is
      if (town) {
        var d = Hm[k] - Ot[k];
        if (d > 1.2 && d < 60) { target[k] = Ot[k]; LUMP[k] = d; continue; }
      }
      if ((c === 2 || c === 4) && !SNOW[k]) {          // the model's tree cones (and the dark spires among them); the snow's crags stay
        var d2 = Hm[k] - Of[k];
        if (d2 > 0.8 && d2 < 80) { target[k] = Of[k]; LUMP[k] = c === 2 ? d2 : 0; }
      }
    }
    // grow the pressed area a cell so the lumps' skirts come down too
    var T2 = new Float32Array(target);
    for (var j = 1; j < N - 1; j++) for (var i = 1; i < N - 1; i++) {
      k = j * N + i; if (!isNaN(target[k])) continue;
      var best = NaN;
      [k - 1, k + 1, k - N, k + N].forEach(function (q) { if (!isNaN(target[q]) && (isNaN(best) || target[q] < best)) best = target[q]; });
      var wk = cellW(k);
      if (!isNaN(best) && Hm[k] > best + 0.4 && Math.hypot(wk.x - LAND.x, wk.z - LAND.z) >= 60) T2[k] = Math.max(best, Math.min(Hm[k], (Of[k] + Ot[k]) / 2));
    }
    // move the model's own vertices down onto it
    var geo = I.geometry(), P = geo.attributes.position, moved = 0, CX0 = G.CX, CZ0 = G.CZ;
    SPIRES = [];
    var hold = new Uint8Array(P.count);
    for (var v = 0; v < P.count; v++) {
      var lx = P.getX(v), lz = P.getZ(v);
      var fi = Math.floor((lx - G.x0) / (G.x1 - G.x0) * N), fj = Math.floor((lz - G.z0) / (G.z1 - G.z0) * N);
      if (fi < 0 || fj < 0 || fi >= N || fj >= N) continue;
      var kk = fj * N + fi, t = T2[kk];
      if (!isNaN(t)) hold[v] = 1;
      if (isNaN(t)) {
        // spires too thin for the height grid to see (the model's towers and dark tree spires): by their points
        var c3 = CELL[kk], wv = cellW(kk), tw = inTown(wv.x, wv.z);
        if (!c3 || c3 === 5 || Math.hypot(wv.x - LAND.x, wv.z - LAND.z) < 60 || (!tw && (c3 === 1 || c3 === 3 || SNOW[kk]))) continue;
        var base = tw ? Ot[kk] : Of[kk], yM = (P.getY(v) - G.SEA) * G.S - G.DROP;
        if (!(yM > base + 3)) continue;
        hold[v] = 1;
        if ((tw || c3 === 4) && yM - base > 10) SPIRES.push({ x: CX0 - lx * G.S, z: CZ0 - lz * G.S, y: base, h: yM - base, town: tw ? tw.key : null });   // the grey spires are the town's modern towers and tech parks
        t = base;
      }
      var ym = (t + G.DROP) / G.S + G.SEA;              // back to the model's units
      if (P.getY(v) > ym + 0.0002) { P.setY(v, ym); moved++; }
    }
    // a spire is several points: one tower each
    var T3 = [];
    SPIRES.sort(function (a, b) { return b.h - a.h; }).forEach(function (sp) { if (!T3.some(function (q) { return Math.hypot(q.x - sp.x, q.z - sp.z) < 22; })) T3.push(sp); });
    SPIRES = T3;
    if (I.smoothPeaks) I.smoothPeaks(hold);       // then the high ground's sharp pyramids round off
    I.reraster();
    G = I.grid();
    return moved;
  }
  function inTown(x, z) { for (var i = 0; i < TOWNS.length; i++) { var t = TOWNS[i]; if ((x - t.x) * (x - t.x) + (z - t.z) * (z - t.z) < t.r * t.r) return t; } return null; }
  function roads() {
    var N = G.N; ROAD = new Uint8Array(N * N);
    var T = LVS.Islands.tracks ? LVS.Islands.tracks() : null; if (!T) return;
    Object.keys(T).forEach(function (key) {
      var P = T[key]; if (!P || !P.length) return;
      for (var i = 1; i < P.length; i++) {
        var a = P[i - 1], b = P[i], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 1.5));
        for (var s = 0; s <= n; s++) {
          var x = a.x + (b.x - a.x) * s / n, z = a.z + (b.z - a.z) * s / n;
          for (var dx = -9; dx <= 9; dx += 3) for (var dz = -9; dz <= 9; dz += 3) { var k = cellOf(x + dx, z + dz); if (k >= 0) ROAD[k] = 1; }
        }
      }
    });
  }

  /* ---------------- scattering ---------------- */
  function scatter() {
    var I = LVS.Islands, r = I.mapRect, R = rnd(1234), lists = {};
    Object.keys(KINDS).forEach(function (k) { lists[k] = []; });
    var oasis = I.place("desert"), forest = I.place("forest");
    var thin = { tree: veg.woodland || veg.tropical ? 0.16 : 1, pine: veg.woodland || veg.tropical ? 0.25 : 1, grass: veg.grass ? 0.5 : 1 }, RT = rnd(77);
    function put(kind, x, z, s, yaw, v) { if (thin[kind] < 1 && RT() > thin[kind]) return; if (veg.grass && kind === "grass") v = Math.floor(RT() * 3); var y = I.islandY(x, z); if (y === null) return; lists[kind].push({ x: x, y: y - 0.05, z: z, s: s, yaw: yaw, v: v }); }
    function slope(x, z) { var a = I.islandY(x + 1.5, z), b = I.islandY(x, z + 1.5), c = I.islandY(x, z); if (a === null || b === null || c === null) return 9; return Math.hypot(a - c, b - c) / 1.5; }
    var STEP = 4.5;
    for (var x = r.x0; x < r.x1; x += STEP) for (var z = r.z0; z < r.z1; z += STEP) {
      var jx = x + (R() - 0.5) * STEP * 0.9, jz = z + (R() - 0.5) * STEP * 0.9, k = cellOf(jx, jz);
      if (k < 0) continue;
      var c = CELL[k]; if (!c || c === 5 || ROAD[k] || (RES && RES[k])) continue;
      var h = I.islandY(jx, jz); if (h === null || h < I.COAST + 0.15) continue;
      var sl = slope(jx, jz), town = inTown(jx, jz), lump = LUMP[k], q = R();
      if (town && (c === 4 || lump > 1.2)) continue;                      // where the buildings stand
      // the shore: coconut palms leaning out over the sand, boulders where the land meets the sea
      if (h < 2.4 && !town && sl < 1.2) {
        if (q < 0.06) { put("palm", jx, jz, 0.85 + R() * 0.35, R() * 6.28, Math.floor(R() * 2)); continue; }
        if (h < 1.4 && q < 0.11) { put("rock", jx, jz, 0.7 + R() * 2.4, R() * 6.28, Math.floor(R() * 2)); continue; }
      }
      if (c === 2) {
        if (sl < 0.9) {
          if (lump > 0.8 && !town ? q < 0.58 : q < 0.07) put("tree", jx, jz, 0.8 + R() * 0.55, R() * 6.28, Math.floor(R() * 3));
          else if (q < 0.16) put("bush", jx, jz, 0.7 + R() * 0.6, R() * 6.28, Math.floor(R() * 2));
          else if (lump > 0.8 && !town && q < 0.75) put("fern", jx, jz, 0.8 + R() * 0.6, R() * 6.28, Math.floor(R() * 2));   // ferns under the canopy
          else if (h < 3.5 && q < 0.2) put("palm", jx, jz, 0.85 + R() * 0.3, R() * 6.28, Math.floor(R() * 2));
        } else if (q < 0.04) put("rock", jx, jz, 0.6 + R() * 1.4, R() * 6.28, Math.floor(R() * 2));
      } else if (c === 1) {
        var dO = oasis ? Math.hypot(jx - oasis.x, jz - oasis.z) : 1e9;
        if (dO < 75 && dO > 22 && q < 0.22) put("palm", jx, jz, 0.8 + R() * 0.4, R() * 6.28, Math.floor(R() * 2));
        else if (h < 2.6 && q < 0.05) put("palm", jx, jz, 0.8 + R() * 0.45, R() * 6.28, Math.floor(R() * 2));
        else if (q < 0.012) put("rock", jx, jz, 0.4 + R() * 0.8, R() * 6.28, Math.floor(R() * 2));
      } else if (c === 3) {
        if (h < 70 && sl < 0.8 && q < 0.035) put("pine", jx, jz, 0.8 + R() * 0.5, R() * 6.28, 0);
        else if (q < 0.012) put("rock", jx, jz, 0.8 + R() * 1.8, R() * 6.28, Math.floor(R() * 2));
      } else if (c === 4) {
        if (q < 0.02) put("rock", jx, jz, 0.6 + R() * 1.6, R() * 6.28, Math.floor(R() * 2));
        else if (sl < 0.5 && q < 0.06) put("bush", jx, jz, 0.6 + R() * 0.4, R() * 6.28, 0);
      }
    }
    // the north outskirts (the old city's flat ground round the temple and the ferry ghat, outside
    // the island's map): trees, palms, bushes and grass, kept off the roads, the temple and the ghat
    var TP = LVS.Temple, RO = rnd(4711);
    function clearOut(x, z) {
      if (x > -12 && x < 12 && z > -264 && z < -200) return false;               // the seafront road's end
      if (x > -60 && x < 12 && z > -263 && z < -248) return false;                // the road to the temple gate
      if (x > -76 && x < -20 && z > -273 && z < -257) return false;               // the forecourt and the stalls
      if (x > 16 && x < 64 && z > -300 && z < -250) return false;                 // the ferry ghat
      if (TP && TP.ground) for (var a = 0; a < 5; a++) { var ox = [0, 5, -5, 0, 0][a], oz = [0, 0, 0, 5, -5][a]; if (TP.ground(x + ox, z + oz) !== null) return false; }
      return true;
    }
    function putAt(kind, x, z, s, yaw, v) { if (thin[kind] < 1 && RT() > thin[kind]) return; lists[kind].push({ x: x, y: -0.06, z: z, s: s, yaw: yaw, v: v }); }
    for (var ox = -148; ox < 60; ox += 4.2) for (var oz = -466; oz < -214; oz += 4.2) {
      var px = ox + (RO() - 0.5) * 3.8, pz = oz + (RO() - 0.5) * 3.8, qq = RO(), sandy = px > 18;
      if (!clearOut(px, pz)) continue;
      var grove = Math.sin(px * 0.045) * Math.cos(pz * 0.05) + Math.sin(px * 0.013 + pz * 0.021);      // groves and open ground
      if (sandy) { if (qq < 0.05) putAt("palm", px, pz, 0.85 + RO() * 0.35, RO() * 6.28, Math.floor(RO() * 2)); continue; }
      if (grove > 0.7 && qq < 0.32) putAt("tree", px, pz, 0.8 + RO() * 0.5, RO() * 6.28, Math.floor(RO() * 3));
      else if (grove > 0.2 && qq < 0.06) putAt("palm", px, pz, 0.85 + RO() * 0.3, RO() * 6.28, Math.floor(RO() * 2));
      else if (qq < 0.12) putAt("bush", px, pz, 0.6 + RO() * 0.6, RO() * 6.28, Math.floor(RO() * 2));
      else if (grove > 0.5 && qq < 0.3) putAt("fern", px, pz, 0.7 + RO() * 0.5, RO() * 6.28, Math.floor(RO() * 2));
    }
    for (ox = -148; ox < 18; ox += 2.4) for (oz = -466; oz < -214; oz += 2.4) {
      px = ox + (RO() - 0.5) * 2.4; pz = oz + (RO() - 0.5) * 2.4;
      if (RO() < 0.5 && clearOut(px, pz)) putAt("grass", px, pz, 0.7 + RO() * 0.7, RO() * 6.28, 0);
    }
    // grass and dry tufts, denser, near the ground's greens and sands
    var GS = 2.6;
    for (var gx = r.x0; gx < r.x1; gx += GS) for (var gz = r.z0; gz < r.z1; gz += GS) {
      var hx = gx + (R() - 0.5) * GS, hz = gz + (R() - 0.5) * GS, k2 = cellOf(hx, hz);
      if (k2 < 0) continue;
      var c2 = CELL[k2]; if (ROAD[k2] || (RES && RES[k2])) continue;
      var q2 = R();
      if (c2 === 2 && q2 < 0.55 && !(inTown(hx, hz) && LUMP[k2] > 1.2)) put("grass", hx, hz, 0.7 + R() * 0.7, R() * 6.28, 0);
      else if (c2 === 1 && q2 < 0.05) put("dry", hx, hz, 0.6 + R() * 0.6, R() * 6.28, 0);
    }
    return lists;
  }

  /* ---------------- instanced chunks ---------------- */
  function shell(geo, center, radius) {
    var g = new THREE.BufferGeometry();
    for (var a in geo.attributes) g.setAttribute(a, geo.attributes[a]);
    if (geo.index) g.setIndex(geo.index);
    geo.groups.forEach(function (gr) { g.addGroup(gr.start, gr.count, gr.materialIndex); });
    g.boundingSphere = new THREE.Sphere(center.clone(), radius);
    return g;
  }
  function buildChunks(lists) {
    var byChunk = {}, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    Object.keys(lists).forEach(function (kind) {
      lists[kind].forEach(function (it) {
        var key = Math.floor(it.x / CH) + "," + Math.floor(it.z / CH);
        var c = byChunk[key] || (byChunk[key] = { x: (Math.floor(it.x / CH) + 0.5) * CH, z: (Math.floor(it.z / CH) + 0.5) * CH, items: {}, ymin: 1e9, ymax: -1e9 });
        (c.items[kind] || (c.items[kind] = [])).push(it);
        c.ymin = Math.min(c.ymin, it.y); c.ymax = Math.max(c.ymax, it.y);
      });
    });
    var total = 0;
    Object.keys(byChunk).forEach(function (key) {
      var c = byChunk[key], center = new THREE.Vector3(c.x, (c.ymin + c.ymax) / 2 + 6, c.z), rad = CH * 0.75 + (c.ymax - c.ymin) / 2 + 14;
      var ch = { x: c.x, z: c.z, sets: [] };
      Object.keys(c.items).forEach(function (kind) {
        var K = KINDS[kind], items = c.items[kind];
        [kind, K.far].forEach(function (pk, lod) {
          if (!pk) return;
          protos[pk].forEach(function (pr, vi) {
            var mine = items.filter(function (it) { return it.v % protos[pk].length === vi; });
            if (!mine.length) return;
            var im = new THREE.InstancedMesh(shell(pr.geo, center, rad), pr.mats, mine.length);
            mine.forEach(function (it, n) {
              q.setFromAxisAngle(up, it.yaw); sv.set(it.s, it.s * (0.9 + (it.v * 0.07) % 0.25), it.s); m4.compose(pv.set(it.x, it.y, it.z), q, sv);
              im.setMatrixAt(n, m4);
              // every instanced mesh carries colours (the shared materials are compiled for them)
              if (K.col || kind === "grass" || kind === "bush") { var h = (Math.sin(it.x * 12.9898 + it.z * 78.233) * 43758.5453) % 1; h = Math.abs(h); col.setRGB(0.82 + h * 0.3, 0.86 + h * 0.22, 0.72 + h * 0.2); }
              else col.setRGB(1, 1, 1);
              im.setColorAt(n, col);
            });
            im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
            im.castShadow = !!K.shadow && lod === 0; im.receiveShadow = kind !== "grass";
            if (pr.mats[pr.mats.length - 1].userData.depth) im.customDepthMaterial = pr.mats[pr.mats.length - 1].userData.depth;
            im.userData.noEdit = true; im.visible = false; im.matrixAutoUpdate = false;
            root.add(im);
            ch.sets.push({ im: im, lod: lod, kind: kind, near: K.near, max: K.max, hasFar: !!K.far });
            total += mine.length;
          });
        });
      });
      chunks.push(ch);
    });
    return total;
  }

  /* ---------------- the ground's detail ---------------- */
  function groundDetail() {
    var isl = LVS.Islands.object(); if (!isl) return;
    var mesh = null; isl.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
    if (!mesh) return;
    if (LVS.Terrain) { LVS.Terrain.island(mesh.material, { sea: 0 }); return; }     // real ground scans (js/03r-terrain.js); below, the older tint
    var tl = new THREE.TextureLoader(), base = LVS.assetBase ? LVS.assetBase() : "";
    function T(u) { var t = tl.load(base + u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
    var U = { tGrass: { value: T("assets/city/grass_diff.jpg") }, tSand: { value: T("assets/world/sand_diff.jpg") }, tRock: { value: T("assets/world/concrete_diff.jpg") } };
    var m = mesh.material;
    m.onBeforeCompile = function (sh) {
      for (var k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWp;\nuniform sampler2D tGrass, tSand, tRock;")
        .replace("#include <map_fragment>", [
          "#include <map_fragment>",
          "{",
          "  vec3 b = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(0.4545));",
          "  float mx = max(b.r, max(b.g, b.b)), mn = min(b.r, min(b.g, b.b));",
          "  float wG = smoothstep(0.0, 0.06, b.g - max(b.r, b.b) + 0.03);",
          "  float wS = smoothstep(0.08, 0.2, b.r - b.b) * smoothstep(0.45, 0.6, mx) * (1.0 - wG);",
          "  float wW = smoothstep(0.7, 0.85, mn) * (1.0 - wS);",
          "  float wR = max(0.0, 1.0 - wG - wS - wW);",
          "  vec2 uv = vWp.xz;",
          "  float far = smoothstep(60.0, 260.0, length(vWp - cameraPosition));",
          "  vec3 g = texture2D(tGrass, uv / 3.2).rgb / vec3(0.311, 0.241, 0.082);",
          "  g = mix(vec3(dot(g, vec3(0.33))), g, 0.35);",
          "  vec3 s = texture2D(tSand, uv / 4.0).rgb / vec3(0.48, 0.422, 0.337);",
          "  vec3 r = texture2D(tRock, uv / 5.0).rgb / vec3(0.376, 0.341, 0.282);",
          "  float sl = dot(s, vec3(0.33));",
          "  vec3 d = g * wG + s * wS + vec3(mix(1.0, sl, 0.5)) * wW + r * wR;",
          "  d = mix(d, vec3(1.0), far * 0.7);",
          "  diffuseColor.rgb *= clamp(d, 0.35, 1.8);",
          "}"
        ].join("\n"));
    };
    m.customProgramCacheKey = function () { return "lvs-island-ground"; };
    m.needsUpdate = true;
  }

  /* ---------------- build and update ---------------- */
  function build() {
    if (built) return;
    var I = LVS.Islands; if (!I || !I.ready() || !I.grid || !LVS.WorldMap || !LVS.WorldMap.islandImage) return;
    var img = LVS.WorldMap.islandImage(); if (!img) return;
    if (vegState === 0) loadVeg();
    if (vegState < 2) return;                 // the plant models first (they're small, and never waited on past 45 s)
    built = true;
    var t0 = performance.now();
    G = I.grid();
    var tp = I.place("town"), hb = I.place("harbour");
    TOWNS = [{ x: tp.x, z: tp.z, r: 170, key: "town" }, { x: hb.x - 10, z: hb.z + 8, r: 115, key: "harbour" }, { x: 940, z: -905, r: 95, key: "north" }];
    LAND = { x: I.bridgeX1(), z: I.BZ };
    classify();
    var moved = flatten();
    // the land you've reshaped in the World Studio (raise, lower, flatten...) before anything grows on it
    if (LVS.WorldStudio && LVS.WorldStudio.landReplay && LVS.WorldStudio.landReplay()) G = I.grid();
    roads();
    if (LVS.Settlements && LVS.Settlements.reserve) RES = LVS.Settlements.reserve(api);
    makeTextures(); makeMaterials(); makeProtos();
    setTimeout(function () { var l = plantCbs; plantCbs = []; l.forEach(function (cb) { try { cb(protos); } catch (e) { if (window.console) console.warn(e); } }); }, 0);
    var lists = scatter(), n = buildChunks(lists);
    // trunks are solid (the collision setup, js/03j-collide.js, can make trees passable)
    var TR = { tree: 0.32, palm: 0.22, pine: 0.26 }, nt = 0;
    Object.keys(TR).forEach(function (k) {
      (lists[k] || []).forEach(function (it) {
        var ts = trunksOf(k, it);
        if (ts) ts.forEach(function (t) { TRUNKS.push({ x: t[0], z: t[1], c: LVS.Physics.addCircle(t[0], t[1], 0.3 * Math.max(0.7, it.s), "tree") }); nt++; });
        else { TRUNKS.push({ x: it.x, z: it.z, c: LVS.Physics.addCircle(it.x, it.z, TR[k] * Math.max(0.6, it.s), "tree") }); nt++; }
      });
    });
    groundDetail();
    if (LVS.WorldMap.worldChanged) LVS.WorldMap.worldChanged();
    if (LVS.Settlements && LVS.Settlements.build) LVS.Settlements.build(api);
    if (window.console) console.log("LOG IslandLife: pressed " + moved + " points, " + SPIRES.length + " towers, " + n + " plants in " + chunks.length + " chunks, " + nt + " trunks, " + Math.round(performance.now() - t0) + " ms");
  }
  var acc = 0, last = { x: 1e9, z: 1e9 };
  if (LVS.Quality) LVS.Quality.onChange(function () { last.x = 1e9; });     // draw distance changed: look again
  function update(dt) {
    timeU.value += dt;
    if (!built) { acc += dt; if (acc > 1) { acc = 0; build(); } return; }
    var cam = st && st.camera; if (!cam) return;
    acc += dt;
    var p = cam.position;
    if (acc < 0.4 && Math.abs(p.x - last.x) + Math.abs(p.z - last.z) < 6) return;
    acc = 0; last.x = p.x; last.z = p.z;
    for (var i = 0; i < chunks.length; i++) {
      var c = chunks[i], d = Math.max(0, Math.hypot(c.x - p.x, c.z - p.z) - CH * 0.7);
      for (var s = 0; s < c.sets.length; s++) {
        var S = c.sets[s];
        var M = LVS.Quality ? LVS.Quality.draw() : 1;
        S.im.visible = S.lod === 0 ? d < S.near * Math.max(0.6, M) : (d >= S.near * Math.max(0.6, M) && d < S.max * M);
      }
    }
  }
  // after the land under them moved: plants in reach stand on the new ground (or go, under the sea)
  var m4r, pr4, qr4, sr4;
  // a road you drew (World Studio): the plants on its way are cleared (they stay away after a reload too)
  var TRUNKS = [];
  function clearAlong(P, rad) {
    if (!P || !P.length) return 0;
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, r2 = rad * rad, n = 0;
    P.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); });
    function near(x, z) {
      if (x < x0 - rad || x > x1 + rad || z < z0 - rad || z > z1 + rad) return false;
      for (var i = 0; i < P.length; i++) { var dx = P[i].x - x, dz = P[i].z - z; if (dx * dx + dz * dz < r2) return true; }
      return false;
    }
    if (!m4r) { m4r = new THREE.Matrix4(); pr4 = new THREE.Vector3(); qr4 = new THREE.Quaternion(); sr4 = new THREE.Vector3(); }
    chunks.forEach(function (c) {
      if (c.x < x0 - rad - CH || c.x > x1 + rad + CH || c.z < z0 - rad - CH || c.z > z1 + rad + CH) return;
      c.sets.forEach(function (S) {
        var im = S.im, ch = false;
        for (var i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m4r); m4r.decompose(pr4, qr4, sr4);
          if (pr4.y < -40 || !near(pr4.x, pr4.z)) continue;
          pr4.y = -50; sr4.set(0.0001, 0.0001, 0.0001); m4r.compose(pr4, qr4, sr4); im.setMatrixAt(i, m4r); ch = true; n++;
        }
        if (ch) im.instanceMatrix.needsUpdate = true;
      });
    });
    TRUNKS = TRUNKS.filter(function (t) { if (!near(t.x, t.z)) return true; if (t.c) LVS.Physics.remove(t.c); return false; });
    return n;
  }
  function reseat(x, z, r) {
    var I = LVS.Islands, n = 0;
    if (!m4r) { m4r = new THREE.Matrix4(); pr4 = new THREE.Vector3(); qr4 = new THREE.Quaternion(); sr4 = new THREE.Vector3(); }
    chunks.forEach(function (c) {
      if (Math.hypot(c.x - x, c.z - z) > r + CH) return;
      c.sets.forEach(function (S) {
        var im = S.im, ch = false;
        for (var i = 0; i < im.count; i++) {
          im.getMatrixAt(i, m4r); m4r.decompose(pr4, qr4, sr4);
          if (Math.hypot(pr4.x - x, pr4.z - z) > r + 1) continue;
          if (!im.userData.s0) im.userData.s0 = {};
          var s0 = im.userData.s0[i] || (im.userData.s0[i] = sr4.clone());
          var y = I.islandY(pr4.x, pr4.z);
          if (y === null || y < 0.15) { pr4.y = -50; sr4.set(0.0001, 0.0001, 0.0001); }
          else { pr4.y = y; sr4.copy(s0); }
          m4r.compose(pr4, qr4, sr4); im.setMatrixAt(i, m4r); ch = true; n++;
        }
        if (ch) im.instanceMatrix.needsUpdate = true;
      });
    });
    return n;
  }
  function init(sc, state) {
    scene = sc; st = state;
    root = new THREE.Group(); root.name = "island-life"; root.userData.noEdit = true;
    scene.add(root);
    setTimeout(function () { if (vegState === 0) loadVeg(); }, 0);       // fetch the plant models straight away
  }
  // run cb(protos) once the plants (your models) are ready: city palms and gardens use them too
  function onPlants(cb) { if (built) cb(protos); else plantCbs.push(cb); }
  var api = {
    init: init, update: update, reseat: reseat, clearAlong: clearAlong,
    cells: function () { return { CELL: CELL, LUMP: LUMP, ROAD: ROAD, G: G }; },
    cellOf: cellOf, cellW: cellW, towns: function () { return TOWNS; }, inTown: inTown, spires: function () { return SPIRES; },
    root: function () { return root; }, ready: function () { return built; }, materials: function () { return mats; }, protos: function () { return protos; }, onPlants: onPlants
  };
  return api;
})();
