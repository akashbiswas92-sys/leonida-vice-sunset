/* =========================================================================
   LVS.Food — 🍛 food on plates and water in glasses, eaten away
   - Dishes made here (no files): roti, rice, dal, chicken curry, noodles,
     bread, sabzi, biryani, salad, samosa, laddoo, jalebi, gulab jamun,
     barfi, chai, popcorn, and a glass of water.
   - A meal is a steel thali or a plate with katoris (bowls) round it and a
     glass of water beside it. meal.set(t) eats it (0 = full, 1 = all gone):
     rotis and pieces go one by one, rice and noodles shrink, the dal and
     the gravy sink in their bowls. meal.drink(t) empties the glass.
   - At home: whoever sits down to eat at the dining table gets a meal in
     front of them (js/06d-population.js), and it empties as they eat. The
     empty plate is cleared away a little after they get up.
   - Out (js/03p-civic.js): restaurant, dhaba, sweet shop and wedding-hall
     tables are laid with full plates; you eat them with ✋ USE.
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.Food = (function () {
  var mats = {}, tex = {};
  function canvasTex(key, w, h, draw) {
    if (tex[key]) return tex[key];
    var c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (tex[key] = t);
  }
  function speckle(base, dots, n, rmax) {
    return function (g, w, h) {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (var i = 0; i < n; i++) { g.fillStyle = dots[i % dots.length]; g.globalAlpha = 0.35 + Math.random() * 0.5; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 0.6 + Math.random() * rmax, 0, Math.PI * 2); g.fill(); }
      g.globalAlpha = 1;
    };
  }
  function M(key, opts) {
    if (mats[key]) return mats[key];
    var o = Object.assign({ roughness: 0.6, metalness: 0 }, opts);
    if (o.tex) { o.map = o.tex; delete o.tex; }
    return (mats[key] = new THREE.MeshStandardMaterial(o));
  }
  function mat(k) {
    switch (k) {
      case "steel": return M(k, { color: 0xd9dde2, metalness: 0.92, roughness: 0.22 });
      case "plate": return M(k, { color: 0xf7f5f0, roughness: 0.25 });
      case "roti": return M(k, { tex: canvasTex("roti", 128, 128, speckle("#d9a866", ["#8a5a2b", "#6e4220", "#b98445"], 160, 3.2)), roughness: 0.85 });
      case "rice": return M(k, { tex: canvasTex("rice", 128, 128, speckle("#f8f6ee", ["#ffffff", "#e9e3d2", "#efe8d8"], 900, 1.4)), roughness: 0.7 });
      case "biryani": return M(k, { tex: canvasTex("biryani", 128, 128, speckle("#e9b54a", ["#fff4d8", "#c86a1a", "#f6e2a6", "#7b3d12"], 900, 1.6)), roughness: 0.7 });
      case "dal": return M(k, { color: 0xe0a51f, roughness: 0.35 });
      case "gravy": return M(k, { color: 0xb8461a, roughness: 0.3 });
      case "palak": return M(k, { color: 0x3f6b22, roughness: 0.45 });
      case "chicken": return M(k, { color: 0x8a3e17, roughness: 0.55 });
      case "noodle": return M(k, { color: 0xe8c77a, roughness: 0.45 });
      case "greens": return M(k, { color: 0x3c9a3a, roughness: 0.6 });
      case "carrot": return M(k, { color: 0xe46a1c, roughness: 0.6 });
      case "crumb": return M(k, { color: 0xf1dfb6, roughness: 0.9 });
      case "crust": return M(k, { color: 0xa8662c, roughness: 0.8 });
      case "onion": return M(k, { color: 0xe9c6d6, roughness: 0.5 });
      case "cucumber": return M(k, { color: 0x8ccf6a, roughness: 0.5 });
      case "lemon": return M(k, { color: 0xf3d33c, roughness: 0.5 });
      case "samosa": return M(k, { color: 0xd39a3e, roughness: 0.75 });
      case "laddoo": return M(k, { tex: canvasTex("laddoo", 64, 64, speckle("#f0951b", ["#ffb43c", "#d77808"], 300, 1.5)), roughness: 0.8 });
      case "jalebi": return M(k, { color: 0xf28a12, roughness: 0.25, emissive: 0x3a1600 });
      case "jamun": return M(k, { color: 0x4a1f0e, roughness: 0.3 });
      case "syrup": return M(k, { color: 0xc98a2a, roughness: 0.1, transparent: true, opacity: 0.8 });
      case "barfi": return M(k, { color: 0xf3ead4, roughness: 0.7 });
      case "pista": return M(k, { color: 0x8dbb4a, roughness: 0.7 });
      case "silver": return M(k, { color: 0xeeeeee, metalness: 1, roughness: 0.2 });
      case "chai": return M(k, { color: 0x9c6a3d, roughness: 0.25 });
      case "cup": return M(k, { color: 0xf4efe6, roughness: 0.3 });
      case "popcorn": return M(k, { color: 0xfff1c9, roughness: 0.9 });
      case "box": return M(k, { tex: canvasTex("pbox", 64, 64, function (g, w, h) { for (var i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#fff" : "#d81e2a"; g.fillRect(i * w / 8, 0, w / 8, h); } }), roughness: 0.7 });
      case "glass": return M(k, { color: 0xdfeff5, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
      case "water": return M(k, { color: 0x9fd2e6, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false });
      default: return M("x", { color: 0x999999 });
    }
  }
  function mesh(geo, m, x, y, z) { var o = new THREE.Mesh(geo, mat(m)); o.position.set(x || 0, y || 0, z || 0); o.castShadow = false; o.receiveShadow = true; return o; }
  function rnd(seed) { var s = seed || 1; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

  /* ---------------- the dishes: each { obj, eat(f) }, f = how much is eaten ---------------- */
  // a katori (bowl) with something in it that sinks as it's eaten
  function katori(fill, r) {
    r = r || 0.045;
    var g = new THREE.Group(), wall = new THREE.CylinderGeometry(r, r * 0.8, 0.032, 20, 1, true);
    var b = mesh(wall, "steel", 0, 0.016, 0); b.material.side = THREE.DoubleSide; g.add(b);
    g.add(mesh(new THREE.CircleGeometry(r * 0.8, 20).rotateX(-Math.PI / 2), "steel", 0, 0.001, 0));
    var top = mesh(new THREE.CircleGeometry(r * 0.96, 20).rotateX(-Math.PI / 2), fill, 0, 0.028, 0); g.add(top);
    return { obj: g, top: top, eat: function (f) { var k = 1 - f; top.visible = k > 0.03; top.position.y = 0.004 + 0.024 * k; top.scale.setScalar(0.8 + 0.2 * k); } };
  }
  var D = {
    roti: function (R) {
      var g = new THREE.Group(), list = [];
      for (var i = 0; i < 3; i++) { var m = mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.005, 22), "roti", (R() - 0.5) * 0.01, 0.004 + i * 0.006, (R() - 0.5) * 0.01); m.rotation.y = R() * 6; m.rotation.z = (R() - 0.5) * 0.06; g.add(m); list.push(m); }
      // the top roti goes first
      return { obj: g, eat: function (f) { list.forEach(function (m, i) { m.visible = (i + 1) / list.length > f + 0.01; }); } };
    },
    rice: function (R, kind) {
      var m = mesh(new THREE.SphereGeometry(0.05, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), kind || "rice", 0, 0, 0); m.scale.set(1, 0.7, 1);
      var g = new THREE.Group(); g.add(m);
      if (kind === "biryani") for (var i = 0; i < 4; i++) { var p = mesh(new THREE.SphereGeometry(0.011, 8, 6), "chicken", (R() - 0.5) * 0.05, 0.02 + R() * 0.012, (R() - 0.5) * 0.05); p.scale.set(1.3, 0.8, 1); m.add(p); }
      return { obj: g, eat: function (f) { var k = 1 - f; m.visible = k > 0.04; m.scale.set(0.45 + 0.55 * k, 0.7 * k + 0.05, 0.45 + 0.55 * k); } };
    },
    dal: function () { return katori("dal"); },
    sabzi: function () { return katori("palak"); },
    chicken: function (R) {
      var k = katori("gravy", 0.055), pcs = [];
      for (var i = 0; i < 4; i++) { var p = mesh(new THREE.SphereGeometry(0.014, 8, 6), "chicken", Math.cos(i * 1.6) * 0.022, 0.03, Math.sin(i * 1.6) * 0.022); p.scale.set(1.4, 0.8, 1.1); p.rotation.y = R() * 3; k.obj.add(p); pcs.push(p); }
      var e0 = k.eat;
      return { obj: k.obj, eat: function (f) { e0(f); pcs.forEach(function (p, i) { p.visible = (pcs.length - i) / pcs.length > f + 0.01; p.position.y = k.top.position.y + 0.006; }); } };
    },
    noodles: function (R) {
      var g = new THREE.Group(), strands = [];
      for (var i = 0; i < 14; i++) {
        var pts = [], a = R() * 6.28, rr = 0.01 + R() * 0.035;
        for (var j = 0; j < 7; j++) pts.push(new THREE.Vector3(Math.cos(a + j * 0.9) * rr * (1 + 0.3 * Math.sin(j)), 0.006 + R() * 0.018, Math.sin(a + j * 0.9) * rr));
        var s = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.0022, 4), "noodle"); g.add(s); strands.push(s);
      }
      for (var c = 0; c < 6; c++) { var bit = mesh(new THREE.BoxGeometry(0.012, 0.004, 0.006), c % 2 ? "greens" : "carrot", (R() - 0.5) * 0.06, 0.024, (R() - 0.5) * 0.06); bit.rotation.y = R() * 3; g.add(bit); strands.push(bit); }
      return { obj: g, eat: function (f) { strands.forEach(function (s, i) { s.visible = (strands.length - i) / strands.length > f + 0.01; }); } };
    },
    bread: function (R) {
      var g = new THREE.Group(), sl = [];
      for (var i = 0; i < 3; i++) {
        var s = new THREE.Group(); s.add(mesh(new THREE.BoxGeometry(0.08, 0.011, 0.08), "crust")); var c = mesh(new THREE.BoxGeometry(0.072, 0.0116, 0.072), "crumb"); s.add(c);
        s.position.set(i * 0.012 - 0.012, 0.007 + i * 0.012, i * 0.01 - 0.01); s.rotation.y = 0.2 * i; g.add(s); sl.push(s);
      }
      return { obj: g, eat: function (f) { sl.forEach(function (s, i) { s.visible = (sl.length - i) / sl.length > f + 0.01; }); } };
    },
    salad: function () {
      var g = new THREE.Group(), it = [];
      for (var i = 0; i < 3; i++) { var o = mesh(new THREE.TorusGeometry(0.014, 0.003, 5, 14).rotateX(Math.PI / 2), "onion", -0.02 + i * 0.02, 0.005, 0.01); g.add(o); it.push(o); }
      for (var j = 0; j < 3; j++) { var c = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.004, 12), "cucumber", -0.015 + j * 0.016, 0.004, -0.016); g.add(c); it.push(c); }
      var l = mesh(new THREE.SphereGeometry(0.014, 10, 6, 0, Math.PI), "lemon", 0.03, 0.006, -0.03); l.rotation.x = -Math.PI / 2; g.add(l); it.push(l);
      return { obj: g, eat: function (f) { it.forEach(function (s, i) { s.visible = (it.length - i) / it.length > f + 0.01; }); } };
    },
    samosa: function () {
      var g = new THREE.Group(), it = [];
      for (var i = 0; i < 2; i++) { var s = mesh(new THREE.ConeGeometry(0.03, 0.045, 3), "samosa", -0.02 + i * 0.042, 0.016, 0); s.rotation.set(Math.PI / 2, 0, 0.3 + i); s.scale.set(1, 1, 0.7); g.add(s); it.push(s); }
      return { obj: g, eat: function (f) { it.forEach(function (s, i) { s.visible = (it.length - i) / it.length > f + 0.01; }); } };
    },
    laddoo: function () {
      var g = new THREE.Group(), it = [], pos = [[-0.02, 0, -0.015], [0.02, 0, -0.015], [0, 0, 0.02], [0, 0.03, 0]];
      pos.forEach(function (p) { var s = mesh(new THREE.SphereGeometry(0.019, 12, 9), "laddoo", p[0], 0.019 + p[1], p[2]); g.add(s); it.push(s); });
      return { obj: g, eat: function (f) { it.forEach(function (s, i) { s.visible = (it.length - i) / it.length > f + 0.01; }); } };
    },
    jalebi: function () {
      var g = new THREE.Group(), it = [];
      for (var i = 0; i < 3; i++) {
        var pts = []; for (var t = 0; t < 26; t++) { var a = t * 0.62, r = 0.004 + t * 0.0012; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
        var j = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.0035, 5), "jalebi", -0.028 + i * 0.028, 0.006 + (i === 1 ? 0.007 : 0), (i % 2) * 0.012); g.add(j); it.push(j);
      }
      return { obj: g, eat: function (f) { it.forEach(function (s, i) { s.visible = (it.length - i) / it.length > f + 0.01; }); } };
    },
    jamun: function () {
      var k = katori("syrup", 0.05), it = [];
      for (var i = 0; i < 3; i++) { var s = mesh(new THREE.SphereGeometry(0.016, 12, 8), "jamun", -0.018 + i * 0.018, 0.028, (i % 2) * 0.012 - 0.006); s.scale.y = 0.9; k.obj.add(s); it.push(s); }
      var e0 = k.eat;
      return { obj: k.obj, eat: function (f) { e0(f * 0.6); it.forEach(function (s, i) { s.visible = (it.length - i) / it.length > f + 0.01; }); } };
    },
    barfi: function () {
      var g = new THREE.Group(), it = [];
      for (var i = 0; i < 4; i++) { var b = mesh(new THREE.BoxGeometry(0.03, 0.012, 0.03), i % 2 ? "pista" : "barfi", (i % 2) * 0.034 - 0.017, 0.006, Math.floor(i / 2) * 0.034 - 0.017); b.rotation.y = Math.PI / 4; var v = mesh(new THREE.PlaneGeometry(0.026, 0.026).rotateX(-Math.PI / 2), "silver", 0, 0.0062, 0); b.add(v); g.add(b); it.push(b); }
      return { obj: g, eat: function (f) { it.forEach(function (s, i) { s.visible = (it.length - i) / it.length > f + 0.01; }); } };
    },
    popcorn: function (R) {
      var g = new THREE.Group(), bx = mesh(new THREE.CylinderGeometry(0.05, 0.035, 0.12, 8, 1, true), "box", 0, 0.06, 0); bx.material.side = THREE.DoubleSide; g.add(bx);
      var it = []; for (var i = 0; i < 18; i++) { var c = mesh(new THREE.IcosahedronGeometry(0.009, 0), "popcorn", (R() - 0.5) * 0.07, 0.11 + R() * 0.03, (R() - 0.5) * 0.07); g.add(c); it.push(c); }
      return { obj: g, eat: function (f) { it.forEach(function (s, i) { s.visible = (it.length - i) / it.length > f + 0.01; }); } };
    }
  };
  // drinks: a glass of water (or a cup of chai) whose level drops as it's drunk
  function glassOf(kind) {
    var g = new THREE.Group(), tea = kind === "chai";
    var h = tea ? 0.06 : 0.11, r = tea ? 0.032 : 0.032;
    var wall = mesh(new THREE.CylinderGeometry(r, r * 0.85, h, 18, 1, true), tea ? "cup" : "glass", 0, h / 2, 0); if (tea) wall.material.side = THREE.DoubleSide; g.add(wall);
    g.add(mesh(new THREE.CylinderGeometry(r * 0.85, r * 0.85, 0.008, 18), tea ? "cup" : "glass", 0, 0.004, 0));
    var liq = mesh(new THREE.CylinderGeometry(r * 0.93, r * 0.82, 1, 18), tea ? "chai" : "water", 0, 0, 0); g.add(liq);
    var full = h * 0.82;
    function lvl(k) { liq.visible = k > 0.02; liq.scale.set(0.9 + 0.1 * k, Math.max(0.001, full * k), 0.9 + 0.1 * k); liq.position.y = 0.008 + full * k / 2; }
    lvl(1); g.renderOrder = 3;
    return { obj: g, eat: function (f) { lvl(1 - f); } };
  }

  /* ---------------- a meal ---------------- */
  var MENUS = {
    home: ["roti", "dal", "rice", "sabzi", "salad", "water"],
    restaurant: ["chicken", "rice", "roti", "dal", "salad", "water"],
    chinese: ["noodles", "chicken", "water"],
    breakfast: ["bread", "samosa", "chai"],
    dhaba: ["roti", "dal", "chicken", "salad", "chai"],
    sweets: ["laddoo", "jalebi", "jamun", "barfi", "water"],
    wedding: ["biryani", "chicken", "roti", "dal", "jamun", "water"],
    cinema: ["popcorn", "water"],
    snack: ["samosa", "chai"]
  };
  // where things go on the thali (x, z) and off it (the glass on the right)
  var SLOTS = { centre: [0, 0.02], k1: [-0.085, -0.06], k2: [0, -0.095], k3: [0.085, -0.06], side: [-0.09, 0.05], side2: [0.09, 0.05] };
  function meal(menu, opts) {
    opts = opts || {};
    var list = Array.isArray(menu) ? menu : (MENUS[menu] || MENUS.home), R = rnd(opts.seed || 7), root = new THREE.Group(), dishes = [], drinks = [];
    root.name = "meal"; root.userData.noEdit = true;
    var single = list.filter(function (k) { return k !== "water" && k !== "chai"; }).length === 1 && list[0] === "popcorn";
    if (!single) {
      var thali = mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.012, 32), opts.plate === "china" ? "plate" : "steel", 0, 0.006, 0); root.add(thali);
      var rim = mesh(new THREE.TorusGeometry(0.157, 0.006, 6, 40).rotateX(Math.PI / 2), opts.plate === "china" ? "plate" : "steel", 0, 0.013, 0); root.add(rim);
    }
    var bowls = ["k1", "k2", "k3"], flat = ["centre", "side", "side2"], bi = 0, fi = 0;
    list.forEach(function (k) {
      if (k === "water" || k === "chai") { var gl = glassOf(k); gl.obj.position.set(0.22, 0, -0.06 + drinks.length * 0.09); root.add(gl.obj); drinks.push(gl); return; }
      var d = D[k === "biryani" ? "rice" : k](R, k === "biryani" ? "biryani" : undefined);
      var inBowl = k === "dal" || k === "sabzi" || k === "chicken" || k === "jamun";
      var s = single ? [0, 0] : SLOTS[inBowl ? (bowls[bi++] || flat[fi++] || "centre") : (flat[fi++] || bowls[bi++] || "centre")];
      d.obj.position.set(s[0], single ? 0 : 0.012, s[1]); root.add(d.obj); dishes.push(d);
    });
    var M = { group: root, eaten: 0, drunk: 0, list: list,
      set: function (t) { M.eaten = Math.max(0, Math.min(1, t)); dishes.forEach(function (d) { d.eat(M.eaten); }); },
      drink: function (t) { M.drunk = Math.max(0, Math.min(1, t)); drinks.forEach(function (d) { d.eat(M.drunk); }); },
      refill: function () { M.set(0); M.drink(0); },
      empty: function () { return M.eaten >= 0.999; } };
    return M;
  }
  // a glass of water on its own (to drink at a counter or a water cooler)
  function glass(kind) { var g = glassOf(kind || "water"), G = { group: g.obj, drunk: 0, drink: function (t) { G.drunk = Math.max(0, Math.min(1, t)); g.eat(G.drunk); } }; g.obj.userData.noEdit = true; return G; }

  /* ---------------- meals at home ---------------- */
  var st = null, homeMeals = [];          // { R, M, t, done, gone, x, z, yaw }
  var TABLE_H = 0.755;                     // the dining table's top over the floor
  function homeMeal(R, x, z, yaw) {
    if (!st || !st.scene) return;
    homeMeals.forEach(function (h) { if (h.R === R && !h.done) h.done = 0.01; });
    var M = meal(R.role === "kid" ? ["roti", "dal", "rice", "water"] : "home", { seed: (R.seed || 3) + (LVS.Population && LVS.Population.clock ? (LVS.Population.clock.day || 0) : 0) });
    M.group.position.set(x, -100, z); M.group.rotation.y = yaw + Math.PI; st.scene.add(M.group);
    homeMeals.push({ R: R, M: M, t: 0, done: 0, wait: 0.4, x: x, z: z });
  }
  function update(dt) {
    if (!st) return;
    for (var i = homeMeals.length - 1; i >= 0; i--) {
      var h = homeMeals[i], R = h.R;
      if (h.wait > 0) {          // set down on the table once the eater has sat (their floor's height)
        h.wait -= dt;
        if (h.wait <= 0) { var y = R.root ? R.root.position.y : LVS.Physics.groundY(h.x, h.z, R.lv || 0); h.M.group.position.y = y - (R.seatH ? 0 : 0) + TABLE_H; }
        continue;
      }
      var eating = !h.done && R.act === "eat" && R.state === "stay";
      if (eating) { h.t += dt / 50; h.M.set(Math.min(1, h.t)); h.M.drink(Math.min(1, h.t * 1.3 - 0.15)); }
      else if (!h.done) h.done = 0.01;
      if (h.done) { h.done += dt; if (h.done > 25) { if (h.M.group.parent) h.M.group.parent.remove(h.M.group); homeMeals.splice(i, 1); } }
    }
  }
  function init(state) { st = state; }
  return { init: init, update: update, meal: meal, glass: glass, homeMeal: homeMeal, MENUS: MENUS, DISHES: Object.keys(D), _home: function () { return homeMeals; } };
})();
