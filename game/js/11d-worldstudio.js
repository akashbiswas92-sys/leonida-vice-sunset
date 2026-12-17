/* =========================================================================
   LVS.WorldStudio — build your own world (🎛 Studios → 🏗 World Studio)
   - a library: trees, palms, pines, bushes, rocks; apartment blocks with a
     shop, village houses, glass office towers, tech-park blocks, paving;
     the game's own models (bus, police jeep, auto, fuel station, LIC, the
     business tower, bench...) and YOUR uploads (.glb / .gltf): buildings,
     houses, vehicles, street pavement, anything
   - place it in front of you, move / turn / resize / raise it, or delete it
   - tag it for the people of the world: a name, what it is (category),
     its role in the city (home, shop, office, school, police, bus...) and
     a description. The residents' minds are told about every tagged thing
     (js/06k-brain.js), and the map and "where am I" use its name.
   - saved on this device: placements in localStorage, your uploaded files
     in IndexedDB ("lvs-world")
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.WorldStudio = (function () {
  var st = null, panel = null, open = false, items = [], sel = null, loaded = false, step = 1;
  var STORE = "lvs-world-v1", FILES = "lvs-world-files";
  var CATS = { land: "⛰ Land", environment: "🌳 Environment", building: "🏢 Building", house: "🏠 House", vehicle: "🚗 Vehicle", pavement: "🧱 Street & pavement", prop: "🪑 Prop", interior: "🍽 Interior & food" };
  var ROLES = ["", "home", "apartment block", "village house", "shop", "market", "restaurant", "tea stall", "office", "tech park", "bank", "school", "college", "hospital", "clinic",
    "police station", "fire station", "temple", "mosque", "church", "gurudwara", "factory", "warehouse", "hotel", "cinema", "mall", "gym", "park", "playground", "bus stop",
    "railway station", "fuel station", "parking", "city bus", "police car", "taxi", "private car", "auto-rickshaw", "truck", "bike", "boat", "road", "footpath", "decoration", "landmark", "farm", "well"];
  // the library: built-in kinds
  var LIB = [
    { id: "tree", name: "Broadleaf tree", cat: "environment", kind: "plant", proto: "tree" },
    { id: "palm", name: "Coconut palm", cat: "environment", kind: "plant", proto: "palm" },
    { id: "pine", name: "Pine", cat: "environment", kind: "plant", proto: "pine" },
    { id: "bush", name: "Bush", cat: "environment", kind: "plant", proto: "bush" },
    { id: "rock", name: "Rock", cat: "environment", kind: "plant", proto: "rock" },
    { id: "grass", name: "Grass clump", cat: "environment", kind: "plant", proto: "grass" },
    { id: "meadow", name: "Wild meadow grass", cat: "environment", kind: "plant", proto: "dry" },
    { id: "fern", name: "Fern", cat: "environment", kind: "plant", proto: "fern" },
    // 🪨 broken stone, the same as the seafront's and the road cuttings' (js/03r-terrain.js)
    { id: "boulder", name: "🪨 Broken boulder", cat: "environment", kind: "stone", v: "boulder", role: "decoration" },
    { id: "slab", name: "🪨 Flat rock slab", cat: "environment", kind: "stone", v: "slab", role: "decoration" },
    { id: "rockpile", name: "🪨 Rock pile", cat: "environment", kind: "stone", v: "pile", role: "decoration" },
    { id: "tetrapod", name: "Tetrapod (sea defence)", cat: "environment", kind: "tetra", role: "decoration" },
    { id: "barrier", name: "🚧 Crash barrier (3 m, striped)", cat: "pavement", kind: "barrier", role: "road" },
    { id: "scan-tree", name: "Rain tree (scanned)", cat: "environment", kind: "glb", url: "assets/world/tree.glb", size: 9, fitH: true },
    { id: "apt", name: "Apartment block + shop", cat: "building", kind: "build", b: "apartment", w: 14, d: 12, floors: 5, role: "apartment block" },
    { id: "apt-s", name: "Small apartment + shop", cat: "building", kind: "build", b: "apartment", w: 10, d: 10, floors: 3, role: "apartment block" },
    { id: "flats", name: "Block of flats (walk in, every floor)", cat: "building", kind: "build", b: "flats", w: 13, d: 12, floors: 5, role: "apartment block" },
    { id: "flats-s", name: "Small block of flats (3 floors)", cat: "building", kind: "build", b: "flats", w: 10, d: 10, floors: 3, role: "apartment block" },
    { id: "glass", name: "Glass office tower", cat: "building", kind: "build", b: "glass", w: 18, d: 18, floors: 14, role: "office" },
    { id: "park", name: "Tech-park block", cat: "building", kind: "build", b: "park", w: 26, d: 26, floors: 5, role: "tech park" },
    { id: "house-t", name: "Village house (tiled roof)", cat: "house", kind: "build", b: "house", w: 5.5, d: 6, tiled: true, role: "village house" },
    { id: "house-f", name: "Village house (flat roof)", cat: "house", kind: "build", b: "house", w: 5.5, d: 6, tiled: false, role: "village house" },
    { id: "paving", name: "Paving (4 x 4 m)", cat: "pavement", kind: "build", b: "paving", w: 4, d: 4, role: "footpath" },
    { id: "paving-l", name: "Paved square (12 x 12 m)", cat: "pavement", kind: "build", b: "paving", w: 12, d: 12, role: "footpath" },
    { id: "lic", name: "LIC headquarters", cat: "building", kind: "glb", url: "assets/world/lic.glb", size: 26, role: "office" },
    { id: "biz", name: "Business tower", cat: "building", kind: "glb", url: "assets/world/business.glb", size: 26, role: "office" },
    { id: "fuel", name: "Fuel station", cat: "building", kind: "glb", url: "assets/world/fuel.glb", size: 20, role: "fuel station" },
    { id: "bus", name: "City bus", cat: "vehicle", kind: "glb", url: "assets/world/bus.glb", size: 10.6, role: "city bus" },
    { id: "jeep", name: "Police jeep", cat: "vehicle", kind: "glb", url: "assets/world/police.glb", size: 4.4, role: "police car" },
    { id: "auto", name: "Auto-rickshaw", cat: "vehicle", kind: "glb", url: "assets/world/auto.glb", size: 2.7, role: "auto-rickshaw" },
    { id: "bench", name: "Wooden bench", cat: "prop", kind: "glb", url: "assets/world/painted_wooden_bench.glb", size: 1.8, role: "decoration" },
    { id: "ubox", name: "Utility box", cat: "prop", kind: "glb", url: "assets/world/utility_box_01.glb", size: 1.0, role: "decoration" },
    { id: "mirror-w", name: "🪞 Wall mirror", cat: "prop", kind: "mirror", w: 0.9, h: 1.2, lift: 0.9, role: "decoration" },
    { id: "mirror-t", name: "🪞 Tall mirror (stand)", cat: "prop", kind: "mirror", w: 0.8, h: 1.8, lift: 0.08, stand: true, role: "decoration" },
    // 🏛 the town's big buildings, walk-in with floors, stairs and lifts (js/03p-civic.js)
    { id: "civic-bank", name: "🏦 Bank (walk in · ATM)", cat: "building", kind: "civic", civic: "bank", role: "bank" },
    { id: "civic-restaurant", name: "👑 Restaurant (walk in)", cat: "building", kind: "civic", civic: "restaurant", role: "restaurant" },
    { id: "civic-sweets", name: "🍬 Sweet shop (walk in)", cat: "building", kind: "civic", civic: "sweets", role: "shop" },
    { id: "civic-dhaba", name: "🍢 Roadside dhaba", cat: "building", kind: "civic", civic: "dhaba", role: "restaurant" },
    { id: "civic-fire", name: "🚒 Fire station (walk in)", cat: "building", kind: "civic", civic: "fire", role: "fire station" },
    { id: "civic-office", name: "🏢 Office block (4 floors)", cat: "building", kind: "civic", civic: "office", role: "office" },
    { id: "civic-gym", name: "🏋 Gym & akhara", cat: "building", kind: "civic", civic: "gym", role: "gym" },
    { id: "civic-cinema", name: "🎬 Cinema", cat: "building", kind: "civic", civic: "cinema", role: "cinema" },
    { id: "civic-library", name: "📚 Library", cat: "building", kind: "civic", civic: "library", role: "library" },
    { id: "civic-wedding", name: "💐 Wedding hall", cat: "building", kind: "civic", civic: "wedding", role: "wedding hall" },
    { id: "firetruck", name: "🚒 Fire engine (drive it)", cat: "vehicle", kind: "drive", spec: "fire", role: "fire engine", size: 9 },
    // 🍽 inside: laid tables (✋ eat), a water cooler (✋ drink), an ATM, a buffet; plates and glasses; furniture
    { id: "in-dining", name: "🍽 Table laid for 4", cat: "interior", kind: "civic", civic: "dining" },
    { id: "in-dining2", name: "🍽 Table laid for 2", cat: "interior", kind: "civic", civic: "dining2" },
    { id: "in-buffet", name: "🍛 Buffet counter", cat: "interior", kind: "civic", civic: "buffet" },
    { id: "in-cooler", name: "🥛 Water cooler", cat: "interior", kind: "civic", civic: "cooler" },
    { id: "in-atm", name: "🏧 ATM", cat: "interior", kind: "civic", civic: "atm", role: "atm" },
    { id: "meal-home", name: "🍛 Thali: roti, rice, dal, sabzi", cat: "interior", kind: "meal", menu: "home" },
    { id: "meal-rest", name: "🍗 Plate: chicken, naan, rice", cat: "interior", kind: "meal", menu: "restaurant" },
    { id: "meal-chinese", name: "🍜 Noodles & chilli chicken", cat: "interior", kind: "meal", menu: "chinese" },
    { id: "meal-breakfast", name: "🍞 Bread, samosa & chai", cat: "interior", kind: "meal", menu: "breakfast" },
    { id: "meal-dhaba", name: "🫓 Dhaba thali", cat: "interior", kind: "meal", menu: "dhaba" },
    { id: "meal-sweets", name: "🍬 Plate of sweets", cat: "interior", kind: "meal", menu: "sweets" },
    { id: "meal-wedding", name: "🍚 Biryani feast", cat: "interior", kind: "meal", menu: "wedding" },
    { id: "glass-water", name: "🥛 Glass of water", cat: "interior", kind: "glass", drink: "water" },
    { id: "glass-chai", name: "☕ Cup of chai", cat: "interior", kind: "glass", drink: "chai" },
    { id: "f-sofa", name: "Sofa", cat: "interior", kind: "cprop", prop: "sofa", solid: true },
    { id: "f-armchair", name: "Armchair", cat: "interior", kind: "cprop", prop: "armchair", solid: true },
    { id: "f-coffee", name: "Coffee table", cat: "interior", kind: "cprop", prop: "coffee", solid: true },
    { id: "f-roundtable", name: "Round table", cat: "interior", kind: "cprop", prop: "roundtable", solid: true },
    { id: "f-chair", name: "Wooden chair", cat: "interior", kind: "cprop", prop: "chair" },
    { id: "f-mono", name: "Plastic chair", cat: "interior", kind: "cprop", prop: "mono" },
    { id: "f-desk", name: "Office desk", cat: "interior", kind: "cprop", prop: "desk", solid: true },
    { id: "f-ochair", name: "Office chair", cat: "interior", kind: "cprop", prop: "ochair" },
    { id: "f-tv", name: "Television", cat: "interior", kind: "cprop", prop: "tv" },
    { id: "f-sideboard", name: "Cabinet", cat: "interior", kind: "cprop", prop: "sideboard", solid: true },
    { id: "f-shelf", name: "Steel shelves", cat: "interior", kind: "cprop", prop: "shelf", solid: true },
    { id: "f-woodshelf", name: "Wooden shelves", cat: "interior", kind: "cprop", prop: "woodshelf", solid: true },
    { id: "f-stove", name: "Kitchen stove", cat: "interior", kind: "cprop", prop: "stove", solid: true },
    { id: "f-microwave", name: "Microwave", cat: "interior", kind: "cprop", prop: "microwave" },
    { id: "f-register", name: "Cash register", cat: "interior", kind: "cprop", prop: "register" },
    { id: "f-plant", name: "Potted plant", cat: "interior", kind: "cprop", prop: "plant" },
    { id: "f-fan", name: "Ceiling fan", cat: "interior", kind: "cprop", prop: "fan", lift: 2.8 },
    { id: "f-clock", name: "Wall clock", cat: "interior", kind: "cprop", prop: "clock", lift: 2.2 },
    { id: "f-frame", name: "Picture frame", cat: "interior", kind: "cprop", prop: "frame", lift: 1.5 },
    { id: "f-box", name: "Cardboard box", cat: "interior", kind: "cprop", prop: "box" },
    { id: "f-crate", name: "Plastic crate", cat: "interior", kind: "cprop", prop: "crate" },
    { id: "f-medbox", name: "First-aid box", cat: "interior", kind: "cprop", prop: "medbox", lift: 1.4 },
    { id: "f-pot", name: "Cooking pot", cat: "interior", kind: "cprop", prop: "pot" }
  ];

  /* ---------------- your files (IndexedDB) ---------------- */
  var dbP = null;
  function db() {
    if (dbP) return dbP;
    dbP = new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error("no IndexedDB"));
      var r = indexedDB.open("lvs-world", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("files", { keyPath: "id" }); };
      r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
    });
    return dbP;
  }
  function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("files", mode), s = t.objectStore("files"), q = fn(s); t.oncomplete = function () { res(q && q.result); }; t.onerror = function () { rej(t.error); }; }); }); }
  var urls = {};
  function fileUrl(id) {
    if (urls[id]) return Promise.resolve(urls[id]);
    return tx("readonly", function (s) { return s.get(id); }).then(function (rec) { if (!rec) throw new Error("that upload is no longer on this device"); return (urls[id] = URL.createObjectURL(rec.blob)); });
  }
  function myFiles() { try { return JSON.parse(localStorage.getItem(FILES) || "[]") || []; } catch (e) { return []; } }
  function saveMyFiles(l) { localStorage.setItem(FILES, JSON.stringify(l)); }
  function libItem(id) {
    for (var i = 0; i < LIB.length; i++) if (LIB[i].id === id) return LIB[i];
    var f = myFiles().filter(function (q) { return q.id === id; })[0];
    return f ? { id: f.id, name: f.name, cat: f.cat, kind: "glb", idb: f.id, size: f.size, role: f.role, desc: f.desc, walk: f.walk } : null;
  }

  /* ---------------- making things ---------------- */
  var glbCache = {};
  function loadGLB(L) {
    var key = L.idb ? "idb:" + L.idb : L.url;
    if (!glbCache[key]) glbCache[key] = LVS.ensureGLTFLoader().then(function () { return L.idb ? fileUrl(L.idb) : (LVS.assetBase ? LVS.assetBase() : "") + L.url; })
      .then(function (u) { return new Promise(function (res, rej) { new THREE.GLTFLoader().load(u, res, null, rej); }); });
    glbCache[key].catch(function () { delete glbCache[key]; });
    return glbCache[key];
  }
  function groundAt(x, z) { var y = LVS.Physics.groundY(x, z); return y === null || y === undefined ? 0 : y; }
  function onIslands(x, z) { return z < -211 || x > 55; }
  function faceOf(yaw) { var q = ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4; return ["+z", "+x", "-z", "-x"][q]; }
  function quarterYaw(face) { return { "+z": 0, "+x": Math.PI / 2, "-z": Math.PI, "-x": -Math.PI / 2 }[face]; }

  // build (or rebuild) an item's object in the world from its record
  function realize(it) {
    unrealize(it);
    var L = libItem(it.lib); if (!L) return;
    if (it.y === undefined || it.y === null) it.gnd = true;          // sits on the ground: follows it when the land is reshaped
    var y = it.y !== undefined && it.y !== null ? it.y : groundAt(it.x, it.z);
    it.y = y;
    var g = new THREE.Group(); g.name = "ws-" + it.id; g.userData.noEdit = true; g.userData.ws = it.id;
    st.scene.add(g); it._g = g; it._cols = [];
    var PH = LVS.Physics, s = it.scale || 1;
    if (L.kind === "plant") {
      var P = LVS.IslandLife && LVS.IslandLife.protos && LVS.IslandLife.protos()[L.proto];
      if (!P || !P.length) { it._wait = true; return; }       // the plants' shapes come with the islands
      var pr = P[it.seed % P.length], m = new THREE.Mesh(pr.geo, pr.mats); m.castShadow = true; m.receiveShadow = true;
      var dm = pr.mats[pr.mats.length - 1].userData.depth; if (dm) m.customDepthMaterial = dm;
      g.add(m); g.position.set(it.x, y, it.z); g.rotation.y = it.yaw || 0; g.scale.setScalar(s);
      if (L.proto !== "bush") it._cols.push(PH.addCircle(it.x, it.z, (L.proto === "rock" ? 0.9 : 0.35) * s, null, L.proto === "rock" ? 0.8 * s : 0));
      props(it);
    } else if (L.kind === "build") {
      var w = (it.w || L.w) * (L.b === "paving" ? s : 1), d = (it.d || L.d) * (L.b === "paving" ? s : 1);
      var cap = LVS.Settlements.makeBuilding(L.b, { x: it.x, z: it.z, y: y, w: w, d: d, floors: Math.max(1, Math.round((it.floors || L.floors || 4) * (L.b === "paving" ? 1 : s))), tiled: L.tiled, face: faceOf(it.yaw || 0), name: it.name, seed: it.seed });
      cap.meshes.forEach(function (me) { g.add(me); });
      it._cap = cap;
      // on the city strip the floors are the physics' own
      if (!onIslands(it.x, it.z)) cap.floors.forEach(function (f) { it._cols.push(PH.addFloor(f.x0, f.x1, f.z0, f.z1, f.y)); });
      if (it.reflect && LVS.Reflect) LVS.Reflect.markReflective(g, true);
    } else if (L.kind === "stone" || L.kind === "tetra" || L.kind === "barrier") {
      g.position.set(it.x, y, it.z); g.rotation.y = it.yaw || 0; g.scale.setScalar(s);
      var cr = 1, ch = 1.1;
      if (L.kind === "stone") {
        var T = LVS.Terrain, rm = T.rockMat(0x8e8a84), list = L.v === "pile" ? [[0, 0, 1.1], [1.3, 0.4, 0.75], [-1.0, 0.9, 0.6], [0.3, -1.2, 0.55]] : [[0, 0, L.v === "slab" ? 1.4 : 1.25]];
        list.forEach(function (o, i) {
          var rk = new THREE.Mesh(T.rockGeo(it.seed * 7 + 3 + i * 11, { flat: L.v === "slab" }), rm); rk.castShadow = true; rk.receiveShadow = true;
          rk.position.set(o[0], -0.15 * o[2], o[1]); rk.scale.set(o[2], o[2] * (L.v === "slab" ? 0.45 : 0.95), o[2]); rk.rotation.y = i * 1.7; g.add(rk);
        });
        cr = L.v === "pile" ? 1.9 : L.v === "slab" ? 1.3 : 1.1; ch = L.v === "slab" ? 0.6 : 1.3;
      } else if (L.kind === "tetra") {
        var tg = LVS.World.tetGeo && LVS.World.tetGeo(); if (!tg) return;
        var tm = new THREE.Mesh(tg, tetMat || (tetMat = new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.95 }))); tm.castShadow = true; tm.receiveShadow = true;
        tm.position.y = 0.45; tm.rotation.set((it.seed % 7) * 0.9, 0, (it.seed % 5) * 1.1); g.add(tm); cr = 0.85;
      } else {
        var bm = new THREE.Mesh(barGeo || (barGeo = (function () { var b = new THREE.BoxGeometry(0.4, 0.85, 3.0); b.translate(0, 0.42, 0); return b; })()), barMat || (barMat = stripeMat()));
        bm.castShadow = true; bm.receiveShadow = true; g.add(bm);
        [-1.1, 0, 1.1].forEach(function (o) { it._cols.push(PH.addCircle(it.x + Math.sin(it.yaw || 0) * o * s, it.z + Math.cos(it.yaw || 0) * o * s, 0.45 * s, "prop", 0.85 * s)); });
        it._size = [0.4 * s, 0.85 * s, 3 * s]; props(it); return;
      }
      it._cols.push(PH.addCircle(it.x, it.z, cr * s, "prop", ch * s));
      it._size = [cr * 2 * s, ch * s, cr * 2 * s];
      props(it);
    } else if (L.kind === "mirror") {
      // 🪞 a true mirror (js/03l-reflect.js) in a wooden frame
      var mw = L.w * s, mh = L.h * s, fr = new THREE.Mesh(new THREE.BoxGeometry(mw + 0.1, mh + 0.1, 0.05), new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.6 }));
      fr.position.y = L.lift + mh / 2; fr.castShadow = true; g.add(fr);
      if (LVS.Reflect) { var mm = LVS.Reflect.makeMirror(mw, mh); mm.position.set(0, L.lift + mh / 2, 0.03); g.add(mm); }
      if (L.stand) { var ft = new THREE.Mesh(new THREE.BoxGeometry(mw * 0.8, 0.06, 0.4), fr.material); ft.position.set(0, 0.03, -0.1); g.add(ft); }
      g.position.set(it.x, y, it.z); g.rotation.y = it.yaw || 0;
      it._cols.push(PH.addCircle(it.x, it.z, Math.max(0.25, mw / 2), null));
      props(it);
    } else if (L.kind === "civic" || (L.kind === "glb" && it.walkin && L.cat !== "vehicle")) {
      // 🏛 walk in: floors, stairs, a lift, furnished rooms (js/03p-civic.js) — the town's buildings, and your own models made walk-in
      if (L.kind === "civic") { civicOn(it, LVS.Civic.make(L.civic, { x: it.x, z: it.z, y: y, yaw: it.yaw || 0, name: it.name || undefined, lv: it.lv, menu: it.menu })); props(it); }
      else loadGLB(L).then(function (gl) {
        if (it._g !== g) return;
        var o = gl.scene; o.updateMatrixWorld(true);
        var bb = new THREE.Box3().setFromObject(o), a = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z], W = it.walkin;
        var size = (L.size || 20) * s * a[0] / Math.max(a[0], a[2]);
        return (L.idb ? fileUrl(L.idb) : Promise.resolve(L.url)).then(function (url) {
          if (it._g !== g) return;
          var fl = Math.max(1, Math.min(8, W.floors || 2)), K = { name: it.name || L.name, role: it.role || L.role || "", glb: url, sizeX: size, inner: [-0.86, 0.86, -0.86, 0.86 - (W.porch || 0)],
            door: { x: W.door || 0, w: 2.2, h: 2.8 }, ground: W.ground || 0.01, floors: fl, floorH: W.fh || Math.max(3, Math.min(5, a[1] / a[0] * size / fl * 0.92)),
            floorMat: ["tile", "wood", "carpetGrey", "tile", "wood", "carpetGrey", "tile", "wood"], wall: 0xf1ece2, menu: it.menu || null, desc: it.desc || L.desc || "" };
          civicOn(it, LVS.Civic.make("custom", { custom: K, aspect: a, x: it.x, z: it.z, y: y, yaw: it.yaw || 0, name: it.name || L.name }));
          render();
        });
      }).catch(function (e) { toast("Could not load " + (L.name || "the model") + ": " + (e && e.message ? e.message : e)); });
    } else if (L.kind === "drive" || (L.kind === "glb" && L.cat === "vehicle" && it.drive)) {
      // 🚗 a vehicle you can drive (🚗 ENTER VEHICLE): parked where you put it, and where you leave it
      var kind = vehicleKind(it, L), SP = LVS.GlbVehicles.specs[kind];
      var car = { mesh: LVS.GlbVehicles.make(kind), lane: it.x, isPlayer: false, isPolice: false, enterable: true, parked: true, siren: !!SP.siren, speed: 0, cruise: 0, yaw: it.yaw || 0, radius: SP.radius, ws: it.id,
        desc: it.name || (L.name || "vehicle").replace(/^\S+\s/, "").replace(/ \(.*\)$/, "") };
      car.mesh.position.set(it.x, y, it.z); car.mesh.rotation.y = car.yaw; car.mesh.userData.noEdit = true;
      st.scene.add(car.mesh); st.cars.push(car); it._car = car;
      car.onExit = function (v) { it.x = v.mesh.position.x; it.z = v.mesh.position.z; it.yaw = v.yaw; it.y = null; it.gnd = true; save(); };
      it._size = [SP.wid || 2.5, 3, SP.len || 5];
    } else if (L.kind === "meal" || L.kind === "glass") {
      // 🍛 a plate of food / a glass (js/03q-food.js): ✋ USE to eat or drink it, and it empties
      var F = L.kind === "meal" ? LVS.Food.meal(it.menu || L.menu, { seed: it.seed, plate: it.plate }) : LVS.Food.glass(L.drink);
      g.add(F.group); g.position.set(it.x, y, it.z); g.rotation.y = it.yaw || 0; g.scale.setScalar(s);
      it._food = F; it._size = [0.55 * s, 0.2 * s, 0.4 * s];
      if (LVS.Civic && LVS.Civic.spot) it._spot = LVS.Civic.spot({ x: it.x, z: it.z, y: y, lv: it.lv || 0, r: 1.1, F: F, glass: L.kind === "glass", what: L.name.replace(/^\S+\s/, "") });
    } else if (L.kind === "cprop") {
      // 🪑 furniture (the city's own models)
      g.position.set(it.x, y, it.z); g.rotation.y = it.yaw || 0; g.scale.setScalar(s);
      LVS.Civic.propModel(L.prop).then(function (o) {
        if (!o || it._g !== g) return;
        g.add(o); var S = o.userData.size || [1, 1, 1];
        it._size = [S[0] * s, S[1] * s, S[2] * s];
        if (L.solid) { var c = Math.abs(Math.cos(it.yaw || 0)), sn = Math.abs(Math.sin(it.yaw || 0)), hx = (S[0] * c + S[2] * sn) * s / 2 * 0.9, hz = (S[0] * sn + S[2] * c) * s / 2 * 0.9;
          it._cols.push(PH.addRect(it.x - hx, it.x + hx, it.z - hz, it.z + hz, null, 0, it.lv || 0)); }
        props(it); tint(it);
      });
    } else if (L.kind === "glb") {
      loadGLB(L).then(function (gl) {
        if (it._g !== g) return;               // moved or deleted meanwhile
        var o = THREE.SkeletonUtils ? THREE.SkeletonUtils.clone(gl.scene) : gl.scene.clone(true);
        o.updateMatrixWorld(true);
        var bb = new THREE.Box3().setFromObject(o), sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
        var base = L.size || 6, k = (L.fitH ? base / Math.max(0.01, sy) : base / Math.max(0.01, sx, sz)) * s;
        o.scale.setScalar(k); o.position.set(-(bb.min.x + bb.max.x) / 2 * k, -bb.min.y * k, -(bb.min.z + bb.max.z) / 2 * k);
        o.traverse(function (q) { if (q.isMesh) { q.castShadow = true; q.receiveShadow = true; q.userData.noEdit = true; } });
        g.add(o); g.position.set(it.x, y, it.z); g.rotation.y = it.yaw || 0;
        it._size = [sx * k, sy * k, sz * k];
        // solid unless it is meant to be walked into (your own buildings with rooms inside) or walked on (pavement)
        var walk = it.walk !== undefined ? it.walk : L.walk;
        if (L.cat === "pavement") { it._cols.push(PH.addFloor(it.x - sx * k / 2, it.x + sx * k / 2, it.z - sz * k / 2, it.z + sz * k / 2, y + sy * k)); }
        else if (!walk && L.cat !== "environment") {
          var c = Math.abs(Math.cos(it.yaw || 0)), sn = Math.abs(Math.sin(it.yaw || 0)), hx = (sx * c + sz * sn) * k / 2 * 0.9, hz = (sx * sn + sz * c) * k / 2 * 0.9;
          it._cols.push(PH.addRect(it.x - hx, it.x + hx, it.z - hz, it.z + hz, null, sy * k < 1.1 ? sy * k : 0));   // low things can be jumped
        } else if (L.cat === "environment") it._cols.push(PH.addCircle(it.x, it.z, 0.4 * s));
        props(it); tint(it);
        render();
      }).catch(function (e) { toast("Could not load " + (L.name || "the model") + ": " + (e && e.message ? e.message : e)); });
    }
  }
  var tetMat = null, barGeo = null, barMat = null;
  function stripeMat() {
    var c = document.createElement("canvas"); c.width = 128; c.height = 32; var x = c.getContext("2d");
    x.fillStyle = "#f4f2ec"; x.fillRect(0, 0, 128, 32); x.fillStyle = "#16171a"; x.fillRect(0, 0, 64, 32);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 });
  }
  function civicOn(it, cap) { if (!cap) return; it._civ = cap; var B = cap.B; it._size = [B.hx * 2, B.H || 6, B.hz * 2]; }
  /* the kind of vehicle model to use: the built-in one, or your settings (🪟 glass, 🛞 wheels) on it or on an upload */
  function vehicleKind(it, L) {
    var GV = LVS.GlbVehicles, base;
    if (L.kind === "drive") base = GV.specs[L.spec];
    else {
      var len = (L.size || 4.5) * (it.scale || 1);
      base = { urlP: function () { return fileUrl(L.idb); }, len: len, auto: true, band: [0.45, 0.88], glass: "dark", floor: 0.25, radius: len * 0.34, shadow: [len * 0.36, len * 1.03], wid: len * 0.4, seatZ: len * 0.05, paint: { tyre: 0x161616, rim: 0xcfd4da } };
    }
    var v = it.veh || {};
    if (L.kind === "drive" && !Object.keys(v).length) return L.spec;
    var S = {}; for (var k in base) S[k] = base[k];
    if (v.glass) S.glass = v.glass;
    if (v.band) S.band = v.band;
    if (v.cab !== undefined) S.gz = v.cab ? [S.len * 0.05, S.len * 0.5] : null;
    if (v.tyre || v.rim) S.paint = { tyre: parseInt((v.tyre || "#161616").slice(1), 16), rim: parseInt((v.rim || "#cfd4da").slice(1), 16) };
    if (v.flip !== undefined) S.flip = v.flip;
    if (v.wadj) S.wheelAdj = v.wadj;
    if (L.kind !== "drive") { S.auto = true; S.wheels = null; }
    var key = "ws-" + (L.kind === "drive" ? L.spec : L.id) + "-" + JSON.stringify(v).replace(/[^a-z0-9.-]/gi, "").slice(0, 80) + "-" + Math.round(S.len * 10);
    if (!GV.specs[key]) GV.register(key, S);
    return key;
  }
  /* 🎨 paint: the model's colours shifted toward yours (it.tint, how much: it.tintK) */
  function tint(it) {
    var root = it._car ? it._car.mesh : it._g; if (!root) return;
    var col = it.tint ? new THREE.Color(it.tint) : null, k = it.tintK === undefined ? 0.5 : it.tintK;
    root.traverse(function (q) {
      if (!q.isMesh || !q.material || Array.isArray(q.material)) return;
      var o = q.userData._mat0 || q.material;
      if (!col) { if (q.userData._mat0) { q.material = o; delete q.userData._mat0; } return; }
      if (o.transparent && o.opacity < 0.9) return;                     // glass stays glass
      var m = o.clone(); m.onBeforeCompile = o.onBeforeCompile; m.customProgramCacheKey = o.customProgramCacheKey;
      if (m.color) m.color.copy(o.color || new THREE.Color(1, 1, 1)).lerp(col, k);
      q.userData._mat0 = o; q.material = m;
    });
    it._tinted = it.tint ? countMeshes(root) : 0;
  }
  function countMeshes(r) { var n = 0; r.traverse(function (q) { if (q.isMesh) n++; }); return n; }
  // its own settings: 🧱 solid or not, 🪞 reflective or not
  function props(it) {
    if (it.solid === false) it._cols = (it._cols || []).filter(function (c) { if (c && c.y !== undefined) return true; LVS.Physics.remove(c); return false; });   // floors stay walkable
    if (it.reflect && it._g && LVS.Reflect) LVS.Reflect.markReflective(it._g, true);
  }
  function unrealize(it) {
    if (it._g) { if (it._g.parent) it._g.parent.remove(it._g); it._g = null; }
    if (it._civ) { LVS.Civic.unmake(it._civ); it._civ = null; }
    if (it._spot) { LVS.Civic.unspot(it._spot); it._spot = null; }
    it._food = null;
    if (it._car) {
      var c = it._car, i = st.cars.indexOf(c);
      if (st.player.inVehicle === c) { c.isPlayer = false; st.player.inVehicle = null; st.player.x = c.mesh.position.x + 2.5; st.player.z = c.mesh.position.z; if (st.player.root) st.player.root.visible = true; var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚗 ENTER VEHICLE"; }
      if (i >= 0) st.cars.splice(i, 1); if (c.mesh.parent) c.mesh.parent.remove(c.mesh); it._car = null;
    }
    if (it._cap) { LVS.Settlements.unmake(it._cap); it._cap = null; }
    (it._cols || []).forEach(function (c) { LVS.Physics.remove(c); }); it._cols = [];
  }

  /* ---------------- the record ---------------- */
  function save() {
    localStorage.setItem(STORE, JSON.stringify(items.map(function (it) {
      var o = {}; for (var k in it) if (k[0] !== "_") o[k] = it[k]; return o;
    })));
  }
  function load() {
    if (loaded) return; loaded = true;
    try { items = JSON.parse(localStorage.getItem(STORE) || "[]") || []; } catch (e) { items = []; }
    seedCivic();
    items.forEach(function (it) { if (it.gnd) it.y = null; try { realize(it); } catch (e) { if (window.console) console.warn("WorldStudio:", e); } });
  }
  /* The first time: the town's big buildings on the islands' empty plots (js/03p-civic.js DEFAULTS), facing the
     street, and the fire engine out in front of the fire station. Yours from then on: move them, copy them, delete them. */
  var SEED = "lvs-civic-seed-v1";
  function seedCivic() {
    if (!LVS.Civic || !LVS.Settlements || !LVS.Settlements.plan || localStorage.getItem(SEED)) return;
    var plan = LVS.Settlements.plan(); if (!plan || !plan.plots || !plan.plots.length) return;
    var towns = { harbour: null, town: { x: 975, z: -381 }, north: { x: 975, z: -381 } };
    LVS.Civic.DEFAULTS.forEach(function (d) {
      var pl = plan.plots[d.plot]; if (!pl) return;
      var cx = (pl.x0 + pl.x1) / 2, cz = (pl.z0 + pl.z1) / 2, T = towns[pl.town], f;
      if (!T) f = [0, -1];                                        // the harbour plots face the harbour
      else { var dx = T.x - cx, dz = T.z - cz; f = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)]; }
      var face = f[0] > 0 ? "+x" : f[0] < 0 ? "-x" : f[1] > 0 ? "+z" : "-z", K = LVS.Civic.KINDS[d.kind];
      var shift = d.kind === "dhaba" ? 4.2 : 1.7;                 // the forecourt in front: the building sits back
      var it = { id: "w" + Date.now().toString(36) + d.plot + Math.floor(Math.random() * 1e3), lib: "civic-" + d.kind, x: cx - f[0] * shift, z: cz - f[1] * shift, y: null, gnd: true,
        yaw: quarterYaw(face), scale: 1, seed: d.plot * 17, name: K.name, role: K.role, desc: K.desc, cat: "building" };
      items.push(it);
      if (d.kind === "fire") {                                     // 🚒 the engine on the apron, side-on to the station
        var hz = 2 * (15 / 1.805) / 2, side = quarterYaw(face) + Math.PI / 2, ax = it.x + f[0] * (hz + 2.7), az = it.z + f[1] * (hz + 2.7);
        items.push({ id: "w" + Date.now().toString(36) + "ft" + Math.floor(Math.random() * 1e3), lib: "firetruck", x: ax, z: az, y: null, gnd: true, yaw: side, scale: 1, seed: 5,
          name: "Fire engine", role: "fire engine", desc: "the fire station's engine: a red ladder truck with a water tank", cat: "vehicle" });
      }
    });
    localStorage.setItem(SEED, "1"); save();
  }
  function place(libId) {
    var L = libItem(libId); if (!L) return;
    var p = st.player, yaw = p.yaw || 0;
    var big = L.kind === "build" && L.b !== "paving" ? Math.max(L.w, L.d) / 2 + 6 : L.cat === "vehicle" ? 6 : L.cat === "building" ? 18 : 4;
    var fx = p.inVehicle ? p.inVehicle.mesh.position.x : p.x, fz = p.inVehicle ? p.inVehicle.mesh.position.z : p.z;
    var it = { id: "w" + Date.now().toString(36) + Math.floor(Math.random() * 1e4), lib: libId, x: fx + Math.sin(yaw) * big, z: fz + Math.cos(yaw) * big, y: null,
      yaw: L.kind === "build" ? quarterYaw(faceOf(yaw + Math.PI)) : yaw + Math.PI, scale: 1, seed: Math.floor(Math.random() * 1000),
      name: L.kind === "build" || L.cat === "building" || L.cat === "house" ? L.name : "", role: L.role || "", desc: L.desc || "", cat: L.cat };
    if (p.lv && !p.inVehicle && L.kind !== "civic" && L.cat !== "building" && L.cat !== "vehicle") { it.y = p.y; it.gnd = false; it.lv = p.lv; }        // upstairs: on this storey's floor
    if (L.lift) { it.y = (it.y !== null ? it.y : groundAt(it.x, it.z)) + L.lift; it.gnd = false; }
    if (L.cat === "interior" && !p.inVehicle) { it.x = fx + Math.sin(yaw) * 1.6; it.z = fz + Math.cos(yaw) * 1.6; }
    items.push(it); realize(it); sel = it; save(); render();
  }
  // 📋 a copy beside it
  function duplicate() {
    if (!sel) return;
    var o = {}; for (var k in sel) if (k[0] !== "_") o[k] = JSON.parse(JSON.stringify(sel[k] === undefined ? null : sel[k]));
    var w = sel._size ? Math.max(sel._size[0], sel._size[2]) + 1 : 3, yaw = sel.yaw || 0;
    o.id = "w" + Date.now().toString(36) + Math.floor(Math.random() * 1e4); o.x = sel.x + Math.cos(yaw) * w; o.z = sel.z - Math.sin(yaw) * w;
    if (o.gnd) o.y = null;
    items.push(o); realize(o); sel = o; save(); render(); toast("📋 Copied — move it with the arrows");
  }
  var snap = false;
  function change(fn) { if (!sel) return; fn(sel); if (sel._cap || sel._cols.length || sel._g) realize(sel); save(); render(); }
  function moveSel(dx, dz) {
    // along the camera's view: forward / right on screen
    var cam = st.camera, f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize();
    var r = new THREE.Vector3(-f.z, 0, f.x);
    change(function (it) {
      it.x += (f.x * dz + r.x * dx) * step; it.z += (f.z * dz + r.z * dx) * step;
      if (snap) { var g = Math.max(0.25, step); it.x = Math.round(it.x / g) * g; it.z = Math.round(it.z / g) * g; }
      if (it.gnd !== false) it.y = null;
    });
  }
  function nearest() {
    var p = st.player, best = null, bd = 1e18;
    items.forEach(function (it) { var d = Math.hypot(it.x - p.x, it.z - p.z); if (d < bd) { bd = d; best = it; } });
    return best;
  }

  /* ---------------- uploads ---------------- */
  function upload(file, meta) {
    var id = "u" + Date.now().toString(36);
    return tx("readwrite", function (s) { return s.put({ id: id, blob: file }); }).then(function () {
      var l = myFiles();
      l.push({ id: id, name: meta.name || file.name.replace(/\.(glb|gltf)$/i, ""), cat: meta.cat, role: meta.role, desc: meta.desc, size: +meta.size || defSize(meta.cat), walk: !!meta.walk });
      saveMyFiles(l);
      return id;
    });
  }
  function defSize(cat) { return { building: 20, house: 8, vehicle: 4.5, pavement: 4, environment: 6, prop: 1.5 }[cat] || 6; }
  function removeFile(id) {
    saveMyFiles(myFiles().filter(function (f) { return f.id !== id; }));
    tx("readwrite", function (s) { return s.delete(id); }).catch(function () {});
    items.filter(function (it) { return it.lib === id; }).forEach(function (it) { unrealize(it); });
    items = items.filter(function (it) { return it.lib !== id; }); save();
  }

  /* ---------------- for the people of the world ---------------- */
  function areaName(it) { return LVS.Islands && LVS.Islands.areaAt ? LVS.Islands.areaAt(it.x, it.z) : "the city"; }
  function describe() {
    var tagged = items.filter(function (it) { return it.name || it.role || it.desc; });
    if (!tagged.length) return "";
    return " New things built around town (you know them all): " + tagged.slice(0, 40).map(function (it) {
      var L = libItem(it.lib) || {};
      return (it.name || L.name || "something") + " (" + [it.role || L.role, CATS[it.cat || L.cat] ? (CATS[it.cat || L.cat].replace(/^\S+\s/, "")).toLowerCase() : null].filter(Boolean).join(", ") + (it.desc ? ": " + it.desc : "") + ", near " + nearPlace(it) + ")";
    }).join("; ") + ".";
  }
  function nearPlace(it) {
    if (!onIslands(it.x, it.z)) return it.x > -9 ? "Seafront Road" : "the city streets";
    var I = LVS.Islands, best = null, bd = 1e18;
    I.places().forEach(function (p) { var d = Math.hypot(p.x - it.x, p.z - it.z); if (d < bd) { bd = d; best = p; } });
    return best ? best.name : "the islands";
  }
  // the named thing you're standing in or at, if any
  function at(x, z) {
    for (var i = 0; i < items.length; i++) {
      var it = items[i]; if (!it.name) continue;
      var L = libItem(it.lib) || {}, r = L.kind === "build" ? Math.max(it.w || L.w, it.d || L.d) / 2 * (it.scale || 1) : it._size ? Math.max(it._size[0], it._size[2]) / 2 : 3;
      if (Math.abs(x - it.x) < r && Math.abs(z - it.z) < r) return it;
    }
    return null;
  }


  /* ---------------- the land: raise, lower, flatten, level, smooth ---------------- */
  // every stroke is saved (localStorage "lvs-world-land") and played back onto the islands'
  // own mesh when the world loads, before the trees grow on it
  var LAND = "lvs-world-land", brush = { tool: "raise", r: 12, a: 2, at: "ahead" };
  var TOOLS = { raise: "⬆ Raise", lower: "⬇ Lower", flatten: "▭ Flatten", level: "═ Level to my feet", smooth: "〰 Smooth", plain: "🌾 Plain (wide, gentle)" };
  /* 🛣 your own roads: set points along the way (on the islands), then build it. The game's road
     builder (js/03d-islands.js) makes it real: a graded road, cut through the hills with rock walls,
     through a tunnel where a hill stands high over it, on an embankment with striped barriers or a
     viaduct where the land falls away. Saved in localStorage "lvs-world-roads". */
  var ROADS = "lvs-world-roads", draft = [], draftG = null;
  function roads() { try { return JSON.parse(localStorage.getItem(ROADS) || "[]") || []; } catch (e) { return []; } }
  function saveRoads(l) { try { localStorage.setItem(ROADS, JSON.stringify(l)); } catch (e) { toast("Could not save the road: storage full"); } }
  function draftMarks() {
    if (draftG) { st.scene.remove(draftG); draftG = null; }
    if (!draft.length) return;
    draftG = new THREE.Group(); draftG.userData.noEdit = true;
    var pm = new THREE.MeshBasicMaterial({ color: 0xe0457b }), pg = new THREE.CylinderGeometry(0.25, 0.25, 3, 8);
    draft.forEach(function (p, i) {
      var y = groundAt(p.x, p.z), m = new THREE.Mesh(pg, pm); m.position.set(p.x, y + 1.5, p.z); draftG.add(m);
      if (i) { var a = draft[i - 1], ay = groundAt(a.x, a.z), l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, ay + 2.6, a.z), new THREE.Vector3(p.x, y + 2.6, p.z)]), new THREE.LineBasicMaterial({ color: 0xe0457b })); draftG.add(l); }
    });
    st.scene.add(draftG);
  }
  function roadPoint() {
    var c = brushAt(); if (!onIslands(c.x, c.z) || !LVS.Islands || LVS.Islands.islandY(c.x, c.z) === null) { toast("Roads are built on the islands' land — go there first"); return; }
    var l = draft[draft.length - 1]; if (l && Math.hypot(l.x - c.x, l.z - c.z) < 4) { toast("A little further on for the next point"); return; }
    draft.push({ x: +c.x.toFixed(1), z: +c.z.toFixed(1) }); draftMarks(); render();
  }
  function draftLen() { var d = 0; for (var i = 1; i < draft.length; i++) d += Math.hypot(draft[i].x - draft[i - 1].x, draft[i].z - draft[i - 1].z); return d; }
  function buildRoad() {
    if (draft.length < 2) { toast("Set at least two points first"); return; }
    var list = roads(), r = { id: "r" + Date.now().toString(36), pts: draft.slice() };
    list.push(r); saveRoads(list); draft = []; draftMarks();
    redraw(r);
    var S = LVS.Islands.roads && LVS.Islands.roads(), st2 = S && S.stats;
    toast("🛣 Road built" + (st2 ? " — the island roads now run " + st2.km.toFixed(1) + " km, " + st2.tunnels + " tunnels" : ""));
    render();
  }
  function redraw(r) {
    if (!LVS.Islands || !LVS.Islands.redrawRoads) return;
    LVS.Islands.redrawRoads();
    if (r && LVS.IslandLife && LVS.IslandLife.clearAlong) LVS.IslandLife.clearAlong(densify(r.pts), 8);
    if (LVS.WorldMap && LVS.WorldMap.worldChanged) LVS.WorldMap.worldChanged();
  }
  function densify(P) { var o = []; for (var i = 1; i < P.length; i++) { var a = P[i - 1], b = P[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 2)); for (var k = 0; k < n; k++) o.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); } o.push(P[P.length - 1]); return o; }
  function removeRoad(id) { saveRoads(roads().filter(function (r) { return r.id !== id; })); redraw(null); toast("Road taken away"); render(); }
  function landOps() { try { return JSON.parse(localStorage.getItem(LAND) || "[]") || []; } catch (e) { return []; } }
  function saveLand(l) { try { localStorage.setItem(LAND, JSON.stringify(l)); } catch (e) { toast("Could not save the land: storage full"); } }
  function fall(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  // one stroke on the model's vertices (no new grid yet); returns how many points moved
  function stroke(op) {
    var I = LVS.Islands, geo = I && I.geometry && I.geometry(); if (!geo) return 0;
    var G = I.grid(), P = geo.attributes.position, n = 0, lx0 = (G.CX - op.x) / G.S, lz0 = (G.CZ - op.z) / G.S, lr = op.r / G.S;
    for (var v = 0; v < P.count; v++) {
      var dx = P.getX(v) - lx0, dz = P.getZ(v) - lz0; if (Math.abs(dx) > lr || Math.abs(dz) > lr) continue;
      var d = Math.sqrt(dx * dx + dz * dz) * G.S; if (d >= op.r) continue;
      var f = fall(1 - d / op.r), y = (P.getY(v) - G.SEA) * G.S - G.DROP, ny = y;
      if (op.t === "raise") ny = y + op.a * f;
      else if (op.t === "lower") ny = y - op.a * f;
      else if (op.t === "flatten" || op.t === "level" || op.t === "plain") ny = y + (op.y - y) * Math.min(1, f * (op.t === "plain" ? 1.4 : 2.2));
      else if (op.t === "smooth") {
        var wx = G.CX - P.getX(v) * G.S, wz = G.CZ - P.getZ(v) * G.S, k = Math.max(2.5, op.r * 0.25), sum = 0, c = 0;
        [[k, 0], [-k, 0], [0, k], [0, -k], [k * 0.7, k * 0.7], [-k * 0.7, -k * 0.7], [k * 0.7, -k * 0.7], [-k * 0.7, k * 0.7]].forEach(function (o) { var h = I.islandY(wx + o[0], wz + o[1]); if (h !== null) { sum += h; c++; } });
        if (c) ny = y + (sum / c - y) * f * 0.8;
      }
      if (Math.abs(ny - y) > 1e-4) { P.setY(v, (ny + G.DROP) / G.S + G.SEA); n++; }
    }
    return n;
  }
  // played back when the islands are built (js/03g-islandlife.js)
  function landReplay() {
    var ops = landOps(); if (!ops.length || !LVS.Islands || !LVS.Islands.geometry()) return false;
    LVS.Islands.subdivide();                  // a finer surface for the brush
    var dirty = false;
    ops.forEach(function (op) { if (op.t === "smooth" && dirty) { LVS.Islands.reraster(); dirty = false; } if (stroke(op)) dirty = true; });
    LVS.Islands.reraster();
    if (window.console) console.log("LOG WorldStudio: " + ops.length + " land strokes replayed");
    return true;
  }
  function brushAt() {
    var p = st.player, yaw = p.yaw || 0, fx = p.inVehicle ? p.inVehicle.mesh.position.x : p.x, fz = p.inVehicle ? p.inVehicle.mesh.position.z : p.z;
    if (brush.at === "feet") return { x: fx, z: fz };
    var d = brush.r * 0.8 + 3; return { x: fx + Math.sin(yaw) * d, z: fz + Math.cos(yaw) * d };
  }
  function shapeLand() {
    var I = LVS.Islands; if (!I || !I.geometry || !I.geometry()) { toast("The islands are still loading"); return; }
    var c = brushAt(); if (!onIslands(c.x, c.z) || I.islandY(c.x, c.z) === null) { toast("Only the islands' land can be reshaped — go there first"); return; }
    var p = st.player, op = { t: brush.tool, x: +c.x.toFixed(2), z: +c.z.toFixed(2), r: brush.tool === "plain" ? brush.r * 2 : brush.r, a: brush.a };
    if (op.t === "flatten" || op.t === "plain") op.y = +I.islandY(c.x, c.z).toFixed(2);
    if (op.t === "level") { var fy = I.islandY(p.inVehicle ? p.inVehicle.mesh.position.x : p.x, p.inVehicle ? p.inVehicle.mesh.position.z : p.z); op.y = +(fy === null ? 0.5 : fy).toFixed(2); }
    I.subdivide();                            // the first stroke: a finer surface for the brush
    var n = stroke(op); if (!n) { toast("No land there to shape"); return; }
    I.reraster();
    if (LVS.IslandLife && LVS.IslandLife.reseat) LVS.IslandLife.reseat(op.x, op.z, op.r + 2);
    var ops = landOps(); ops.push(op); saveLand(ops);
    regroundNear(op.x, op.z, op.r);
    render();
  }
  // things you placed on the ground ride with it
  function regroundNear(x, z, r) { items.forEach(function (it) { if (it.gnd && Math.hypot(it.x - x, it.z - z) < r + 4) { it.y = null; realize(it); } }); }
  function undoLand() {
    var ops = landOps(); if (!ops.length) { toast("No land changes to undo"); return; }
    ops.pop(); saveLand(ops); toast("Undone — reloading the land"); setTimeout(function () { location.reload(); }, 600);
  }
  function resetLand() {
    if (!landOps().length) { toast("The land is as it came"); return; }
    if (!confirm("Put all the land back as it was? (your buildings and trees stay)")) return;
    saveLand([]); toast("Reloading the original land"); setTimeout(function () { location.reload(); }, 600);
  }

  /* ---------------- the panel ---------------- */
  function toast(t) { if (window.showToast) window.showToast(t); }
  function esc(s) { return String(s === undefined || s === null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var CSS = "position:fixed;left:8px;top:8px;bottom:8px;width:min(330px,88vw);z-index:2004;overflow:auto;padding:10px 12px 14px;border-radius:16px;" +
    "background:rgba(18,16,28,0.95);border:1px solid rgba(255,255,255,0.18);color:#fff;font:13px system-ui;box-shadow:0 8px 24px rgba(0,0,0,0.5);-webkit-overflow-scrolling:touch;";
  var BTN = "margin:2px;padding:6px 9px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:rgba(60,56,84,0.9);color:#fff;font:600 12px system-ui;cursor:pointer;";
  var tab = "environment";
  function render() {
    if (!panel || !open) return;
    var h = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><b style="font-size:15px">🏗 World Studio</b><button data-a="close" style="' + BTN + '">✕</button></div>';
    h += '<div style="opacity:.75;font-size:11px;margin-bottom:6px">Pick something and tap it to place it in front of you. Tag what you build: the people of the world are told about it.</div>';
    // ✨ glass & mirrors (js/03l-reflect.js)
    if (LVS.Reflect) h += '<div style="margin:0 0 6px;font-size:12px">✨ Reflective glass ' + ["off", "soft", "sharp"].map(function (m) { return '<button data-refl="' + m + '" style="' + BTN + (LVS.Reflect.mode() === m ? "background:rgba(224,69,123,0.8);" : "") + '">' + { off: "Off", soft: "Soft", sharp: "Sharp" }[m] + "</button>"; }).join("") + '<span style="opacity:.6;font-size:10px"> windows, shopfronts and glass towers show the street (Sharp costs most)</span></div>';
    // tabs
    h += '<div>' + Object.keys(CATS).map(function (c) { return '<button data-tab="' + c + '" style="' + BTN + (tab === c ? "background:rgba(224,69,123,0.8);" : "") + '">' + CATS[c] + "</button>"; }).join("") + "</div>";
    if (tab === "land") {
      h += '<div style="margin:8px 0;padding:8px;border-radius:12px;background:rgba(80,140,90,0.18);border:1px solid rgba(120,200,130,0.4)">' +
        '<div style="font-size:11px;opacity:.8;margin-bottom:4px">Shape the islands\' ground: the pink ring shows where. Tap again to go further.</div>' +
        Object.keys(TOOLS).map(function (k) { return '<button data-tool="' + k + '" style="' + BTN + (brush.tool === k ? "background:rgba(224,69,123,0.8);" : "") + '">' + TOOLS[k] + "</button>"; }).join("") +
        '<div style="margin-top:6px">Brush size <button data-br="-" style="' + BTN + '">－</button><b>' + brush.r + ' m</b><button data-br="+" style="' + BTN + '">＋</button></div>' +
        (brush.tool === "raise" || brush.tool === "lower" ? '<div>Height per tap <button data-ba="-" style="' + BTN + '">－</button><b>' + brush.a + ' m</b><button data-ba="+" style="' + BTN + '">＋</button></div>' : "") +
        '<div>Where <button data-a="at" style="' + BTN + '">' + (brush.at === "ahead" ? "👀 In front of me" : "🦶 Under my feet") + "</button></div>" +
        '<button data-a="shape" style="' + BTN + 'background:rgba(39,120,90,0.95);font-size:14px;padding:9px 14px;margin-top:6px">' + TOOLS[brush.tool] + " here</button>" +
        '<div style="margin-top:6px"><button data-a="lundo" style="' + BTN + '">↶ Undo last</button><button data-a="lreset" style="' + BTN + 'background:rgba(170,40,50,0.95)">Reset land</button> <span style="opacity:.65;font-size:11px">' + landOps().length + " changes</span></div></div>";
      var RL = roads();
      h += '<div style="margin:8px 0;padding:8px;border-radius:12px;background:rgba(90,90,110,0.25);border:1px solid rgba(200,200,230,0.35)">' +
        '<b>🛣 Build a road</b><div style="font-size:11px;opacity:.8;margin:2px 0 4px">Walk (or drive) along where it should go and set points (at the pink ring). It is graded for cars, cut through hills, tunnelled under high ones, carried on embankments with crash barriers and viaducts over hollows, and joins the roads it meets.</div>' +
        '<button data-a="rpt" style="' + BTN + 'background:rgba(39,120,90,0.95)">📍 Road point here</button>' +
        '<button data-a="rundo" style="' + BTN + '">↶ Last point</button><button data-a="rclear" style="' + BTN + '">✖ Clear</button>' +
        '<div style="font-size:12px;margin:3px 0">' + draft.length + ' points' + (draft.length > 1 ? ", " + Math.round(draftLen()) + " m" : "") + '</div>' +
        '<button data-a="rbuild" style="' + BTN + 'background:rgba(224,69,123,0.85);font-size:13px">✅ Build the road</button>' +
        (RL.length ? '<div style="margin-top:6px;font-size:12px">Your roads:</div>' + RL.map(function (r, i) { var d = 0; for (var k = 1; k < r.pts.length; k++) d += Math.hypot(r.pts[k].x - r.pts[k - 1].x, r.pts[k].z - r.pts[k - 1].z); return '<div style="font-size:12px">Road ' + (i + 1) + " · " + Math.round(d) + ' m <button data-rdel="' + r.id + '" style="' + BTN + 'padding:3px 7px">🗑</button></div>'; }).join("") : "") +
        "</div>";
    }
    var lib = LIB.filter(function (L) { return L.cat === tab; }), mine = myFiles().filter(function (f) { return f.cat === tab; });
    h += '<div style="margin:6px 0">' + lib.map(function (L) { return '<button data-place="' + L.id + '" style="' + BTN + '">' + esc(L.name) + "</button>"; }).join("") +
      mine.map(function (f) { return '<span style="white-space:nowrap"><button data-place="' + f.id + '" style="' + BTN + 'background:rgba(39,120,90,0.9)">⬆ ' + esc(f.name) + '</button><button data-delfile="' + f.id + '" title="remove this upload" style="' + BTN + 'padding:6px 7px">🗑</button></span>'; }).join("") + "</div>";
    // upload
    h += '<details style="margin:6px 0 8px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,0.06)"><summary style="cursor:pointer;font-weight:600">⬆ Load your own model (.glb / .gltf)</summary>' +
      '<div style="display:grid;gap:5px;margin-top:6px">' +
      '<label style="' + BTN + 'display:inline-block;text-align:center;background:rgba(39,120,90,0.95)">📂 Choose a .glb / .gltf file<input type="file" id="ws-file" style="display:none"></label>' +
      '<div id="ws-fname" style="font-size:12px;opacity:.8">No file chosen yet</div>' +
      '<input id="ws-uname" placeholder="Name (e.g. Sunrise Public School)" style="padding:5px;border-radius:8px;border:0">' +
      '<select id="ws-ucat" style="padding:5px;border-radius:8px">' + Object.keys(CATS).map(function (c) { return '<option value="' + c + '"' + (c === tab ? " selected" : "") + ">" + CATS[c] + "</option>"; }).join("") + "</select>" +
      '<select id="ws-urole" style="padding:5px;border-radius:8px">' + ROLES.map(function (r) { return '<option value="' + r + '">' + (r ? "Role: " + r : "Role in the world…") + "</option>"; }).join("") + "</select>" +
      '<input id="ws-udesc" placeholder="What it is, who uses it (for the AI)" style="padding:5px;border-radius:8px;border:0">' +
      '<label style="font-size:12px">Size across (m) <input id="ws-usize" type="number" min="0.3" max="300" step="0.5" style="width:70px;padding:3px;border-radius:6px;border:0" placeholder="auto"></label>' +
      '<label style="font-size:12px"><input type="checkbox" id="ws-uwalk"> Walk inside it (it has rooms; no outer wall collider)</label>' +
      '<button data-a="upload" style="' + BTN + 'background:rgba(39,120,90,0.95)">Add to my library</button></div></details>';
    // the selected thing
    if (sel) {
      var L = libItem(sel.lib) || { name: "?" };
      h += '<div style="padding:8px;border-radius:12px;background:rgba(224,69,123,0.16);border:1px solid rgba(224,69,123,0.5)">' +
        '<div style="font-weight:700;margin-bottom:4px">Selected: ' + esc(sel.name || L.name) + "</div>" +
        '<div style="display:grid;grid-template-columns:repeat(3,auto);justify-content:start;gap:2px;margin-bottom:4px">' +
        '<span></span><button data-mv="0,1" style="' + BTN + '">▲</button><span></span>' +
        '<button data-mv="-1,0" style="' + BTN + '">◀</button><button data-a="step" style="' + BTN + '">' + step + ' m</button><button data-mv="1,0" style="' + BTN + '">▶</button>' +
        '<span></span><button data-mv="0,-1" style="' + BTN + '">▼</button><span></span></div>' +
        '<button data-a="rotl" style="' + BTN + '">⟲ Turn</button><button data-a="rotr" style="' + BTN + '">⟳ Turn</button>' +
        '<button data-a="big" style="' + BTN + '">＋ Bigger</button><button data-a="small" style="' + BTN + '">－ Smaller</button>' +
        '<button data-a="up" style="' + BTN + '">⤒ Raise</button><button data-a="down" style="' + BTN + '">⤓ Lower</button><button data-a="ground" style="' + BTN + '">⇣ On ground</button>' +
        '<button data-a="here" style="' + BTN + '">📍 Bring here</button>' +
        '<div style="margin-top:4px"><button data-a="solid" style="' + BTN + '">' + (sel.solid === false ? "👻 Walk-through" : "🧱 Solid") + '</button><button data-a="refl" style="' + BTN + (sel.reflect ? "background:rgba(90,160,220,0.8);" : "") + '">🪞 Reflective: ' + (sel.reflect ? "on" : "off") + '</button>' +
        '<button data-a="same" style="' + BTN + '" title="Give every placed ' + esc(L.name) + ' the same collision and reflection">↔ Same for all ' + items.filter(function (q) { return q.lib === sel.lib; }).length + " like it</button></div>" +
        (L.kind === "build" && L.b !== "paving" && L.b !== "house" ? '<button data-a="fl+" style="' + BTN + '">＋ Floor</button><button data-a="fl-" style="' + BTN + '">－ Floor</button>' : "") +
        tools(sel, L) +
        '<div style="display:grid;gap:4px;margin-top:6px">' +
        '<input id="ws-name" value="' + esc(sel.name) + '" placeholder="Name" style="padding:5px;border-radius:8px;border:0">' +
        '<select id="ws-role" style="padding:5px;border-radius:8px">' + ROLES.map(function (r) { return '<option value="' + r + '"' + (r === (sel.role || "") ? " selected" : "") + ">" + (r ? "Role: " + r : "Role in the world…") + "</option>"; }).join("") + "</select>" +
        '<input id="ws-desc" value="' + esc(sel.desc) + '" placeholder="Description for the AI (who works or lives here…)" style="padding:5px;border-radius:8px;border:0">' +
        '<div><button data-a="tag" style="' + BTN + 'background:rgba(39,120,90,0.95)">💾 Save tags</button><button data-a="del" style="' + BTN + 'background:rgba(170,40,50,0.95)">🗑 Delete</button><button data-a="desel" style="' + BTN + '">Done</button></div></div></div>';
    }
    // 💾 the whole world in a file, and back
    h += '<div style="margin-top:8px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,0.06)"><b>💾 Save / 📂 Load</b><div style="font-size:11px;opacity:.7">Everything placed, its tags and the land, as a file you keep. (Your uploaded models stay on this device: load the file here, or upload them again on another.)</div>' +
      '<button data-a="wexport" style="' + BTN + '">💾 Save world to a file</button><label style="' + BTN + 'display:inline-block">📂 Load world from a file<input type="file" id="ws-wimport" accept=".json,application/json" style="display:none"></label></div>';
    // what's been built, nearest first
    var p = st.player, list = items.slice().sort(function (a, b) { return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z); });
    h += '<div style="margin-top:8px;font-weight:600">Built (' + items.length + ')</div>' + (list.length ? list.slice(0, 30).map(function (it) {
      var L2 = libItem(it.lib) || { name: "?" }, d = Math.round(Math.hypot(it.x - p.x, it.z - p.z));
      return '<button data-sel="' + it.id + '" style="' + BTN + 'display:block;width:100%;text-align:left;' + (sel === it ? "background:rgba(224,69,123,0.6);" : "") + '">' + esc(it.name || L2.name) + (it.role ? ' <span style="opacity:.7">· ' + esc(it.role) + "</span>" : "") + ' <span style="opacity:.6">' + d + " m</span></button>";
    }).join("") : '<div style="opacity:.6;font-size:12px">Nothing yet.</div>');
    panel.innerHTML = h;
  }
  /* 🛠 the building tools for the selected thing: copy, snap, exact numbers, paint, glass and wheels, walk-in, food */
  function tools(it, L) {
    var I = "padding:3px;border-radius:6px;border:0;width:58px", h = "", Lk = L.kind, veh = Lk === "drive" || (Lk === "glb" && L.cat === "vehicle"), up = !!L.idb;
    var sz = it._size ? it._size.map(function (v) { return v.toFixed(1); }).join(" × ") + " m <span style='opacity:.6'>(wide × high × deep)</span>" : "…";
    h += '<div style="margin-top:6px;font-size:11px">📏 ' + sz + (it.lv ? " · storey " + it.lv : "") + "</div>";
    h += '<div><button data-a="dup" style="' + BTN + '">📋 Duplicate</button><button data-a="snap" style="' + BTN + (snap ? "background:rgba(224,69,123,0.8);" : "") + '">🧲 Snap to grid: ' + (snap ? "on" : "off") + '</button>' +
      '<button data-a="mystorey" style="' + BTN + '" title="Put it on the floor you are standing on (upstairs too)">⬆ On my floor</button>' +
      (Lk === "meal" || Lk === "glass" || Lk === "cprop" ? '<button data-a="table" style="' + BTN + '" title="Up to a table top (0.76 m)">🍽 On a table</button>' : "") + "</div>";
    h += '<details style="margin-top:4px"><summary style="cursor:pointer;font-size:12px">🔢 Exact position, turn and size</summary><div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:11px;margin-top:4px">' +
      'X <input id="ws-nx" type="number" step="0.25" value="' + it.x.toFixed(2) + '" style="' + I + '"> Z <input id="ws-nz" type="number" step="0.25" value="' + it.z.toFixed(2) + '" style="' + I + '">' +
      ' Height <input id="ws-ny" type="number" step="0.1" placeholder="ground" value="' + (it.gnd === false && it.y !== null && it.y !== undefined ? it.y.toFixed(2) : "") + '" style="' + I + '">' +
      ' Turn° <input id="ws-nr" type="number" step="15" value="' + Math.round((it.yaw || 0) * 180 / Math.PI) + '" style="' + I + '"> Size× <input id="ws-ns" type="number" step="0.05" min="0.1" max="12" value="' + (it.scale || 1).toFixed(2) + '" style="' + I + '">' +
      '<button data-a="nums" style="' + BTN + '">✔ Set</button></div></details>';
    if (Lk !== "civic") h += '<div style="font-size:12px;margin-top:4px">🎨 Paint <input id="ws-tint" type="color" value="' + (it.tint || "#c0392b") + '" style="width:36px;height:24px;border:0;background:none"> <input id="ws-tintk" type="range" min="0.1" max="1" step="0.05" value="' + (it.tintK || 0.5) + '" style="width:70px;vertical-align:middle">' +
      '<button data-a="tint" style="' + BTN + '">Paint</button>' + (it.tint ? '<button data-a="untint" style="' + BTN + '">✖ Own colours</button>' : "") + "</div>";
    if (veh) {
      var drv = Lk === "drive" || it.drive, v = it.veh || {}, GL = LVS.GlbVehicles ? LVS.GlbVehicles.GLASS : [];
      h += '<div style="margin-top:6px;padding:6px;border-radius:10px;background:rgba(90,160,220,0.14);border:1px solid rgba(90,160,220,0.4)"><b>🚗 Vehicle</b> ';
      if (up) h += '<button data-a="drive" style="' + BTN + (it.drive ? "background:rgba(39,120,90,0.95);" : "") + '">' + (it.drive ? "✔ Drivable (🚗 ENTER VEHICLE)" : "Make it drivable") + "</button>";
      if (drv) {
        h += '<div style="font-size:11px;opacity:.75;margin:3px 0">🪟 Glass: pick the colour its windows are painted, and where they are, to make them see-through</div>' +
          GL.map(function (k) { return '<button data-glass="' + k + '" style="' + BTN + ((v.glass || (Lk === "drive" ? LVS.GlbVehicles.specs[L.spec].glass : "dark")) === k ? "background:rgba(224,69,123,0.8);" : "") + '">' + k + "</button>"; }).join("") +
          '<div style="font-size:11px">Window band <button data-band="0,-" style="' + BTN + '">bottom ▼</button><button data-band="0,+" style="' + BTN + '">bottom ▲</button><button data-band="1,-" style="' + BTN + '">top ▼</button><button data-band="1,+" style="' + BTN + '">top ▲</button>' +
          '<button data-a="cab" style="' + BTN + (v.cab ? "background:rgba(224,69,123,0.8);" : "") + '">Cab only: ' + (v.cab ? "on" : "off") + "</button></div>" +
          '<div style="font-size:12px;margin-top:3px">🛞 Wheels: tyre <input id="ws-tyre" type="color" value="' + (v.tyre || "#161616") + '" style="width:32px;height:22px;border:0;background:none"> rim <input id="ws-rim" type="color" value="' + (v.rim || "#d9dee4") + '" style="width:32px;height:22px;border:0;background:none"><button data-a="wheels" style="' + BTN + '">Paint wheels</button></div>';
        if (up) h += '<div style="font-size:11px">Wheel places <button data-wadj="0,-" style="' + BTN + '">front ◀</button><button data-wadj="0,+" style="' + BTN + '">front ▶</button><button data-wadj="1,-" style="' + BTN + '">back ◀</button><button data-wadj="1,+" style="' + BTN + '">back ▶</button><button data-wadj="2,-" style="' + BTN + '">smaller</button><button data-wadj="2,+" style="' + BTN + '">bigger</button>' +
          '<button data-a="flip" style="' + BTN + '">⇄ Front is the other end</button></div>';
      }
      h += "</div>";
    }
    if (up && (L.cat === "building" || L.cat === "house")) {
      var W = it.walkin;
      h += '<div style="margin-top:6px;padding:6px;border-radius:10px;background:rgba(39,120,90,0.16);border:1px solid rgba(39,120,90,0.5)"><b>🏢 Walk in</b> <button data-a="walkin" style="' + BTN + (W ? "background:rgba(39,120,90,0.95);" : "") + '">' + (W ? "✔ Floors, stairs, lift, furnished" : "Make it walk-in") + "</button>" +
        (W ? '<div style="font-size:11px">Floors <button data-wi="floors,-" style="' + BTN + '">－</button><b>' + (W.floors || 2) + '</b><button data-wi="floors,+" style="' + BTN + '">＋</button> Storey height <button data-wi="fh,-" style="' + BTN + '">－</button><b>' + (W.fh ? W.fh.toFixed(1) + " m" : "auto") + '</b><button data-wi="fh,+" style="' + BTN + '">＋</button>' +
          '<br>Door <button data-wi="door,-" style="' + BTN + '">◀</button><button data-wi="door,+" style="' + BTN + '">▶</button> Ground floor <button data-wi="ground,-" style="' + BTN + '">▼</button><button data-wi="ground,+" style="' + BTN + '">▲</button> Front wall <button data-wi="porch,-" style="' + BTN + '">out</button><button data-wi="porch,+" style="' + BTN + '">in</button></div>' : "") + "</div>";
    }
    if (Lk === "meal" || (Lk === "civic" && /^dining/.test(L.civic)) || (Lk === "glb" && it.walkin)) {
      var menus = LVS.Food ? Object.keys(LVS.Food.MENUS) : [];
      h += '<div style="font-size:12px;margin-top:4px">🍛 Menu <select id="ws-menu" style="padding:3px;border-radius:6px">' + menus.map(function (m) { return '<option' + ((it.menu || L.menu) === m ? " selected" : "") + ">" + m + "</option>"; }).join("") + '</select><button data-a="menu" style="' + BTN + '">Serve</button></div>';
    }
    return h;
  }
  function onClick(e) {
    var t = e.target.closest("button"); if (!t) return;
    var a = t.dataset.a;
    if (t.dataset.tab) { tab = t.dataset.tab; render(); return; }
    if (t.dataset.place) { place(t.dataset.place); toast("Placed — move it with the arrows, then tag it"); return; }
    if (t.dataset.sel) { sel = items.filter(function (it) { return it.id === t.dataset.sel; })[0] || null; render(); return; }
    if (t.dataset.delfile) { if (confirm("Remove this model from your library (and everything placed from it)?")) { removeFile(t.dataset.delfile); if (sel && sel.lib === t.dataset.delfile) sel = null; render(); } return; }
    if (t.dataset.mv) { var m = t.dataset.mv.split(",").map(Number); moveSel(m[0], m[1]); return; }
    if (a === "close") { toggle(false); return; }
    if (a === "dup") { duplicate(); return; }
    if (a === "snap") { snap = !snap; toast(snap ? "🧲 Moves land on a " + Math.max(0.25, step) + " m grid" : "🧲 Snap off"); render(); return; }
    if (a === "mystorey") { change(function (it) { var p = st.player; it.y = p.y + (libItem(it.lib).lift || 0); it.gnd = false; it.lv = p.lv || 0; }); return; }
    if (a === "table") { change(function (it) { var gy = it.lv ? st.player.y : groundAt(it.x, it.z); it.y = gy + 0.76; it.gnd = false; }); return; }
    if (a === "nums") {
      var q = function (id) { var el = panel.querySelector(id); return el && el.value !== "" ? +el.value : null; };
      change(function (it) {
        var nx = q("#ws-nx"), nz = q("#ws-nz"), ny = q("#ws-ny"), nr = q("#ws-nr"), ns = q("#ws-ns");
        if (nx !== null) it.x = nx; if (nz !== null) it.z = nz;
        if (ny !== null) { it.y = ny; it.gnd = false; } else { it.y = null; it.gnd = true; }
        if (nr !== null) it.yaw = nr * Math.PI / 180; if (ns !== null) it.scale = Math.max(0.1, Math.min(12, ns));
      }); return;
    }
    if (a === "tint") { change(function (it) { it.tint = panel.querySelector("#ws-tint").value; it.tintK = +panel.querySelector("#ws-tintk").value; }); return; }
    if (a === "untint") { change(function (it) { delete it.tint; }); return; }
    if (a === "drive") { change(function (it) { it.drive = !it.drive; }); if (sel.drive) toast("🚗 Walk up to it and 🚗 ENTER VEHICLE — set its glass and wheels here"); return; }
    if (t.dataset.glass) { change(function (it) { (it.veh = it.veh || {}).glass = t.dataset.glass; }); return; }
    if (t.dataset.band) { var bd = t.dataset.band.split(","); change(function (it) { var v = it.veh = it.veh || {}, L4 = libItem(it.lib), b0 = v.band || (L4.kind === "drive" ? LVS.GlbVehicles.specs[L4.spec].band.slice() : [0.45, 0.88]); b0[+bd[0]] = Math.max(0, Math.min(1, b0[+bd[0]] + (bd[1] === "+" ? 0.03 : -0.03))); v.band = b0; }); return; }
    if (a === "cab") { change(function (it) { var v = it.veh = it.veh || {}; v.cab = !v.cab; }); return; }
    if (a === "wheels") { change(function (it) { var v = it.veh = it.veh || {}; v.tyre = panel.querySelector("#ws-tyre").value; v.rim = panel.querySelector("#ws-rim").value; }); return; }
    if (t.dataset.wadj) { var wa = t.dataset.wadj.split(","); change(function (it) { var v = it.veh = it.veh || {}, w = v.wadj || [0, 0, 0]; w[+wa[0]] = +(w[+wa[0]] + (wa[1] === "+" ? 0.02 : -0.02)).toFixed(2); v.wadj = w; }); return; }
    if (a === "flip") { change(function (it) { var v = it.veh = it.veh || {}; v.flip = !v.flip; }); return; }
    if (a === "walkin") { change(function (it) { it.walkin = it.walkin ? null : { floors: 2 }; }); if (sel.walkin) toast("🏢 Walk in through its door — floors, stairs" + " and a lift inside. Set the door and floors here"); return; }
    if (t.dataset.wi) {
      var wi = t.dataset.wi.split(","), sg = wi[1] === "+" ? 1 : -1;
      change(function (it) {
        var W = it.walkin; if (!W) return;
        if (wi[0] === "floors") W.floors = Math.max(1, Math.min(8, (W.floors || 2) + sg));
        if (wi[0] === "fh") W.fh = Math.max(2.8, Math.min(6, (W.fh || 3.6) + sg * 0.2));
        if (wi[0] === "door") W.door = Math.max(-0.8, Math.min(0.8, (W.door || 0) + sg * 0.05));
        if (wi[0] === "ground") W.ground = Math.max(0, Math.min(0.3, (W.ground || 0.01) + sg * 0.01));
        if (wi[0] === "porch") W.porch = Math.max(0, Math.min(0.8, (W.porch || 0) + sg * 0.04));
      }); return;
    }
    if (a === "menu") { change(function (it) { it.menu = panel.querySelector("#ws-menu").value; }); return; }
    if (t.dataset.tool) { brush.tool = t.dataset.tool; render(); return; }
    if (t.dataset.br) { var R = [6, 8, 12, 16, 24, 32, 48, 64], ri = R.indexOf(brush.r); brush.r = R[Math.max(0, Math.min(R.length - 1, ri + (t.dataset.br === "+" ? 1 : -1)))]; render(); return; }
    if (t.dataset.ba) { var A = [0.25, 0.5, 1, 2, 3, 5, 8], ai = A.indexOf(brush.a); brush.a = A[Math.max(0, Math.min(A.length - 1, ai + (t.dataset.ba === "+" ? 1 : -1)))]; render(); return; }
    if (a === "at") { brush.at = brush.at === "ahead" ? "feet" : "ahead"; render(); return; }
    if (a === "shape") { shapeLand(); return; }
    if (a === "lundo") { undoLand(); return; }
    if (a === "lreset") { resetLand(); return; }
    if (a === "rpt") { roadPoint(); return; }
    if (a === "rundo") { draft.pop(); draftMarks(); render(); return; }
    if (a === "rclear") { draft = []; draftMarks(); render(); return; }
    if (a === "rbuild") { buildRoad(); return; }
    if (t.dataset.rdel) { if (confirm("Take this road away?")) removeRoad(t.dataset.rdel); return; }
    if (a === "step") { step = step === 1 ? 5 : step === 5 ? 0.25 : 1; render(); return; }
    if (a === "rotl" || a === "rotr") { change(function (it) { var L = libItem(it.lib); it.yaw = (it.yaw || 0) + (a === "rotl" ? 1 : -1) * (L && L.kind === "build" ? Math.PI / 2 : Math.PI / 12); }); return; }
    if (a === "big" || a === "small") { change(function (it) { it.scale = Math.max(0.2, Math.min(8, (it.scale || 1) * (a === "big" ? 1.15 : 1 / 1.15))); }); return; }
    if (a === "up" || a === "down") { change(function (it) { it.y = (it.y || 0) + (a === "up" ? 0.25 : -0.25) * (step >= 1 ? step : 1); it.gnd = false; }); return; }
    if (a === "ground") { change(function (it) { it.y = null; }); return; }
    if (a === "here") { change(function (it) { var p = st.player; it.x = p.x + Math.sin(p.yaw || 0) * 6; it.z = p.z + Math.cos(p.yaw || 0) * 6; it.y = null; }); return; }
    if (t.dataset.refl) { LVS.Reflect.setMode(t.dataset.refl); toast("✨ Reflective glass: " + t.dataset.refl); render(); return; }
    if (a === "solid") { change(function (it) { it.solid = it.solid === false ? true : false; }); toast(sel.solid === false ? "You can walk through it now" : "It's solid"); return; }
    if (a === "refl") { change(function (it) { it.reflect = !it.reflect; }); if (sel.reflect && LVS.Reflect.mode() === "off") { LVS.Reflect.setMode("soft"); toast("🪞 Reflective — reflections turned on (Soft)"); } return; }
    if (a === "same" && sel) { var n = 0; items.forEach(function (it) { if (it.lib === sel.lib && it !== sel) { it.solid = sel.solid; it.reflect = sel.reflect; realize(it); n++; } }); save(); toast("Done for " + n + " more"); render(); return; }
    if (a === "wexport") {
      var data = { game: "leonida-vice-sunset", kind: "world", v: 1, saved: new Date().toISOString(), items: JSON.parse(localStorage.getItem(STORE) || "[]"), land: landOps(), roads: roads(), files: myFiles() };
      var url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" })), aa = document.createElement("a");
      aa.href = url; aa.download = "vice-world-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.appendChild(aa); aa.click(); aa.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast("World saved: " + items.length + " things, " + landOps().length + " land changes"); return;
    }
    if (a === "fl+" || a === "fl-") { change(function (it) { var L = libItem(it.lib); it.floors = Math.max(1, Math.min(40, (it.floors || L.floors || 4) + (a === "fl+" ? 1 : -1))); }); return; }
    if (a === "tag" && sel) {
      sel.name = panel.querySelector("#ws-name").value.trim(); sel.role = panel.querySelector("#ws-role").value; sel.desc = panel.querySelector("#ws-desc").value.trim();
      var L3 = libItem(sel.lib); if (L3 && L3.kind === "build") realize(sel);        // the shop sign carries its name
      save(); if (LVS.Brain && LVS.Brain.worldChanged) LVS.Brain.worldChanged(); toast("Tagged: everyone in the world knows about " + (sel.name || "it") + " now"); render(); return;
    }
    if (a === "del" && sel) { unrealize(sel); items = items.filter(function (it) { return it !== sel; }); sel = null; save(); render(); return; }
    if (a === "desel") { sel = null; render(); return; }
    if (a === "upload") {
      var f = panel.querySelector("#ws-file").files[0]; if (!f) { toast("Choose a .glb or .gltf file first"); return; }
      if (!/\.(glb|gltf)$/i.test(f.name)) { toast("That isn't a .glb or .gltf file"); return; }
      var meta = { name: panel.querySelector("#ws-uname").value.trim(), cat: panel.querySelector("#ws-ucat").value, role: panel.querySelector("#ws-urole").value, desc: panel.querySelector("#ws-udesc").value.trim(), size: panel.querySelector("#ws-usize").value, walk: panel.querySelector("#ws-uwalk").checked };
      upload(f, meta).then(function (id) { tab = meta.cat; toast("Added to your library — tap it to place it"); render(); }).catch(function (e) { toast("Could not save the file: " + (e && e.message ? e.message : e)); });
    }
  }
  function importWorld(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var d; try { d = JSON.parse(fr.result); } catch (e) { toast("That isn't a world file"); return; }
      if (!d || d.kind !== "world" || !Array.isArray(d.items)) { toast("That isn't a world file"); return; }
      if (!confirm("Load this world (" + d.items.length + " things, " + (d.land || []).length + " land changes)? What you built here is replaced.")) return;
      var have = {}; myFiles().forEach(function (f) { have[f.id] = 1; });
      var missing = d.items.filter(function (it) { return !libItem(it.lib) && !have[it.lib]; }).length;
      localStorage.setItem(STORE, JSON.stringify(d.items));
      var landChanged = JSON.stringify(d.land || []) !== JSON.stringify(landOps());
      saveLand(d.land || []);
      if (Array.isArray(d.roads)) { if (JSON.stringify(d.roads) !== JSON.stringify(roads())) landChanged = true; saveRoads(d.roads); }
      if (Array.isArray(d.files)) { var mf = myFiles(); d.files.forEach(function (f) { if (!have[f.id]) mf.push(Object.assign({ missing: true }, f)); }); }
      if (landChanged) { toast("Loading the world…"); setTimeout(function () { location.reload(); }, 600); return; }
      items.forEach(unrealize); sel = null; loaded = false; load(); render();
      toast("World loaded" + (missing ? " — " + missing + " things use models uploaded on another device" : ""));
    };
    fr.readAsText(file);
  }
  function toggle(on) {
    open = on === undefined ? !open : !!on;
    if (open && !panel) {
      panel = document.createElement("div"); panel.id = "world-studio"; panel.style.cssText = CSS;
      panel.addEventListener("click", onClick);
      panel.addEventListener("change", function (e) {
        if (e.target && e.target.id === "ws-wimport" && e.target.files[0]) importWorld(e.target.files[0]);
        if (e.target && e.target.id === "ws-file" && e.target.files[0]) {          // chosen: show it, name it, point at the button that adds it
          var f = e.target.files[0], fn = panel.querySelector("#ws-fname"), nm = panel.querySelector("#ws-uname"), ub = panel.querySelector('[data-a="upload"]');
          var ok = /\.(glb|gltf)$/i.test(f.name);
          if (fn) fn.textContent = ok ? "✅ " + f.name + " (" + (f.size / 1048576).toFixed(1) + " MB) — fill in below, then add it" : "⚠ " + f.name + " isn't a .glb or .gltf file";
          if (ok && nm && !nm.value) nm.value = f.name.replace(/\.(glb|gltf)$/i, "").replace(/[_-]+/g, " ").slice(0, 40);
          if (ok && ub) { ub.style.boxShadow = "0 0 0 2px #7dffb0"; try { ub.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (x) {} }
        }
      });
      ["pointerdown", "touchstart", "keydown", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      document.body.appendChild(panel);
    }
    if (panel) panel.style.display = open ? "block" : "none";
    if (open) render();
  }
  var acc = 0;
  function update(dt) {
    if (!loaded) { acc += dt; if ((LVS.IslandLife && LVS.IslandLife.ready()) || acc > 25) load(); return; }
    // plants placed before the islands' shapes existed
    items.forEach(function (it) { if (it._wait && LVS.IslandLife && LVS.IslandLife.ready()) { it._wait = false; realize(it); } });
    tintAcc += dt;
    if (tintAcc > 1) { tintAcc = 0; items.forEach(function (it) { if (it.tint && it._car && it._tinted !== countMeshes(it._car.mesh)) tint(it); }); }      // a vehicle's model arrives later
    // a pulsing ring round the selected thing
    if (open && sel && sel._g) {
      if (!ring) { ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48), new THREE.MeshBasicMaterial({ color: 0xe0457b, transparent: true, opacity: 0.8, depthTest: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 10; st.scene.add(ring); }
      var L = libItem(sel.lib) || {}, r = L.kind === "build" ? Math.max(sel.w || L.w, sel.d || L.d) * 0.75 * (L.b === "paving" ? sel.scale || 1 : 1) : sel._size ? Math.max(sel._size[0], sel._size[2]) * 0.7 : 2 * (sel.scale || 1);
      ring.visible = true; ring.position.set(sel.x, (sel.y || 0) + 0.15, sel.z); ring.scale.setScalar(r * (1 + 0.05 * Math.sin(performance.now() / 200)));
    } else if (open && tab === "land" && st.player) {
      if (!ring) { ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48), new THREE.MeshBasicMaterial({ color: 0xe0457b, transparent: true, opacity: 0.8, depthTest: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.renderOrder = 10; st.scene.add(ring); }
      var bc = brushAt(), by = groundAt(bc.x, bc.z);
      ring.visible = true; ring.position.set(bc.x, by + 0.3, bc.z); ring.scale.setScalar((brush.tool === "plain" ? brush.r * 2 : brush.r) * (1 + 0.03 * Math.sin(performance.now() / 200)));
    } else if (ring) ring.visible = false;
  }
  var ring = null, tintAcc = 0;
  function init(state) { st = state; }
  /* 🛠 Edit (js/11b-editor.js) moves, turns and resizes what you built too */
  function itemById(id) { return items.filter(function (it) { return it.id === id; })[0] || null; }
  function fromEditor(id, e) {
    var it = itemById(id); if (!it) return null;
    if (e.del) { unrealize(it); items = items.filter(function (q) { return q !== it; }); if (sel === it) sel = null; save(); return null; }
    if (e.x !== undefined) it.x = e.x; if (e.z !== undefined) it.z = e.z; if (e.yaw !== undefined) it.yaw = e.yaw;
    if (e.y !== undefined && e.y !== null) { it.y = e.y; it.gnd = false; } else if (e.x !== undefined) it.y = null;
    if (e.scaleBy) it.scale = Math.max(0.1, Math.min(12, (it.scale || 1) * e.scaleBy));
    if (e.solid !== undefined) it.solid = e.solid;
    realize(it); save(); render();
    return it._g;
  }
  // put a library thing exactly here (🔁 Replace in 🛠 Edit)
  function placeAt(libId, x, z, yaw, scale) {
    var L = libItem(libId); if (!L) return null;
    var it = { id: "w" + Date.now().toString(36) + Math.floor(Math.random() * 1e4), lib: libId, x: x, z: z, y: null, yaw: yaw || 0, scale: scale || 1, seed: Math.floor(Math.random() * 1000), name: "", role: L.role || "", desc: "" };
    items.push(it); realize(it); save(); render();
    return it;
  }
  function library() { return LIB.map(function (L) { return { id: L.id, name: L.name, cat: L.cat }; }).concat(myFiles().map(function (f) { return { id: f.id, name: "⬆ " + f.name, cat: f.cat }; })).filter(function (L) { return L.cat !== "land"; }); }

  return { fromEditor: fromEditor, placeAt: placeAt, library: library, item: itemById, init: init, update: update, toggle: toggle, isOpen: function () { return open; }, describe: describe, at: at, items: function () { return items; }, ROLES: ROLES, CATS: CATS, landReplay: landReplay, roads: roads, _road: { point: roadPoint, build: buildRoad, draft: function () { return draft; } }, _brush: brush, _shape: shapeLand, _place: place, _sel: function () { return sel; } };
})();
