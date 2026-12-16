/* =========================================================================
   LVS.Civic — 🏛 the town's big buildings, inside and out
   ---------------------------------------------------------------------------
   Your models (assets/world/*.glb) are the outsides of five of them:
     🏦 the bank (an ATM out front that works), 👑 the Royal Restaurant,
     🍬 Madhur Sweets, 🍢 the roadside dhaba, 🚒 the fire station.
   Five more are built here from scratch, front to back:
     🏢 offices, 🏋 the gym and akhara, 🎬 the cinema, 📚 the library and
     💐 the wedding hall.
   Each one you walk into (the outside lifts away as you go in) has real
   storeys: floors, a staircase that turns at every landing, and a lift
   (🛗, js/03m-storeys.js) in the bigger ones. Every storey is furnished for
   what the place is: the banking hall with its counters and vault, dining
   rooms laid with full plates (js/03q-food.js), sweet counters, a fire
   engine bay with the crew's bunks upstairs, open-plan desks, a mud akhara
   and a weights floor, a cinema hall with a film on the screen, stacks and
   reading rooms, a mandap and a banquet. Staff stand at their posts.
   Outside: a paved forecourt, planters, lamps, benches and trees.
   ✋ USE (U) does what the place is for: the ATM and the bank's counter,
   eating at a table (the plate empties as you eat), a glass of water,
   a film, a workout, a book, a shift at a desk, booking the hall.
   They are World Studio things (js/11d-worldstudio.js): placed on the
   towns' empty plots the first time, then yours to move, copy or remove,
   and the Studio's library can place more anywhere.
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.Civic = (function () {
  var st = null, all = [], useBtn = null, hot = null, seat = null, panel = null, hotAcc = 0;
  var PH = function () { return LVS.Physics; };

  /* ---------------- the kinds ---------------- */
  // glb: the outside; sizeX: its width in metres; inner: the rooms inside, as fractions of the
  // model's half width / half depth [x0, x1, z0, z1]; door: across the front wall (fraction, width, height);
  // ground: the ground floor's height (fraction of the model's height); floorH: storey height.
  var KINDS = {
    bank: { name: "Navadweep Co-operative Bank", role: "bank", glb: "assets/world/bank.glb", sizeX: 15, inner: [-0.83, 0.83, -0.78, 0.4], door: { x: 0, w: 2.4, h: 3.2 }, ground: 0.06, floors: 2, floorH: 4.3,
      floorMat: ["marble", "carpetBlue"], wall: 0xe9edf2, desc: "the bank: savings accounts, fixed deposits, loans, an ATM outside; the manager's cabin and the vault downstairs, loans and records upstairs" },
    restaurant: { name: "Royal Restaurant", role: "restaurant", glb: "assets/world/restaurant.glb", sizeX: 16, inner: [-0.9, 0.9, -0.9, 0.62], door: { x: 0.06, w: 2.3, h: 3.0 }, ground: 0.05, floors: 2, floorH: 4.6,
      floorMat: ["darkWood", "darkWood"], wall: 0x3b3433, desc: "a smart restaurant: North Indian and Chinese, a family dining hall upstairs" },
    sweets: { name: "Madhur Sweets", role: "shop", glb: "assets/world/sweets.glb", sizeX: 9.6, inner: [-0.9, 0.82, -0.88, 0.62], door: { x: -0.53, w: 1.5, h: 2.6 }, ground: 0.02, floors: 2, floorH: 3.5,
      floorMat: ["terracotta", "terracotta"], wall: 0xf2dfbf, desc: "the halwai's sweet shop: laddoo, jalebi, gulab jamun, barfi; a small sitting room upstairs and the kitchen where the sweets are made" },
    dhaba: { name: "Karachi Food Dhaba", role: "restaurant", glb: "assets/world/dhaba.glb", sizeX: 9, open: true, desc: "a roadside dhaba: roti, dal, chicken karahi and chai, eaten outside on charpais and plastic chairs under the string lights" },
    fire: { name: "Navadweep Fire Station", role: "fire station", glb: "assets/world/firestation.glb", sizeX: 15, inner: [-0.88, 0.86, -0.86, 0.24], door: { x: 0.5, w: 2.0, h: 2.8 }, ground: 0.03, floors: 2, floorH: 4.0,
      floorMat: ["concrete", "tile"], wall: 0xeeeeee, desc: "the fire station: the engine bay, the crew's lockers and the control room downstairs, their bunks and kitchen upstairs; the fire engine waits outside" },
    office: { name: "Sagar Business Centre", role: "office", own: true, w: 16, d: 11.5, floors: 4, floorH: 3.6, paint: 0xd9dfe6, band: 0x2b4a6b, sign: ["SAGAR BUSINESS CENTRE", "#16324f", "#ffffff"],
      floorMat: ["tile", "carpetGrey", "carpetGrey", "carpetGrey"], wall: 0xf1f1ef, desc: "offices on four floors: desk jobs (accounts, IT, a call centre), a reception, meeting rooms and a pantry with a water cooler" },
    gym: { name: "Hanuman Akhara & Fitness", role: "gym", own: true, w: 15, d: 11.5, floors: 2, floorH: 4.2, paint: 0xe9a33b, band: 0x7a2a14, sign: ["HANUMAN AKHARA & FITNESS", "#7a2a14", "#ffd24a"],
      floorMat: ["concrete", "rubber"], wall: 0xf3e7cf, desc: "a mud wrestling akhara with gadas and mugdars downstairs, a gym with treadmills, benches and weights upstairs" },
    cinema: { name: "Sagar Talkies", role: "cinema", own: true, w: 17, d: 13.5, floors: 2, floorH: 5.0, paint: 0x6d2238, band: 0xf2c14e, sign: ["SAGAR TALKIES", "#1d0b12", "#ffd24a"],
      floorMat: ["marble", "carpetRed"], wall: 0x2b1a22, desc: "the cinema: a ticket window and a snack bar in the lobby, the hall with its big screen, and a balcony upstairs" },
    library: { name: "Navadweep Public Library", role: "library", own: true, w: 15, d: 12, floors: 2, floorH: 4.0, paint: 0xc8b59a, band: 0x5a3b22, sign: ["PUBLIC LIBRARY · पुस्तकालय", "#3a2616", "#f3e2c0"],
      floorMat: ["wood", "wood"], wall: 0xf4ecdc, desc: "the public library: rows of books and the librarian's desk downstairs, a quiet reading room upstairs" },
    wedding: { name: "Shubh Vivah Banquet Hall", role: "wedding hall", own: true, w: 16, d: 15, floors: 2, floorH: 5.0, paint: 0xf4e3e8, band: 0xb0193f, sign: ["SHUBH VIVAH BANQUET HALL", "#8c0f2e", "#ffe7a3"],
      floorMat: ["marble", "marble"], wall: 0xfff3e6, desc: "the wedding hall: a mandap with flowers, rows of chairs and a stage downstairs, the banquet with food upstairs" },
    // small things for 🏗 World Studio to put anywhere (in a home, a shop, a building you made)
    dining: { name: "Dining table (laid for 4)", role: "", small: true, open: true, hx: 1.4, hz: 1.4, desc: "a table laid with full plates" },
    dining2: { name: "Dining table (laid for 2)", role: "", small: true, open: true, hx: 1.0, hz: 1.2, desc: "a small table laid with full plates" },
    cooler: { name: "Water cooler", role: "", small: true, open: true, hx: 0.5, hz: 0.6, desc: "a water cooler with a glass" },
    atm: { name: "ATM", role: "atm", small: true, open: true, hx: 0.6, hz: 0.6, desc: "a cash machine of the Navadweep Co-operative Bank" },
    buffet: { name: "Buffet counter", role: "", small: true, open: true, hx: 2.4, hz: 0.8, desc: "a buffet of biryani, chicken, dal, noodles and sweets" }
  };
  var SMALL = {
    dining: function (B, o) { table(B, 0, 0, 0, { menu: o.menu || "restaurant", price: o.price || 0, what: "a meal", cloth: o.cloth }); },
    dining2: function (B, o) { table(B, 0, 0, 0, { w: 0.8, d: 0.75, menu: o.menu || "home", price: o.price || 0, what: "a meal", seats: [[0, 1], [0, -1]] }); },
    cooler: function (B) { cooler(B, 0, 0, -0.2, 0); },
    atm: function (B) {
      var L = new Batch(), y = B.ys[0];
      L.box("#2b4a7a", -0.42, 0.42, y, y + 2.0, -0.3, 0.3); L.box("#16324f", -0.36, 0.36, y + 1.0, y + 1.5, 0.3, 0.33);
      L.box("monitor", -0.22, 0.22, y + 1.15, y + 1.45, 0.33, 0.345); L.box("black", -0.2, 0.2, y + 0.95, y + 0.99, 0.3, 0.4); L.box("#d0d4da", -0.15, 0.15, y + 0.85, y + 0.88, 0.3, 0.38);
      L.box("lamp", -0.38, 0.38, y + 1.75, y + 1.95, 0.3, 0.32);
      addTo(B, 0, L); wall(B, -0.42, 0.42, -0.3, 0.3, 0);
      hotspot(B, 0, 0, 0.9, 1.0, function () { return "🏧 ATM"; }, function () { bankPanel(true); });
    },
    buffet: function (B) {
      var L = new Batch(), y = B.ys[0];
      counter(L, y, -2.2, 2.2, -0.35, 0.35, "#f6f1e8", "#b0193f"); addTo(B, 0, L); wall(B, -2.2, 2.2, -0.35, 0.35, 0);
      ["biryani", "chicken", "dal", "noodles", "jamun", "jalebi"].forEach(function (k, i) { var M = LVS.Food.meal([k], { seed: i }); M.group.scale.setScalar(2); M.group.position.set(-1.85 + i * 0.74, y + 1.06, 0); B.levels[0].add(M.group); });
      hotspot(B, 0, 0, 0.9, 1.4, function () { return "🍛 HELP YOURSELF"; }, function () { feed({ food: 40, water: 5 }); toast("🍛 A plate from the buffet — biryani, chicken and a jamun", 2400); });
    }
  };
  // the first time: on the islands' empty plots (js/03h-settlements.js plan.plots, by number)
  var DEFAULTS = [{ plot: 0, kind: "bank" }, { plot: 1, kind: "restaurant" }, { plot: 2, kind: "sweets" }, { plot: 3, kind: "fire" }, { plot: 4, kind: "dhaba" },
    { plot: 5, kind: "cinema" }, { plot: 6, kind: "library" }, { plot: 7, kind: "gym" }, { plot: 8, kind: "office" }, { plot: 9, kind: "wedding" }];

  /* ---------------- materials and pictures ---------------- */
  var MAT = {}, TEX = {};
  function canvas(w, h, draw) { var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h); return c; }
  function ctex(key, w, h, draw, rep) {
    if (TEX[key]) return TEX[key];
    var t = new THREE.CanvasTexture(canvas(w, h, draw)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (rep !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (TEX[key] = t);
  }
  function tiles(a, b, n, grout) { return function (g, w, h) { var s = w / n; for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * s, j * s, s, s); } g.strokeStyle = grout || "rgba(0,0,0,0.25)"; g.lineWidth = 2; for (var k = 0; k <= n; k++) { g.beginPath(); g.moveTo(k * s, 0); g.lineTo(k * s, h); g.stroke(); g.beginPath(); g.moveTo(0, k * s); g.lineTo(w, k * s); g.stroke(); } }; }
  function planks(base, dark) { return function (g, w, h) { g.fillStyle = base; g.fillRect(0, 0, w, h); for (var i = 0; i < 8; i++) { g.fillStyle = i % 2 ? dark : base; g.globalAlpha = 0.35; g.fillRect(0, i * h / 8, w, h / 8); g.globalAlpha = 1; g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, i * h / 8, w, 1.5); g.fillRect(((i * 37) % 8) * w / 8, i * h / 8, 1.5, h / 8); } for (var k = 0; k < 300; k++) { g.fillStyle = "rgba(60,30,10,0.12)"; g.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 40, 1); } }; }
  function noise(base, dot, n) { return function (g, w, h) { g.fillStyle = base; g.fillRect(0, 0, w, h); for (var i = 0; i < n; i++) { g.fillStyle = dot; g.globalAlpha = Math.random() * 0.25; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2 + Math.random() * 3); } g.globalAlpha = 1; }; }
  // a woven carpet: fine, soft-toned fibres and a faint border
  function carpet(base, light) { return function (g, w, h) { g.fillStyle = base; g.fillRect(0, 0, w, h); for (var i = 0; i < 6000; i++) { g.fillStyle = Math.random() < 0.5 ? light : "#000"; g.globalAlpha = 0.04 + Math.random() * 0.05; g.fillRect(Math.random() * w, Math.random() * h, 1, 1 + Math.random() * 1.5); } g.globalAlpha = 0.08; g.strokeStyle = light; g.lineWidth = 2; for (var k = 0; k < w; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, h); g.stroke(); } g.globalAlpha = 1; }; }
  function marble(g, w, h) { g.fillStyle = "#efece6"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(120,110,100,0.25)"; for (var i = 0; i < 26; i++) { g.lineWidth = 0.5 + Math.random() * 1.5; g.beginPath(); var x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (var k = 0; k < 6; k++) { x += (Math.random() - 0.3) * 40; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); } g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 2; g.strokeRect(0, 0, w, h); }
  function paving(g, w, h) { g.fillStyle = "#b9b1a4"; g.fillRect(0, 0, w, h); var s = w / 8; for (var i = 0; i < 8; i++) for (var j = 0; j < 16; j++) { var x = (j % 2 ? s / 2 : 0) + i * s; g.fillStyle = ["#c7beb0", "#a99f92", "#b3aa9c", "#bdb3a2"][(i * 7 + j * 3) % 4]; g.fillRect(x + 1, j * h / 16 + 1, s - 2, h / 16 - 2); } }
  function books(g, w, h) { g.fillStyle = "#3a2616"; g.fillRect(0, 0, w, h); var rows = 4, rh = h / rows, cols = ["#8c1d18", "#1d4f8c", "#2f6b2a", "#c9a227", "#6b2a6b", "#d8d2c2", "#22313f", "#a6501c", "#0f6b6b"]; for (var r = 0; r < rows; r++) { var x = 2; while (x < w - 4) { var bw = 5 + Math.random() * 9, bh = rh * (0.62 + Math.random() * 0.3); g.fillStyle = cols[Math.floor(Math.random() * cols.length)]; g.fillRect(x, r * rh + rh - bh - 4, bw, bh); g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(x + 1, r * rh + rh - bh + 6, bw - 2, 2); x += bw + 1; } g.fillStyle = "#5a3b22"; g.fillRect(0, r * rh + rh - 4, w, 4); } }
  function signTex(text, bg, fg, w, h) {
    var key = "sign:" + text + bg + fg;
    return ctex(key, w || 1024, h || 160, function (g, W, H) {
      g.fillStyle = bg; g.fillRect(0, 0, W, H); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(8, 8, W - 16, H - 16);
      var fs = Math.min(H * 0.55, W * 1.6 / Math.max(6, text.length)); g.font = "800 " + fs + "px system-ui, sans-serif"; g.fillStyle = fg; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, W / 2, H / 2 + 2);
    }, false);
  }
  function M(key) {
    if (MAT[key]) return MAT[key];
    var m, S = function (o) { return new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o)); };
    if (key.indexOf("#") === 0) m = S({ color: new THREE.Color(key) });
    else switch (key) {
      case "marble": m = S({ map: ctex("marble", 256, 256, marble), roughness: 0.18 }); break;
      case "tile": m = S({ map: ctex("tile", 256, 256, tiles("#e9e6df", "#dcd8cf", 4)), roughness: 0.35 }); break;
      case "terracotta": m = S({ map: ctex("terra", 256, 256, tiles("#b8643c", "#a95a35", 4, "rgba(240,220,190,0.6)")), roughness: 0.7 }); break;
      case "wood": m = S({ map: ctex("wood", 256, 256, planks("#a8743f", "#7a4f27")), roughness: 0.55 }); break;
      case "darkWood": m = S({ map: ctex("dwood", 256, 256, planks("#5a3a24", "#3a2414")), roughness: 0.4 }); break;
      case "concrete": m = S({ map: ctex("conc", 256, 256, noise("#9c9a95", "#444", 900)), roughness: 0.95 }); break;
      case "carpetBlue": m = S({ map: ctex("cblue", 256, 256, carpet("#2b3f6b", "#8fa6cf")), roughness: 1 }); break;
      case "carpetGrey": m = S({ map: ctex("cgrey", 256, 256, carpet("#5d6168", "#c9ccd2")), roughness: 1 }); break;
      case "carpetRed": m = S({ map: ctex("cred", 256, 256, carpet("#7a1424", "#e58a94")), roughness: 1 }); break;
      case "rubber": m = S({ map: ctex("rub", 256, 256, carpet("#26282b", "#777")), roughness: 0.95 }); break;
      case "mud": m = S({ map: ctex("mud", 256, 256, noise("#9b6b43", "#3c2412", 2500)), roughness: 1 }); break;
      case "grass": m = S({ map: ctex("grass", 128, 128, noise("#4f7d34", "#a6d36a", 2500)), roughness: 1 }); break;
      case "paving": m = S({ map: ctex("pave", 256, 256, paving), roughness: 0.9 }); break;
      case "books": m = S({ map: ctex("books", 256, 256, books) }); break;
      case "glass": m = S({ color: 0x9cc7d6, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.4, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.3 }); break;
      case "mirror": m = S({ color: 0xc9d6dc, roughness: 0.02, metalness: 1 }); break;
      case "steel": m = S({ color: 0xc5cad0, roughness: 0.3, metalness: 0.85 }); break;
      case "chrome": m = S({ color: 0xe8ecef, roughness: 0.12, metalness: 1 }); break;
      case "black": m = S({ color: 0x18191b, roughness: 0.6 }); break;
      case "gold": m = S({ color: 0xd8a836, roughness: 0.3, metalness: 0.9 }); break;
      case "lamp": m = new THREE.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffe3a0, emissiveIntensity: 1.2 }); break;
      case "screenOff": m = new THREE.MeshBasicMaterial({ color: 0x1a1c22 }); break;
      case "monitor": m = new THREE.MeshStandardMaterial({ color: 0x0b2540, emissive: 0x2a6fb0, emissiveIntensity: 0.55, roughness: 0.3 }); break;
      case "leaf": m = S({ color: 0x3f7f2e, roughness: 0.8 }); break;
      case "flowerR": m = S({ color: 0xd8243f, roughness: 0.6 }); break;
      case "flowerY": m = S({ color: 0xf2a516, roughness: 0.6 }); break;
      case "flowerW": m = S({ color: 0xf6f2e8, roughness: 0.6 }); break;
      case "soil": m = S({ color: 0x4a3322, roughness: 1 }); break;
      case "water": m = S({ color: 0x5aa6c4, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.8 }); break;
      default: m = S({ color: 0x999999 });
    }
    m.name = "civic-" + key;
    return (MAT[key] = m);
  }
  function hex(c) { return "#" + ("000000" + c.toString(16)).slice(-6); }

  /* ---------------- geometry batches: one mesh per material ---------------- */
  function planarUV(geo, s) {
    var P = geo.attributes.position, N = geo.attributes.normal, uv = geo.attributes.uv; if (!uv || !N) return geo;
    for (var i = 0; i < P.count; i++) {
      var nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)), nz = Math.abs(N.getZ(i)), x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (ny >= nx && ny >= nz) uv.setXY(i, x / s, z / s); else if (nx >= nz) uv.setXY(i, z / s, y / s); else uv.setXY(i, x / s, y / s);
    }
    uv.needsUpdate = true; return geo;
  }
  function Batch() { this.g = {}; }
  Batch.prototype.add = function (key, geo) { (this.g[key] || (this.g[key] = [])).push(geo.index ? geo : geo); return this; };
  Batch.prototype.box = function (key, x0, x1, y0, y1, z0, z1, uvs) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3 || z1 - z0 < 1e-3) return this;
    var g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    if (uvs !== false) planarUV(g, uvs || 1.6);
    return this.add(key, g);
  };
  Batch.prototype.cyl = function (key, x, y0, y1, z, r, seg, r2) { var g = new THREE.CylinderGeometry(r2 === undefined ? r : r2, r, y1 - y0, seg || 12); g.translate(x, (y0 + y1) / 2, z); return this.add(key, g); };
  Batch.prototype.meshes = function () {
    var out = [], U = THREE.BufferGeometryUtils;
    for (var k in this.g) {
      var list = this.g[k].map(function (g) { return g.index ? g.toNonIndexed() : g; });
      list.forEach(function (g) { if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); });
      var geo = U && U.mergeGeometries ? U.mergeGeometries(list, false) : null;
      if (!geo) { list.forEach(function (g) { out.push(mk(g, k)); }); continue; }
      out.push(mk(geo, k));
    }
    function mk(geo, k) { var m = new THREE.Mesh(geo, M(k)); m.castShadow = k !== "glass"; m.receiveShadow = true; m.userData.noEdit = true; if (k === "glass") m.renderOrder = 2; return m; }
    this.g = {};
    return out;
  };

  /* ---------------- furniture models (the city's own, assets/city/props) ---------------- */
  var PROPS = {
    sofa: { file: "sofa_02" }, armchair: { file: "ArmChair_01", s: 0.95 }, coffee: { file: "modern_coffee_table_01" }, tv: { file: "Television_01", s: 1.15 },
    chair: { file: "painted_wooden_chair_02", s: 0.78 }, mono: { file: "plastic_monobloc_chair_01" }, sideboard: { file: "painted_wooden_cabinet" },
    shelf: { file: "steel_frame_shelves_01", s: 0.09 }, woodshelf: { file: "painted_wooden_shelves", s: 1.4 }, stove: { file: "electric_stove", s: [1.2, 1.05, 0.95] },
    microwave: { file: "vintage_microwave", s: 0.42 }, desk: { file: "metal_office_desk", s: [0.72, 0.97, 0.75] }, ochair: { file: "modern_arm_chair_01", s: 0.75 },
    register: { file: "CashRegister_01", s: 0.55 }, box: { file: "cardboard_box_01" }, crate: { file: "plastic_crate_02" }, plant: { file: "potted_plant_04", s: 3.4 },
    fan: { file: "ceiling_fan", s: 0.62 }, clock: { file: "wall_clock", s: 0.9 }, frame: { file: "hanging_picture_frame_01" }, medbox: { file: "medical_box" },
    bench: { file: "painted_wooden_bench", s: 1.3 }, lamp: { file: "street_lamp_01", s: 1.5 }, planter: { file: "planter_box_01", s: 1.3 }, pot: { file: "pot_enamel_01" },
    roundtable: { file: "round_wooden_table_02" }, firetruck: { url: "assets/world/firetruck.glb", fit: 7.2 }
  };
  var propP = {};
  function propLoad(name) {
    if (propP[name]) return propP[name];
    var d = PROPS[name], url = d.url || ("assets/city/props/" + d.file + ".glb");
    propP[name] = LVS.ensureGLTFLoader().then(function () {
      return new Promise(function (res, rej) { new THREE.GLTFLoader().load((LVS.assetBase ? LVS.assetBase() : "") + url, function (g) { res(g.scene); }, null, rej); });
    }).then(function (sc) {
      var s = d.s || 1, sv = Array.isArray(s) ? s : [s, s, s];
      sc.updateMatrixWorld(true);
      var bb = new THREE.Box3().setFromObject(sc);
      if (d.fit) { var k = d.fit / Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z); sv = [k, k, k]; }
      var root = new THREE.Group(); sc.scale.set(sv[0], sv[1], sv[2]);
      sc.position.set(-(bb.min.x + bb.max.x) / 2 * sv[0], -bb.min.y * sv[1], -(bb.min.z + bb.max.z) / 2 * sv[2]);
      sc.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.noEdit = true; } });
      root.add(sc);
      root.userData.size = [(bb.max.x - bb.min.x) * sv[0], (bb.max.y - bb.min.y) * sv[1], (bb.max.z - bb.min.z) * sv[2]];
      return root;
    }).catch(function (e) { if (window.console) console.warn("Civic prop " + name + ":", e && e.message); return null; });
    return propP[name];
  }
  // a piece of furniture in a storey (local coords, front = +z turned by yaw); col: block that storey
  function prop(B, lv, name, x, z, yaw, o) {
    o = o || {};
    // storeys are in world heights; the outside group is in the building's own (0 = its base)
    var par = lv >= 0 ? B.levels[lv] : B.outside, y = lv >= 0 ? B.ys[lv] + (o.y || 0) : (o.y !== undefined ? o.y : B.y0) - B.y0;
    propLoad(name).then(function (p) {
      if (!p || B.dead) return;
      var c = p.clone(true); c.position.set(x, y, z); c.rotation.y = yaw || 0; if (o.s) c.scale.setScalar(o.s);
      par.add(c);
      if (o.col) { var S = p.userData.size, q = Math.round((yaw || 0) / (Math.PI / 2)) & 1, w = (q ? S[2] : S[0]) * (o.s || 1) * 0.45, d = (q ? S[0] : S[2]) * (o.s || 1) * 0.45; wall(B, x - w, x + w, z - d, z + d, Math.max(0, lv)); }
    });
  }

  /* ---------------- local ↔ world ---------------- */
  function toW(B, lx, lz) { return { x: B.x + lx * B.c + lz * B.s, z: B.z - lx * B.s + lz * B.c }; }
  function rectW(B, x0, x1, z0, z1) {
    var a = toW(B, x0, z0), b = toW(B, x1, z1);
    return [Math.min(a.x, b.x), Math.max(a.x, b.x), Math.min(a.z, b.z), Math.max(a.z, b.z)];
  }
  function wall(B, x0, x1, z0, z1, lv) { if (B.K.small) lv = B.slv || 0; var r = rectW(B, x0, x1, z0, z1); B.cap.cols.push(PH().addRect(r[0], r[1], r[2], r[3], "building", 0, lv || 0)); }
  function floorAt(B, x0, x1, z0, z1, y, lv) {
    var r = rectW(B, x0, x1, z0, z1);
    if (!lv && B.isl && LVS.Settlements && LVS.Settlements.addGround) B.cap.grounds.push(LVS.Settlements.addGround(r[0], r[1], r[2], r[3], y));
    else B.cap.cols.push(PH().addFloor(r[0], r[1], r[2], r[3], y, lv || 0));
  }
  // a flight of stairs along local z: y0 at local zLow end if up toward +z ... (dirLocal 1: low at -z end)
  function ramp(B, x0, x1, z0, z1, dirLocal, y0, y1, lo, hi) {
    var r = rectW(B, x0, x1, z0, z1), q = B.q, ax = q % 2 === 0 ? "z" : "x";
    var flip = q === 2 || q === 3;        // local +z points to world −z (q 2) or −x (q 3)
    var rp = PH().addRamp(r[0], r[1], r[2], r[3], ax, flip ? -dirLocal : dirLocal, y0, y1, lo, hi);
    B.cap.ramps.push(rp);
  }

  /* ---------------- the building's frame: floors, walls, stairs, lift ---------------- */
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
  function frame(B, K) {
    var I = B.I, n = B.nFloors, fh = B.fh, T = 0.2, Bt = new Batch();
    var W = I.x1 - I.x0, Dd = I.z1 - I.z0;
    // the core: two strips of stairs (a turn at every landing) and the lift beside them, back left
    var landing = Math.min(1.3, Math.max(0.9, Dd * 0.12)), run = Math.min(fh / 0.68, Dd - landing - 1.4);
    var sw = W < 10 ? 1.05 : 1.2;
    var C = { ax0: I.x0 + 0.15, ax1: I.x0 + 0.15 + sw, bx0: I.x0 + 0.25 + sw, bx1: I.x0 + 0.25 + sw * 2, zb: I.z0 + landing, zf: I.z0 + landing + run };
    C.right = C.bx1 + 0.05;
    var lift = n > 1 && W >= 11 && Dd >= 8 ? { x0: C.right + 0.25, x1: C.right + 2.05, z0: I.z0 + 0.2, z1: I.z0 + 2.0 } : null;
    B.core = C; B.liftR = lift; B.coreRight = lift ? lift.x1 + 0.2 : C.right + 0.2;
    var floorMat = function (k) { return (B.K.floorMat || [])[k] || (B.K.floorMat || ["tile"])[0] || "tile"; };
    for (var k = 0; k < n; k++) {
      var y = B.ys[k], L = new Batch(), holes = [];
      if (k > 0) holes.push((k - 1) % 2 === 0 ? [C.ax0 - 0.02, C.ax1 + 0.02, C.zb, C.zf] : [C.bx0 - 0.02, C.bx1 + 0.02, C.zb, C.zf]);
      if (k > 0 && lift) holes.push([lift.x0, lift.x1, lift.z0, lift.z1]);
      // the floor (and the ceiling of the storey below)
      rectMinus(I.x0, I.x1, I.z0, I.z1, holes).forEach(function (r) { L.box(floorMat(k), r[0], r[1], y - (k ? 0.25 : 0.12), y, r[2], r[3], floorMat(k) === "marble" ? 1.2 : 2); });
      floorAt(B, I.x0, I.x1, I.z0, I.z1, y, k);
      // a skirting line and the outer walls (the shell's inside for your models; the facade for our own)
      var top = y + fh - (k < n - 1 ? 0.25 : 0), wk = "#" + ("000000" + (B.K.wall || 0xeeeeee).toString(16)).slice(-6);
      if (!B.own) {
        var dw = B.K.door, dx0 = dw ? I.x0 + (dw.x * B.hx - I.x0) - dw.w / 2 : 0, dx1 = dx0 + (dw ? dw.w : 0);
        if (dw) { dx0 = dw.x * B.hx - dw.w / 2; dx1 = dw.x * B.hx + dw.w / 2; }
        L.box(wk, I.x0 - T, I.x0, y, top, I.z0 - T, I.z1 + T); L.box(wk, I.x1, I.x1 + T, y, top, I.z0 - T, I.z1 + T); L.box(wk, I.x0, I.x1, y, top, I.z0 - T, I.z0);
        if (k === 0 && dw) { L.box(wk, I.x0, dx0, y, top, I.z1, I.z1 + T); L.box(wk, dx1, I.x1, y, top, I.z1, I.z1 + T); L.box(wk, dx0, dx1, y + dw.h, top, I.z1, I.z1 + T); L.box("glass", dx0, dx1, y + dw.h - 0.02, y + dw.h, I.z1, I.z1 + T); }
        else L.box(wk, I.x0, I.x1, y, top, I.z1, I.z1 + T);
        wall(B, I.x0 - T, I.x0, I.z0, I.z1, k); wall(B, I.x1, I.x1 + T, I.z0, I.z1, k); wall(B, I.x0, I.x1, I.z0 - T, I.z0, k);
        if (k === 0 && dw) { wall(B, I.x0, dx0, I.z1, I.z1 + T, 0); wall(B, dx1, I.x1, I.z1, I.z1 + T, 0); } else wall(B, I.x0, I.x1, I.z1, I.z1 + T, k);
      } else facadeLevel(B, L, k, y, top);
      // the stairs: flight k rises from storey k to k + 1
      if (k < n - 1) {
        var A = k % 2 === 0, x0 = A ? C.ax0 : C.bx0, x1 = A ? C.ax1 : C.bx1, steps = Math.max(8, Math.round(fh / 0.18)), sd = run / steps, rise = fh / steps;
        for (var s = 0; s < steps; s++) {
          var za = A ? C.zf - (s + 1) * sd : C.zb + s * sd, zb2 = za + sd;
          L.box("#" + (B.own ? "c9c2b6" : "d6d0c6"), x0, x1, y + s * rise, y + (s + 1) * rise, za, zb2, 1);
          L.box("#7a6a58", x0, x1, y + (s + 1) * rise - 0.015, y + (s + 1) * rise + 0.005, A ? za : zb2 - 0.04, A ? za + 0.04 : zb2, false);   // the nosing
        }
        L.box("#b9b2a6", x0, x1, y, y + 0.05, C.zb, C.zf);
        ramp(B, x0, x1, C.zb, C.zf, A ? -1 : 1, y, B.ys[k + 1], k, k + 1);
        // the handrails
        [x0 + 0.03, x1 - 0.03].forEach(function (hx) { var a = new THREE.Vector3(hx, y + 0.95, A ? C.zf : C.zb), b = new THREE.Vector3(hx, B.ys[k + 1] + 0.95, A ? C.zb : C.zf); var tube = new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 4, 0.025, 6); L.add("steel", tube); });
      }
      // guards: no walking off a storey onto the wrong end of a flight, or into it from the side
      var active = k === 0 ? "front" : (k % 2 ? "back" : "front");
      var gz = active === "front" ? [C.zb - 0.12, C.zb] : [C.zf, C.zf + 0.12];
      wall(B, C.ax0, C.bx1, gz[0], gz[1], k);
      wall(B, C.ax1 + 0.01, C.bx0 - 0.01, C.zb + 0.25, C.zf - 0.25, k);
      wall(B, C.bx1, C.bx1 + 0.1, C.zb + 0.2, C.zf, k);
      L.box("#6f6a62", C.bx1, C.bx1 + 0.06, y, y + 1.0, C.zb + 0.2, C.zf);
      L.box("steel", C.bx1 - 0.02, C.bx1 + 0.08, y + 0.98, y + 1.04, C.zb + 0.2, C.zf);
      if (k > 0) { L.box("steel", C.ax0, C.bx1, y + 0.98, y + 1.04, gz[0], gz[1]); L.box("#6f6a62", C.ax0, C.bx1, y, y + 0.06, gz[0], gz[1]); for (var bxp = C.ax0; bxp <= C.bx1; bxp += 0.25) L.box("steel", bxp, bxp + 0.02, y, y + 1.0, gz[0], gz[1]); }
      // the lift shaft: three walls, a door to the storey
      if (lift) {
        var lw = "#9aa3ad";
        L.box(lw, lift.x0 - 0.1, lift.x0, y, top, lift.z0, lift.z1); L.box(lw, lift.x1, lift.x1 + 0.1, y, top, lift.z0, lift.z1); L.box(lw, lift.x0 - 0.1, lift.x1 + 0.1, y, top, lift.z0 - 0.1, lift.z0);
        L.box(lw, lift.x0, lift.x0 + 0.35, y, top, lift.z1, lift.z1 + 0.1); L.box(lw, lift.x1 - 0.35, lift.x1, y, top, lift.z1, lift.z1 + 0.1); L.box(lw, lift.x0, lift.x1, y + 2.4, top, lift.z1, lift.z1 + 0.1);
        L.box("chrome", lift.x1 + 0.12, lift.x1 + 0.14, y + 1.1, y + 1.3, lift.z1 - 0.05, lift.z1 + 0.05);
        wall(B, lift.x0 - 0.1, lift.x0, lift.z0, lift.z1, k); wall(B, lift.x1, lift.x1 + 0.1, lift.z0, lift.z1, k); wall(B, lift.x0, lift.x1, lift.z0 - 0.1, lift.z0, k);
        wall(B, lift.x0, lift.x0 + 0.35, lift.z1, lift.z1 + 0.1, k); wall(B, lift.x1 - 0.35, lift.x1, lift.z1, lift.z1 + 0.1, k);
      }
      L.meshes().forEach(function (m) { B.levels[k].add(m); });
      // the ceiling over this storey (shown while you're on it), with light panels; open over the stairs going up and the lift
      var cy = (k < n - 1 ? B.ys[k + 1] - 0.25 : y + fh) - 0.01, Cb = new Batch(), ch = [];
      if (k < n - 1) ch.push(k % 2 === 0 ? [C.ax0 - 0.02, C.ax1 + 0.02, C.zb, C.zf] : [C.bx0 - 0.02, C.bx1 + 0.02, C.zb, C.zf]);
      if (lift) ch.push([lift.x0, lift.x1, lift.z0, lift.z1]);
      rectMinus(I.x0, I.x1, I.z0, I.z1, ch).forEach(function (r) { Cb.box("#f4f1ea", r[0], r[1], cy - 0.04, cy, r[2], r[3], false); });
      for (var px = I.x0 + 2.2; px < I.x1 - 1; px += 3) for (var pz = I.z0 + 2; pz < I.z1 - 0.8; pz += 3) {
        if (px > C.ax0 - 0.6 && px < B.coreRight + 0.6 && pz < C.zf + 0.6) continue;
        Cb.box("lamp", px - 0.45, px + 0.45, cy - 0.06, cy - 0.04, pz - 0.45, pz + 0.45, false);
      }
      var Cg = new THREE.Group(); Cg.position.y = -B.y0; Cg.visible = false; Cb.meshes().forEach(function (m) { m.castShadow = false; Cg.add(m); }); B.inner.add(Cg); (B.ceils || (B.ceils = [])).push(Cg);
    }
    if (lift && LVS.Storeys && LVS.Storeys.addLift) {
      var c = toW(B, (lift.x0 + lift.x1) / 2, (lift.z0 + lift.z1) / 2), lr = rectW(B, lift.x0, lift.x1, lift.z0, lift.z1);
      B.lift = LVS.Storeys.addLift({ b: { idx: "civic-" + B.id }, lift: { minX: lr[0], maxX: lr[1], minZ: lr[2], maxZ: lr[3], x: c.x, z: c.z }, ys: B.ys.slice(), up: n - 1, yaw: B.yaw });
    }
    // the roof (our own buildings; your models have theirs)
    if (B.own) roof(B);
  }

  /* ---------------- our own buildings' outsides ---------------- */
  function facadeLevel(B, L, k, y, top) {
    var I = B.I, K = B.K, T = 0.25, paint = hex(K.paint), band = hex(K.band), fh = B.fh;
    var sill = y + 0.9, head = y + Math.min(fh - 0.6, 2.6);
    function side(axis, fixed, a0, a1, outward, door) {
      // windows along a wall from a0 to a1 (local x for front/back, z for the sides)
      var len = a1 - a0, n = Math.max(1, Math.floor(len / 2.7)), wwin = Math.min(1.8, len / n - 0.8), pts = [];
      for (var i = 0; i < n; i++) { var c = a0 + (i + 0.5) * len / n; if (door && Math.abs(c - door.c) < door.w / 2 + wwin / 2 + 0.3) continue; pts.push([c - wwin / 2, c + wwin / 2]); }
      var segs = [], at = a0;
      var cuts = pts.slice(); if (door) cuts.push([door.c - door.w / 2, door.c + door.w / 2, true]);
      cuts.sort(function (p, q) { return p[0] - q[0]; });
      function bx(u0, u1, v0, v1, key) { if (axis === "x") L.box(key, u0, u1, v0, v1, outward > 0 ? fixed : fixed - T, outward > 0 ? fixed + T : fixed); else L.box(key, outward > 0 ? fixed : fixed - T, outward > 0 ? fixed + T : fixed, v0, v1, u0, u1); }
      function bxG(u0, u1, v0, v1) { if (axis === "x") L.box("glass", u0, u1, v0, v1, fixed + (outward > 0 ? 0.1 : -0.12), fixed + (outward > 0 ? 0.12 : -0.1)); else L.box("glass", fixed + (outward > 0 ? 0.1 : -0.12), fixed + (outward > 0 ? 0.12 : -0.1), v0, v1, u0, u1); }
      function frameW(u0, u1, v0, v1) { var e = 0.06, o = outward > 0 ? T : -T, f = fixed + o; if (axis === "x") { L.box("#2e3238", u0 - e, u1 + e, v0 - e, v0, Math.min(f, f + 0.05 * outward), Math.max(f, f + 0.05 * outward)); L.box("#2e3238", u0 - e, u1 + e, v1, v1 + e, Math.min(f, f + 0.05 * outward), Math.max(f, f + 0.05 * outward)); } else { L.box("#2e3238", Math.min(f, f + 0.05 * outward), Math.max(f, f + 0.05 * outward), v0 - e, v0, u0 - e, u1 + e); L.box("#2e3238", Math.min(f, f + 0.05 * outward), Math.max(f, f + 0.05 * outward), v1, v1 + e, u0 - e, u1 + e); } }
      cuts.forEach(function (c) {
        bx(at, c[0], y, top, paint);
        if (c[2]) { bx(c[0], c[1], y + door.h, top, paint); }
        else { bx(c[0], c[1], y, sill, paint); bx(c[0], c[1], head, top, paint); bxG(c[0], c[1], sill, head); frameW(c[0], c[1], sill, head); }
        at = c[1];
      });
      bx(at, a1, y, top, paint);
      // the colliders: the wall, less its door
      var pieces = door ? [[a0, door.c - door.w / 2], [door.c + door.w / 2, a1]] : [[a0, a1]];
      pieces.forEach(function (p) { if (axis === "x") wall(B, p[0], p[1], outward > 0 ? fixed : fixed - T, outward > 0 ? fixed + T : fixed, k); else wall(B, outward > 0 ? fixed : fixed - T, outward > 0 ? fixed + T : fixed, p[0], p[1], k); });
    }
    var door = k === 0 ? { c: B.doorX, w: 2.4, h: 2.8 } : null;
    side("x", I.z1, I.x0 - T, I.x1 + T, 1, door);
    side("x", I.z0, I.x0 - T, I.x1 + T, -1, null);
    side("z", I.x0, I.z0, I.z1, -1, null);
    side("z", I.x1, I.z0, I.z1, 1, null);
    // a band between the storeys, outside
    L.box(band, I.x0 - T - 0.08, I.x1 + T + 0.08, top - 0.22, top + 0.05, I.z1 + T, I.z1 + T + 0.1);
    L.box(band, I.x0 - T - 0.08, I.x1 + T + 0.08, top - 0.22, top + 0.05, I.z0 - T - 0.1, I.z0 - T);
    L.box(band, I.x0 - T - 0.1, I.x0 - T, top - 0.22, top + 0.05, I.z0 - T, I.z1 + T); L.box(band, I.x1 + T, I.x1 + T + 0.1, top - 0.22, top + 0.05, I.z0 - T, I.z1 + T);
    if (k === 0) {
      // the entrance: double glass doors, a canopy, steps, the name over it
      var dc = B.doorX;
      L.box("glass", dc - 1.2, dc + 1.2, y, y + 2.8, I.z1 + 0.08, I.z1 + 0.11);
      L.box("chrome", dc - 0.02, dc + 0.02, y, y + 2.8, I.z1 + 0.06, I.z1 + 0.13);
      L.box("chrome", dc - 0.35, dc - 0.31, y + 0.9, y + 1.4, I.z1 + 0.13, I.z1 + 0.16); L.box("chrome", dc + 0.31, dc + 0.35, y + 0.9, y + 1.4, I.z1 + 0.13, I.z1 + 0.16);
      L.box(band, dc - 2.2, dc + 2.2, y + 3.0, y + 3.18, I.z1 + T, I.z1 + 2.2);
      [-2.0, 2.0].forEach(function (o) { L.cyl("chrome", dc + o, y - 0.02, y + 3.0, I.z1 + 2.0, 0.06, 10); });
      L.box("#cfc8bb", dc - 2.4, dc + 2.4, B.y0, y, I.z1 + T, I.z1 + 2.4);
    }
    // the name, up on the front
    if (k === Math.min(1, B.nFloors - 1) && K.sign) {
      var sw = Math.min(I.x1 - I.x0 - 1, 12), sh = 1.1, sg = new THREE.PlaneGeometry(sw, sh); sg.translate((I.x0 + I.x1) / 2, (k === 0 ? y + 3.35 : y - 0.75) - B.y0, I.z1 + T + 0.12);
      var sm = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: signTex(K.sign[0], K.sign[1], K.sign[2]), emissive: 0xffffff, emissiveMap: signTex(K.sign[0], K.sign[1], K.sign[2]), emissiveIntensity: 0.25, roughness: 0.5 }));
      sm.userData.noEdit = true; B.outside.add(sm); sm.position.y += 0;
    }
  }
  function roof(B) {
    var I = B.I, y = B.ys[B.nFloors - 1] + B.fh, R = new Batch(), T = 0.25, band = hex(B.K.band), paint = hex(B.K.paint);
    R.box("concrete", I.x0 - T, I.x1 + T, y - 0.25, y, I.z0 - T, I.z1 + T, 3);
    R.box(paint, I.x0 - T - 0.05, I.x1 + T + 0.05, y, y + 0.9, I.z0 - T - 0.05, I.z0 - T + 0.2); R.box(paint, I.x0 - T - 0.05, I.x1 + T + 0.05, y, y + 0.9, I.z1 + T - 0.2, I.z1 + T + 0.05);
    R.box(paint, I.x0 - T - 0.05, I.x0 - T + 0.2, y, y + 0.9, I.z0 - T, I.z1 + T); R.box(paint, I.x1 + T - 0.2, I.x1 + T + 0.05, y, y + 0.9, I.z0 - T, I.z1 + T);
    R.box(band, I.x0 - T - 0.1, I.x1 + T + 0.1, y + 0.9, y + 1.0, I.z1 + T - 0.25, I.z1 + T + 0.1);
    // a water tank, AC units, the stair head
    R.cyl("black", I.x1 - 2.2, y, y + 1.6, I.z0 + 1.6, 0.8, 16); R.box("#b8b2a6", I.x0 + 0.2, I.x0 + 3.0, y, y + 2.6, I.z0, I.z0 + 2.4);
    for (var i = 0; i < 3; i++) { R.box("#d9d9d6", I.x0 + 4 + i * 1.4, I.x0 + 5 + i * 1.4, y, y + 0.7, I.z0 + 0.6, I.z0 + 1.2); R.cyl("#555", I.x0 + 4.5 + i * 1.4, y + 0.7, y + 0.72, I.z0 + 0.9, 0.25, 12); }
    var g = new THREE.Group(); g.position.y = -B.y0; R.meshes().forEach(function (m) { g.add(m); }); B.roofG = g; B.inner.add(g);
  }

  /* ---------------- outside: forecourt, planters, lamps, trees ---------------- */
  function grounds(B) {
    var O = new Batch(), hx = B.ext[0], hz = B.ext[1], y = 0, Y = B.y0, PAD = 3.2;      // (the outside group: 0 = the base)
    // a paved forecourt in front, a path round the sides
    O.box("paving", -hx - 1.2, hx + 1.2, y - 0.3, y + 0.04, hz - 0.5, hz + PAD + 1.5, 2.4);
    O.box("paving", -hx - 1.2, -hx + 0.2, y - 0.3, y + 0.04, -hz - 1.2, hz, 2.4); O.box("paving", hx - 0.2, hx + 1.2, y - 0.3, y + 0.04, -hz - 1.2, hz, 2.4);
    O.box("#9c958a", -hx - 1.3, hx + 1.3, y - 0.3, y + 0.14, hz + PAD + 1.5, hz + PAD + 1.75);    // the kerb
    floorAt(B, -hx - 1.2, hx + 1.2, hz - 0.5, hz + PAD + 1.5, Y + 0.04, 0);
    // planters with flowering shrubs at the front corners and along the kerb
    function planter(x, z, w, d) {
      O.box("#8b8378", x - w / 2, x + w / 2, y, y + 0.5, z - d / 2, z + d / 2); O.box("soil", x - w / 2 + 0.08, x + w / 2 - 0.08, y + 0.4, y + 0.48, z - d / 2 + 0.08, z + d / 2 - 0.08);
      var n = Math.max(2, Math.round(w / 0.55));
      for (var i = 0; i < n; i++) { var px = x - w / 2 + (i + 0.5) * w / n, s = new THREE.IcosahedronGeometry(0.32 + (i % 3) * 0.05, 1); s.scale(1, 0.85, 1); s.translate(px, y + 0.75, z); O.add("leaf", s);
        for (var f = 0; f < 4; f++) { var fl = new THREE.IcosahedronGeometry(0.06, 0); fl.translate(px + Math.cos(f * 1.7 + i) * 0.26, y + 0.85 + (f % 2) * 0.12, z + Math.sin(f * 1.7 + i) * 0.22); O.add(["flowerR", "flowerY", "flowerW"][(i + f) % 3], fl); } }
      wall(B, x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0);
    }
    var fz = hz + PAD;
    planter(-hx + 1.2, fz, 2.2, 0.7); planter(hx - 1.2, fz, 2.2, 0.7);
    if (hx > 6) { planter(-hx * 0.45, fz + 0.2, 1.6, 0.6); planter(hx * 0.45, fz + 0.2, 1.6, 0.6); }
    // grass and a flower bed down each side
    O.box("grass", -hx - 1.2, -hx + 0.2, y - 0.3, y + 0.06, hz - 4, hz - 0.6, 2); O.box("grass", hx - 0.2, hx + 1.2, y - 0.3, y + 0.06, hz - 4, hz - 0.6, 2);
    O.meshes().forEach(function (m) { B.outside.add(m); });
    // lamps, benches, trees
    prop(B, -1, "lamp", -hx - 0.6, fz + 1.0, 0); prop(B, -1, "lamp", hx + 0.6, fz + 1.0, 0);
    prop(B, -1, "bench", -hx * 0.7, fz - 0.9, Math.PI); prop(B, -1, "bench", hx * 0.7, fz - 0.9, Math.PI);
    wall(B, -hx - 0.75, -hx - 0.45, fz + 0.85, fz + 1.15, 0); wall(B, hx + 0.45, hx + 0.75, fz + 0.85, fz + 1.15, 0);
    // the garden plants are your models: they come once the islands' plants are ready
    if (LVS.IslandLife && LVS.IslandLife.onPlants) LVS.IslandLife.onPlants(function (P) { gardenPlants(B, P, hx, hz, fz, y); });
  }
  function gardenPlants(B, P, hx, hz, fz, y) {
    [[-hx - 1.6, fz + 1.1, "palm"], [hx + 1.6, fz + 1.1, "palm"], [0, -hz - 4.2, "bush"]].forEach(function (t, i) {
      var pr = P && P[t[2]] && P[t[2]][i % P[t[2]].length]; if (!pr) return;
      var m = new THREE.Mesh(pr.geo, pr.mats); m.position.set(t[0], y, t[1]); m.scale.setScalar(t[2] === "palm" ? 0.8 : 1.1); var ln = pr.lean; m.rotation.y = ln && Math.hypot(ln.x, ln.z) > 0.4 ? Math.atan2(ln.z, ln.x) + (t[0] < 0 ? Math.PI : 0) : i * 1.3;     // a leaning palm leans away from the walls m.castShadow = true; m.userData.noEdit = true;
      var dm = pr.mats[pr.mats.length - 1].userData.depth; if (dm) m.customDepthMaterial = dm; B.outside.add(m);
      var w = toW(B, t[0], t[1]); B.cap.cols.push(PH().addCircle(w.x, w.z, 0.35));
    });
  }

  /* ---------------- the shell (your models) ---------------- */
  var glbP = {};
  function loadShell(url) {
    if (!glbP[url]) glbP[url] = LVS.ensureGLTFLoader().then(function () { return new Promise(function (res, rej) { new THREE.GLTFLoader().load((LVS.assetBase ? LVS.assetBase() : "") + url, res, null, rej); }); });
    glbP[url].catch(function () { delete glbP[url]; });
    return glbP[url];
  }
  // the model, scaled and stood on the ground; the doorway cut out of it (a shader discard box)
  function shell(B, gl) {
    var o = gl.scene.clone(true), K = B.K;
    o.updateMatrixWorld(true);
    var bb = new THREE.Box3().setFromObject(o), k = K.sizeX / (bb.max.x - bb.min.x);
    o.scale.setScalar(k); o.position.set(-(bb.min.x + bb.max.x) / 2 * k, -bb.min.y * k, -(bb.min.z + bb.max.z) / 2 * k);
    var door = B.doorBox;
    o.traverse(function (q) {
      if (!q.isMesh) return;
      q.castShadow = true; q.receiveShadow = true; q.userData.noEdit = true;
      if (!door) return;
      var m = q.material.clone(); q.material = m;
      m.onBeforeCompile = function (sh) {
        sh.uniforms.uDoor0 = { value: new THREE.Vector3(door[0], door[2], door[4]) }; sh.uniforms.uDoor1 = { value: new THREE.Vector3(door[1], door[3], door[5]) };
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCiv;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCiv = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vCiv; uniform vec3 uDoor0; uniform vec3 uDoor1;")
          .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (all(greaterThan(vCiv, uDoor0)) && all(lessThan(vCiv, uDoor1))) discard;");
      };
      m.customProgramCacheKey = function () { return "civic-door"; };
    });
    B.H = (bb.max.y - bb.min.y) * k;
    return o;
  }

  /* ---------------- making one ---------------- */
  var nid = 0;
  function make(kind, o) {
    var K = o.custom || KINDS[kind]; if (!K) return null;
    var q = ((Math.round((o.yaw || 0) / (Math.PI / 2)) % 4) + 4) % 4, yaw = q * Math.PI / 2;
    var B = { id: ++nid, kind: kind, K: K, x: o.x, z: o.z, y0: o.y || 0, q: q, yaw: yaw, c: Math.cos(yaw), s: Math.sin(yaw), own: !!K.own, isl: o.z < -211 || o.x > 55,
      slv: o.lv || 0, name: o.name || K.name, cap: { cols: [], grounds: [], ramps: [] }, levels: [], hot: [], staff: [], meals: [], posts: [], dead: false };
    var g = new THREE.Group(); g.name = "civic-" + kind; g.userData.noEdit = true; g.position.set(o.x, B.y0, o.z); g.rotation.y = yaw;
    B.group = g; B.inner = new THREE.Group(); B.outside = new THREE.Group(); g.add(B.inner); g.add(B.outside);
    // its size before the model arrives: from the model's known proportions (the shells) or our own plan
    var ASPECT = { bank: [1.901, 1.503, 1.752], restaurant: [2, 1.372, 1.78], sweets: [1.865, 1.532, 1.552], dhaba: [1.899, 1.356, 1.355], fire: [1.805, 1.137, 2] };
    if (K.small) { B.hx = K.hx; B.hz = K.hz; B.H = 2; }
    else if (K.own) { B.hx = K.w / 2 + 0.25; B.hz = K.d / 2 + 0.25; B.H = K.floors * K.floorH + 1; }
    else { var a = ASPECT[kind] || o.aspect || [1, 1, 1], kk = K.sizeX / a[0]; B.hx = K.sizeX / 2; B.hz = a[2] * kk / 2; B.H = a[1] * kk; }
    B.ext = [B.hx, B.hz];
    if (K.small) {
      var Sg = new THREE.Group(); Sg.position.y = -B.y0; B.outside.add(Sg);
      B.levels = [Sg]; B.ys = [B.y0]; B.nFloors = 1; B.I = { x0: -B.hx, x1: B.hx, z0: -B.hz, z1: B.hz };
      SMALL[kind](B, o);
    } else if (K.open) { dhaba(B); }
    else {
      B.I = K.own ? { x0: -K.w / 2, x1: K.w / 2, z0: -K.d / 2, z1: K.d / 2 } : { x0: K.inner[0] * B.hx, x1: K.inner[1] * B.hx, z0: K.inner[2] * B.hz, z1: K.inner[3] * B.hz };
      B.nFloors = K.floors; B.fh = K.floorH; B.ys = [];
      var gy = K.own ? 0.3 : (K.ground || 0) * B.H;
      for (var i = 0; i < B.nFloors; i++) { B.ys.push(B.y0 + gy + i * B.fh); var Lg = new THREE.Group(); Lg.name = "storey-" + i; B.levels.push(Lg); B.inner.add(Lg); }
      // the level groups are in building space: their y is the world y less the group's
      B.levels.forEach(function (L) { L.position.y = -B.y0; });
      B.doorX = K.own ? (K.w > 16 ? 0 : 1.0) : K.door.x * B.hx;
      if (!K.own) { var dz = B.I.z1; B.doorBox = null; }
      frame(B, K);
      // steps up to the door (and the forecourt the right height)
      var dxw = K.own ? 2.4 : K.door.w;
      if (B.ys[0] - B.y0 > 0.12) ramp(B, B.doorX - dxw / 2, B.doorX + dxw / 2, B.I.z1, B.I.z1 + Math.max(1.2, (B.ys[0] - B.y0) * 3), 1, B.ys[0], B.y0 + 0.04, 0, 0);
      floorAt(B, B.doorX - dxw / 2, B.doorX + dxw / 2, B.I.z1 - 0.05, B.I.z1 + 0.3, B.ys[0], 0);
      (FURNISH[kind] || FURNISH.custom)(B);
      grounds(B);
    }
    // your model on the outside
    if (K.glb) {
      loadShell(K.glb).then(function (gl) {
        if (B.dead) return;
        if (!K.open) {
          // the doorway (world space, refreshed if the building moves: the shader reads world coords)
          var d0 = toW(B, B.doorX - K.door.w / 2, B.I.z1 - 1.0), d1 = toW(B, B.doorX + K.door.w / 2, B.I.z1 + 1.4);
          B.doorBox = [Math.min(d0.x, d1.x), Math.max(d0.x, d1.x), B.ys[0] - 0.5, B.ys[0] + K.door.h, Math.min(d0.z, d1.z), Math.max(d0.z, d1.z)];
        }
        B.shell = shell(B, gl); B.group.add(B.shell);
      }).catch(function (e) { if (window.console) console.warn("Civic: " + K.glb, e && e.message); });
    }
    st.scene.add(g);
    all.push(B);
    B.cap.B = B; B.cap.meshes = [];
    return B.cap;
  }
  function unmake(cap) {
    var B = cap && cap.B; if (!B) return;
    B.dead = true;
    cap.cols.forEach(function (c) { PH().remove(c); });
    cap.ramps.forEach(function (r) { PH().remove(r); });
    cap.grounds.forEach(function (f) { if (LVS.Settlements && LVS.Settlements.removeGround) LVS.Settlements.removeGround(f); });
    if (B.lift && LVS.Storeys && LVS.Storeys.removeLift) LVS.Storeys.removeLift(B.lift);
    if (B.group.parent) B.group.parent.remove(B.group);
    B.group.traverse(function (m) { if (m.isMesh && m.geometry && !m.geometry.userData.shared) { /* shared model geometry stays */ } });
    all = all.filter(function (q) { return q !== B; });
    if (seat && seat.B === B) seat = null;
  }

  /* ---------------- what's inside ---------------- */
  // a table laid for `n` with full plates (and a ✋ to eat at each seat)
  function table(B, lv, x, z, o) {
    o = o || {};
    var L = new Batch(), y = B.ys[lv], w = o.w || 1.2, d = o.d || 0.8, h = 0.76, top = o.cloth || "#f4efe4";
    L.box(top, x - w / 2, x + w / 2, y + h - 0.04, y + h, z - d / 2, z + d / 2, false);
    if (o.cloth) L.box(o.cloth, x - w / 2 - 0.01, x + w / 2 + 0.01, y + h - 0.3, y + h - 0.04, z - d / 2 - 0.01, z + d / 2 + 0.01, false);
    else [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) { L.box("#4a3020", x + s[0] * (w / 2 - 0.06) - 0.03, x + s[0] * (w / 2 - 0.06) + 0.03, y, y + h - 0.04, z + s[1] * (d / 2 - 0.06) - 0.03, z + s[1] * (d / 2 - 0.06) + 0.03); });
    L.meshes().forEach(function (m) { B.levels[lv].add(m); });
    wall(B, x - w / 2, x + w / 2, z - d / 2, z + d / 2, lv);
    var seats = o.seats || (w > 1 ? [[-w / 4, 1], [w / 4, 1], [-w / 4, -1], [w / 4, -1]] : [[0, 1], [0, -1]]);
    seats.forEach(function (s, i) {
      var sx = x + s[0], sz = z + s[1] * (d / 2 + 0.35), yaw = s[1] > 0 ? Math.PI : 0;
      prop(B, lv, o.chair || "chair", sx, sz, yaw);
      if (o.menu === null) return;
      var M = LVS.Food.meal(o.menu || "restaurant", { seed: B.id * 31 + i + Math.round(x * 7), plate: o.plate });
      M.group.position.set(sx, y + h, z + s[1] * (d / 2 - 0.2)); M.group.rotation.y = yaw; B.levels[lv].add(M.group);
      var meal = { M: M, refillAt: 0 }; B.meals.push(meal);
      hotspot(B, lv, sx, sz + s[1] * 0.25, 0.75, function () { return meal.M.empty() ? null : "🍽 EAT" + (o.price ? " · ₹" + o.price : ""); },
        function () { eat(B, lv, sx, sz, yaw, meal, o.price || 0, o.what || "a meal"); });
    });
  }
  function counter(L, y, x0, x1, z0, z1, top, front) { L.box(front || "#6b4a2e", x0, x1, y, y + 1.0, z0, z1); L.box(top || "marble", x0 - 0.03, x1 + 0.03, y + 1.0, y + 1.06, z0 - 0.03, z1 + 0.03, 1); }
  function hotspot(B, lv, x, z, r, label, act) { if (B.K.small) lv = B.slv || 0; var w = toW(B, x, z); B.hot.push({ x: w.x, z: w.z, lv: lv, r: r, label: label, act: act, B: B }); }
  function post(B, lv, x, z, yaw, job, female) { B.posts.push({ lv: lv, x: x, z: z, yaw: yaw, job: job, female: female }); }
  function addTo(B, lv, L) { L.meshes().forEach(function (m) { B.levels[lv].add(m); }); }
  function cooler(B, lv, x, z, yaw) {
    var L = new Batch(), y = B.ys[lv];
    L.box("#e8e8e6", x - 0.2, x + 0.2, y, y + 1.0, z - 0.2, z + 0.2); L.cyl("water", x, y + 1.0, y + 1.45, z, 0.15, 14); L.box("#3d6fb0", x - 0.06, x + 0.06, y + 0.7, y + 0.78, z + 0.2, z + 0.24);
    addTo(B, lv, L); wall(B, x - 0.22, x + 0.22, z - 0.22, z + 0.22, lv);
    var G = LVS.Food.glass("water"); G.group.position.set(x + 0.3 * Math.sin(yaw), y + 1.0, z + 0.3 * Math.cos(yaw)); B.levels[lv].add(G.group);
    // a little stand for the glass
    var L2 = new Batch(); L2.box("#cfcfcf", x + 0.3 * Math.sin(yaw) - 0.1, x + 0.3 * Math.sin(yaw) + 0.1, y, y + 1.0, z + 0.3 * Math.cos(yaw) - 0.1, z + 0.3 * Math.cos(yaw) + 0.1); addTo(B, lv, L2);
    var g = { G: G, refillAt: 0 }; (B.glasses || (B.glasses = [])).push(g);
    hotspot(B, lv, x + 0.6 * Math.sin(yaw), z + 0.6 * Math.cos(yaw), 0.8, function () { return g.G.drunk >= 1 ? null : "🥛 DRINK WATER"; }, function () { drink(g); });
  }
  function rug(B, lv, x0, x1, z0, z1, key) { var L = new Batch(); L.box(key, x0, x1, B.ys[lv], B.ys[lv] + 0.012, z0, z1, 1.5); addTo(B, lv, L); }
  function plantPot(B, lv, x, z) { prop(B, lv, "plant", x, z, 0); }

  var FURNISH = {
    bank: function (B) {
      var I = B.I, y = B.ys[0], L = new Batch(), cx = B.coreRight, zc = I.z0 + (I.z1 - I.z0) * 0.42;
      // the counters with glass above, tellers behind them; queue posts; benches for the waiting
      counter(L, y, cx + 0.5, I.x1 - 0.4, zc - 0.35, zc + 0.35, "marble", "#2b4a7a");
      L.box("glass", cx + 0.5, I.x1 - 0.4, y + 1.06, y + 2.2, zc - 0.02, zc + 0.02); L.box("chrome", cx + 0.5, I.x1 - 0.4, y + 2.2, y + 2.26, zc - 0.04, zc + 0.04);
      var nC = Math.max(2, Math.floor((I.x1 - 0.4 - cx - 0.5) / 2.2));
      for (var i = 0; i < nC; i++) {
        var tx = cx + 0.5 + (i + 0.5) * (I.x1 - 0.9 - cx) / nC;
        L.box("#16324f", tx - 0.25, tx + 0.25, y + 2.3, y + 2.6, zc - 0.03, zc + 0.03);
        L.box("monitor", tx - 0.2, tx + 0.2, y + 1.08, y + 1.38, zc - 0.25, zc - 0.22);
        post(B, 0, tx, zc - 0.8, 0, "teller at the " + B.name, i % 2 === 0);
        hotspot(B, 0, tx, zc + 0.9, 0.9, function () { return "🏦 BANK COUNTER"; }, function () { bankPanel(false); });
      }
      wall(B, cx + 0.5, I.x1 - 0.4, zc - 0.35, zc + 0.35, 0);
      for (var q = 0; q < 4; q++) { L.cyl("chrome", cx + 1.2 + q * 1.1, y, y + 0.95, zc + 2.2, 0.04, 8); L.cyl("#9b1b2e", cx + 1.2 + q * 1.1, y + 0.95, y + 1.0, zc + 2.2, 0.06, 8); }
      L.box("#9b1b2e", cx + 1.2, cx + 1.2 + 3.3, y + 0.82, y + 0.86, zc + 2.18, zc + 2.22);
      // the manager's cabin (glass) and the vault door at the back right
      var mx0 = I.x1 - 3.6, mz1 = zc - 1.2;
      L.box("glass", mx0, mx0 + 0.05, y, y + 2.7, I.z0, mz1); L.box("glass", mx0, I.x1, y, y + 2.7, mz1 - 0.05, mz1);
      L.box("#c9a227", I.x1 - 0.12, I.x1 - 0.02, y + 0.3, y + 2.3, I.z0 + 0.6, I.z0 + 2.4);
      var vd = new THREE.CylinderGeometry(0.95, 0.95, 0.2, 28); vd.rotateZ(Math.PI / 2); vd.translate(I.x1 - 0.12, y + 1.3, I.z0 + 1.5); L.add("steel", vd);
      for (var sp = 0; sp < 6; sp++) { var sk = new THREE.BoxGeometry(0.06, 0.06, 0.6); sk.rotateX(sp * Math.PI / 3); sk.translate(I.x1 - 0.25, y + 1.3, I.z0 + 1.5); L.add("chrome", sk); }
      // the token machine and the "Welcome" by the door; a carpet up the middle
      L.box("#e5e7ea", B.doorX + 1.6, B.doorX + 2.1, y, y + 1.4, I.z1 - 1.0, I.z1 - 0.6); L.box("monitor", B.doorX + 1.62, B.doorX + 2.08, y + 1.0, y + 1.32, I.z1 - 0.59, I.z1 - 0.57);
      addTo(B, 0, L);
      rug(B, 0, B.doorX - 0.9, B.doorX + 0.9, zc + 0.5, I.z1 - 0.2, "#9b1b2e");
      prop(B, 0, "desk", I.x1 - 1.8, I.z0 + 1.3, 0); prop(B, 0, "ochair", I.x1 - 1.8, I.z0 + 0.6, 0); post(B, 0, I.x1 - 1.0, I.z0 + 0.7, -Math.PI / 2, "the bank manager", false);
      [[I.x0 + 0.6, I.z1 - 1.5], [I.x0 + 0.6, I.z1 - 3.2]].forEach(function (p) { prop(B, 0, "bench", p[0], p[1], Math.PI / 2, { col: true }); });
      plantPot(B, 0, I.x1 - 0.5, I.z1 - 0.5); plantPot(B, 0, I.x0 + 0.5, I.z1 - 0.5);
      cooler(B, 0, I.x0 + 0.5, (I.z0 + I.z1) / 2 + 1.5, Math.PI / 2);
      prop(B, 0, "clock", B.doorX, I.z0 + 0.12, 0, { y: 2.6 });
      // upstairs: loans and records, desks in rows
      var y1 = B.ys[1], L1 = new Batch();
      for (var r = 0; r < 2; r++) for (var c2 = 0; c2 < 3; c2++) { var dx = cx + 1.4 + c2 * 2.4, dz = I.z0 + 3.2 + r * 2.8; if (dx > I.x1 - 1) continue; prop(B, 1, "desk", dx, dz, Math.PI, { col: true }); prop(B, 1, "ochair", dx, dz - 0.75, 0); L1.box("monitor", dx - 0.22, dx + 0.22, y1 + 0.78, y1 + 1.1, dz - 0.05, dz - 0.02); if ((r + c2) % 2 === 0) post(B, 1, dx, dz - 0.75, Math.PI, "loan officer", (r + c2) % 4 === 0); }
      for (var s2 = 0; s2 < 4; s2++) prop(B, 1, "shelf", I.x1 - 0.4, I.z0 + 1 + s2 * 1.1, -Math.PI / 2, { col: true });
      L1.box("#2b4a7a", I.x0 + 0.3, I.x0 + 2.6, y1, y1 + 0.75, I.z1 - 1.3, I.z1 - 0.5); addTo(B, 1, L1);
      cooler(B, 1, I.x1 - 0.6, I.z1 - 0.8, -Math.PI / 2);
      // the ATM, out front where your model has it
      hotspot(B, -1, 0.59 * B.hx, B.hz * 0.62, 1.2, function () { return "🏧 ATM"; }, function () { bankPanel(true); });
    },
    restaurant: function (B) {
      var I = B.I, y = B.ys[0], L = new Batch(), cx = B.coreRight;
      // reception by the door, the kitchen pass at the back, tables laid with full plates
      counter(L, y, B.doorX + 1.6, B.doorX + 3.0, I.z1 - 2.2, I.z1 - 1.5, "#c9a227", "#1a1a1a"); post(B, 0, B.doorX + 2.3, I.z1 - 2.6, Math.PI * 0, "the head waiter at the " + B.name, false);
      wall(B, B.doorX + 1.6, B.doorX + 3.0, I.z1 - 2.2, I.z1 - 1.5, 0);
      var kz = I.z0 + 1.8;
      L.box("#2a2a2a", cx + 0.3, I.x1 - 0.2, y, y + 2.9, kz, kz + 0.15); L.box("#8c7a5a", cx + 1.2, cx + 3.4, y + 1.0, y + 2.1, kz - 0.02, kz + 0.17);
      addTo(B, 0, L); wall(B, cx + 0.3, cx + 1.2, kz, kz + 0.15, 0); wall(B, cx + 3.4, I.x1 - 0.2, kz, kz + 0.15, 0); wall(B, cx + 1.2, cx + 3.4, kz, kz + 0.15, 0);
      prop(B, 0, "stove", cx + 1.5, I.z0 + 0.5, 0); prop(B, 0, "stove", cx + 3.0, I.z0 + 0.5, 0); prop(B, 0, "shelf", I.x1 - 0.6, I.z0 + 0.6, -Math.PI / 2);
      post(B, 0, cx + 2.2, I.z0 + 1.1, Math.PI, "chef at the " + B.name, false); post(B, 0, cx + 4.2, I.z0 + 1.1, Math.PI, "cook", true);
      var menus = ["restaurant", "chinese", "restaurant", "wedding"], n = 0;
      for (var tz = kz + 1.6; tz < I.z1 - 2.6; tz += 2.5) for (var tx = cx + 1.2; tx < I.x1 - 0.9; tx += 2.6) { table(B, 0, tx, tz, { menu: menus[n++ % menus.length], price: 280, what: "dinner", cloth: "#f6f1e6", plate: "china" }); }
      for (var w = 0; w < 2; w++) post(B, 0, cx + 2 + w * 3, I.z1 - 3.0, Math.PI, "waiter", w === 1);
      plantPot(B, 0, I.x0 + 0.5, I.z1 - 0.5); plantPot(B, 0, I.x1 - 0.5, I.z1 - 0.5);
      cooler(B, 0, I.x0 + 0.5, I.z1 - 2.0, Math.PI / 2);
      for (var f = 0; f < 3; f++) prop(B, 0, "fan", cx + 2 + f * 3, (I.z0 + I.z1) / 2, 0, { y: B.fh - 0.6 });
      // upstairs: the family hall (more tables) and a private room
      var y1 = B.ys[1];
      for (var tz2 = I.z0 + 3.2; tz2 < I.z1 - 1.2; tz2 += 2.5) for (var tx2 = cx + 1.2; tx2 < I.x1 - 0.9; tx2 += 2.6) table(B, 1, tx2, tz2, { menu: menus[(n++) % menus.length], price: 280, what: "dinner", cloth: "#7a1424", plate: "china" });
      table(B, 1, I.x0 + 1.6, I.z1 - 1.6, { w: 1.6, d: 0.9, menu: "wedding", price: 350, what: "the royal thali", cloth: "#c9a227", plate: "china" });
      post(B, 1, cx + 2, I.z1 - 0.8, Math.PI, "waiter", false);
      cooler(B, 1, I.x1 - 0.5, I.z0 + 0.8, -Math.PI / 2);
    },
    sweets: function (B) {
      var I = B.I, y = B.ys[0], L = new Batch(), cx = B.coreRight;
      // the glass display counters along the front, full of sweets on steel trays
      var x0 = cx + 0.2, x1 = I.x1 - 0.2, cz = I.z1 - 1.3;
      L.box("#6b4a2e", x0, x1, y, y + 0.6, cz - 0.35, cz + 0.35); L.box("glass", x0, x1, y + 0.6, y + 1.15, cz - 0.35, cz + 0.35); L.box("#6b4a2e", x0, x1, y + 1.15, y + 1.2, cz - 0.37, cz + 0.37);
      L.box("steel", x0 + 0.05, x1 - 0.05, y + 0.6, y + 0.62, cz - 0.3, cz + 0.3);
      addTo(B, 0, L); wall(B, x0, x1, cz - 0.35, cz + 0.35, 0);
      var kinds = ["laddoo", "jalebi", "barfi", "jamun", "laddoo", "jalebi"], n = Math.floor((x1 - x0) / 0.55);
      for (var i = 0; i < n; i++) { var M = LVS.Food.meal([kinds[i % kinds.length]], { seed: i + 3 }); M.group.scale.setScalar(1.25); M.group.position.set(x0 + 0.28 + i * 0.55, y + 0.63, cz); B.levels[0].add(M.group); }
      post(B, 0, (x0 + x1) / 2, cz - 0.9, 0, "the halwai at " + B.name, false);
      prop(B, 0, "register", x1 - 0.4, cz, Math.PI, { y: 1.2 });
      hotspot(B, 0, (x0 + x1) / 2, cz + 0.8, 0.9, function () { return "🍬 BUY SWEETS · ₹60"; }, function () { buySweets(); });
      // a little table to eat them at, a water pot
      table(B, 0, I.x0 + (I.x1 - I.x0) * 0.25 + 1.2, I.z1 - 1.6, { w: 0.8, d: 0.7, menu: "sweets", price: 80, what: "a plate of sweets", seats: [[0, 1]], chair: "mono" });
      cooler(B, 0, I.x1 - 0.4, I.z0 + 0.6, -Math.PI / 2);
      // upstairs: the kitchen where the sweets are made (karahis on the stoves) and a sitting room
      var y1 = B.ys[1], L1 = new Batch();
      counter(L1, y1, cx + 0.3, I.x1 - 0.3, I.z0 + 0.3, I.z0 + 1.0, "steel", "#8a8a8a");
      for (var k = 0; k < 2; k++) { var kx = cx + 1 + k * 1.4; var kr = new THREE.SphereGeometry(0.35, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); kr.translate(kx, y1 + 1.4, I.z0 + 0.65); L1.add("black", kr); L1.cyl("#e0a51f", kx, y1 + 1.3, y1 + 1.32, I.z0 + 0.65, 0.3, 16); }
      addTo(B, 1, L1); wall(B, cx + 0.3, I.x1 - 0.3, I.z0 + 0.3, I.z0 + 1.0, 1);
      post(B, 1, cx + 1.7, I.z0 + 1.5, Math.PI, "sweet maker", false);
      table(B, 1, cx + 1.8, I.z1 - 1.4, { w: 1.0, d: 0.8, menu: "snack", price: 40, what: "samosa and chai", seats: [[0, 1], [0, -1]] });
    },
    fire: function (B) {
      var I = B.I, y = B.ys[0], L = new Batch(), cx = B.coreRight;
      // the engine bay: painted lines, a fire engine, hoses and helmets on the wall, the brass pole
      for (var b = 0; b < 2; b++) { var bx = cx + 2.6 + b * 5.2; if (bx > I.x1 - 2) continue; L.box("#f2c14e", bx - 1.8, bx - 1.7, y + 0.001, y + 0.01, I.z0 + 0.6, I.z1 - 0.4, false); L.box("#f2c14e", bx + 1.7, bx + 1.8, y + 0.001, y + 0.01, I.z0 + 0.6, I.z1 - 0.4, false); if (b === 0) prop(B, 0, "firetruck", bx, (I.z0 + I.z1) / 2, 0, { col: true }); }
      for (var h = 0; h < 6; h++) { var hx = I.x1 - 0.2, hz = I.z0 + 0.8 + h * 0.75; L.box("#d01e2a", hx - 0.12, hx, y + 1.3, y + 1.8, hz - 0.25, hz + 0.25); L.cyl("#f2c14e", hx - 0.15, y + 2.0, y + 2.18, hz, 0.14, 10); }
      L.cyl("gold", cx + 0.6, y, B.ys[1] + 0.2, I.z0 + 3.2, 0.05, 10);
      // lockers and the control room by the door
      for (var lk = 0; lk < 6; lk++) L.box(lk % 2 ? "#b8bec6" : "#a7aeb7", I.x0 + 0.2, I.x0 + 0.6, y, y + 1.9, I.z1 - 0.5 - lk * 0.5, I.z1 - 0.05 - lk * 0.5);
      addTo(B, 0, L); wall(B, I.x0 + 0.2, I.x0 + 0.6, I.z1 - 3.0, I.z1, 0);
      prop(B, 0, "desk", B.doorX - 1.6, I.z1 - 1.4, Math.PI, { col: true }); prop(B, 0, "ochair", B.doorX - 1.6, I.z1 - 0.7, Math.PI);
      var L2 = new Batch(); L2.box("monitor", B.doorX - 1.9, B.doorX - 1.3, B.ys[0] + 0.78, B.ys[0] + 1.15, I.z1 - 1.65, I.z1 - 1.62); addTo(B, 0, L2);
      post(B, 0, B.doorX - 1.6, I.z1 - 2.2, 0, "fire officer on watch", false); post(B, 0, cx + 3.5, I.z1 - 1.5, Math.PI, "firefighter", false); post(B, 0, cx + 6.5, I.z0 + 1.2, Math.PI / 2, "firefighter", true);
      hotspot(B, 0, B.doorX - 1.6, I.z1 - 2.6, 0.9, function () { return "🚒 FIRE DUTY"; }, function () { toast("🚒 You're on duty: the fire engine is out front — 🚗 ENTER VEHICLE to drive it (lights flash)", 3600); });
      cooler(B, 0, I.x0 + 0.5, I.z0 + 0.8, Math.PI / 2);
      // upstairs: the bunks, a kitchen table, a TV corner
      var y1 = B.ys[1], L1 = new Batch();
      for (var bk = 0; bk < 4; bk++) { var kx = cx + 1.2 + bk * 1.6; if (kx > I.x1 - 1) break; [0.35, 1.45].forEach(function (lift) { L1.box("#3d4a5c", kx - 0.45, kx + 0.45, y1 + lift, y1 + lift + 0.08, I.z0 + 0.2, I.z0 + 2.2); L1.box("#e8e4da", kx - 0.42, kx + 0.42, y1 + lift + 0.08, y1 + lift + 0.22, I.z0 + 0.25, I.z0 + 2.15); L1.box("#c0392b", kx - 0.42, kx + 0.42, y1 + lift + 0.12, y1 + lift + 0.24, I.z0 + 1.0, I.z0 + 2.15); });
        [[-0.45, 0.2], [0.45, 0.2], [-0.45, 2.2], [0.45, 2.2]].forEach(function (p) { L1.box("#3d4a5c", kx + p[0] - 0.03, kx + p[0] + 0.03, y1, y1 + 1.9, I.z0 + p[1] - 0.03, I.z0 + p[1] + 0.03); }); wall(B, kx - 0.45, kx + 0.45, I.z0 + 0.2, I.z0 + 2.2, 1); }
      addTo(B, 1, L1);
      table(B, 1, I.x1 - 2.2, I.z1 - 1.6, { w: 1.6, d: 0.9, menu: "home", price: 0, what: "the crew's dinner" });
      prop(B, 1, "sofa", B.doorX - 1.5, I.z1 - 1.2, Math.PI, { col: true }); prop(B, 1, "tv", B.doorX - 1.5, I.z1 - 3.2, 0);
      post(B, 1, I.x1 - 1.2, I.z1 - 0.5, Math.PI, "firefighter", false);
      cooler(B, 1, I.x0 + 0.5, I.z1 - 0.8, Math.PI / 2);
    },
    office: function (B) {
      var I = B.I, cx = B.coreRight;
      for (var lv = 0; lv < B.nFloors; lv++) {
        var y = B.ys[lv], L = new Batch();
        if (lv === 0) {
          counter(L, y, B.doorX - 1.4, B.doorX + 1.4, I.z1 - 3.4, I.z1 - 2.8, "marble", "#16324f"); wall(B, B.doorX - 1.4, B.doorX + 1.4, I.z1 - 3.4, I.z1 - 2.8, 0);
          L.box(hex(B.K.band), B.doorX - 1.6, B.doorX + 1.6, y + 2.0, y + 2.6, I.z0 + 0.05, I.z0 + 0.12);
          post(B, 0, B.doorX, I.z1 - 3.9, 0, "receptionist at " + B.name, true);
          prop(B, 0, "sofa", I.x1 - 1.4, I.z1 - 1.5, -Math.PI / 2, { col: true }); prop(B, 0, "coffee", I.x1 - 2.6, I.z1 - 1.5, 0);
          plantPot(B, 0, I.x0 + 0.5, I.z1 - 0.5); plantPot(B, 0, I.x1 - 0.5, I.z1 - 0.5);
          hotspot(B, 0, B.doorX, I.z1 - 2.3, 0.9, function () { return "🗂 ASK FOR WORK"; }, function () { toast("💼 Go up to any desk and ✋ USE it to work a shift (₹300 an hour)", 3200); });
        } else {
          // open-plan desks in rows, a meeting room at the front, the pantry
          for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++) {
            var dx = cx + 1.2 + c * 2.3, dz = I.z0 + 1.4 + r * 2.4; if (dx > I.x1 - 0.9 || dz > I.z1 - 4) continue;
            prop(B, lv, "desk", dx, dz, Math.PI, { col: true }); prop(B, lv, "ochair", dx, dz - 0.72, 0);
            L.box("monitor", dx - 0.24, dx + 0.24, y + 0.8, y + 1.14, dz - 0.06, dz - 0.03); L.box("black", dx - 0.03, dx + 0.03, y + 0.74, y + 0.8, dz - 0.05, dz);
            if ((r * 4 + c + lv) % 3 === 0) post(B, lv, dx, dz - 0.72, Math.PI, ["accountant", "software engineer", "call-centre agent"][lv % 3], (r + c + lv) % 2 === 0);
            else (function (dx, dz) { hotspot(B, lv, dx, dz - 0.9, 0.7, function () { return "💻 WORK A SHIFT · +₹300"; }, function () { work(B, lv, dx, dz - 0.72, 0, "work", 300, "You worked a shift at the desk"); }); })(dx, dz);
          }
          L.box("glass", I.x0 + 0.2, I.x0 + 4.6, y, y + 2.6, I.z1 - 3.6, I.z1 - 3.55); L.box("glass", I.x0 + 4.6, I.x0 + 4.65, y, y + 2.6, I.z1 - 3.6, I.z1 - 0.2);
          wall(B, I.x0 + 0.2, I.x0 + 3.8, I.z1 - 3.6, I.z1 - 3.55, lv); wall(B, I.x0 + 4.6, I.x0 + 4.65, I.z1 - 3.6, I.z1 - 0.2, lv);
          L.box("#ffffff", I.x0 + 1.0, I.x0 + 3.6, y + 1.0, y + 2.1, I.z1 - 0.22, I.z1 - 0.18);
          table(B, lv, I.x0 + 2.4, I.z1 - 1.8, { w: 2.4, d: 1.0, menu: null, chair: "ochair", seats: [[-0.7, 1], [0.7, 1], [-0.7, -1], [0.7, -1]] });
          cooler(B, lv, I.x1 - 0.5, I.z1 - 0.8, -Math.PI / 2);
          prop(B, lv, "clock", I.x1 - 3, I.z0 + 0.12, 0, { y: 2.4 });
        }
        addTo(B, lv, L);
      }
    },
    gym: function (B) {
      var I = B.I, cx = B.coreRight, y = B.ys[0], L = new Batch();
      // the akhara: a pit of red earth, a rope round it, gadas and mugdars, Hanuman-ji's picture
      var ax0 = cx + 0.8, ax1 = I.x1 - 1.0, az0 = I.z0 + 1.0, az1 = I.z1 - 2.0;
      L.box("mud", ax0, ax1, y - 0.05, y + 0.06, az0, az1, 2);
      [[ax0, ax1, az0 - 0.06, az0], [ax0, ax1, az1, az1 + 0.06], [ax0 - 0.06, ax0, az0, az1], [ax1, ax1 + 0.06, az0, az1]].forEach(function (r) { L.box("#c9a26a", r[0], r[1], y, y + 0.22, r[2], r[3]); });
      for (var g = 0; g < 3; g++) { var gx = I.x1 - 0.4, gz = I.z0 + 1 + g * 0.8; L.cyl("#5a3b22", gx, y, y + 0.8, gz, 0.025, 8); var hd = new THREE.SphereGeometry(0.2, 14, 10); hd.translate(gx, y + 0.95, gz); L.add("#7a5230", hd); }
      for (var m = 0; m < 2; m++) { var mx = cx + 0.5 + m * 0.6; L.cyl("#6b4a2e", mx, y, y + 0.7, I.z1 - 1.0, 0.13, 10, 0.06); }
      L.box("#e0731a", (ax0 + ax1) / 2 - 0.6, (ax0 + ax1) / 2 + 0.6, y + 1.6, y + 2.6, I.z0 + 0.05, I.z0 + 0.1);
      addTo(B, 0, L);
      post(B, 0, (ax0 + ax1) / 2 - 1, (az0 + az1) / 2, Math.PI / 2, "pehlwan (wrestler)", false); post(B, 0, (ax0 + ax1) / 2 + 1, (az0 + az1) / 2, -Math.PI / 2, "pehlwan (wrestler)", false);
      post(B, 0, B.doorX + 1.5, I.z1 - 1.2, Math.PI, "the ustad (coach)", false);
      hotspot(B, 0, (ax0 + ax1) / 2, az1 + 0.4, 1.2, function () { return "🤼 WRESTLE PRACTICE"; }, function () { work(B, 0, (ax0 + ax1) / 2, az1 - 0.6, Math.PI, null, 0, "You practised in the akhara — stronger, hungrier", { energy: -20, food: -10 }); });
      cooler(B, 0, I.x0 + 0.5, I.z1 - 1.0, Math.PI / 2);
      // upstairs: treadmills by the windows, benches, racks of dumbbells, a mirror wall
      var y1 = B.ys[1], L1 = new Batch();
      for (var t = 0; t < 4; t++) { var tx = cx + 1 + t * 1.3; if (tx > I.x1 - 1) break; L1.box("#222", tx - 0.4, tx + 0.4, y1, y1 + 0.2, I.z1 - 2.4, I.z1 - 0.8); L1.box("#444", tx - 0.35, tx + 0.35, y1 + 0.2, y1 + 0.22, I.z1 - 2.3, I.z1 - 0.9); L1.box("#333", tx - 0.38, tx - 0.33, y1, y1 + 1.3, I.z1 - 0.95, I.z1 - 0.85); L1.box("#333", tx + 0.33, tx + 0.38, y1, y1 + 1.3, I.z1 - 0.95, I.z1 - 0.85); L1.box("monitor", tx - 0.3, tx + 0.3, y1 + 1.25, y1 + 1.45, I.z1 - 0.95, I.z1 - 0.85); wall(B, tx - 0.4, tx + 0.4, I.z1 - 2.4, I.z1 - 0.8, 1);
        (function (tx) { hotspot(B, 1, tx, I.z1 - 2.8, 0.6, function () { return "🏃 RUN ON THE TREADMILL"; }, function () { work(B, 1, tx, I.z1 - 1.6, Math.PI, null, 0, "20 minutes on the treadmill — fitter, thirsty", { energy: -15, water: -15 }); }); })(tx); }
      L1.box("mirror", cx + 0.5, I.x1 - 0.5, y1 + 0.3, y1 + 2.3, I.z0 + 0.12, I.z0 + 0.16);
      for (var r2 = 0; r2 < 2; r2++) { var rx = cx + 1.5 + r2 * 3; L1.box("#2b2b2b", rx - 0.8, rx + 0.8, y1, y1 + 0.9, I.z0 + 0.4, I.z0 + 0.8); for (var d = 0; d < 6; d++) { var db = new THREE.CylinderGeometry(0.06, 0.06, 0.3, 10); db.rotateZ(Math.PI / 2); db.translate(rx - 0.6 + d * 0.24, y1 + 0.95, I.z0 + 0.6); L1.add("black", db); } wall(B, rx - 0.8, rx + 0.8, I.z0 + 0.4, I.z0 + 0.8, 1); }
      for (var bn = 0; bn < 2; bn++) { var bx = cx + 2 + bn * 3, bz = (I.z0 + I.z1) / 2; L1.box("#1d1d1d", bx - 0.15, bx + 0.15, y1 + 0.35, y1 + 0.45, bz - 0.6, bz + 0.6); L1.box("#555", bx - 0.05, bx + 0.05, y1, y1 + 0.35, bz - 0.05, bz + 0.05); L1.cyl("chrome", bx - 0.6, y1 + 1.0, y1 + 1.02, bz - 0.45, 0.02, 6); var bar = new THREE.CylinderGeometry(0.02, 0.02, 1.6, 8); bar.rotateZ(Math.PI / 2); bar.translate(bx, y1 + 0.95, bz - 0.5); L1.add("chrome", bar); [-0.7, 0.7].forEach(function (o) { var pl = new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16); pl.rotateZ(Math.PI / 2); pl.translate(bx + o, y1 + 0.95, bz - 0.5); L1.add("black", pl); }); wall(B, bx - 0.2, bx + 0.2, bz - 0.6, bz + 0.6, 1);
        (function (bx, bz) { hotspot(B, 1, bx + 0.6, bz, 0.6, function () { return "🏋 LIFT WEIGHTS"; }, function () { work(B, 1, bx, bz + 0.2, 0, null, 0, "Three sets on the bench — stronger, hungry", { energy: -18, food: -8 }); }); })(bx, bz); }
      addTo(B, 1, L1);
      rug(B, 1, cx + 0.4, I.x1 - 0.3, I.z0 + 1.2, I.z1 - 3, "rubber");
      post(B, 1, I.x1 - 1.4, (I.z0 + I.z1) / 2, -Math.PI / 2, "gym trainer", true);
      cooler(B, 1, I.x0 + 0.5, I.z1 - 0.8, Math.PI / 2);
    },
    cinema: function (B) {
      var I = B.I, cx = B.coreRight, y = B.ys[0], L = new Batch();
      // the lobby at the front: the ticket window and the snack bar; the hall behind a wall with two doors
      var hz1 = I.z1 - 5.0;
      L.box(B.K.wall ? hex(B.K.wall) : "#2b1a22", cx, I.x1, y, y + B.fh, hz1, hz1 + 0.2);
      L.box("#000", cx + 1.0, cx + 2.6, y, y + 2.4, hz1 - 0.01, hz1 + 0.21); L.box("#000", I.x1 - 2.6, I.x1 - 1.0, y, y + 2.4, hz1 - 0.01, hz1 + 0.21);
      wall(B, cx, cx + 1.0, hz1, hz1 + 0.2, 0); wall(B, cx + 2.6, I.x1 - 2.6, hz1, hz1 + 0.2, 0); wall(B, I.x1 - 1.0, I.x1, hz1, hz1 + 0.2, 0);
      counter(L, y, I.x0 + 0.4, I.x0 + 3.4, I.z1 - 2.4, I.z1 - 1.8, "#c9a227", "#6d2238"); wall(B, I.x0 + 0.4, I.x0 + 3.4, I.z1 - 2.4, I.z1 - 1.8, 0);
      post(B, 0, I.x0 + 1.9, I.z1 - 2.9, 0, "the ticket clerk at " + B.name, true);
      hotspot(B, 0, I.x0 + 1.9, I.z1 - 1.2, 0.9, function () { return "🎟 BUY POPCORN · ₹120"; }, function () { if (!pay(120)) return; var M = LVS.Food.meal("cinema"); snackHand = M; toast("🍿 Popcorn and water — find a seat in the hall", 2600); feed({ food: 15, water: 10 }); });
      counter(L, y, I.x1 - 3.4, I.x1 - 0.4, I.z1 - 2.4, I.z1 - 1.8, "steel", "#1d0b12"); wall(B, I.x1 - 3.4, I.x1 - 0.4, I.z1 - 2.4, I.z1 - 1.8, 0);
      for (var pk = 0; pk < 3; pk++) { var M2 = LVS.Food.meal(["popcorn"]); M2.group.position.set(I.x1 - 3.0 + pk * 0.4, y + 1.06, I.z1 - 2.1); B.levels[0].add(M2.group); }
      post(B, 0, I.x1 - 1.9, I.z1 - 2.9, 0, "snack-bar attendant", false);
      // posters on the lobby walls
      ["LEONIDA NIGHTS", "SUNSET EXPRESS", "DIL KI BAAT"].forEach(function (t, i) { var pg = new THREE.PlaneGeometry(1.2, 1.7); pg.translate(cx + 3.5 + i * 1.6, y + 1.8, hz1 + 0.22); var pm = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: posterTex(t, i), roughness: 0.6 })); pm.userData.noEdit = true; B.levels[0].add(pm); });
      // the hall: the screen at the back, rows of red seats rising toward you
      var sx0 = cx + 0.6, sx1 = I.x1 - 0.6, scrW = sx1 - sx0, scrH = Math.min(B.fh - 1.7, scrW * 0.45);
      var scr = new THREE.Mesh(new THREE.PlaneGeometry(scrW, scrH), screenMat()); scr.position.set((sx0 + sx1) / 2, y + 1.2 + scrH / 2, I.z0 + 0.25); scr.userData.noEdit = true; B.levels[0].add(scr); B.filmOn = 0;
      L.box("#3a0d18", sx0 - 0.3, sx1 + 0.3, y + 0.8, y + 1.2, I.z0 + 0.1, I.z0 + 0.4);
      var rowZ = [], rz = I.z0 + 3.2; while (rz < hz1 - 1.0) { rowZ.push(rz); rz += 1.1; }
      rowZ.forEach(function (z, r) {
        var ry = y + r * 0.18;
        if (r) L.box("carpetRed", sx0, sx1, y, ry, z - 0.55, z + 0.55);
        if (r) floorAt(B, sx0, sx1, z - 0.55, z + 0.55, ry, 0);
        for (var sx = sx0 + 0.5; sx < sx1 - 0.6; sx += 0.65) {
          if (Math.abs(sx - (sx0 + sx1) / 2) < 0.6) continue;     // the aisle
          L.box("#a3162a", sx - 0.26, sx + 0.26, ry + 0.38, ry + 0.48, z - 0.25, z + 0.2); L.box("#a3162a", sx - 0.26, sx + 0.26, ry + 0.45, ry + 1.0, z + 0.18, z + 0.28); L.box("#222", sx - 0.3, sx - 0.26, ry, ry + 0.65, z - 0.25, z + 0.28);
        }
        wall(B, sx0, (sx0 + sx1) / 2 - 0.6, z + 0.05, z + 0.3, 0); wall(B, (sx0 + sx1) / 2 + 0.6, sx1, z + 0.05, z + 0.3, 0);
        if (r % 2 === 0) (function (z, ry) { hotspot(B, 0, (sx0 + sx1) / 2 + 0.9, z - 0.3, 0.6, function () { return "🎬 WATCH THE FILM · ₹150"; }, function () { watch(B, (sx0 + sx1) / 2 + 0.95, z - 0.05, ry); }); })(z, ry);
      });
      addTo(B, 0, L);
      // upstairs: the balcony looking down at the screen, a projector room
      var y1 = B.ys[1], L1 = new Batch();
      for (var br = 0; br < 3; br++) { var bz = I.z1 - 1.5 - br * 1.1, by = y1 + br * 0.2; if (br) L1.box("carpetRed", cx + 0.3, I.x1 - 0.3, y1, by, bz - 0.55, bz + 0.55); for (var bx = cx + 0.8; bx < I.x1 - 0.6; bx += 0.65) { L1.box("#a3162a", bx - 0.26, bx + 0.26, by + 0.38, by + 0.48, bz - 0.2, bz + 0.25); L1.box("#a3162a", bx - 0.26, bx + 0.26, by + 0.45, by + 1.0, bz + 0.25, bz + 0.33); } }
      L1.box("steel", cx + 0.3, I.x1 - 0.3, y1 + 0.9, y1 + 0.95, I.z1 - 5.2, I.z1 - 5.1); L1.box("#3a0d18", cx + 0.3, I.x1 - 0.3, y1, y1 + 0.9, I.z1 - 5.2, I.z1 - 5.1);
      wall(B, cx + 0.3, I.x1 - 0.3, I.z1 - 5.25, I.z1 - 5.05, 1);
      addTo(B, 1, L1);
      // the balcony's floor stops where it overhangs the hall: no floor upstairs over the screen end
      post(B, 1, B.doorX + 2, I.z1 - 0.6, Math.PI, "projectionist", false);
      cooler(B, 0, I.x0 + 0.5, I.z1 - 0.6, Math.PI / 2);
    },
    library: function (B) {
      var I = B.I, cx = B.coreRight, y = B.ys[0], L = new Batch();
      // rows of shelves full of books, the librarian's desk by the door, a catalogue
      for (var r = 0; r < 4; r++) {
        var sz = I.z0 + 1.0 + r * 1.7; if (sz > I.z1 - 3.4) break;
        L.box("#5a3b22", cx + 0.6, I.x1 - 0.8, y, y + 2.2, sz - 0.25, sz + 0.25);
        var bk = new THREE.PlaneGeometry(I.x1 - 1.4 - cx, 2.0); bk.translate((cx + 0.6 + I.x1 - 0.8) / 2, y + 1.1, sz + 0.26); L.add("books", bk);
        var bk2 = new THREE.PlaneGeometry(I.x1 - 1.4 - cx, 2.0); bk2.rotateY(Math.PI); bk2.translate((cx + 0.6 + I.x1 - 0.8) / 2, y + 1.1, sz - 0.26); L.add("books", bk2);
        wall(B, cx + 0.6, I.x1 - 0.8, sz - 0.25, sz + 0.25, 0);
      }
      counter(L, y, B.doorX - 2.6, B.doorX - 0.8, I.z1 - 2.2, I.z1 - 1.6, "wood", "#5a3b22"); wall(B, B.doorX - 2.6, B.doorX - 0.8, I.z1 - 2.2, I.z1 - 1.6, 0);
      post(B, 0, B.doorX - 1.7, I.z1 - 2.7, 0, "the librarian", true);
      L.box("#7a5230", I.x1 - 1.2, I.x1 - 0.3, y, y + 1.1, I.z1 - 1.6, I.z1 - 0.6);
      addTo(B, 0, L);
      hotspot(B, 0, B.doorX - 1.7, I.z1 - 1.0, 0.9, function () { return "📚 BORROW A BOOK"; }, function () { toast("📖 You borrowed “" + ["Malgudi Days", "Godaan", "Wings of Fire", "Train to Pakistan", "The Guide"][Math.floor(Math.random() * 5)] + "” — read it upstairs", 3000); });
      // upstairs: the reading room, long tables with green lamps
      var y1 = B.ys[1], L1 = new Batch();
      for (var t = 0; t < 3; t++) {
        var tz = I.z0 + 2.4 + t * 2.4; if (tz > I.z1 - 1.2) break;
        var tx0 = cx + 0.8, tx1 = I.x1 - 0.8;
        L1.box("wood", tx0, tx1, y1 + 0.72, y1 + 0.78, tz - 0.45, tz + 0.45); L1.box("#5a3b22", tx0 + 0.05, tx0 + 0.15, y1, y1 + 0.72, tz - 0.4, tz + 0.4); L1.box("#5a3b22", tx1 - 0.15, tx1 - 0.05, y1, y1 + 0.72, tz - 0.4, tz + 0.4);
        wall(B, tx0, tx1, tz - 0.45, tz + 0.45, 1);
        for (var lx = tx0 + 0.8; lx < tx1 - 0.5; lx += 1.6) { L1.cyl("gold", lx, y1 + 0.78, y1 + 1.1, tz, 0.015, 6); var sh = new THREE.CylinderGeometry(0.06, 0.16, 0.12, 12, 1, true); sh.translate(lx, y1 + 1.12, tz); L1.add("#1f6b3a", sh); L1.box("#e8dcc0", lx - 0.15, lx + 0.15, y1 + 0.78, y1 + 0.8, tz + 0.1, tz + 0.32);
          (function (lx, tz) { prop(B, 1, "chair", lx, tz + 0.75, Math.PI); hotspot(B, 1, lx, tz + 1.05, 0.55, function () { return "📖 READ A BOOK"; }, function () { work(B, 1, lx, tz + 0.75, Math.PI, "study", 0, "You read for an hour — a little wiser", { energy: -4 }); }); })(lx, tz); }
      }
      for (var s = 0; s < 3; s++) { L1.box("#5a3b22", I.x1 - 0.5, I.x1 - 0.1, y1, y1 + 2.2, I.z0 + 0.5 + s * 1.3, I.z0 + 1.7 + s * 1.3); var b3 = new THREE.PlaneGeometry(1.2, 2.0); b3.rotateY(-Math.PI / 2); b3.translate(I.x1 - 0.51, y1 + 1.1, I.z0 + 1.1 + s * 1.3); L1.add("books", b3); }
      addTo(B, 1, L1);
      post(B, 1, I.x0 + 1.5, I.z1 - 1, Math.PI, "a student reading", true);
      cooler(B, 0, I.x0 + 0.5, I.z1 - 0.8, Math.PI / 2);
    },
    wedding: function (B) {
      var I = B.I, cx = B.coreRight, y = B.ys[0], L = new Batch();
      // the mandap at the back: four pillars, a canopy, marigold strings; the stage; rows of chairs
      var mx = (cx + I.x1) / 2, mz = I.z0 + 2.6;
      L.box("#c9a227", mx - 2.4, mx + 2.4, y, y + 0.4, mz - 2.0, mz + 2.0); floorAt(B, mx - 2.4, mx + 2.4, mz - 2.0, mz + 2.0, y + 0.4, 0);
      [[-1.9, -1.6], [1.9, -1.6], [-1.9, 1.6], [1.9, 1.6]].forEach(function (p) { L.cyl("#f4e3c1", mx + p[0], y + 0.4, y + 3.4, mz + p[1], 0.12, 12); L.cyl("gold", mx + p[0], y + 3.3, y + 3.45, mz + p[1], 0.18, 12); wall(B, mx + p[0] - 0.15, mx + p[0] + 0.15, mz + p[1] - 0.15, mz + p[1] + 0.15, 0); });
      var cp = new THREE.ConeGeometry(2.9, 1.0, 4, 1, true); cp.rotateY(Math.PI / 4); cp.translate(mx, y + 3.95, mz); L.add("#b0193f", cp);
      for (var s = 0; s < 4; s++) for (var f = 0; f < 12; f++) { var a = [-1.9, 1.9][s % 2], fx = s < 2 ? mx + a : mx - 1.9 + f * 0.345, fz = s < 2 ? mz - 1.6 + f * 0.29 : mz + (s === 2 ? -1.6 : 1.6), fl = new THREE.IcosahedronGeometry(0.07, 0); fl.translate(fx, y + 3.2 - Math.sin(f / 11 * Math.PI) * 0.35, fz); L.add(f % 2 ? "flowerY" : "#e8731a", fl); }
      L.cyl("#7a3b10", mx, y + 0.4, y + 0.7, mz, 0.35, 10, 0.25);      // the sacred fire's havan kund
      var fire = new THREE.ConeGeometry(0.15, 0.4, 8); fire.translate(mx, y + 0.9, mz); L.add("lamp", fire);
      for (var r = 0; r < 5; r++) for (var c = -3; c <= 3; c++) { if (c === 0) continue; var chx = mx + c * 0.7, chz = mz + 3.6 + r * 1.0; if (chz > I.z1 - 1.5) continue; L.box("#f6f1e8", chx - 0.22, chx + 0.22, y + 0.42, y + 0.5, chz - 0.2, chz + 0.2); L.box("#f6f1e8", chx - 0.22, chx + 0.22, y + 0.5, y + 1.05, chz + 0.18, chz + 0.24); L.box("#b0193f", chx - 0.23, chx + 0.23, y + 0.95, y + 1.0, chz + 0.17, chz + 0.25); [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.2], [0.2, 0.2]].forEach(function (p) { L.box("gold", chx + p[0] - 0.015, chx + p[0] + 0.015, y, y + 0.42, chz + p[1] - 0.015, chz + p[1] + 0.015); }); }
      // garlands of marigolds hanging at the door
      for (var g = 0; g < 10; g++) { var fl2 = new THREE.IcosahedronGeometry(0.06, 0); fl2.translate(B.doorX - 1.2 + g * 0.26, y + 2.7 - Math.sin(g / 9 * Math.PI) * 0.4, I.z1 - 0.15); L.add("#e8731a", fl2); }
      addTo(B, 0, L);
      post(B, 0, mx - 1.0, mz, Math.PI / 2, "the pandit", false); post(B, 0, B.doorX + 1.8, I.z1 - 1.2, Math.PI, "the hall manager", false);
      hotspot(B, 0, B.doorX + 1.8, I.z1 - 0.6, 0.9, function () { return "💐 BOOK THE HALL · ₹25,000"; }, function () { if (!pay(25000)) return; toast("💐 Booked! The Shubh Vivah Banquet Hall is yours for the wedding — the mandap is ready", 3600); });
      cooler(B, 0, I.x0 + 0.5, I.z1 - 0.8, Math.PI / 2);
      // upstairs: the banquet — the buffet and round tables laid for the guests
      var y1 = B.ys[1], L1 = new Batch();
      counter(L1, y1, cx + 0.5, I.x1 - 0.5, I.z0 + 0.5, I.z0 + 1.2, "#f6f1e8", "#b0193f");
      for (var bt = 0; bt < 6; bt++) { var bx = cx + 1 + bt * 1.3; if (bx > I.x1 - 0.9) break; L1.box("chrome", bx - 0.45, bx + 0.45, y1 + 1.06, y1 + 1.2, I.z0 + 0.6, I.z0 + 1.1); }
      addTo(B, 1, L1); wall(B, cx + 0.5, I.x1 - 0.5, I.z0 + 0.5, I.z0 + 1.2, 1);
      var foods = ["biryani", "chicken", "dal", "noodles", "jamun", "jalebi"];
      for (var bf = 0; bf < 6; bf++) { var bx2 = cx + 1 + bf * 1.3; if (bx2 > I.x1 - 0.9) break; var M = LVS.Food.meal([foods[bf]], { seed: bf }); M.group.scale.setScalar(2.2); M.group.position.set(bx2, y1 + 1.2, I.z0 + 0.85); B.levels[1].add(M.group); }
      post(B, 1, cx + 2.5, I.z0 + 1.7, Math.PI, "caterer", false); post(B, 1, cx + 5.5, I.z0 + 1.7, Math.PI, "caterer", true);
      for (var tz = I.z0 + 3.2; tz < I.z1 - 1.2; tz += 2.6) for (var tx = cx + 1.4; tx < I.x1 - 1.0; tx += 2.8) table(B, 1, tx, tz, { w: 1.3, d: 1.3, menu: "wedding", price: 0, what: "the wedding feast", cloth: "#f6f1e8" });
      cooler(B, 1, I.x0 + 0.5, I.z1 - 0.8, Math.PI / 2);
    },
    custom: function (B) {
      // your own model made walk-in (World Studio): a lobby downstairs, a room on every storey
      var I = B.I, cx = B.coreRight;
      for (var lv = 0; lv < B.nFloors; lv++) {
        plantPot(B, lv, I.x1 - 0.5, I.z1 - 0.5);
        prop(B, lv, "sofa", I.x1 - 1.4, (I.z0 + I.z1) / 2, -Math.PI / 2, { col: true });
        if (I.x1 - cx > 4) table(B, lv, (cx + I.x1) / 2, I.z1 - 2.0, { menu: B.K.menu || null, price: 0 });
        cooler(B, lv, I.x0 + 0.5, I.z1 - 0.8, Math.PI / 2);
      }
    }
  };
  // the dhaba: your model is the stall; outside, charpais and tables under a shamiana with lights
  function dhaba(B) {
    var hx = B.hx, hz = B.hz, y = B.y0, O = new Batch();
    var D = new THREE.Group(); D.position.y = -B.y0; B.outside.add(D);        // world heights, like a storey
    B.levels = [D]; B.ys = [y + 0.03]; B.nFloors = 1;
    // the stall's back and sides are solid; the counter along its front
    wall(B, -hx, hx, -hz, -hz + 0.5, 0); wall(B, -hx, -hx + 0.4, -hz, hz * 0.6, 0); wall(B, hx - 0.4, hx, -hz, hz * 0.6, 0); wall(B, -hx * 0.55, hx * 0.8, hz * 0.45, hz * 0.75, 0);
    // the ground in front: packed earth and a paved strip, the shamiana (a striped canopy on poles)
    var fz0 = hz + 0.2, fz1 = hz + 9.5;
    O.box("#a68a62", -hx - 1.5, hx + 1.5, y - 0.3, y + 0.03, fz0 - 1.0, fz1, 3);
    floorAt(B, -hx - 1.5, hx + 1.5, fz0 - 1.0, fz1, y + 0.03, 0);
    var cv = new THREE.PlaneGeometry(2 * hx + 2.4, fz1 - fz0 + 0.4, 8, 1); cv.rotateX(-Math.PI / 2 + 0.06); cv.translate(0, y + 3.2, (fz0 + fz1) / 2);
    var cm = new THREE.MeshStandardMaterial({ map: ctex("shamiana", 256, 64, function (g, w, h) { for (var i = 0; i < 16; i++) { g.fillStyle = i % 2 ? "#f2c14e" : "#c0392b"; g.fillRect(i * w / 16, 0, w / 16, h); } }), side: THREE.DoubleSide, roughness: 0.9 });
    var canopy = new THREE.Mesh(cv, cm); canopy.castShadow = true; canopy.userData.noEdit = true; D.add(canopy);
    [[-hx - 1.1, fz0], [hx + 1.1, fz0], [-hx - 1.1, fz1 - 0.1], [hx + 1.1, fz1 - 0.1], [0, fz1 - 0.1]].forEach(function (p) { O.cyl("#5a3b22", p[0], y, y + 3.3, p[1], 0.06, 8); var w2 = toW(B, p[0], p[1]); B.cap.cols.push(PH().addCircle(w2.x, w2.z, 0.12)); });
    // string lights along the edges
    for (var s = 0; s < 2; s++) for (var i = 0; i < 18; i++) { var t = i / 17, bx = -hx - 1.1 + t * (2 * hx + 2.2), bz = s ? fz1 - 0.15 : fz0 + 0.05, bl = new THREE.SphereGeometry(0.045, 6, 4); bl.translate(bx, y + 3.0 - Math.sin(t * Math.PI) * 0.35, bz); O.add(["lamp", "flowerY", "flowerR"][i % 3], bl); }
    // a tandoor and a chai stove by the stall
    O.cyl("#8c4a2a", hx + 0.9, y, y + 0.9, hz - 0.3, 0.42, 14, 0.34); O.cyl("#2a1a12", hx + 0.9, y + 0.9, y + 0.92, hz - 0.3, 0.3, 14);
    var w3 = toW(B, hx + 0.9, hz - 0.3); B.cap.cols.push(PH().addCircle(w3.x, w3.z, 0.45));
    O.meshes().forEach(function (m) { D.add(m); });
    // seats: charpais (woven cots) with a low table, and tables with plastic chairs — plates on all of them
    var C = new Batch();
    [[-hx * 0.55, fz0 + 2.0], [hx * 0.55, fz0 + 2.0]].forEach(function (p, i) {
      C.box("#6b4a2e", p[0] - 0.95, p[0] + 0.95, y + 0.38, y + 0.46, p[1] - 0.5, p[1] + 0.5);
      var weave = new THREE.PlaneGeometry(1.8, 0.9); weave.rotateX(-Math.PI / 2); weave.translate(p[0], y + 0.465, p[1]); C.add("#d9c08a", weave);
      [[-0.9, -0.45], [0.9, -0.45], [-0.9, 0.45], [0.9, 0.45]].forEach(function (q) { C.box("#5a3b22", p[0] + q[0] - 0.04, p[0] + q[0] + 0.04, y, y + 0.46, p[1] + q[1] - 0.04, p[1] + q[1] + 0.04); });
      wall(B, p[0] - 0.95, p[0] + 0.95, p[1] - 0.5, p[1] + 0.5, 0);
      var M = LVS.Food.meal("dhaba", { seed: 11 + i }); M.group.position.set(p[0], y + 0.47, p[1]); D.add(M.group);
      var meal = { M: M, refillAt: 0 }; B.meals.push(meal);
      hotspot(B, 0, p[0], p[1] + 0.9, 0.8, function () { return meal.M.empty() ? null : "🍽 EAT · ₹90"; }, function () { eat(B, 0, p[0], p[1] + 0.35, Math.PI, meal, 90, "roti, dal and chicken karahi", 0.47); });
    });
    C.meshes().forEach(function (m) { D.add(m); });
    [[-hx * 0.5, fz0 + 5.2], [hx * 0.5, fz0 + 5.2], [0, fz0 + 7.6]].forEach(function (p, i) { table(B, 0, p[0], p[1], { w: 1.1, d: 0.8, menu: i === 2 ? "snack" : "dhaba", price: i === 2 ? 30 : 90, what: i === 2 ? "samosa and chai" : "roti, dal and chicken karahi", chair: "mono", cloth: "#e7e2d4" }); });
    post(B, 0, -hx * 0.2, -hz + 1.6, 0, "the cook at the " + B.name, false);
    post(B, 0, hx * 0.4, hz + 1.0, Math.PI, "chai-wala", false);
    hotspot(B, 0, hx * 0.4, hz + 1.8, 0.8, function () { return "☕ CHAI · ₹15"; }, function () { if (!pay(15)) return; feed({ water: 15, energy: 8 }); toast("☕ A cutting chai — hot and sweet", 2000); });
    B.I = { x0: -hx, x1: hx, z0: -hz, z1: hz };
  }

  /* ---------------- money (yours: the 💵 cash in the corner; the bank keeps the rest) ---------------- */
  var BANK = "lvs-bank-v1";
  function acct() { var a; try { a = JSON.parse(localStorage.getItem(BANK) || "null"); } catch (e) { a = null; } return a || { bal: 0, loan: 0, fd: 0, fdDay: 0, day: 0, log: [] }; }
  function saveAcct(a) { a.log = a.log.slice(-12); localStorage.setItem(BANK, JSON.stringify(a)); }
  function cashPill() { var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + Math.round(st.cash || 0).toLocaleString(); }
  function pay(n) { if (!n) return true; if ((st.cash || 0) < n) { toast("💵 Not enough cash (₹" + n + ") — the 🏧 ATM at the bank has your savings", 2600); return false; } st.cash -= n; cashPill(); return true; }
  function today() { var C = LVS.Population && LVS.Population.clock; return C ? (C.day || 0) : 0; }
  function interest(a) {
    var d = today(); if (!a.day) a.day = d;
    while (a.day < d) { a.day++; a.bal = Math.round(a.bal * 1.002); a.loan = Math.round(a.loan * 1.004); if (a.fd && d >= a.fdDay) { a.bal += Math.round(a.fd * 1.06); a.log.push("FD matured +₹" + Math.round(a.fd * 1.06)); a.fd = 0; } }
  }
  function bankPanel(atm) {
    if (!panel) {
      panel = document.createElement("div"); panel.id = "civic-panel";
      panel.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:3950;width:min(340px,92vw);max-height:80vh;overflow:auto;padding:12px 14px;border-radius:16px;background:rgba(14,22,38,0.96);border:1px solid rgba(120,170,255,0.4);color:#fff;font:13px system-ui;box-shadow:0 10px 30px rgba(0,0,0,0.6)";
      ["pointerdown", "touchstart", "keydown", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      panel.addEventListener("click", function (e) { var b = e.target.closest("[data-b]"); if (b) bankDo(b.dataset.b, +b.dataset.n || 0); });
      document.body.appendChild(panel);
    }
    panel.dataset.atm = atm ? "1" : ""; renderBank(); panel.style.display = "block";
  }
  function renderBank() {
    var a = acct(); interest(a); saveAcct(a);
    var atm = !!panel.dataset.atm, B = "margin:3px;padding:8px 10px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:rgba(43,74,122,0.95);color:#fff;font:700 12px system-ui;cursor:pointer;";
    var h = '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:15px">' + (atm ? "🏧 ATM — Navadweep Co-op Bank" : "🏦 Navadweep Co-operative Bank") + '</b><button data-b="close" style="' + B + 'background:#444">✕</button></div>';
    h += '<div style="margin:8px 0;padding:8px;border-radius:10px;background:rgba(255,255,255,0.07)">💵 Cash on you: <b>₹' + Math.round(st.cash || 0).toLocaleString() + '</b><br>🏦 Savings account: <b>₹' + a.bal.toLocaleString() + '</b> <span style="opacity:.6;font-size:11px">(0.2% a day)</span>' +
      (a.fd ? '<br>🔒 Fixed deposit: <b>₹' + a.fd.toLocaleString() + '</b> <span style="opacity:.6;font-size:11px">matures day ' + a.fdDay + ', +6%</span>' : "") + (a.loan ? '<br>📄 Loan to repay: <b style="color:#ff9a9a">₹' + a.loan.toLocaleString() + '</b>' : "") + '</div>';
    h += '<div>Withdraw ' + [500, 2000, 5000].map(function (n) { return '<button data-b="out" data-n="' + n + '" style="' + B + '">₹' + n.toLocaleString() + '</button>'; }).join("") + '</div>';
    h += '<div>Deposit ' + [500, 2000].map(function (n) { return '<button data-b="in" data-n="' + n + '" style="' + B + '">₹' + n.toLocaleString() + '</button>'; }).join("") + '<button data-b="in" data-n="-1" style="' + B + '">All my cash</button></div>';
    if (!atm) {
      h += '<div style="margin-top:6px">Fixed deposit (6% in 3 days) <button data-b="fd" data-n="5000" style="' + B + '">₹5,000</button><button data-b="fd" data-n="20000" style="' + B + '">₹20,000</button></div>';
      h += '<div>Loan (0.4% a day) <button data-b="loan" data-n="10000" style="' + B + '">Take ₹10,000</button><button data-b="repay" style="' + B + '">Repay</button></div>';
    }
    h += '<div style="margin-top:8px;font-size:11px;opacity:.75"><b>Mini statement</b><br>' + (a.log.length ? a.log.slice(-6).reverse().join("<br>") : "No transactions yet") + '</div>';
    panel.innerHTML = h;
  }
  function bankDo(b, n) {
    var a = acct(); interest(a);
    if (b === "close") { panel.style.display = "none"; return; }
    if (b === "out") { if (a.bal < n) { toast("Not enough in the account"); return; } a.bal -= n; st.cash = (st.cash || 0) + n; a.log.push("Day " + today() + " withdrew ₹" + n); }
    if (b === "in") { var amt = n < 0 ? Math.floor(st.cash || 0) : n; if (!amt || (st.cash || 0) < amt) { toast("Not that much cash on you"); return; } st.cash -= amt; a.bal += amt; a.log.push("Day " + today() + " deposited ₹" + amt); }
    if (b === "fd") { if (a.fd) { toast("You already have a fixed deposit"); return; } if (a.bal < n) { toast("Put the money in the account first"); return; } a.bal -= n; a.fd = n; a.fdDay = today() + 3; a.log.push("Day " + today() + " FD ₹" + n); }
    if (b === "loan") { if (a.loan) { toast("Repay the loan you have first"); return; } a.loan = Math.round(n * 1.02); st.cash = (st.cash || 0) + n; a.log.push("Day " + today() + " loan ₹" + n); }
    if (b === "repay") { if (!a.loan) { toast("No loan to repay"); return; } var r = Math.min(a.loan, Math.floor(st.cash || 0) + a.bal); var fromCash = Math.min(r, Math.floor(st.cash || 0)); st.cash -= fromCash; a.bal -= r - fromCash; a.loan -= r; a.log.push("Day " + today() + " repaid ₹" + r); if (a.loan) toast("Part repaid — ₹" + a.loan + " still owed"); }
    saveAcct(a); cashPill(); renderBank();
    if (LVS.Audio && LVS.Audio.click) try { LVS.Audio.click(); } catch (e) {}
  }

  /* ---------------- doing things: eating, drinking, a film, a shift ---------------- */
  var snackHand = null;
  function feed(d) {
    var R = st.player && st.player.resident, S = LVS.Society;
    if (R && S && S.needsOf) { var n = S.needsOf(R); for (var k in d) if (n[k] !== undefined) n[k] = Math.max(0, Math.min(100, n[k] + d[k])); }
  }
  function sitPlayer(x, z, y, yaw, seatH, pose) { var p = st.player; seat = { x: x, z: z, y: y, yaw: yaw, h: seatH || 0.45, pose: pose || "eat", t: 0 }; p.x = x; p.z = z; p.y = y; p.yaw = yaw; return seat; }
  function eat(B, lv, x, z, yaw, meal, price, what, seatY) {
    if (seat) return;
    if (!pay(price)) return;
    var s = sitPlayer(toW(B, x, z).x, toW(B, x, z).z, (lv >= 0 ? B.ys[lv] : B.y0), yaw + B.yaw, seatY || 0.45, "eat");
    s.dur = 16; s.meal = meal; s.what = what;
    s.done = function () { feed({ food: 60, water: 25 }); toast("😋 That was good — " + what + (price ? " (₹" + price + ")" : ""), 2600); meal.refillAt = 45; };
    toast("🍽 Eating " + what + "… (move to get up)", 2000);
  }
  function drink(g) { if (seat) return; var s = sitPlayer(st.player.x, st.player.z, st.player.y, st.player.yaw, 0, null); s.dur = 4; s.glass = g; s.stand = true; s.done = function () { feed({ water: 35 }); toast("🥛 Ahh — a cool glass of water", 1800); g.refillAt = 30; }; }
  function work(B, lv, x, z, yaw, pose, pay2, msg, needs) {
    if (seat) return;
    var w = toW(B, x, z), s = sitPlayer(w.x, w.z, B.ys[lv], yaw + B.yaw, pose ? 0.45 : 0, pose);
    s.dur = pose ? 12 : 8; s.stand = !pose;
    s.done = function () { if (pay2) { st.cash = (st.cash || 0) + pay2; cashPill(); } if (needs) feed(needs); toast((pose === "work" || pay2 ? "💼 " : "💪 ") + msg + (pay2 ? " — +₹" + pay2 : ""), 2600); };
  }
  function watch(B, x, z, y) {
    if (seat) return;
    if (!pay(150)) return;
    var w = toW(B, x, z), s = sitPlayer(w.x, w.z, y, B.yaw + Math.PI, 0.45, "tv");
    s.dur = 24; s.film = B; B.filmOn = 24;
    s.done = function () { feed({ energy: 10 }); toast("🎬 What a film! " + ["Leonida Nights", "Sunset Express", "Dil Ki Baat"][Math.floor(Math.random() * 3)] + " — ⭐⭐⭐⭐", 2600); };
    toast("🎬 The lights go down… (move to leave)", 2000);
  }
  /* a plate or a glass on its own (🏗 World Studio puts them anywhere): ✋ eat it or drink it, standing */
  var free = [];
  function spot(o) {
    var S = { x: o.x, z: o.z, lv: o.lv || 0, r: o.r || 1, refillAt: 0, F: o.F, glass: o.glass };
    S.label = function () { if (S.glass ? S.F.drunk >= 1 : S.F.empty()) return null; return S.glass ? "🥛 DRINK" : "🍽 EAT · " + (o.what || "the food"); };
    S.act = function () {
      if (seat) return;
      var p = st.player, s2 = sitPlayer(p.x, p.z, p.y, Math.atan2(S.x - p.x, S.z - p.z), 0, null);
      s2.stand = true; s2.dur = S.glass ? 4 : 10;
      if (S.glass) s2.glass = { G: S.F }; else s2.meal = { M: S.F };
      s2.done = function () { feed(S.glass ? { water: 30 } : { food: 45, water: 10 }); toast(S.glass ? "🥛 Ahh — that's better" : "😋 All gone — " + (o.what || "lovely"), 2000); S.refillAt = 40; };
    };
    free.push(S); return S;
  }
  /* other modules' usable things (🪑 the city's chairs, sofas, benches, beds, 🚽 toilets, 🚿 showers,
     🍎 the fruit stalls…): each provider gives the nearest one to you as { d, label, act } */
  var providers = [];
  function provide(f) { providers.push(f); }
  // sit, lie or stand at something for a while (or until you move / press GET UP when dur is Infinity)
  function useAt(o) {
    if (seat) return null;
    var s2 = sitPlayer(o.x, o.z, o.y, o.yaw, o.h || 0, o.pose || null);
    if (!o.pose) s2.pose = null;
    s2.dur = o.dur || Infinity; s2.stand = !o.h; s2.done = o.done || null;
    if (o.msg) toast(o.msg, 1800);
    return s2;
  }
  function unspot(S) { var i = free.indexOf(S); if (i >= 0) free.splice(i, 1); if (seat && (seat.meal && seat.meal.M === S.F || seat.glass && seat.glass.G === S.F)) seat = null; }
  function buySweets() { if (!pay(60)) return; feed({ food: 20 }); toast("🍬 A box of laddoos and kaju barfi — ₹60", 2200); }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 2400); }

  // the cinema's film: a little animated picture on the screen
  var screenCanvas = null, screenTex = null, screenT = 0;
  function screenMat() {
    if (!screenCanvas) { screenCanvas = document.createElement("canvas"); screenCanvas.width = 256; screenCanvas.height = 112; screenTex = new THREE.CanvasTexture(screenCanvas); screenTex.colorSpace = THREE.SRGBColorSpace; drawFilm(0); }
    return new THREE.MeshBasicMaterial({ map: screenTex });
  }
  function drawFilm(t) {
    var g = screenCanvas.getContext("2d"), W = 256, H = 112, sc = Math.floor(t / 6) % 3;
    var sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, ["#1b2a6b", "#f07a3a", "#0b0b1a"][sc]); sky.addColorStop(1, ["#f2a65a", "#f9d27a", "#3a1a5a"][sc]); g.fillStyle = sky; g.fillRect(0, 0, W, H);
    g.fillStyle = ["#ffd27a", "#fff3c0", "#ffffff"][sc]; g.beginPath(); g.arc(200 - (t * 4) % 60, 40 + Math.sin(t) * 3, sc === 2 ? 8 : 16, 0, 7); g.fill();
    g.fillStyle = "#111"; g.fillRect(0, 84, W, 28);
    for (var i = 0; i < 9; i++) { var bh = 20 + ((i * 37) % 40); g.fillRect(((i * 34 - t * 18) % (W + 40) + W + 40) % (W + 40) - 30, 84 - bh, 22, bh); }
    var cx = 128 + Math.sin(t * 0.8) * 60; g.fillStyle = "#e0457b"; g.fillRect(cx - 14, 76, 28, 9); g.fillStyle = "#222"; g.beginPath(); g.arc(cx - 8, 86, 3.2, 0, 7); g.arc(cx + 8, 86, 3.2, 0, 7); g.fill();
    if (t % 6 < 2.2) { g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(40, 92, 176, 16); g.fillStyle = "#fff"; g.font = "bold 11px system-ui"; g.textAlign = "center"; g.fillText(["“Yeh shehar kabhi nahi sota…”", "“Chalo, samundar ke paar!”", "LEONIDA NIGHTS — THE END"][sc], 128, 104); }
    screenTex.needsUpdate = true;
  }
  function posterTex(title, i) {
    return ctex("poster" + i, 128, 180, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, ["#e0457b", "#1b6b8c", "#c9a227"][i]); gr.addColorStop(1, "#120a1a"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,0.85)"; g.beginPath(); g.arc(w / 2, h * 0.42, 30, 0, 7); g.fill(); g.fillStyle = "#120a1a"; g.fillRect(w / 2 - 12, h * 0.42 + 14, 24, 40);
      g.fillStyle = "#fff"; g.font = "bold 14px system-ui"; g.textAlign = "center"; g.fillText(title, w / 2, h - 30); g.font = "9px system-ui"; g.fillText("NOW SHOWING", w / 2, h - 14);
    }, false);
  }

  /* ---------------- the ✋ USE button ---------------- */
  function ensureBtn() {
    if (useBtn) return useBtn;
    useBtn = document.getElementById("btn-use");
    if (!useBtn) {
      useBtn = document.createElement("button"); useBtn.id = "btn-use"; useBtn.type = "button"; useBtn.style.display = "none";
      var car = document.getElementById("btn-board") || document.getElementById("btn-car");
      if (car && car.parentNode) car.parentNode.insertBefore(useBtn, car); else document.body.appendChild(useBtn);
    }
    useBtn.addEventListener("click", function (e) { e.stopPropagation(); use(); });
    ["pointerdown", "touchstart"].forEach(function (ev) { useBtn.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    return useBtn;
  }
  function use() { if (seat) { stand("You got up"); return true; } if (!hot) return false; hot.act(); return true; }
  function stand(msg) { seat = null; if (msg) toast(msg, 1200); }

  /* ---------------- every frame ---------------- */
  function inside(B, x, z, y) {
    if (!B.I || B.K.open) return false;
    var r = rectW(B, B.I.x0 - 0.1, B.I.x1 + 0.1, B.I.z0 - 0.1, B.I.z1 + 0.25);
    return x > r[0] && x < r[1] && z > r[2] && z < r[3] && y > B.ys[0] - 1.5 && y < B.ys[B.nFloors - 1] + B.fh + 1;
  }
  var cur = null, staffAcc = 0;
  function update(dt) {
    if (!st || (!all.length && !free.length && !seat && !providers.length)) { if (useBtn && useBtn.style.display !== "none") useBtn.style.display = "none"; return; }
    var p = st.player, px = p.inVehicle ? p.inVehicle.mesh.position.x : p.x, pz = p.inVehicle ? p.inVehicle.mesh.position.z : p.z, cam = st.camera.position;
    // which building you're in, and what shows: upstairs lifts away above your storey
    var inB = null;
    if (!p.inVehicle) for (var i = 0; i < all.length; i++) if (inside(all[i], p.x, p.z, p.y)) { inB = all[i]; break; }
    cur = inB;
    all.forEach(function (B) {
      var d = Math.hypot(B.x - cam.x, B.z - cam.z), near = d < 70 + Math.max(B.hx, B.hz);
      B.group.visible = d < 900;
      if (B.shell) B.shell.visible = B !== inB;
      B.inner.visible = near;
      B.outside.visible = d < 220;
      var lv = B === inB ? (p.lv || 0) : 99;
      B.levels.forEach(function (L, k) { if (L !== B.outside) L.visible = near && k <= lv; });
      if (B.roofG) B.roofG.visible = B !== inB;
      if (B.ceils) B.ceils.forEach(function (Cg, k) { Cg.visible = B === inB && k === lv && st.camMode !== 3; });
      // the film plays while someone watches (and a little loop the rest of the time)
      if (B.filmOn !== undefined && near) { screenT += dt; if (screenT > 0.12) { drawFilm(performance.now() / 1000); screenT = 0; } }
      // plates and glasses come back full
      if (near) B.meals.forEach(function (m) { if (m.refillAt > 0) { m.refillAt -= dt; if (m.refillAt <= 0) { m.refillAt = 0; m.M.refill(); } } });
    });
    coolersRefill(dt);
    free.forEach(function (S) { if (S.refillAt > 0) { S.refillAt -= dt; if (S.refillAt <= 0) { S.refillAt = 0; if (S.glass) S.F.drink(0); else S.F.refill(); } } });
    // staff at their posts, near you
    staffAcc += dt;
    if (staffAcc > 1) { staffAcc = 0; all.forEach(function (B) { if (!B.staffed && Math.hypot(B.x - px, B.z - pz) < 60) spawnStaff(B); }); }
    all.forEach(function (B) { if (B.inner.visible || B.K.open) B.staff.forEach(function (h) { if (h.root.visible !== false && h.parent && h.parent.visible) h.mixer.update(dt); }); });
    // sitting: you stay in your seat, posed, the plate empties
    if (seat) {
      if (p.inVehicle || Math.hypot(p.x - seat.x, p.z - seat.z) > 1.5 || st.joyX * st.joyX + st.joyY * st.joyY > 0.05 || st.keys.KeyW || st.keys.KeyA || st.keys.KeyS || st.keys.KeyD) { stand(seat.meal && !seat.meal.M.empty() ? "You left the rest" : null); }
      else {
        seat.t += dt;
        var k = Math.min(1, seat.t / seat.dur);
        p.x = seat.x; p.z = seat.z; p.y = seat.y; p.yaw = seat.yaw; p.vy = 0; p.onGround = true;
        if (p.root) { p.root.position.set(p.x, p.y, p.z); p.root.rotation.y = p.yaw; }
        if (seat.meal) { seat.meal.M.set(k); seat.meal.M.drink(Math.max(0, k * 1.2 - 0.2)); }
        if (seat.glass) seat.glass.G.drink(k);
        if (seat.pose && p.rig && !p.humanRig && LVS.Population && LVS.Population.rideClip) {
          var clips = LVS.Population.rideClip(p.rig, p.root.scale.y, seat.pose === "work" ? "study" : seat.pose, seat.h);
          if (clips) LVS.Animator.update(p.rig, "pose", st.elapsed, p.restPose, clips);
        }
        if (k >= 1) { var s = seat; seat = null; if (s.done) s.done(); }
      }
    }
    // the nearest thing to use
    hotAcc += dt;
    if (hotAcc > 0.2) {
      hotAcc = 0; hot = null;
      if (!p.inVehicle) {
        var best = 1e9;
        all.forEach(function (B) {
          if (Math.hypot(B.x - p.x, B.z - p.z) > Math.max(B.hx, B.hz) + 12) return;
          B.hot.forEach(function (h) {
            var hlv = h.lv < 0 ? 0 : h.lv; if ((p.lv || 0) !== hlv) return;
            var d2 = Math.hypot(h.x - p.x, h.z - p.z); if (d2 > h.r || d2 >= best) return;
            var lab = h.label(); if (!lab) return; best = d2; hot = { act: h.act, label: lab };
          });
        });
        free.forEach(function (h) {
          if ((p.lv || 0) !== h.lv) return;
          var d2 = Math.hypot(h.x - p.x, h.z - p.z); if (d2 > h.r || d2 >= best) return;
          var lab = h.label(); if (!lab) return; best = d2; hot = { act: h.act, label: lab };
        });
        providers.forEach(function (f) {
          var h; try { h = f(p, best); } catch (e) { h = null; }
          if (h && h.d < best && h.label) { best = h.d; hot = { act: h.act, label: h.label }; }
        });
      }
      var b = ensureBtn();
      var txt = seat ? "🚶 GET UP" : hot ? hot.label : null;
      if (txt) { b.textContent = "✋ " + txt.replace(/^✋ /, ""); b.style.display = ""; } else b.style.display = "none";
      if (hot && !seat && !st._useHint && window.matchMedia && window.matchMedia("(pointer:fine)").matches) { st._useHint = true; toast("Press U to use", 1600); }
    }
  }
  function coolersRefill(dt) { all.forEach(function (B) { (B.glasses || []).forEach(function (g) { if (g.refillAt > 0) { g.refillAt -= dt; if (g.refillAt <= 0) { g.refillAt = 0; g.G.drink(0); } } }); }); }
  function spawnStaff(B) {
    B.staffed = true;
    if (!LVS.Pedestrians || !LVS.Pedestrians.clonePerson) return;
    B.posts.forEach(function (q, i) {
      LVS.Pedestrians.clonePerson(B.id * 7 + i * 3, !!q.female).then(function (h) {
        if (!h || B.dead) return;
        var par = B.levels[q.lv] || B.levels[0], y = B.ys[q.lv] !== undefined ? B.ys[q.lv] : B.ys[0];      // storeys are at world heights
        h.root.position.set(q.x, y, q.z); h.root.rotation.y = q.yaw || 0;
        if (h.actions && h.actions.idle) { h.actions.idle.play(); h.actions.idle.time = Math.random() * 3; }
        h.root.traverse(function (o) { o.userData.noEdit = true; });
        par.add(h.root); B.staff.push({ root: h.root, mixer: h.mixer, parent: par });
      });
    });
  }

  /* ---------------- for the rest of the game ---------------- */
  function init(state) { st = state; }
  function has(role) { return all.some(function (B) { return B.K.role === role || B.kind === role; }); }
  function names() { return all.map(function (B) { return B.name + " " + B.K.role; }).join(" "); }
  return {
    init: init, update: update, make: make, unmake: unmake, spot: spot, unspot: unspot, KINDS: KINDS, DEFAULTS: DEFAULTS, has: has, names: names, use: use,
    indoor: function () { return cur; }, seated: function () { return !!seat; }, provide: provide, useAt: useAt, feed: function (d) { feed(d); }, pay: function (n) { return pay(n); }, list: function () { return all; },
    claims: function (i) { return DEFAULTS.some(function (d) { return d.plot === i; }); },
    PROPS: Object.keys(PROPS).filter(function (k) { return k !== "firetruck"; }), propModel: function (name) { return propLoad(name).then(function (p) { return p ? p.clone(true) : null; }); },
    _bank: bankPanel, _acct: acct, _eatAt: function (B, i) { var h = B.hot[i]; if (h) h.act(); }
  };
})();
