/* =========================================================================
   LVS.Settlements — the islands' towns and villages, and the people in them
   - Navapur Bazaar, the harbour and the north quarter: apartment blocks
     (painted plaster, windows with sunshades, balconies, water tanks) on the
     model's old building plots, a shop or office on every ground floor that
     you can walk into, with someone working there
   - the LIC tower and the business tower (the user's models) where the
     model had its tallest spires, each with a lobby you can walk into
   - a fuel station (the user's model) on the harbour road
   - five villages of Indian houses (lime-washed, painted, flat roofs or
     Mangalore tiles), each house open with a room inside, a well, villagers
   Built by js/03g-islandlife.js once the land is pressed flat.
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.Settlements = (function () {
  var st = null, root = null, L = null, I = null;
  var plan = null;                 // what goes where (made in reserve, built in build)
  var floors = [];                 // walkable floors: { x0, x1, z0, z1, y }
  var rooms = [];                  // named insides: { x0, x1, z0, z1, name, kind }
  var groups = [];                 // per settlement: { x, z, r, meshes: [], name }
  var folk = [];                   // the people
  var tex = {}, mats = {};
  var FLOOR_H = 3.2;

  function rnd(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

  /* ---------------- textures ---------------- */
  function canvas(w, h, draw, rep) { var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; if (rep !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  function grime(g, w, h, R, n, a) { for (var i = 0; i < n; i++) { g.fillStyle = "rgba(60,50,40," + (Math.random() * a) + ")"; var x = R() * w; g.fillRect(x, R() * h, 1 + R() * 3, 6 + R() * 40); } }
  function makeTextures() {
    var R = rnd(99);
    // an apartment floor, two window bays (6.4 m x 3.2 m), white plaster (the material's colour paints it)
    tex.flat = canvas(256, 128, function (g, w, h) {
      g.fillStyle = "#f2f0ea"; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 300; i++) { g.fillStyle = "rgba(0,0,0," + (Math.random() * 0.04) + ")"; g.fillRect(R() * w, R() * h, 2 + R() * 6, 2 + R() * 6); }
      g.fillStyle = "rgba(0,0,0,0.10)"; g.fillRect(0, h - 8, w, 8);              // the floor band
      [0, 1].forEach(function (b) {
        var x0 = b * 128 + 30, y0 = 34, ww = 68, hh = 56;
        g.fillStyle = "#3b4a55"; g.fillRect(x0, y0, ww, hh);                     // glass
        g.fillStyle = "rgba(180,210,230,0.35)"; g.fillRect(x0 + 3, y0 + 3, ww / 2 - 4, hh - 6);
        g.fillStyle = "#e9e4d8"; g.fillRect(x0 + ww / 2 - 2, y0, 4, hh);        // frame
        g.strokeStyle = "#555"; g.lineWidth = 2; for (var gx = x0 + 8; gx < x0 + ww; gx += 9) { g.beginPath(); g.moveTo(gx, y0); g.lineTo(gx, y0 + hh); g.stroke(); }   // the grille
        g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(x0 - 8, y0 - 12, ww + 16, 10);  // the sunshade (chajja)
        g.fillStyle = "#d9d4c8"; g.fillRect(x0 - 8, y0 - 14, ww + 16, 5);
        if (b === 1) { g.fillStyle = "#e8e8e8"; g.fillRect(x0 + ww + 6, y0 + 20, 22, 16); g.fillStyle = "#999"; g.fillRect(x0 + ww + 9, y0 + 23, 16, 10); }   // an AC unit
        if (b === 0) { g.strokeStyle = "#4b4b4b"; g.lineWidth = 3; g.strokeRect(x0 - 10, y0 + hh - 22, ww + 20, 26); for (var rx = x0 - 10; rx < x0 + ww + 10; rx += 6) { g.beginPath(); g.moveTo(rx, y0 + hh - 22); g.lineTo(rx, y0 + hh + 4); g.stroke(); } }   // a balcony rail
      });
      grime(g, w, h, R, 50, 0.12);
    });
    tex.plaster = canvas(128, 128, function (g, w, h) {
      g.fillStyle = "#efece4"; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 400; i++) { g.fillStyle = "rgba(0,0,0," + (Math.random() * 0.05) + ")"; g.fillRect(R() * w, R() * h, 2 + R() * 5, 2 + R() * 5); }
      grime(g, w, h, R, 30, 0.1);
    });
    tex.roof = canvas(128, 128, function (g, w, h) {
      g.fillStyle = "#8d8a84"; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 700; i++) { var v = 100 + R() * 60; g.fillStyle = "rgba(" + v + "," + v + "," + (v - 6) + ",0.5)"; g.fillRect(R() * w, R() * h, 2, 2); }
    });
    tex.tiles = canvas(128, 128, function (g, w, h) {          // Mangalore tiles
      for (var y = 0; y < h; y += 16) for (var x = 0; x < w; x += 16) {
        var v = 0.85 + R() * 0.3; g.fillStyle = "rgb(" + Math.round(168 * v) + "," + Math.round(74 * v) + "," + Math.round(44 * v) + ")"; g.fillRect(x + ((y / 16) % 2) * 8, y, 16, 16);
        g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(x, y + 13, w, 3); g.fillStyle = "rgba(255,255,255,0.12)"; g.fillRect(x + 3 + ((y / 16) % 2) * 8, y + 2, 4, 10);
      }
    });
    tex.floor = canvas(128, 128, function (g, w, h) {          // shop and house floors: Kota stone tiles
      for (var y = 0; y < h; y += 32) for (var x = 0; x < w; x += 32) { var v = 0.9 + R() * 0.15; g.fillStyle = "rgb(" + Math.round(150 * v) + "," + Math.round(160 * v) + "," + Math.round(150 * v) + ")"; g.fillRect(x, y, 32, 32); g.strokeStyle = "rgba(40,40,40,0.4)"; g.strokeRect(x + 0.5, y + 0.5, 31, 31); }
    });
    tex.shutter = canvas(64, 64, function (g, w, h) { g.fillStyle = "#8c9196"; g.fillRect(0, 0, w, h); for (var y = 0; y < h; y += 4) { g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(0, y, w, 1); } });
    // a curtain wall: one floor (3.6 m) by two panels (6 m), blue-green glass, aluminium mullions, a spandrel band
    tex.curtain = canvas(256, 160, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#7fa7bf"); gr.addColorStop(0.55, "#3f6a86"); gr.addColorStop(1, "#2a4a60"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 6; i++) { g.fillStyle = "rgba(255,255,255," + (0.04 + Math.random() * 0.08) + ")"; g.beginPath(); var x = Math.random() * w; g.moveTo(x, 0); g.lineTo(x + 40, 0); g.lineTo(x - 30, h); g.lineTo(x - 70, h); g.fill(); }
      for (var j = 0; j < 4; j++) { g.fillStyle = "rgba(255,240,200," + (Math.random() < 0.5 ? 0.25 : 0) + ")"; g.fillRect(j * 64 + 6, 30, 52, 90); }   // lit offices inside
      g.fillStyle = "#26333d"; g.fillRect(0, h - 26, w, 26);              // the spandrel
      g.fillStyle = "#c9d0d4"; for (var x2 = 0; x2 < w; x2 += 64) g.fillRect(x2, 0, 4, h); g.fillRect(0, h - 28, w, 3); g.fillRect(0, 0, w, 3);
    });
    tex.glass = canvas(64, 64, function (g, w, h) { var gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#6f8fa6"); gr.addColorStop(1, "#2e4456"); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = "#c9d2d8"; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); });
  }
  function sign(text, bg, fg) {
    var t = canvas(512, 96, function (g, w, h) {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,0.15)"; g.fillRect(0, 0, w, 10);
      g.fillStyle = fg; g.font = "bold 46px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h / 2 + 3, w - 30);
    }, false);
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0x222222, emissiveMap: t });
  }
  var matCache = {};
  function mat(kind, color) {
    var key = kind + ":" + (color === undefined ? "" : color);
    if (matCache[key]) return matCache[key];
    var m;
    if (kind === "flat") m = new THREE.MeshStandardMaterial({ map: tex.flat, color: color, roughness: 0.9 });
    else if (kind === "plaster") m = new THREE.MeshStandardMaterial({ map: tex.plaster, color: color, roughness: 0.92 });
    else if (kind === "roof") m = new THREE.MeshStandardMaterial({ map: tex.roof, roughness: 0.95 });
    else if (kind === "tiles") m = new THREE.MeshStandardMaterial({ map: tex.tiles, roughness: 0.8 });
    else if (kind === "floor") m = new THREE.MeshStandardMaterial({ map: tex.floor, roughness: 0.6 });
    else if (kind === "shutter") m = new THREE.MeshStandardMaterial({ map: tex.shutter, roughness: 0.5, metalness: 0.4 });
    else if (kind === "glass") { m = new THREE.MeshStandardMaterial({ map: tex.glass, roughness: 0.15, metalness: 0.3 }); m.name = "tower-glass"; }
    else if (kind === "paving") { var pt = new THREE.TextureLoader().load((LVS.assetBase ? LVS.assetBase() : "") + "assets/world/pavers_diff.jpg"); pt.wrapS = pt.wrapT = THREE.RepeatWrapping; pt.colorSpace = THREE.SRGBColorSpace; m = new THREE.MeshStandardMaterial({ map: pt, roughness: 0.85 }); }
    else if (kind === "curtain") m = new THREE.MeshStandardMaterial({ map: tex.curtain, roughness: 0.12, metalness: 0.45, envMapIntensity: 1.2 });
    else m = new THREE.MeshStandardMaterial({ color: color, roughness: 0.75 });
    m.side = kind === "tiles" ? THREE.DoubleSide : THREE.FrontSide;
    return (matCache[key] = m);
  }

  /* ---------------- a batch of boxes, one mesh per material ---------------- */
  function Batch() { this.parts = new Map(); }
  Batch.prototype.arr = function (m) { var a = this.parts.get(m); if (!a) { a = { p: [], n: [], u: [] }; this.parts.set(m, a); } return a; };
  // an axis-aligned box in world space; uv in metres / (tu, tv); faces: which to draw ("+x -x +y -y +z -z"); v0: where the texture's rows start (y)
  Batch.prototype.box = function (m, x0, x1, y0, y1, z0, z1, o) {
    o = o || {};
    var A = this.arr(m), tu = o.tu || 1, tv = o.tv || 1, v0 = o.v0 === undefined ? y0 : o.v0, faces = o.faces || "+x-x+y-y+z-z", top = o.top;
    var F = [
      ["+x", [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], z1 - z0, true],
      ["-x", [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], z1 - z0, true],
      ["+z", [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], x1 - x0, true],
      ["-z", [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], x1 - x0, true],
      ["+y", [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], x1 - x0, false],
      ["-y", [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], x1 - x0, false]
    ];
    var self = this;
    F.forEach(function (f) {
      if (faces.indexOf(f[0]) < 0) return;
      var B = (f[0] === "+y" && top) ? self.arr(top) : A, side = f[7];
      var u0 = 0, u1 = f[6] / tu, va, vb;
      if (side) { va = (y0 - v0) / tv; vb = (y1 - v0) / tv; } else { va = 0; vb = (z1 - z0) / tu; u1 = (x1 - x0) / tu; }
      var uvs = side ? [[u0, va], [u1, va], [u1, vb], [u0, vb]] : [[0, 0], [u1, 0], [u1, vb], [0, vb]];
      var nn = f[5];
      [0, 1, 2, 0, 2, 3].forEach(function (k) { var v = f[1 + k]; B.p.push(v[0], v[1], v[2]); B.n.push(nn[0], nn[1], nn[2]); B.u.push(uvs[k][0], uvs[k][1]); });
    });
  };
  // a box turned by yaw about (cx, cz): local box (lx0..lx1, lz0..lz1) — for the GLB lobbies and the fuel station
  Batch.prototype.add = function (m, geo) {           // any geometry already in world space
    var A = this.arr(m), g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv ? g.attributes.uv.array : null;
    for (var i = 0; i < P.length / 3; i++) { A.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); A.n.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); A.u.push(U ? U[i * 2] : 0, U ? U[i * 2 + 1] : 0); }
  };
  Batch.prototype.meshes = function () {
    var out = [];
    this.parts.forEach(function (a, m) {
      if (!a.p.length) return;
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(a.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(a.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(a.u, 2));
      g.computeBoundingSphere();
      var me = new THREE.Mesh(g, m); me.castShadow = true; me.receiveShadow = true; me.userData.noEdit = true; me.matrixAutoUpdate = false;
      out.push(me);
    });
    return out;
  };

  /* ---------------- what goes where ---------------- */
  var SHOPS = [
    ["Sharma Kirana Store", "grocery", "#c0392b"], ["Lakshmi Tailors", "tailor", "#8e44ad"], ["Ganesh Chai & Snacks", "chai", "#d35400"],
    ["Gupta Medical", "pharmacy", "#16a085"], ["Navapur Cyber Cafe", "office", "#2c3e50"], ["Patel Hardware", "hardware", "#7f8c8d"],
    ["Royal Hair Salon", "salon", "#2980b9"], ["Annapurna Sweets", "sweets", "#e67e22"], ["Sai Mobile Repair", "office", "#27ae60"],
    ["Coastal Fish Mart", "grocery", "#1abc9c"], ["Shree Bank of Navadweep", "bank", "#34495e"], ["Joshi Travels", "office", "#c0392b"],
    ["Kamat Udupi Hotel", "chai", "#b9770e"], ["Desai Clinic", "pharmacy", "#2e86c1"], ["Saraswati Book Depot", "books", "#6c3483"],
    ["Fresh Fruits & Veg", "grocery", "#229954"], ["Harbour Post Office", "post", "#cb4335"], ["Bombay Electricals", "hardware", "#2471a3"]
  ];
  var TOWER_NAMES = ["Navadweep Trade Centre", "LIC Divisional Office", "Sagar Tech Park", "Infinity IT Towers", "Coral Bay Business Park", "Navapur Cyber City", "Bayview Corporate Tower",
    "Konkan Software Park", "Horizon Infotech Campus", "Seabreeze Towers", "Tarang Tech Hub", "Nakshatra Corporate Park", "Indigo Data Centre", "Arabian Sea IT Park", "Monsoon Labs", "Lotus Fintech Tower"];
  var PAINT = [0xf0c987, 0xe8a07a, 0xa9cf9a, 0x93bfe0, 0xf3efe6, 0xf2c14e, 0xe39a9a, 0xb7a6dc, 0x8fd0c8, 0xe6b98a, 0xd98c5f, 0xc7d96f];
  var HOUSE_PAINT = [0xf6f3ea, 0xf0b8b0, 0xf2d27a, 0x9fd0e6, 0xb9e0a8, 0xe8a87c, 0xf5f2ea, 0xc6b3e0];
  var VILLAGES = [
    { key: "forest", name: "Jambul Gaon", desc: "a forest village of tiled houses by Jambul Forest" },
    { key: "lake", name: "Talav Wadi", desc: "a farming hamlet on the green lake island near Talav Lake" },
    { key: "jetty", name: "Dakshin Koliwada", desc: "a fishing village of the Koli people at Dakshin Jetty" },
    { key: "desert", name: "Sona Ret Dhani", desc: "a little desert hamlet of flat-roofed houses beside the Sona Ret oasis" },
    { key: "peaks", name: "Himgiri Basti", desc: "a mountain hamlet at the foot of the snow peaks" }
  ];

  function reserve(api) {
    L = api; I = LVS.Islands;
    var C = L.cells(), N = C.G.N, R = rnd(31), RES = new Uint8Array(N * N);
    plan = { blocks: [], towers: [], houses: [], villages: [], fuel: null, plots: [] };
    function mark(x0, x1, z0, z1, m) { for (var x = x0 - m; x <= x1 + m; x += 2) for (var z = z0 - m; z <= z1 + m; z += 2) { var k = L.cellOf(x, z); if (k >= 0) RES[k] = 1; } }
    function free(x0, x1, z0, z1) {
      for (var x = x0; x <= x1; x += 2) for (var z = z0; z <= z1; z += 2) { var k = L.cellOf(x, z); if (k < 0 || C.ROAD[k] || RES[k] || C.CELL[k] === 5 || !C.CELL[k]) return false; }
      return true;
    }
    function levels(x0, x1, z0, z1) {
      var lo = 1e9, hi = -1e9;
      for (var x = x0; x <= x1 + 0.01; x += (x1 - x0) / 3) for (var z = z0; z <= z1 + 0.01; z += (z1 - z0) / 3) { var y = I.islandY(x, z); if (y === null) return null; lo = Math.min(lo, y); hi = Math.max(hi, y); }
      return { lo: lo, hi: hi };
    }
    // the towers first, where the model had its spires
    var sp = L.spires().slice(0, 24), made = 0;
    sp.forEach(function (s) {
      var i = made, kind = i === 0 ? "business" : i === 1 ? "lic" : (i % 3 === 2 ? "park" : "glass"), half = 0, lv = null;
      [kind === "park" ? 14 : 12, 10, 8, 6.5].some(function (hs) {
        var l2 = levels(s.x - hs, s.x + hs, s.z - hs, s.z + hs);
        if (l2 && l2.hi - l2.lo <= 4 && free(s.x - hs, s.x + hs, s.z - hs, s.z + hs)) { half = hs; lv = l2; return true; }
        return false;
      });
      if (!lv) { if (window.console) console.log("LOG tower skipped at " + Math.round(s.x) + "," + Math.round(s.z)); return; }
      if (half < 9 && (kind === "business" || kind === "lic" || kind === "park")) kind = "glass";
      var tn = s.town || "park";
      plan.towers.push({ kind: kind, x: s.x, z: s.z, half: half, y: lv.hi, floors: kind === "park" ? 4 + Math.floor(R() * 3) : Math.max(8, Math.min(22, Math.round(s.h / 3.6))), town: tn, name: TOWER_NAMES[i % TOWER_NAMES.length] });
      made++;
      mark(s.x - half, s.x + half, s.z - half, s.z + half, 3);
    });
    // apartment blocks on the old building plots
    var seen = new Uint8Array(N * N), shopN = 0;
    for (var k0 = 0; k0 < N * N; k0++) {
      if (seen[k0] || !(C.LUMP[k0] > 1.2)) continue;
      var w0 = L.cellW(k0); if (!L.inTown(w0.x, w0.z)) continue;
      var stack = [k0], cells = []; seen[k0] = 1;
      while (stack.length) {
        var k = stack.pop(); cells.push(k);
        [k - 1, k + 1, k - N, k + N].forEach(function (q) { if (q >= 0 && q < N * N && !seen[q] && C.LUMP[q] > 1.2) { var wq = L.cellW(q); if (L.inTown(wq.x, wq.z)) { seen[q] = 1; stack.push(q); } } });
      }
      if (cells.length < 6) continue;
      var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, top = 0;
      cells.forEach(function (c) { var w = L.cellW(c); x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x); z0 = Math.min(z0, w.z); z1 = Math.max(z1, w.z); top = Math.max(top, C.LUMP[c]); });
      x0 -= 0.5; x1 += 0.5; z0 -= 0.5; z1 += 0.5;
      var town = L.inTown((x0 + x1) / 2, (z0 + z1) / 2);
      // big plots: two to four buildings with a lane between
      var nx = Math.max(1, Math.round((x1 - x0) / 22)), nz = Math.max(1, Math.round((z1 - z0) / 22));
      for (var a = 0; a < nx; a++) for (var b = 0; b < nz; b++) {
        var bx0 = x0 + (x1 - x0) * a / nx + (a ? 1.5 : 0), bx1 = x0 + (x1 - x0) * (a + 1) / nx - (a < nx - 1 ? 1.5 : 0);
        var bz0 = z0 + (z1 - z0) * b / nz + (b ? 1.5 : 0), bz1 = z0 + (z1 - z0) * (b + 1) / nz - (b < nz - 1 ? 1.5 : 0);
        if (bx1 - bx0 < 8 || bz1 - bz0 < 8) continue;
        if (!free(bx0, bx1, bz0, bz1)) continue;
        var lv2 = levels(bx0, bx1, bz0, bz1); if (!lv2 || lv2.hi - lv2.lo > 2.5) continue;
        if (R() < 0.2) {             // an empty plot: fenced, for sale (the World Studio can build on it)
          plan.plots.push({ x0: bx0, x1: bx1, z0: bz0, z1: bz1, y: lv2.lo, town: town.key });
          mark(bx0, bx1, bz0, bz1, 1);
          continue;
        }
        var fl = Math.max(2, Math.min(8, Math.round(top / 3.4) + (R() < 0.3 ? 1 : 0)));
        // the shop front faces the nearest track
        var face = frontTo((bx0 + bx1) / 2, (bz0 + bz1) / 2, town);
        plan.blocks.push({ x0: bx0, x1: bx1, z0: bz0, z1: bz1, y: lv2.hi, floors: fl, paint: PAINT[Math.floor(R() * PAINT.length)], shop: SHOPS[shopN++ % SHOPS.length], face: face, town: town.key });
        mark(bx0, bx1, bz0, bz1, 2);
      }
    }
    // the fuel station on the harbour road
    var hb = I.place("harbour"), why = plan.fuelWhy = { free: 0, flat: 0, far: 0 };
    ["town", "desert", "forest"].forEach(function (tk) {
      var tr0 = I.tracks()[tk]; if (!tr0 || plan.fuel) return;
      var tr = [];          // every 8 m along it
      for (var t0 = 1; t0 < tr0.length; t0++) { var A0 = tr0[t0 - 1], B0 = tr0[t0], n0 = Math.max(1, Math.ceil(Math.hypot(B0.x - A0.x, B0.z - A0.z) / 8)); for (var u0 = 0; u0 < n0; u0++) tr.push({ x: A0.x + (B0.x - A0.x) * u0 / n0, z: A0.z + (B0.z - A0.z) * u0 / n0 }); }
      for (var i = 2; i < tr.length - 1 && !plan.fuel; i++) {
        var p = tr[i], d = Math.hypot(p.x - hb.x, p.z - hb.z); if (d < 50 || d > 420) { why.far++; continue; }
        var q2 = tr[i + 1], dx = q2.x - p.x, dz = q2.z - p.z, l = Math.hypot(dx, dz) || 1;
        [1, -1].forEach(function (sd) {
          if (plan.fuel) return;
          var cx = p.x - dz / l * 19 * sd, cz = p.z + dx / l * 19 * sd;
          if (!free(cx - 9, cx + 9, cz - 9, cz + 9)) { why.free++; return; }
          var lv3 = levels(cx - 9, cx + 9, cz - 9, cz + 9); if (!lv3 || lv3.hi - lv3.lo > 2.5) { why.flat++; return; }
          plan.fuel = { x: cx, z: cz, y: lv3.hi, yaw: Math.atan2(-dz / l * sd, dx / l * sd) + Math.PI / 2 };
          mark(cx - 11, cx + 11, cz - 9, cz + 9, 1);
        });
      }
    });
    // the villages
    VILLAGES.forEach(function (V, vi) {
      var pl = I.place(V.key); if (!pl) return;
      var vil = { name: V.name, desc: V.desc, key: V.key, x: pl.x, z: pl.z, houses: [], well: null };
      var tries = 0, Rv = rnd(500 + vi * 17);
      while (vil.houses.length < 9 && tries++ < 400) {
        var a2 = Rv() * Math.PI * 2, rr = 22 + Rv() * 55, hx = pl.x + Math.cos(a2) * rr, hz = pl.z + Math.sin(a2) * rr;
        var w = 5 + Rv() * 1.5, dd = 5.5 + Rv() * 1.5;
        if (vil.houses.some(function (h) { return Math.hypot(h.x - hx, h.z - hz) < 12; })) continue;
        if (!free(hx - w / 2 - 1, hx + w / 2 + 1, hz - dd / 2 - 1, hz + dd / 2 + 1)) continue;
        var lv4 = levels(hx - w / 2, hx + w / 2, hz - dd / 2, hz + dd / 2); if (!lv4 || lv4.hi - lv4.lo > 1.0) continue;
        // the door faces the village's middle, on the nearer axis
        var fx = pl.x - hx, fz = pl.z - hz, face = Math.abs(fx) > Math.abs(fz) ? (fx > 0 ? "+x" : "-x") : (fz > 0 ? "+z" : "-z");
        vil.houses.push({ x: hx, z: hz, w: w, d: dd, y: lv4.hi, face: face, paint: HOUSE_PAINT[Math.floor(Rv() * HOUSE_PAINT.length)], tiled: V.key === "forest" || V.key === "lake" || V.key === "jetty" ? Rv() < 0.75 : Rv() < 0.15 });
        mark(hx - w / 2, hx + w / 2, hz - dd / 2, hz + dd / 2, 2);
      }
      // the well, in the open near the middle
      for (var t2 = 0; t2 < 60 && !vil.well; t2++) {
        var wx = pl.x + (Rv() - 0.5) * 40, wz = pl.z + (Rv() - 0.5) * 40;
        if (free(wx - 2, wx + 2, wz - 2, wz + 2)) { var wy = I.islandY(wx, wz); if (wy !== null) { vil.well = { x: wx, z: wz, y: wy }; mark(wx - 2, wx + 2, wz - 2, wz + 2, 1); } }
      }
      if (vil.houses.length) plan.villages.push(vil);
    });
    return RES;
  }
  // which side of a plot faces the nearest track
  function frontTo(x, z, town) {
    var T = I.tracks(), best = 1e9, bp = null;
    Object.keys(T).forEach(function (k) { T[k].forEach(function (p) { var d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < best) { best = d; bp = p; } }); });
    if (!bp || best > 90 * 90) bp = { x: town.x, z: town.z };
    var dx = bp.x - x, dz = bp.z - z;
    return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? "+x" : "-x") : (dz > 0 ? "+z" : "-z");
  }

  /* ---------------- building ---------------- */
  // walls of a room with a door gap on `face`; returns the door's world point outside
  function room(B, m, x0, x1, y0, y1, z0, z1, face, door, t, o) {
    o = o || {};
    var dw = door.w, dh = door.h, PH = LVS.Physics;
    function wall(ax0, ax1, az0, az1) { B.box(m, ax0, ax1, y0, y1, az0, az1, o); if (!o.noCol) PH.addRect(Math.min(ax0, ax1), Math.max(ax0, ax1), Math.min(az0, az1), Math.max(az0, az1)); }
    function withDoor(along, isX, fixed, inSide) {     // a wall along x (isX) or z, at `fixed`, with a gap in the middle
      var a0 = along[0], a1 = along[1], mid = (a0 + a1) / 2 + (door.off || 0);
      var g0 = mid - dw / 2, g1 = mid + dw / 2;
      if (isX) { wall(a0, g0, fixed - t / 2, fixed + t / 2); wall(g1, a1, fixed - t / 2, fixed + t / 2); B.box(m, g0, g1, y0 + dh, y1, fixed - t / 2, fixed + t / 2, o); }
      else { wall(fixed - t / 2, fixed + t / 2, a0, g0); wall(fixed - t / 2, fixed + t / 2, g1, a1); B.box(m, fixed - t / 2, fixed + t / 2, y0 + dh, y1, g0, g1, o); }
      return isX ? { x: mid, z: fixed } : { x: fixed, z: mid };
    }
    var out = null;
    if (face === "-z") out = withDoor([x0, x1], true, z0); else wall(x0, x1, z0 - t / 2, z0 + t / 2);
    if (face === "+z") out = withDoor([x0, x1], true, z1); else wall(x0, x1, z1 - t / 2, z1 + t / 2);
    if (face === "-x") out = withDoor([z0, z1], false, x0); else wall(x0 - t / 2, x0 + t / 2, z0, z1);
    if (face === "+x") out = withDoor([z0, z1], false, x1); else wall(x1 - t / 2, x1 + t / 2, z0, z1);
    return out;
  }
  function faceVec(face) { return { "+x": [1, 0], "-x": [-1, 0], "+z": [0, 1], "-z": [0, -1] }[face]; }
  // in a room: local (u along the front, w into the room from the front) -> world
  function inRoom(b, u, w) {
    var f = faceVec(b.face), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    var hw = f[0] ? (b.x1 - b.x0) / 2 : (b.z1 - b.z0) / 2;                  // half depth along the face normal
    var fx = cx + f[0] * hw, fz = cz + f[1] * hw;                              // the front wall's middle
    var rx = -f[1], rz = f[0];                                                 // along the front
    return { x: fx + rx * u - f[0] * w, z: fz + rz * u - f[1] * w, yaw: Math.atan2(f[0], f[1]) };
  }
  function addFloor(x0, x1, z0, z1, y, name, kind) {
    floors.push({ x0: x0, x1: x1, z0: z0, z1: z1, y: y });
    if (name) rooms.push({ x0: x0, x1: x1, z0: z0, z1: z1, name: name, kind: kind });
  }

  function furnish(B, b, y, kind, R) {
    var c = function (u, w) { return inRoom(b, u, w); };
    var wid = (b.face === "+x" || b.face === "-x") ? b.z1 - b.z0 : b.x1 - b.x0, dep = (b.face === "+x" || b.face === "-x") ? b.x1 - b.x0 : b.z1 - b.z0;
    function piece(m, u, w, su, sw, h, y0) {      // a box in room coordinates
      var p = c(u, w), f = faceVec(b.face), ax = f[0] ? sw : su, az = f[0] ? su : sw;
      B.box(m, p.x - ax / 2, p.x + ax / 2, y + (y0 || 0), y + (y0 || 0) + h, p.z - az / 2, p.z + az / 2);
      return p;
    }
    var wood = mat("solid", 0x7a5232), steel = mat("solid", 0x9aa3a8), white = mat("solid", 0xeeeeea);
    // the counter, across the room, and the shelves on the back wall
    var cw = Math.min(wid - 3, 3.6), back = dep - 1.0;
    var ctr = piece(kind === "office" || kind === "bank" || kind === "post" ? white : wood, -wid / 2 + 1.2 + cw / 2, back - 2.2, cw, 0.7, 1.0);
    LVS.Physics.addCircle(ctr.x, ctr.z, 0.5);
    var cols = [0xd64541, 0x3a7bd5, 0xf1c40f, 0x27ae60, 0xe67e22, 0x8e44ad, 0xecf0f1];
    for (var s = 0; s < 3; s++) {
      piece(wood, -wid / 2 + 1.0 + s * 1.6, back - 0.25, 1.4, 0.45, 2.1);
      for (var r2 = 0; r2 < 3; r2++) for (var q = 0; q < 4; q++) piece(mat("solid", cols[(s * 7 + r2 * 3 + q) % cols.length]), -wid / 2 + 0.55 + s * 1.6 + q * 0.32, back - 0.32, 0.26, 0.28, 0.32, 0.35 + r2 * 0.62);
    }
    if (kind === "chai" || kind === "sweets") {           // tables and benches
      for (var t = 0; t < 2; t++) { piece(white, wid / 2 - 1.6, 1.6 + t * 1.8, 1.2, 0.8, 0.75); piece(steel, wid / 2 - 1.6, 1.6 + t * 1.8 - 0.75, 1.2, 0.35, 0.45); }
    } else if (kind === "office" || kind === "bank" || kind === "post") {
      for (var dsk = 0; dsk < 2; dsk++) { piece(white, wid / 2 - 1.5, 1.8 + dsk * 1.8, 1.3, 0.7, 0.76); piece(mat("solid", 0x222222), wid / 2 - 1.5, 1.8 + dsk * 1.8 + 0.1, 0.5, 0.06, 0.35, 0.76); }
    } else if (kind === "salon") {
      for (var ch = 0; ch < 2; ch++) { piece(mat("solid", 0xb03030), wid / 2 - 1.0, 1.6 + ch * 1.5, 0.6, 0.6, 0.9); piece(mat("solid", 0xcfe6f0), wid / 2 - 0.2, 1.6 + ch * 1.5, 0.9, 0.05, 1.0, 1.0); }
    }
    // the worker stands behind the counter, facing the door
    return c(-wid / 2 + 1.2 + cw / 2, back - 1.3);
  }

  function apartment(B, b, R) {
    var y = b.y, fl = b.floors, gh = 3.6, t = 0.25, x0 = b.x0, x1 = b.x1, z0 = b.z0, z1 = b.z1;
    var paint = mat("plaster", b.paint), ground = mat("plaster", 0xdcd5c8);
    // a plinth into the ground, the floor, the ground-floor walls with the shop's opening
    B.box(ground, x0 - 0.3, x1 + 0.3, y - 2.5, y + 0.15, z0 - 0.3, z1 + 0.3, { faces: "+x-x+z-z", tu: 3, tv: 3 });
    B.box(mat("floor"), x0, x1, y + 0.1, y + 0.15, z0, z1, { faces: "+y", tu: 2, tv: 2 });
    var dw = Math.min(3.4, ((b.face === "+x" || b.face === "-x") ? z1 - z0 : x1 - x0) - 3);
    var door = room(B, paint, x0, x1, y + 0.15, y + gh, z0, z1, b.face, { w: dw, h: 2.7 }, t, { tu: 3, tv: 3 });
    addFloor(x0, x1, z0, z1, y + 0.15, b.shop[0], b.shop[1]);
    // the rolled-up shutter, the sign board over the opening
    var f = faceVec(b.face), sx = door.x + f[0] * 0.2, sz = door.z + f[1] * 0.2;
    var along = f[0] ? [sx - 0.08, sx + 0.08, sz - dw / 2, sz + dw / 2] : [sx - dw / 2, sx + dw / 2, sz - 0.08, sz + 0.08];
    B.box(mat("shutter"), along[0], along[1], y + 2.7, y + 3.05, along[2], along[3], { tu: 1, tv: 0.4 });
    var sg = f[0] ? [sx + f[0] * 0.05 - 0.05, sx + f[0] * 0.05 + 0.05, sz - dw / 2 - 0.6, sz + dw / 2 + 0.6] : [sx - dw / 2 - 0.6, sx + dw / 2 + 0.6, sz + f[1] * 0.05 - 0.05, sz + f[1] * 0.05 + 0.05];
    var sm = sign(b.shop[0], b.shop[2], "#ffffff");
    var sgG = new THREE.PlaneGeometry(dw + 1.2, 0.55); sgG.rotateY(Math.atan2(f[0], f[1])); sgG.translate(door.x + f[0] * 0.32, y + 3.3, door.z + f[1] * 0.32);
    B.add(sm, sgG);
    // a ceiling, the floors above (painted, windows), the roof, its parapet and water tank
    B.box(mat("solid", 0xf0eee8), x0, x1, y + gh - 0.05, y + gh, z0, z1, { faces: "-y" });
    var top = y + gh + (fl - 1) * FLOOR_H;
    B.box(mat("flat", b.paint), x0 - 0.05, x1 + 0.05, y + gh, top, z0 - 0.05, z1 + 0.05, { tu: 6.4, tv: FLOOR_H, v0: y + gh, faces: "+x-x+z-z+y", top: mat("roof") });
    B.box(paint, x0 - 0.1, x1 + 0.1, y + gh - 0.3, y + gh + 0.1, z0 - 0.1, z1 + 0.1, { faces: "+x-x+z-z-y", tu: 3, tv: 3 });         // the floor band
    [[x0, x1, z0 - 0.05, z0 + 0.15], [x0, x1, z1 - 0.15, z1 + 0.05], [x0 - 0.05, x0 + 0.15, z0, z1], [x1 - 0.15, x1 + 0.05, z0, z1]].forEach(function (p) { B.box(paint, p[0], p[1], top, top + 0.9, p[2], p[3], { tu: 3, tv: 3 }); });
    var tx = x0 + 1.6 + R() * (x1 - x0 - 3.2), tz = z0 + 1.6 + R() * (z1 - z0 - 3.2);
    var tank = new THREE.CylinderGeometry(0.75, 0.75, 1.3, 12); tank.translate(tx, top + 0.65, tz); B.add(mat("solid", 0x1e1e1e), tank);
    var stair = [x0 + 0.4, x0 + 2.4, z0 + 0.4, z0 + 2.6]; B.box(paint, stair[0], stair[1], top, top + 2.4, stair[2], stair[3], { tu: 3, tv: 3 });   // the stair head
    return door;
  }

  /* a modern tower or tech-park block: a glass lobby you walk into (reception, open-plan desks, people at work),
     curtain-wall floors above, a crown on the roof */
  function modern(B, tw, R) {
    var y = tw.y, hf = tw.half, x0 = tw.x - hf, x1 = tw.x + hf, z0 = tw.z - hf, z1 = tw.z + hf, gh = 4.4, park = tw.kind === "park";
    var face = frontTo(tw.x, tw.z, L.towns()[0]), b = { x0: x0, x1: x1, z0: z0, z1: z1, face: face }, f = faceVec(face);
    var stone = mat("solid", 0xcfcac0);
    B.box(stone, x0 - 1.2, x1 + 1.2, y - 2.5, y + 0.15, z0 - 1.2, z1 + 1.2, { faces: "+x-x+z-z+y" });       // the podium and forecourt
    B.box(mat("floor"), x0, x1, y + 0.15, y + 0.2, z0, z1, { faces: "+y", tu: 2, tv: 2 });
    // the ground floor: glass all round (solid to walk against), the entrance on the front
    var door = room(B, mat("glass"), x0, x1, y + 0.2, y + gh, z0, z1, face, { w: 3.4, h: 3.0 }, 0.12, { tu: 3, tv: gh });
    B.box(mat("solid", 0xf4f2ee), x0, x1, y + gh - 0.06, y + gh, z0, z1, { faces: "-y" });
    addFloor(x0, x1, z0, z1, y + 0.2, tw.name, "office");
    var top = y + gh + (tw.floors - 1) * 3.6;
    B.box(mat("curtain"), x0 - 0.1, x1 + 0.1, y + gh, top, z0 - 0.1, z1 + 0.1, { tu: 6, tv: 3.6, v0: y + gh, faces: "+x-x+z-z+y", top: mat("roof") });
    B.box(mat("solid", 0x9aa4aa), x0 - 0.3, x1 + 0.3, y + gh - 0.4, y + gh + 0.2, z0 - 0.3, z1 + 0.3, { faces: "+x-x+z-z-y" });   // the canopy band over the lobby
    if (park) {        // tech-park blocks: bands of white between the glass floors
      for (var fl = 1; fl < tw.floors; fl++) { var yy = y + gh + fl * 3.6; B.box(mat("solid", 0xeeeeea), x0 - 0.2, x1 + 0.2, yy - 0.35, yy, z0 - 0.2, z1 + 0.2, { faces: "+x-x+z-z" }); }
    }
    B.box(mat("solid", 0xd8dde0), x0 + 1.5, x1 - 1.5, top, top + 2.6, z0 + 1.5, z1 - 1.5, { faces: "+x-x+z-z+y" });          // the crown and plant room
    // the name over the door
    var sm = sign(tw.name, "#14324a", "#e8f4ff"), sg = new THREE.PlaneGeometry(Math.min(14, hf * 1.6), 1.1);
    sg.rotateY(Math.atan2(f[0], f[1])); sg.translate(door.x + f[0] * 0.45, y + gh + 0.8, door.z + f[1] * 0.45); B.add(sm, sg);
    // inside: reception, open-plan desks with screens
    var c = function (u, w) { return inRoom(b, u, w); }, white = mat("solid", 0xf2f2ee), dark = mat("solid", 0x202428), wood = mat("solid", 0x8a6440);
    var rc = c(0, 3.2); B.box(wood, rc.x - (f[0] ? 0.4 : 1.6), rc.x + (f[0] ? 0.4 : 1.6), y + 0.2, y + 1.15, rc.z - (f[0] ? 1.6 : 0.4), rc.z + (f[0] ? 1.6 : 0.4)); LVS.Physics.addCircle(rc.x, rc.z, 0.9);
    var posts = [{ p: c(0, 4.3), job: "reception at " + tw.name }];
    var rows = Math.floor((hf * 2 - 8) / 2.6), cols2 = Math.floor((hf * 2 - 4) / 3.2);
    for (var r2 = 0; r2 < rows; r2++) for (var c2 = 0; c2 < cols2; c2++) {
      var d = c(-hf + 2.4 + c2 * 3.2, 7 + r2 * 2.6), ax = f[0] ? 0.4 : 1.2, az = f[0] ? 1.2 : 0.4;
      B.box(white, d.x - ax, d.x + ax, y + 0.92, y + 0.97, d.z - az, d.z + az);
      B.box(dark, d.x - 0.05, d.x + 0.05, y + 0.2, y + 0.92, d.z - 0.05, d.z + 0.05);
      var mo = c(-hf + 2.4 + c2 * 3.2, 7 + r2 * 2.6 + 0.25), mx = f[0] ? 0.03 : 0.3, mz = f[0] ? 0.3 : 0.03;
      B.box(dark, mo.x - mx, mo.x + mx, y + 1.0, y + 1.4, mo.z - mz, mo.z + mz);
      LVS.Physics.addCircle(d.x, d.z, 0.7);
      if ((r2 + c2) % 2 === 0 && posts.length < 4) posts.push({ p: c(-hf + 2.4 + c2 * 3.2, 7 + r2 * 2.6 - 0.75), job: "a desk at " + tw.name });
    }
    return { door: door, posts: posts };
  }

  function house(B, h, R) {
    var y = h.y, x0 = h.x - h.w / 2, x1 = h.x + h.w / 2, z0 = h.z - h.d / 2, z1 = h.z + h.d / 2, H = 2.9;
    var paint = mat("plaster", h.paint), dado = mat("plaster", h.paint === 0xf6f3ea || h.paint === 0xf5f2ea ? 0x6f8fb0 : 0x8a5a3a);
    B.box(mat("solid", 0x9c8a74), x0 - 0.4, x1 + 0.4, y - 1.5, y + 0.3, z0 - 0.4, z1 + 0.4, { faces: "+x-x+z-z+y" });     // the plinth, a step all round
    B.box(mat("floor"), x0, x1, y + 0.3, y + 0.33, z0, z1, { faces: "+y", tu: 2, tv: 2 });
    var door = room(B, paint, x0, x1, y + 0.3, y + 0.3 + H, z0, z1, h.face, { w: 1.1, h: 2.1 }, 0.22, { tu: 3, tv: 3 });
    // the dado band outside (painted lower wall), windows either side of the door
    [[x0 - 0.13, x1 + 0.13, z0 - 0.13, z0 - 0.11], [x0 - 0.13, x1 + 0.13, z1 + 0.11, z1 + 0.13], [x0 - 0.13, x0 - 0.11, z0, z1], [x1 + 0.11, x1 + 0.13, z0, z1]].forEach(function (p) { B.box(dado, p[0], p[1], y + 0.3, y + 1.05, p[2], p[3], { tu: 3, tv: 3 }); });
    var f = faceVec(h.face);
    [-1, 1].forEach(function (sd) {
      var u = sd * (Math.max(h.w, h.d) / 2 - 1.2), cx = h.x + f[0] * ((f[0] ? h.w : h.d) / 2 + 0.13) + (-f[1]) * u, cz = h.z + f[1] * ((f[0] ? h.w : h.d) / 2 + 0.13) + f[0] * u;
      var wx = f[0] ? 0.04 : 0.55, wz = f[0] ? 0.55 : 0.04;
      B.box(mat("solid", 0x2f4f6f), cx - wx, cx + wx, y + 1.3, y + 2.2, cz - wz, cz + wz);
      B.box(mat("solid", 0x5a3a22), cx - wx - (f[0] ? 0 : 0.08), cx + wx + (f[0] ? 0 : 0.08), y + 2.2, y + 2.3, cz - wz - (f[0] ? 0.08 : 0), cz + wz + (f[0] ? 0.08 : 0));
    });
    var top = y + 0.3 + H;
    if (h.tiled) {        // a pitched roof of Mangalore tiles, ridge along the longer side
      var alongX = h.w >= h.d, ov = 0.5, rise = 1.5, g = new THREE.BufferGeometry();
      var a0 = alongX ? x0 - ov : z0 - ov, a1 = alongX ? x1 + ov : z1 + ov, b0 = alongX ? z0 - ov : x0 - ov, b1 = alongX ? z1 + ov : x1 + ov, bm = (b0 + b1) / 2;
      var P = function (a, b, yy) { return alongX ? [a, yy, b] : [b, yy, a]; };
      var pts = [P(a0, b0, top), P(a1, b0, top), P(a1, bm, top + rise), P(a0, b0, top), P(a1, bm, top + rise), P(a0, bm, top + rise),
                 P(a1, b1, top), P(a0, b1, top), P(a0, bm, top + rise), P(a1, b1, top), P(a0, bm, top + rise), P(a1, bm, top + rise)];
      var pos = []; pts.forEach(function (q) { pos.push(q[0], q[1], q[2]); });
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      var sl = Math.hypot(bm - b0, rise), L2 = a1 - a0;
      g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, L2 / 1.6, 0, L2 / 1.6, sl / 1.6, 0, 0, L2 / 1.6, sl / 1.6, 0, sl / 1.6, 0, 0, L2 / 1.6, 0, L2 / 1.6, sl / 1.6, 0, 0, L2 / 1.6, sl / 1.6, 0, sl / 1.6], 2));
      g.computeVertexNormals();
      B.add(mat("tiles"), g);
      // gable walls
      var gb = new THREE.BufferGeometry(), gp = [];
      [a0 + ov, a1 - ov].forEach(function (a) { var q1 = P(a, b0 + ov, top), q2 = P(a, b1 - ov, top), q3 = P(a, bm, top + rise - 0.1); gp.push(q1[0], q1[1], q1[2], q2[0], q2[1], q2[2], q3[0], q3[1], q3[2], q2[0], q2[1], q2[2], q1[0], q1[1], q1[2], q3[0], q3[1], q3[2]); });
      gb.setAttribute("position", new THREE.Float32BufferAttribute(gp, 3)); gb.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(gp.length / 3 * 2).fill(0), 2)); gb.computeVertexNormals();
      B.add(paint, gb);
      B.box(mat("solid", 0x5a3a22), x0, x1, top - 0.08, top, z0, z1, { faces: "-y" });
    } else {              // a flat roof with a parapet, a clay pot on it
      B.box(mat("roof"), x0 - 0.15, x1 + 0.15, top, top + 0.2, z0 - 0.15, z1 + 0.15, { tu: 3, tv: 3 });
      B.box(mat("solid", 0xe9e2d4), x0, x1, top - 0.02, top, z0, z1, { faces: "-y" });
      [[x0 - 0.15, x1 + 0.15, z0 - 0.15, z0 + 0.05], [x0 - 0.15, x1 + 0.15, z1 - 0.05, z1 + 0.15], [x0 - 0.15, x0 + 0.05, z0, z1], [x1 - 0.05, x1 + 0.15, z0, z1]].forEach(function (p) { B.box(paint, p[0], p[1], top + 0.2, top + 0.75, p[2], p[3], { tu: 3, tv: 3 }); });
      var pot = new THREE.SphereGeometry(0.35, 10, 8); pot.translate(h.x + 1, top + 0.55, h.z + 1); B.add(mat("solid", 0x9a4a2a), pot);
    }
    addFloor(x0, x1, z0, z1, y + 0.33, null);
    // inside: a charpai (string cot), a steel trunk, pots on a shelf
    var hb = { x0: x0, x1: x1, z0: z0, z1: z1, face: h.face };
    var c = function (u, w) { return inRoom(hb, u, w); };
    var cot = c(1.2, (f[0] ? h.w : h.d) - 1.6), wood = mat("solid", 0x6b4a2a);
    var cw = f[0] ? [0.9, 1.9] : [1.9, 0.9];
    B.box(wood, cot.x - cw[0] / 2, cot.x + cw[0] / 2, y + 0.33, y + 0.75, cot.z - cw[1] / 2, cot.z + cw[1] / 2);
    B.box(mat("solid", 0xd8c9a0), cot.x - cw[0] / 2 + 0.05, cot.x + cw[0] / 2 - 0.05, y + 0.75, y + 0.8, cot.z - cw[1] / 2 + 0.05, cot.z + cw[1] / 2 - 0.05);
    var tr = c(-1.3, (f[0] ? h.w : h.d) - 0.8); B.box(mat("solid", 0x5b7f9e), tr.x - 0.4, tr.x + 0.4, y + 0.33, y + 0.85, tr.z - 0.4, tr.z + 0.4);
    var pt2 = c(-1.4, 1.2); var pg = new THREE.SphereGeometry(0.28, 10, 8); pg.translate(pt2.x, y + 0.6, pt2.z); B.add(mat("solid", 0x9a4a2a), pg);
    LVS.Physics.addCircle(cot.x, cot.z, 0.55);
    return { door: door, inside: c(0, 1.8) };
  }

  /* ---------------- the user's models ---------------- */
  function loadGLB(url) {
    return LVS.ensureGLTFLoader().then(function () { return new Promise(function (res, rej) { new THREE.GLTFLoader().load(url, res, null, rej); }); });
  }
  // fit a model: its footprint to `size` metres across (largest of x, z), standing on y, centred, turned by yaw
  function placeModel(gl, x, y, z, size, yaw, opts) {
    var o = gl.scene; o.updateMatrixWorld(true);
    var bb = new THREE.Box3().setFromObject(o), sx = bb.max.x - bb.min.x, sz = bb.max.z - bb.min.z, k = size / Math.max(sx, sz);
    var w = new THREE.Group(); o.position.set(-(bb.min.x + bb.max.x) / 2 * k, -bb.min.y * k, -(bb.min.z + bb.max.z) / 2 * k); o.scale.setScalar(k);
    w.add(o); w.position.set(x, y, z); w.rotation.y = yaw || 0;
    o.traverse(function (m) { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (m.material) { m.material.metalness = Math.min(m.material.metalness || 0, 0.4); m.material.side = THREE.FrontSide; } } });
    w.userData.size = [sx * k, (bb.max.y - bb.min.y) * k, sz * k]; w.userData.k = k;
    return w;
  }
  // cut a doorway out of a model: triangles whose middle is inside a box (world space) go
  function cutDoor(w, box) {
    w.updateMatrixWorld(true);
    var v = new THREE.Vector3();
    w.traverse(function (m) {
      if (!m.isMesh) return;
      var g = m.geometry, P = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length / 3 : P.count / 3, keep = [];
      for (var t = 0; t < n; t++) {
        var a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
        v.set((P.getX(a) + P.getX(b) + P.getX(c)) / 3, (P.getY(a) + P.getY(b) + P.getY(c)) / 3, (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3).applyMatrix4(m.matrixWorld);
        if (box.containsPoint(v)) continue;
        keep.push(a, b, c);
      }
      if (keep.length / 3 < n) { g = g.clone(); g.setIndex(keep); m.geometry = g; }
    });
  }
  // a lobby inside a tower: floor, walls round it with the door on the front (+z local turned by yaw → world faces)
  function lobby(B, cx, cz, y, hw, hd, face, name, kind) {
    var b = { x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd, face: face };
    B.box(mat("floor"), b.x0, b.x1, y + 0.05, y + 0.1, b.z0, b.z1, { faces: "+y", tu: 2, tv: 2 });
    room(B, mat("plaster", 0xe8e4dc), b.x0, b.x1, y + 0.1, y + 3.6, b.z0, b.z1, face, { w: 3.2, h: 3.0 }, 0.2, { tu: 3, tv: 3 });
    B.box(mat("solid", 0xf4f2ee), b.x0, b.x1, y + 3.55, y + 3.6, b.z0, b.z1, { faces: "-y" });
    addFloor(b.x0, b.x1, b.z0, b.z1, y + 0.1, name, kind);
    return b;
  }

  /* ---------------- build everything ---------------- */
  function build(api) {
    if (!plan) return;
    makeTextures();
    root = new THREE.Group(); root.name = "settlements"; root.userData.noEdit = true;
    st.scene.add(root);
    var R = rnd(77);
    // towns: one batch per town
    var byTown = {};
    plan.blocks.forEach(function (b) {
      var T = byTown[b.town] || (byTown[b.town] = { B: new Batch(), posts: [], name: b.town });
      var door = apartment(T.B, b, R);
      var spot = furnish(T.B, b, b.y + 0.15, b.shop[1], R);
      T.posts.push({ x: spot.x, z: spot.z, y: b.y + 0.15, yaw: spot.yaw + Math.PI, job: b.shop[0], door: door, kind: b.shop[1] });
    });
    plan.plots.forEach(function (pl, pi) {
      if (LVS.Civic && LVS.Civic.claims(pi)) return;      // the town's big buildings stand here (js/03p-civic.js)
      var T = byTown[pl.town] || (byTown[pl.town] = { B: new Batch(), posts: [], name: pl.town });
      var B = T.B, y = pl.y, post = mat("solid", 0x6b4a2a), wire = mat("solid", 0x8c8c8c);
      B.box(mat("solid", 0x9a7b5a), pl.x0, pl.x1, y - 0.5, y + 0.06, pl.z0, pl.z1, { faces: "+y+x-x+z-z" });      // bare earth
      for (var x = pl.x0; x <= pl.x1 + 0.01; x += (pl.x1 - pl.x0) / Math.ceil((pl.x1 - pl.x0) / 3)) [pl.z0, pl.z1].forEach(function (z) { B.box(post, x - 0.06, x + 0.06, y, y + 1.2, z - 0.06, z + 0.06); });
      for (var z = pl.z0; z <= pl.z1 + 0.01; z += (pl.z1 - pl.z0) / Math.ceil((pl.z1 - pl.z0) / 3)) [pl.x0, pl.x1].forEach(function (x) { B.box(post, x - 0.06, x + 0.06, y, y + 1.2, z - 0.06, z + 0.06); });
      [0.5, 1.0].forEach(function (h) { B.box(wire, pl.x0, pl.x1, y + h - 0.01, y + h + 0.01, pl.z0 - 0.01, pl.z0 + 0.01); B.box(wire, pl.x0, pl.x1, y + h - 0.01, y + h + 0.01, pl.z1 - 0.01, pl.z1 + 0.01); B.box(wire, pl.x0 - 0.01, pl.x0 + 0.01, y + h - 0.01, y + h + 0.01, pl.z0, pl.z1); B.box(wire, pl.x1 - 0.01, pl.x1 + 0.01, y + h - 0.01, y + h + 0.01, pl.z0, pl.z1); });
      var sg = new THREE.PlaneGeometry(3, 1.1); sg.translate((pl.x0 + pl.x1) / 2, y + 1.9, pl.z1 + 0.05); B.add(sign("PLOT FOR SALE", "#f1c40f", "#222"), sg);
      var sgb = new THREE.PlaneGeometry(3, 1.1); sgb.rotateY(Math.PI); sgb.translate((pl.x0 + pl.x1) / 2, y + 1.9, pl.z1 + 0.04); B.add(mat("solid", 0x444444), sgb);
      B.box(post, (pl.x0 + pl.x1) / 2 - 0.05, (pl.x0 + pl.x1) / 2 + 0.05, y, y + 1.4, pl.z1 + 0.0, pl.z1 + 0.1);
    });
    Object.keys(byTown).forEach(function (k) {
      var T = byTown[k], t = L.towns().filter(function (q) { return q.key === k; })[0];
      var g = { name: k === "town" ? "Navapur Bazaar" : k === "harbour" ? "Navadweep Harbour" : "the north quarter", x: t.x, z: t.z, r: t.r + 60, meshes: T.B.meshes(), posts: T.posts, walk: [], people: [] };
      g.meshes.forEach(function (m) { root.add(m); });
      groups.push(g);
    });
    // villages
    plan.villages.forEach(function (V) {
      var B = new Batch(), posts = [], walk = [];
      V.houses.forEach(function (h) { var o = house(B, h, R); posts.push({ x: o.inside.x, z: o.inside.z, y: h.y + 0.33, yaw: o.inside.yaw + Math.PI, job: "at home", kind: "home" }); walk.push({ x: o.door.x + faceVec(h.face)[0] * 1.5, z: o.door.z + faceVec(h.face)[1] * 1.5 }); });
      if (V.well) {
        var w = V.well, ring = new THREE.CylinderGeometry(1.0, 1.05, 0.9, 16, 1, true); ring.translate(w.x, w.y + 0.45, w.z); B.add(mat("solid", 0x8f8a80), ring);
        var inner = new THREE.CylinderGeometry(0.95, 0.95, 0.9, 16, 1, true); inner.scale(-1, 1, 1); inner.translate(w.x, w.y + 0.45, w.z); B.add(mat("solid", 0x5d5850), inner);
        var water = new THREE.CircleGeometry(0.95, 16); water.rotateX(-Math.PI / 2); water.translate(w.x, w.y + 0.2, w.z); B.add(mat("solid", 0x1d3b44), water);
        [-1, 1].forEach(function (s) { B.box(mat("solid", 0x5a3a22), w.x + s * 1.0 - 0.06, w.x + s * 1.0 + 0.06, w.y, w.y + 2.1, w.z - 0.06, w.z + 0.06); });
        B.box(mat("solid", 0x5a3a22), w.x - 1.05, w.x + 1.05, w.y + 2.05, w.y + 2.15, w.z - 0.06, w.z + 0.06);
        LVS.Physics.addCircle(w.x, w.z, 1.1);
        walk.push({ x: w.x + 1.8, z: w.z });
      }
      var g = { name: V.name, x: V.x, z: V.z, r: 140, meshes: B.meshes(), posts: posts, walk: walk, people: [] };
      g.meshes.forEach(function (m) { root.add(m); });
      groups.push(g);
    });
    // the towers: the user's models where they fit, else a high-rise of our own
    plan.towers.forEach(function (tw, i) {
      var TN = { town: "Navapur Bazaar", harbour: "Navadweep Harbour", north: "the north quarter" }[tw.town];
      var T = TN ? groups.filter(function (g) { return g.name === TN; })[0] : null;
      if (!T) { T = { name: tw.name, x: tw.x, z: tw.z, r: 80, meshes: [], posts: [], walk: [], people: [] }; groups.push(T); }
      if (tw.kind === "glass" || tw.kind === "park") {
        var B = new Batch(), o = modern(B, tw, R);
        B.meshes().forEach(function (m) { root.add(m); T.meshes.push(m); });
        o.posts.forEach(function (q) { T.posts.unshift({ x: q.p.x, z: q.p.z, y: tw.y + 0.2, yaw: q.p.yaw + Math.PI, job: q.job, kind: "office" }); });
        T.walk.push({ x: o.door.x + faceVec(frontTo(tw.x, tw.z, L.towns()[0]))[0] * 3, z: o.door.z + faceVec(frontTo(tw.x, tw.z, L.towns()[0]))[1] * 3 });
        return;
      }
      var url = tw.kind === "lic" ? "assets/world/lic.glb" : "assets/world/business.glb";
      var face = frontTo(tw.x, tw.z, L.towns()[0]), f = faceVec(face), yaw = Math.atan2(f[0], f[1]);
      // LIC's front is +z in the file; the business tower's too (turned so it faces the road)
      var sz = tw.half * 2;
      var B2 = new Batch(), lb = lobby(B2, tw.x + f[0] * (sz / 2 - 4.5), tw.z + f[1] * (sz / 2 - 4.5), tw.y, f[0] ? 4 : 5, f[0] ? 5 : 4, face, tw.name, "office");
      B2.meshes().forEach(function (m) { root.add(m); if (T) T.meshes.push(m); });
      var spot2 = inRoom(lb, 0, 3.2);
      if (T) T.posts.push({ x: spot2.x, z: spot2.z, y: tw.y + 0.1, yaw: spot2.yaw + Math.PI, job: tw.kind === "lic" ? "the LIC enquiry counter" : "reception at " + tw.name, kind: "office" });
      var desk = inRoom(lb, 0, 2.4); B2 = new Batch(); B2.box(mat("solid", 0x3b2a20), desk.x - (f[0] ? 0.35 : 1.4), desk.x + (f[0] ? 0.35 : 1.4), tw.y + 0.1, tw.y + 1.1, desk.z - (f[0] ? 1.4 : 0.35), desk.z + (f[0] ? 1.4 : 0.35));
      B2.meshes().forEach(function (m) { root.add(m); if (T) T.meshes.push(m); });
      loadGLB(url).then(function (gl) {
        var w = placeModel(gl, tw.x, tw.y, tw.z, sz, yaw);
        root.add(w); if (T) T.meshes.push(w);
        // the doorway through its front at street level
        var dc = { x: tw.x + f[0] * (sz / 2), z: tw.z + f[1] * (sz / 2) };
        var bx = new THREE.Box3(new THREE.Vector3(dc.x - (f[0] ? 8 : 1.6), tw.y - 1, dc.z - (f[0] ? 1.6 : 8)), new THREE.Vector3(dc.x + (f[0] ? 8 : 1.6), tw.y + 3.1, dc.z + (f[0] ? 1.6 : 8)));
        cutDoor(w, bx);
        // walls: the footprint, less the lobby's own
        var PH = LVS.Physics, h2 = tw.half - 0.6;
        [[tw.x - h2, tw.x + h2, tw.z - h2, tw.z - h2 + 0.4], [tw.x - h2, tw.x + h2, tw.z + h2 - 0.4, tw.z + h2], [tw.x - h2, tw.x - h2 + 0.4, tw.z - h2, tw.z + h2], [tw.x + h2 - 0.4, tw.x + h2, tw.z - h2, tw.z + h2]].forEach(function (r4, s4) {
          var faceS = ["-z", "+z", "-x", "+x"][s4]; if (faceS === face) return;       // the front: the lobby's walls do it
          PH.addRect(r4[0], r4[1], r4[2], r4[3]);
        });
      }).catch(function (e) { if (window.console) console.warn("Settlements:", url, e && e.message); });
    });
    // the fuel station
    if (plan.fuel) {
      var F = plan.fuel, T2 = { name: "Navadweep Fuels", x: F.x, z: F.z, r: 60, meshes: [], posts: [], walk: [], people: [] };
      groups.push(T2);
      var BP = new Batch(); BP.box(mat("plaster", 0x8a8780), F.x - 11, F.x + 11, F.y - 2.5, F.y + 0.05, F.z - 11, F.z + 11, { faces: "+x-x+z-z+y" });     // the forecourt
      BP.meshes().forEach(function (m) { root.add(m); if (T2) T2.meshes.push(m); });
      addFloor(F.x - 11, F.x + 11, F.z - 11, F.z + 11, F.y + 0.05, "Navadweep Fuels", "fuel");
      loadGLB("assets/world/fuel.glb").then(function (gl) {
        var w = placeModel(gl, F.x, F.y + 0.05, F.z, 20, F.yaw);
        root.add(w); if (T2) T2.meshes.push(w);
        // pumps and the shop: solid; under the canopy: open
        var s = w.userData.size, c = Math.cos(F.yaw), sn = Math.sin(F.yaw);
        var shop = { x: F.x - sn * (-s[2] * 0.3) , z: F.z - c * (-s[2] * 0.3) };
        LVS.Physics.addCircle(F.x + c * 3, F.z - sn * 3, 0.8); LVS.Physics.addCircle(F.x - c * 3, F.z + sn * 3, 0.8);
      }).catch(function () {});
      if (T2) T2.posts.push({ x: F.x + Math.cos(F.yaw) * 1.6, z: F.z - Math.sin(F.yaw) * 1.6, y: F.y, yaw: F.yaw, job: "the pumps at Navadweep Fuels", kind: "fuel" });
      plan.fuelName = "Navadweep Fuels (petrol pump)";
    }
    floors.sort(function (a, b) { return a.x0 - b.x0; });
    if (window.console) console.log("LOG Settlements: " + plan.blocks.length + " blocks, " + plan.towers.length + " towers, " + plan.villages.map(function (v) { return v.name + " " + v.houses.length; }).join(", ") + (plan.fuel ? ", fuel station" : ""));
  }

  /* ---------------- the people ---------------- */
  var spawning = false;
  function people(g) {
    if (g.peopled || spawning) return;
    g.peopled = true;
    var list = g.posts.slice(0, 14), n = 0;
    list.forEach(function (p, i) {
      var female = (i + g.name.length) % 2 === 0;
      LVS.Pedestrians.clonePerson(i * 3 + g.name.length, female).then(function (h) {
        if (!h) return;
        h.root.position.set(p.x, p.y, p.z); h.root.rotation.y = p.yaw;
        if (h.actions.idle) { h.actions.idle.play(); h.actions.idle.time = Math.random() * 3; }
        if (LVS.Pedestrians.groundFeet) LVS.Pedestrians.groundFeet(h);
        root.add(h.root);
        g.people.push({ h: h, x: p.x, z: p.z, y: p.y, post: p, walking: false, name: null });
      });
      n++;
    });
    // a few out walking between the doors and the well (the villages) or the shops (the towns)
    var stops = g.walk.length ? g.walk : g.posts.map(function (p) { return p.door ? { x: p.door.x, z: p.door.z } : null; }).filter(Boolean);
    for (var k = 0; k < Math.min(4, stops.length); k++) (function (k) {
      LVS.Pedestrians.clonePerson(k * 5 + 1 + g.name.length, k % 2 === 0).then(function (h) {
        if (!h) return;
        var s = stops[k % stops.length], y = I.islandY(s.x, s.z) || 0;
        h.root.position.set(s.x, y, s.z);
        if (h.actions.walk) h.actions.walk.play();
        if (LVS.Pedestrians.groundFeet) LVS.Pedestrians.groundFeet(h);
        root.add(h.root);
        g.people.push({ h: h, x: s.x, z: s.z, y: y, walking: true, stops: stops, at: k, wait: 0 });
      });
    })(k);
  }
  var acc = 0;
  function update(dt) {
    if (!root) return;
    var cam = st.camera; if (!cam) return;
    var p = cam.position;
    acc += dt;
    var check = acc > 0.5; if (check) acc = 0;
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i], d = Math.hypot(g.x - p.x, g.z - p.z);
      if (check) {
        var vis = d < g.r + 900;
        g.meshes.forEach(function (m) { m.visible = vis; });
        if (d < g.r + 120 && LVS.Pedestrians && LVS.Pedestrians.clonePerson) people(g);
      }
      if (d > g.r + 200) { g.people.forEach(function (q) { q.h.root.visible = false; }); continue; }
      for (var j = 0; j < g.people.length; j++) {
        var q = g.people[j], qd = Math.hypot(q.x - p.x, q.z - p.z);
        q.h.root.visible = qd < 160;
        if (!q.h.root.visible) continue;
        if (q.walking) walkOn(q, dt);
        if (qd < 90) q.h.mixer.update(dt);
      }
    }
  }
  function walkOn(q, dt) {
    if (q.wait > 0) { q.wait -= dt; if (q.wait <= 0 && q.h.actions.walk) { q.h.actions.idle && q.h.actions.idle.stop(); q.h.actions.walk.play(); } return; }
    var s = q.stops[q.at], dx = s.x - q.x, dz = s.z - q.z, d = Math.hypot(dx, dz);
    if (d < 0.6) {
      q.at = (q.at + 1 + Math.floor(Math.random() * 2)) % q.stops.length; q.wait = 3 + Math.random() * 8;
      if (q.h.actions.walk) q.h.actions.walk.stop(); if (q.h.actions.idle) q.h.actions.idle.play();
      return;
    }
    var v = 1.05 * dt, nx = q.x + dx / d * v, nz = q.z + dz / d * v;
    var rs = LVS.Physics.resolveCircle(nx, nz, 0.3); nx = rs.x; nz = rs.z;
    if (Math.hypot(nx - q.x, nz - q.z) < v * 0.2) { q.stuck = (q.stuck || 0) + dt; if (q.stuck > 3) { q.at = (q.at + 1) % q.stops.length; q.stuck = 0; } }
    q.x = nx; q.z = nz; q.y = LVS.Physics.groundY(nx, nz);
    q.h.root.position.set(q.x, q.y, q.z); q.h.root.rotation.y = Math.atan2(dx, dz);
  }

  /* ---------------- floors and names ---------------- */
  // raised floors added later (the town's big buildings, js/03p-civic.js): they win over the rest
  var extraG = [];
  function addGround(x0, x1, z0, z1, y) { var f = { x0: x0, x1: x1, z0: z0, z1: z1, y: y }; extraG.push(f); return f; }
  function removeGround(f) { var i = extraG.indexOf(f); if (i >= 0) extraG.splice(i, 1); }
  function ground(x, z) {
    var best = null;
    for (var j = 0; j < extraG.length; j++) { var e = extraG[j]; if (x >= e.x0 && x <= e.x1 && z >= e.z0 && z <= e.z1 && (best === null || e.y > best)) best = e.y; }
    if (best !== null) return best;
    for (var i = 0; i < floors.length; i++) { var f = floors[i]; if (f.x0 > x) break; if (x <= f.x1 && z >= f.z0 && z <= f.z1) return f.y; }
    return null;
  }
  function freePlots() { return plan.plots.filter(function (pl, i) { return !(LVS.Civic && LVS.Civic.claims(i)); }).length; }
  function roomAt(x, z) { for (var i = 0; i < rooms.length; i++) { var r = rooms[i]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r; } return null; }
  function describe() {
    if (!plan) return "";
    var shops = plan.blocks.slice(0, 12).map(function (b) { return b.shop[0]; });
    return " On the islands: Navapur Bazaar is a busy little town of painted apartment blocks with shops on the ground floors (" + shops.join(", ") + "), the LIC Divisional Office and the Navadweep Trade Centre towers" +
      (plan.fuel ? ", and a petrol pump (Navadweep Fuels) on the road to Jambul Forest" : "") + (freePlots() ? "; " + freePlots() + " empty plots in town are fenced off and up for sale" : "") + ". Villages: " + plan.villages.map(function (v) { return v.name + " (" + v.desc + ")"; }).join("; ") + ".";
  }
  /* One building on its own, for the World Studio: built at (x, z) on the ground there, its front to `face`.
     Returns its meshes and what it registered (walls, floors), so it can be moved or taken away. */
  function makeBuilding(kind, o) {
    if (!tex.flat) makeTextures();
    var PH = LVS.Physics, cap = { cols: [], floors: [], rooms: [] }, aR = PH.addRect, aC = PH.addCircle, nF = floors.length, nR = rooms.length;
    PH.addRect = function () { var r = aR.apply(PH, arguments); cap.cols.push(r); return r; };
    PH.addCircle = function () { var r = aC.apply(PH, arguments); cap.cols.push(r); return r; };
    var B = new Batch(), R = rnd(o.seed || 5), y = o.y, hw = (o.w || 12) / 2, hd = (o.d || 12) / 2;
    try {
      if (kind === "apartment") {
        var b = { x0: o.x - hw, x1: o.x + hw, z0: o.z - hd, z1: o.z + hd, y: y, floors: o.floors || 4, paint: o.paint || PAINT[(o.seed || 0) % PAINT.length], shop: [o.name || "Corner Shop", o.shopKind || "grocery", o.signColor || "#2e86c1"], face: o.face || "+z" };
        apartment(B, b, R); cap.post = furnish(B, b, y + 0.15, b.shop[1], R);
      } else if (kind === "house") {
        var h = { x: o.x, z: o.z, w: o.w || 5.5, d: o.d || 6, y: y, face: o.face || "+z", paint: o.paint || HOUSE_PAINT[(o.seed || 0) % HOUSE_PAINT.length], tiled: !!o.tiled };
        var r2 = house(B, h, R); cap.post = r2.inside;
      } else if (kind === "glass" || kind === "park") {
        var tw = { kind: kind, x: o.x, z: o.z, y: y, half: hw, floors: o.floors || (kind === "park" ? 5 : 12), name: o.name || "Office Tower" };
        var saveFront = frontTo; frontTo = function () { return o.face || "+z"; };
        try { var r3 = modern(B, tw, R); cap.post = r3.posts[0] && r3.posts[0].p; } finally { frontTo = saveFront; }
      } else if (kind === "paving") {
        B.box(mat("paving"), o.x - hw, o.x + hw, y - 0.3, y + 0.08, o.z - hd, o.z + hd, { tu: 1.2, tv: 1.2, faces: "+y+x-x+z-z" });
        floors.push({ x0: o.x - hw, x1: o.x + hw, z0: o.z - hd, z1: o.z + hd, y: y + 0.08 });
      }
    } finally { PH.addRect = aR; PH.addCircle = aC; }
    cap.floors = floors.slice(nF); cap.rooms = rooms.slice(nR);
    if (o.name) cap.rooms.forEach(function (r) { r.name = o.name; });
    floors.sort(function (a, b) { return a.x0 - b.x0; });
    cap.meshes = B.meshes();
    return cap;
  }
  function unmake(cap) {
    if (!cap) return;
    cap.cols.forEach(function (c) { LVS.Physics.remove(c); });
    cap.floors.forEach(function (f) { var i = floors.indexOf(f); if (i >= 0) floors.splice(i, 1); });
    cap.rooms.forEach(function (r) { var i = rooms.indexOf(r); if (i >= 0) rooms.splice(i, 1); });
    (cap.meshes || []).forEach(function (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); });
  }
  function init(sc, state) { st = state; }
  return {
    init: init, reserve: reserve, build: build, makeBuilding: makeBuilding, unmake: unmake, PAINT: PAINT, HOUSE_PAINT: HOUSE_PAINT, update: update, ground: ground, addGround: addGround, removeGround: removeGround, roomAt: roomAt, describe: describe,
    plan: function () { return plan; }, groups: function () { return groups; }
  };
})();
