/* =========================================================================
   LVS.WorldMap — the whole world on one map (tap the minimap)
   - Everything drawn top-down, north up (−z): the city strip and its
     buildings, the north outskirts and the temple, the Sagar Setu sea link,
     and the Navadweep Islands (a picture of the island model itself,
     rendered from above once it has loaded), its tracks and places.
   - Zoom with the wheel, a pinch or ＋ / －; drag to pan; ◎ centres on you.
   - Navigate: tap a place (or tap anywhere to drop a pin) → "Navigate":
     the way there along the roads and island tracks is drawn on this map
     and the minimap, and a guide under the minimap points along it.
     From the same card you can take an auto there (js/04b-autos.js).
   - Tracker: find a resident or an auto by name and follow it: it's
     ringed on the maps and the guide points to it.
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.WorldMap = (function () {
  var st, box, cv, ctx, panel, guide, list, search;
  var open = false, dirty = true;
  var view = { x: 640, z: -420, k: 0.42 };          // centre (world) and pixels per metre
  var islandImg = null, islandTried = false;
  var waypoint = null, routePts = null, routeFor = null, routeT = 0, routeLen = 0;
  var tracking = null;                               // { kind: "res" | "auto", ref, name }
  var selected = null;                               // the card: { kind, name, x, z, desc, ref }
  var pointers = {}, drag = null, pinch = null;
  var pois = [], poiT = -1, hidden = {}, homeOf = null;   // map symbols; categories switched off; the resident whose home is shown
  var legendBox, homeSel;

  function I() { return LVS.Islands && LVS.Islands.ready && LVS.Islands; }
  function playerXZ() {
    var p = st.player, v = p.inVehicle;
    return v ? { x: v.mesh.position.x, z: v.mesh.position.z, yaw: v.yaw } : { x: p.x, z: p.z, yaw: p.yaw };
  }
  function areaAt(x, z) {
    if (LVS.Islands && LVS.Islands.areaAt) return LVS.Islands.areaAt(x, z);
    return x > 16 ? (x > 52 ? "the bay" : "the beach") : "the city";
  }
  function fmtDist(m) { return m < 950 ? Math.round(m / 5) * 5 + " m" : (m / 1000).toFixed(1) + " km"; }

  /* ---------------- the island, seen from above ---------------- */
  function renderIsland() {
    var L = I(); if (!L || !L.ready() || !L.object || !L.object() || !st.renderer) return null;
    var obj = L.object(), r = L.mapRect, src = null;
    obj.updateMatrixWorld(true);
    obj.traverse(function (o) { if (o.isMesh && !src) src = o; });
    if (!src) return null;
    var mat = src.material, map = mat.map;
    var sc = new THREE.Scene(); sc.background = new THREE.Color(0x1d6f8f);
    var m = new THREE.Mesh(src.geometry, new THREE.MeshBasicMaterial({ map: map, color: 0xffffff, side: THREE.DoubleSide }));
    m.matrixAutoUpdate = false; m.matrix.copy(src.matrixWorld); sc.add(m);
    var W = 1024, H = Math.round(1024 * (r.z1 - r.z0) / (r.x1 - r.x0));
    var cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, hw = (r.x1 - r.x0) / 2, hh = (r.z1 - r.z0) / 2;
    var cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 1, 2000);
    cam.position.set(cx, 900, cz); cam.up.set(0, 0, -1); cam.lookAt(cx, 0, cz);
    var rt = new THREE.WebGLRenderTarget(W, H);
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    var R = st.renderer, prevRT = R.getRenderTarget(), prevSc = R.getScissorTest(), prevVp = new THREE.Vector4(); R.getViewport(prevVp);
    var px = new Uint8Array(W * H * 4);
    try {
      R.setScissorTest(false);
      R.setRenderTarget(rt);
      R.render(sc, cam);
      R.readRenderTargetPixels(rt, 0, 0, W, H, px);
    } finally {
      R.setRenderTarget(prevRT); R.setScissorTest(prevSc); R.setViewport(prevVp);
      rt.dispose(); m.material.dispose();
    }
    var c = document.createElement("canvas"); c.width = W; c.height = H;
    var cx2 = c.getContext("2d"), img = cx2.createImageData(W, H), row = W * 4;
    for (var y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * row, (H - y) * row), y * row);   // GL rows run bottom-up
    // the sea in the picture is flat: tint it to the map's sea so the island sits in it
    for (var y2 = 0; y2 < H; y2++) for (var x2 = 0; x2 < W; x2++) {
      var wx = r.x0 + (x2 + 0.5) / W * (r.x1 - r.x0), wz = r.z0 + (y2 + 0.5) / H * (r.z1 - r.z0), h = L.islandY(wx, wz), o = (y2 * W + x2) * 4;
      var CO = L.COAST !== undefined ? L.COAST : 0.35; if (h === null || h < CO) { var t = h === null ? 1 : Math.max(0, Math.min(1, (CO - h) / 0.6)); img.data[o] += (29 - img.data[o]) * t; img.data[o + 1] += (111 - img.data[o + 1]) * t; img.data[o + 2] += (143 - img.data[o + 2]) * t; }
      img.data[o + 3] = 255;
    }
    cx2.putImageData(img, 0, 0);
    return c;
  }
  function island() {
    if (!islandImg && !islandTried && I() && I().ready()) {
      islandTried = true;
      try { islandImg = renderIsland(); } catch (e) { if (window.console) console.warn("WorldMap:", e.message); }
    }
    return islandImg;
  }

  /* ---------------- drawing (shared by the big map and the minimap) ---------------- */
  function drawWorld(g, X, Y, K, w, h, big) {
    function rect(x0, x1, z0, z1, col) {
      var a = X(x0), b = X(x1), t = Y(z0), u = Y(z1);
      if (b < 0 || a > w || u < 0 || t > h) return;
      g.fillStyle = col; g.fillRect(a, t, Math.max(1, b - a), Math.max(1, u - t));
    }
    g.fillStyle = "#1d6f8f"; g.fillRect(0, 0, w, h);
    // the islands
    var L = LVS.Islands, img = island();
    if (L && L.mapRect) {
      var r = L.mapRect;
      if (img) g.drawImage(img, X(r.x0), Y(r.z0), (r.x1 - r.x0) * K, (r.z1 - r.z0) * K);
    }
    // the mainland: the city strip and the north outskirts
    rect(-2000, 16, -212, 2000, "#8f877a");
    rect(-2000, 16, -470, -212, "#8a9a6a");
    rect(-152, 40, -470, -210, "#94a56f");
    rect(16, 52, -470, 2000, "#e9d6a9");
    rect(-9, 9, -262, 210, "#565a60");
    rect(-15.5, -9, -210, 210, "#a89f8c"); rect(9, 15.5, -210, 210, "#a89f8c");
    rect(-55, 0, -260.5, -251.5, "#565a60");                 // the temple road
    for (var bz = -180; bz <= 180; bz += 20) rect(-31, -18, bz - 8, bz + 8, "#b5a58c");
    var mr = LVS.City && LVS.City.mapRects ? LVS.City.mapRects() : [];
    for (var i = 0; i < mr.length; i++) rect(mr[i].x0, mr[i].x1, mr[i].z0, mr[i].z1, mr[i].col);
    // the temple
    if (LVS.Temple && LVS.Temple.footprint) {
      var f = LVS.Temple.footprint; rect(f.x0, f.x1, f.z0, f.z1, "#e8c07a");
      if (K > 1.2) { g.strokeStyle = "#9b5a22"; g.lineWidth = 1; g.strokeRect(X(f.x0), Y(f.z0), (f.x1 - f.x0) * K, (f.z1 - f.z0) * K); }
    }
    // the sea link
    if (L && L.BZ !== undefined) {
      var bx1 = L.bridgeX1 ? L.bridgeX1() : 420;
      g.strokeStyle = "#3b3f46"; g.lineWidth = Math.max(2, L.BW * K); g.lineCap = "butt";
      g.beginPath(); g.moveTo(X(0), Y(L.BZ)); g.lineTo(X(bx1), Y(L.BZ)); g.stroke();
      g.strokeStyle = "#e9e3d0"; g.lineWidth = Math.max(0.6, 0.6 * K);
      g.beginPath(); g.moveTo(X(9), Y(L.BZ - L.BW / 2)); g.lineTo(X(bx1), Y(L.BZ - L.BW / 2)); g.moveTo(X(9), Y(L.BZ + L.BW / 2)); g.lineTo(X(bx1), Y(L.BZ + L.BW / 2)); g.stroke();
    }
    // island tracks
    if (L && L.tracks) {
      var T = L.tracks();
      g.strokeStyle = "#7a5b3a"; g.lineWidth = Math.max(1.5, 5.6 * K); g.lineJoin = "round"; g.lineCap = "round";
      Object.keys(T).forEach(function (k) {
        var P = T[k]; if (!P.length) return;
        g.beginPath(); g.moveTo(X(P[0].x), Y(P[0].z));
        for (var j = 1; j < P.length; j++) g.lineTo(X(P[j].x), Y(P[j].z));
        g.stroke();
      });
    }
    // the way you're going
    if (routePts && routePts.length > 1) {
      g.strokeStyle = big ? "rgba(140,90,255,0.95)" : "#b48cff"; g.lineWidth = big ? 4 : 2.4; g.lineJoin = "round"; g.lineCap = "round";
      g.beginPath(); g.moveTo(X(routePts[0].x), Y(routePts[0].z));
      for (var q = 1; q < routePts.length; q++) g.lineTo(X(routePts[q].x), Y(routePts[q].z));
      g.stroke();
    }
  }
  function dot(g, x, y, col, rr, w, h) {
    if (x < -6 || x > w + 6 || y < -6 || y > h + 6) return;
    g.fillStyle = col; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
  }
  function pin(g, x, y, col) {
    g.fillStyle = col; g.strokeStyle = "#1b1030"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 9, y - 12, x - 7, y - 22, x, y - 22); g.bezierCurveTo(x + 7, y - 22, x + 9, y - 12, x, y); g.fill(); g.stroke();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y - 15, 3, 0, Math.PI * 2); g.fill();
  }
  function trackPos() {
    if (!tracking) return null;
    var t = tracking.ref;
    if (tracking.kind === "auto") return { x: t.car.mesh.position.x, z: t.car.mesh.position.z };
    if (t.played) { var pp = playerXZ(); return { x: pp.x, z: pp.z }; }
    return { x: t.x, z: t.z };
  }

  // the minimap draws the world through here (js/11-controls.js)
  function drawMini(g, X, Y, K, w, h) {
    drawWorld(g, X, Y, K, w, h, false);
  }
  // markers on the minimap: the pin and whoever you track, held to the edge when off it
  function drawMiniMarks(g, X, Y, w, h) {
    function edge(x, z, col, ring) {
      var mx = X(x), my = Y(z), cx = w / 2, cy = h / 2, out = mx < 4 || mx > w - 4 || my < 4 || my > h - 4;
      if (out) {
        var dx = mx - cx, dy = my - cy, s = Math.min((w / 2 - 6) / Math.abs(dx || 1e-6), (h / 2 - 6) / Math.abs(dy || 1e-6));
        mx = cx + dx * s; my = cy + dy * s;
        g.save(); g.translate(mx, my); g.rotate(Math.atan2(dy, dx));
        g.fillStyle = col; g.beginPath(); g.moveTo(5, 0); g.lineTo(-3, -4); g.lineTo(-3, 4); g.closePath(); g.fill(); g.restore();
      } else if (ring) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(mx, my, 4.5, 0, Math.PI * 2); g.stroke(); }
      else { g.fillStyle = col; g.beginPath(); g.arc(mx, my, 3.2, 0, Math.PI * 2); g.fill(); g.strokeStyle = "#fff"; g.lineWidth = 1; g.stroke(); }
    }
    if (waypoint) edge(waypoint.x, waypoint.z, "#b48cff", false);
    var tp = trackPos(); if (tp) edge(tp.x, tp.z, "#ffd23f", true);
  }

  /* ---------------- the big map ---------------- */
  function toX(x) { return cv.width / 2 + (x - view.x) * view.k * dpr(); }
  function toY(z) { return cv.height / 2 + (z - view.z) * view.k * dpr(); }
  function fromXY(px, py) { var d = dpr(); return { x: view.x + (px * d - cv.width / 2) / (view.k * d), z: view.z + (py * d - cv.height / 2) / (view.k * d) }; }
  function dpr() { return Math.min(2, window.devicePixelRatio || 1); }
  function clampView() {
    view.k = Math.max(0.12, Math.min(8, view.k));
    view.x = Math.max(-500, Math.min(2000, view.x)); view.z = Math.max(-1500, Math.min(600, view.z));
  }
  function draw() {
    if (!open) return;
    var d = dpr(), W = Math.round(box.clientWidth * d), H = Math.round(box.clientHeight * d);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    var K = view.k * d;
    drawWorld(ctx, toX, toY, K, W, H, true);
    var fs = Math.round(12 * d);
    // homes, close up
    if (view.k > 3.2 && LVS.City) LVS.City.places().forEach(function (p) {
      if (!p.label || !isHome(p)) return;
      label(p.label, toX(p.x), toY(p.z), "#2a2234", "rgba(255,248,230,0.85)", Math.round(10.5 * d));
    });
    // people and vehicles
    if (view.k > 0.9 && st.residents) st.residents.forEach(function (r) { if (!r.inside && !r.ride) dot(ctx, toX(r.x), toY(r.z), "#f3e3c3", 2 * d, W, H); });
    st.cars.forEach(function (v) { if (!v.auto) dot(ctx, toX(v.mesh.position.x), toY(v.mesh.position.z), "#5ce1ff", 2.6 * d, W, H); });
    st.police.forEach(function (v) { dot(ctx, toX(v.mesh.position.x), toY(v.mesh.position.z), "#ff3b5c", 3 * d, W, H); });
    if (LVS.Autos) LVS.Autos.autos().forEach(function (a) {
      var x = toX(a.car.mesh.position.x), y = toY(a.car.mesh.position.z);
      if (x < -10 || x > W + 10 || y < -10 || y > H + 10) return;
      ctx.fillStyle = "#ffcc1a"; ctx.strokeStyle = "#1c5b2c"; ctx.lineWidth = 1.5 * d;
      ctx.beginPath(); ctx.arc(x, y, 4.2 * d, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
    // places
    var places = LVS.Islands ? LVS.Islands.places() : [];
    places.forEach(function (p) {
      var x = toX(p.x), y = toY(p.z);
      if (x < -60 || x > W + 60 || y < -30 || y > H + 30) return;
      ctx.font = Math.round(18 * d) + "px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(20,12,36,0.7)"; ctx.beginPath(); ctx.arc(x, y, 13 * d, 0, Math.PI * 2); ctx.fill();
      ctx.fillText(p.icon, x, y + d);
      label(p.name, x, y + 22 * d, "#fff", "rgba(20,12,36,0.72)", fs);
    });
    drawPois(d, W, H, fs);
    // the pin, whoever's tracked, and you
    if (waypoint) pin(ctx, toX(waypoint.x), toY(waypoint.z), "#b48cff");
    var tp = trackPos();
    if (tp) { ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 3 * d; ctx.beginPath(); ctx.arc(toX(tp.x), toY(tp.z), 10 * d, 0, Math.PI * 2); ctx.stroke(); label("👁 " + tracking.name, toX(tp.x), toY(tp.z) - 20 * d, "#1b1030", "#ffd23f", fs); }
    var me = playerXZ();
    ctx.save(); ctx.translate(toX(me.x), toY(me.z)); ctx.rotate(-me.yaw + Math.PI); ctx.scale(d * 1.6, d * 1.6);
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#e0337a"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(0, 2.5); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    // scale bar
    var mPerBar = [10, 25, 50, 100, 250, 500, 1000].filter(function (m) { return m * view.k > 50; })[0] || 1000, bw = mPerBar * K;
    ctx.fillStyle = "rgba(20,12,36,0.7)"; ctx.fillRect(10 * d, H - 30 * d, bw + 16 * d, 22 * d);
    ctx.fillStyle = "#fff"; ctx.fillRect(18 * d, H - 16 * d, bw, 3 * d);
    ctx.font = Math.round(10 * d) + "px sans-serif"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillText(fmtDist(mPerBar), 18 * d, H - 20 * d);
    dirty = false;
  }
  /* ---------------- symbols for useful places, the legend, a resident's home ---------------- */
  var CATS = [
    { k: "hospital", icon: "🏥", name: "Hospital", col: "#e8394d", re: /hospital|clinic|doctor/ },
    { k: "pharmacy", icon: "💊", name: "Pharmacy", col: "#2fb36b", re: /pharmacy|chemist|medical/ },
    { k: "police", icon: "👮", name: "Police", col: "#2d5bd8", re: /police/ },
    { k: "fire", icon: "🚒", name: "Fire station", col: "#d9361a", re: /fire/ },
    { k: "fuel", icon: "⛽", name: "Fuel pump", col: "#f08a1c", re: /fuel|petrol|gas station/ },
    { k: "food", icon: "🍽", name: "Restaurant / dhaba", col: "#c2410c", re: /restaurant|dhaba|food|eat/ },
    { k: "cafe", icon: "☕", name: "Café / sweets / bakery", col: "#8b5a2b", re: /cafe|café|chai|tea|bakery|sweet|mithai/ },
    { k: "bank", icon: "🏦", name: "Bank", col: "#0f766e", re: /bank/ },
    { k: "atm", icon: "🏧", name: "ATM", col: "#0e9f8f", re: /^atm$|\batm\b/ },
    { k: "shop", icon: "🛒", name: "Shop / market", col: "#7c3aed", re: /shop|store|grocery|kirana|market|bazaar|clothes|tailor/ },
    { k: "school", icon: "🏫", name: "School", col: "#ca8a04", re: /school|college/ },
    { k: "cinema", icon: "🎬", name: "Cinema", col: "#9d174d", re: /cinema|talkies|theatre/ },
    { k: "gym", icon: "🏋", name: "Gym / akhara", col: "#b45309", re: /gym|akhara|fitness/ },
    { k: "library", icon: "📚", name: "Library", col: "#78350f", re: /library/ },
    { k: "wedding", icon: "💐", name: "Wedding hall", col: "#be185d", re: /wedding|banquet/ },
    { k: "office", icon: "🏢", name: "Office", col: "#475569", re: /office|tech park|business/ },
    { k: "temple", icon: "🛕", name: "Temple", col: "#ea580c", re: /temple|mandir/ },
    { k: "park", icon: "🌳", name: "Park", col: "#15803d", re: /park/ },
    { k: "bus", icon: "🚏", name: "Bus stop", col: "#0369a1", re: /bus stop|^bus$|railway|station/ },
    { k: "transport", icon: "⛴", name: "Ferry / auto stand / harbour", col: "#0891b2", re: /ferry|jetty|harbour|pier|auto stand/ },
    { k: "sight", icon: "📍", name: "Sights", col: "#6d28d9", re: /./ }
  ];
  var CAT = {}; CATS.forEach(function (c) { CAT[c.k] = c; });
  function catOf(words) {
    var w = String(words || "").toLowerCase();
    for (var i = 0; i < CATS.length - 1; i++) if (CATS[i].re.test(w)) return CATS[i];
    return null;
  }
  // every useful place in the world: the city's buildings, the civic buildings and what you
  // built in the World Studio (by their role), the fuel station, the islands' stops and sights
  function gatherPois() {
    var out = [], seen = {};
    function add(cat, name, x, z, extra) {
      if (!cat || !isFinite(x) || !isFinite(z)) return;
      var key = cat.k + Math.round(x / 6) + "," + Math.round(z / 6);
      if (seen[key]) return; seen[key] = 1;
      var o = { cat: cat, name: name || cat.name, x: x, z: z }; if (extra) for (var k in extra) o[k] = extra[k];
      out.push(o);
    }
    try {
      if (LVS.City) LVS.City.places().forEach(function (p) {
        if (isHome(p) || /bench|beach|wall|door|window/.test(p.kind || "")) return;
        var c = p.kind === "bus" ? CAT.bus : p.kind === "park" ? CAT.park : catOf((p.kind || "") + " " + (p.label || ""));
        if (!c && /shop|grocery|clothes|bakery|cafe|pharmacy/.test(p.kind || "")) c = CAT.shop;
        add(c, p.label, p.x, p.z);
      });
    } catch (e) { }
    try {
      if (LVS.WorldStudio && LVS.WorldStudio.items) LVS.WorldStudio.items().forEach(function (it) {
        if ((!it.role && !it.name) || it.cat === "vehicle" || /^(firetruck|bus|jeep|auto)$/.test(it.lib || "") || /engine|car|bus|truck|bike|boat|rickshaw|taxi/.test(it.role || "")) return;
        var c = catOf(it.role) || (it.role ? null : catOf(it.name));
        add(c, it.name || it.role, it.x, it.z);
      });
    } catch (e) { }
    try {
      var F = LVS.Settlements && LVS.Settlements.plan && LVS.Settlements.plan();
      if (F && F.fuel) add(CAT.fuel, "Fuel station", F.fuel.x, F.fuel.z);
    } catch (e) { }
    try {
      if (LVS.Islands) LVS.Islands.places().forEach(function (p) {
        var c = catOf(p.name + " " + (p.key === "stand" ? "auto stand" : "")) || CAT.sight;
        add(c, p.name, p.x, p.z, { place: p });
      });
    } catch (e) { }
    return out;
  }
  function refreshPois() { pois = gatherPois(); poiT = 0; renderLegend(); }
  function drawPois(d, W, H, fs) {
    if (poiT < 0) refreshPois();
    var cell = 26 * d, taken = {};
    // a resident's home, chosen above
    var hp = homeOf && homeOf.family && homeOf.family.home;
    pois.forEach(function (p) {
      if (hidden[p.cat.k] || p.place) return;                  // the islands' stops draw themselves
      var x = toX(p.x), y = toY(p.z);
      if (x < -30 || x > W + 30 || y < -30 || y > H + 30) return;
      var gk = Math.round(x / cell) + ":" + Math.round(y / cell);   // zoomed out, one symbol per spot
      if (taken[gk] && view.k < 2.5) return; taken[gk] = 1;
      var r = (view.k < 0.6 ? 8 : 11) * d;
      ctx.fillStyle = p.cat.col; ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6 * d;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = Math.round(r * 1.15) + "px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#fff";
      ctx.fillText(p.cat.icon, x, y + d * 0.5);
      if (view.k > 1.6) label(p.name, x, y + r + 9 * d, "#2a2234", "rgba(255,248,230,0.9)", Math.round(10 * d));
    });
    if (hp) {
      var x = toX(hp.x), y = toY(hp.z);
      ctx.fillStyle = "#ffd23f"; ctx.strokeStyle = "#1b1030"; ctx.lineWidth = 2.5 * d;
      ctx.beginPath(); ctx.moveTo(x, y + 4 * d); ctx.arc(x, y - 18 * d, 14 * d, Math.PI * 0.75, Math.PI * 2.25); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.font = Math.round(16 * d) + "px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#000";
      ctx.fillText("🏠", x, y - 18 * d);
      label("Home of " + fullName(homeOf), x, y - 42 * d, "#1b1030", "#ffd23f", fs);
    }
  }
  function renderLegend() {
    if (!legendBox) return;
    var n = {}; pois.forEach(function (p) { n[p.cat.k] = (n[p.cat.k] || 0) + 1; });
    var h = "<div class='wm-lg-h' data-lg='fold'>🗺 Legend <span>" + (legendBox.classList.contains("fold") ? "▸" : "▾") + "</span></div><div class='wm-lg-b'>";
    CATS.forEach(function (c) {
      if (!n[c.k]) return;
      h += "<div class='wm-lg-r" + (hidden[c.k] ? " off" : "") + "' data-lg='" + c.k + "' title='Tap: show/hide · double tap: nearest'>" +
        "<i style='background:" + c.col + "'>" + c.icon + "</i><span>" + esc(c.name) + "</span><b>" + n[c.k] + "</b><u data-near='" + c.k + "' title='Nearest'>➜</u></div>";
    });
    h += "<div class='wm-lg-r' style='cursor:default'><i style='background:#ffd23f;color:#000'>🏠</i><span>Home (pick a name above)</span></div>";
    h += "<div class='wm-lg-r' style='cursor:default'><i style='background:#ffcc1a'>🛺</i><span>Auto-rickshaw</span></div>";
    h += "<div class='wm-lg-r' style='cursor:default'><i style='background:#5ce1ff'>🚗</i><span>Car</span></div>";
    h += "<div class='wm-lg-r' style='cursor:default'><i style='background:#f3e3c3;color:#000'>•</i><span>Person</span></div>";
    legendBox.innerHTML = h + "</div>";
  }
  function nearest(k) {
    var me = playerXZ(), best = null, bd = 1e9;
    pois.forEach(function (p) { if (p.cat.k !== k) return; var dd = Math.hypot(p.x - me.x, p.z - me.z); if (dd < bd) { bd = dd; best = p; } });
    if (best) { view.x = best.x; view.z = best.z; view.k = Math.max(view.k, 1.4); clampView(); poiCard(best); }
  }
  function poiCard(p) {
    if (p.place) { showCard({ kind: "place", key: p.place.key, name: p.place.icon + " " + p.place.name, x: p.x, z: p.z, desc: p.place.desc }); return; }
    showCard({ kind: "pin", name: p.cat.icon + " " + p.name, x: p.x, z: p.z, desc: p.cat.name });
  }
  function fullName(R) { var l = R.last || (R.family && R.family.surname) || ""; return R.first + (l ? " " + l : ""); }
  function renderHomes() {
    if (!homeSel) return;
    var rs = (LVS.Population && LVS.Population.residents ? LVS.Population.residents() : []).filter(function (R) { return R.family && R.family.home; });
    rs.sort(function (a, b) { return fullName(a).localeCompare(fullName(b)); });
    var cur = homeOf ? rs.indexOf(homeOf) : -1;
    homeSel._rs = rs;
    homeSel.innerHTML = "<option value='-1'>🏠 Show home of…</option>" + rs.map(function (R, i) {
      return "<option value='" + i + "'" + (i === cur ? " selected" : "") + ">" + esc(fullName(R)) + "</option>";
    }).join("");
  }
  function showHome(R) {
    homeOf = R || null; dirty = true;
    if (!R) { showCard(null); return; }
    var h = R.family.home;
    view.x = h.x; view.z = h.z; view.k = Math.max(view.k, 1.8); clampView();
    showCard({ kind: "pin", name: "🏠 Home of " + fullName(R), x: h.x, z: h.z, desc: (h.label || "Their home") + (R.family.members ? " · lives here with " + (R.family.members.length - 1) + " other" + (R.family.members.length === 2 ? "" : "s") : "") });
  }
  function isHome(p) { return /home|flat|house/i.test(p.kind || "") || /^(house|flat|home)\b/i.test(p.label || ""); }
  function label(t, x, y, col, bg, fs) {
    ctx.font = "600 " + fs + "px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    var w = ctx.measureText(t).width + fs * 0.8;
    ctx.fillStyle = bg; ctx.fillRect(x - w / 2, y - fs * 0.7, w, fs * 1.4);
    ctx.fillStyle = col; ctx.fillText(t, x, y);
  }

  /* ---------------- the card for a place, pin, person or auto ---------------- */
  function showCard(s) {
    selected = s;
    if (!s) { panel.style.display = "none"; return; }
    if (legendBox && window.innerHeight < 560 && !legendBox.classList.contains("fold")) { legendBox.classList.add("fold"); renderLegend(); }   // short screen: the card needs the room
    var me = playerXZ(), d = Math.hypot(s.x - me.x, s.z - me.z);
    var h = "<div style='font-weight:700;font-size:15px'>" + esc(s.name) + "</div>";
    h += "<div style='opacity:.8;font-size:12px;margin:2px 0 6px'>" + esc(areaAt(s.x, s.z)) + " · " + fmtDist(d) + " away</div>";
    if (s.desc) h += "<div style='font-size:12px;opacity:.9;margin-bottom:8px'>" + esc(s.desc) + "</div>";
    h += "<div style='display:flex;flex-wrap:wrap;gap:6px'>";
    h += "<button data-c='nav'>🧭 Navigate</button>";
    if (LVS.Autos && s.kind !== "auto") h += "<button data-c='auto'>🛺 Take an auto there</button>";
    if (s.kind === "res" || s.kind === "auto") h += "<button data-c='track'>" + (tracking && tracking.ref === s.ref ? "✖ Stop tracking" : "👁 Track") + "</button>";
    if (waypoint) h += "<button data-c='clear'>Clear route</button>";
    h += "<button data-c='x'>Close</button></div>";
    panel.innerHTML = h; panel.style.display = "block";
  }
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function cardAction(c) {
    var s = selected; if (!s) return;
    if (c === "nav") { setWaypoint(s.x, s.z, s.name, s.key); showToast("🧭 Route to " + s.name + " — follow the purple line"); closeMap(); }
    else if (c === "auto") {
      setWaypoint(s.x, s.z, s.name, s.key);
      closeMap();
      if (s.key && LVS.Islands.place(s.key) && LVS.Islands.place(s.key).kind === "stop") LVS.Autos.goTo(s.key);
      else LVS.Autos.goTo("map");
    } else if (c === "track") {
      if (tracking && tracking.ref === s.ref) tracking = null;
      else tracking = { kind: s.kind, ref: s.ref, name: s.name };
      showCard(s);
    } else if (c === "clear") { setWaypoint(null); showCard(null); }
    else if (c === "x") showCard(null);
    dirty = true;
  }
  function showToast(t) { if (window.showToast) window.showToast(t); }

  /* ---------------- navigation ---------------- */
  function setWaypoint(x, z, name, key) {
    if (x === null || x === undefined) { waypoint = null; routePts = null; routeFor = null; updateGuide(); return; }
    waypoint = { x: x, z: z, name: name || "Map pin", key: key || null };
    routeFor = null; replan();
  }
  function replan() {
    if (!waypoint) { routePts = null; return; }
    var me = playerXZ(), L = LVS.Islands;
    routeFor = { x: me.x, z: me.z };
    if (!L || !L.route) { routePts = [me, waypoint]; routeLen = Math.hypot(waypoint.x - me.x, waypoint.z - me.z); return; }
    var a = L.nearestNode(me.x, me.z), b = L.nearestNode(waypoint.x, waypoint.z), N = L.nodes();
    var direct = Math.hypot(waypoint.x - me.x, waypoint.z - me.z);
    var ids = a === b ? [] : (L.route(a, b) || []);
    var pts = [{ x: me.x, z: me.z }];
    // close by, or along no road: straight there
    if (direct < 60 || !ids.length) pts.push({ x: waypoint.x, z: waypoint.z });
    else {
      ids.forEach(function (id) { pts.push({ x: N[id].x, z: N[id].z }); });
      pts.push({ x: waypoint.x, z: waypoint.z });
      // skip the first road points that are behind you
      while (pts.length > 3 && Math.hypot(pts[2].x - me.x, pts[2].z - me.z) < Math.hypot(pts[1].x - me.x, pts[1].z - me.z) + 2 && Math.hypot(pts[2].x - pts[1].x, pts[2].z - pts[1].z) < 40) pts.splice(1, 1);
    }
    routePts = pts;
    routeLen = 0; for (var i = 1; i < pts.length; i++) routeLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  }
  // the guide under the minimap: an arrow along the way, the distance left
  function arrowTo(x, z) {
    var me = playerXZ(), ang = st.camMode === 2 ? (st.player.inVehicle ? st.player.inVehicle.yaw : st.player.yaw) : st.camYaw + Math.PI;
    var fx = Math.sin(ang), fz = Math.cos(ang), rx = -fz, rz = fx, dx = x - me.x, dz = z - me.z;
    return Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz) * 180 / Math.PI;
  }
  function updateGuide() {
    if (!guide) return;
    var rows = [];
    if (waypoint && routePts) {
      var me = playerXZ(), tgt = routePts[Math.min(routePts.length - 1, 1)];
      // aim a little down the line, not at the next corner just passed
      for (var i = 1; i < routePts.length; i++) { tgt = routePts[i]; if (Math.hypot(tgt.x - me.x, tgt.z - me.z) > 14) break; }
      var left = Math.hypot(routePts[1] ? routePts[1].x - me.x : 0, routePts[1] ? routePts[1].z - me.z : 0);
      for (var j = 2; j < routePts.length; j++) left += Math.hypot(routePts[j].x - routePts[j - 1].x, routePts[j].z - routePts[j - 1].z);
      rows.push("<div class='wm-g' data-g='nav'><span class='wm-arr' style='transform:rotate(" + arrowTo(tgt.x, tgt.z).toFixed(0) + "deg)'>➤</span><span>" + esc(waypoint.name) + " · " + fmtDist(left) + "</span><b data-g='clr'>✖</b></div>");
    }
    var tp = trackPos();
    if (tp) {
      var me2 = playerXZ();
      rows.push("<div class='wm-g' data-g='trk'><span class='wm-arr' style='transform:rotate(" + arrowTo(tp.x, tp.z).toFixed(0) + "deg);color:#ffd23f'>➤</span><span>👁 " + esc(tracking.name) + " · " + fmtDist(Math.hypot(tp.x - me2.x, tp.z - me2.z)) + "</span><b data-g='untrk'>✖</b></div>");
    }
    var html = rows.join("");
    if (guide._h !== html) { guide.innerHTML = html; guide._h = html; }
    guide.style.display = rows.length ? "flex" : "none";
  }

  /* ---------------- the tracker list ---------------- */
  function renderList() {
    var q = (search.value || "").trim().toLowerCase(), out = [];
    if (LVS.Islands) LVS.Islands.places().forEach(function (p) { if (!q || p.name.toLowerCase().indexOf(q) >= 0) out.push({ kind: "place", name: p.icon + " " + p.name, ref: p }); });
    pois.forEach(function (p) { if (p.place) return; var n = p.cat.icon + " " + p.name; if (!q || n.toLowerCase().indexOf(q) >= 0 || p.cat.name.toLowerCase().indexOf(q) >= 0) out.push({ kind: "poi", name: n, ref: p }); });
    if (LVS.Autos) LVS.Autos.autos().forEach(function (a) { var n = "🛺 " + a.plate + (a.driver ? " · " + a.driver.first : ""); if (!q || n.toLowerCase().indexOf(q) >= 0) out.push({ kind: "auto", name: n, ref: a }); });
    if (LVS.Population && LVS.Population.residents) LVS.Population.residents().forEach(function (R) {
      var n = R.first + (R.last ? " " + R.last : "");
      if (q && n.toLowerCase().indexOf(q) < 0) return;
      out.push({ kind: "res", name: "🧍 " + n, ref: R });
    });
    if (!q) out = out.slice(0, 60);
    list.innerHTML = out.map(function (o, i) { return "<div class='wm-li' data-i='" + i + "'>" + esc(o.name) + (tracking && tracking.ref === o.ref ? " 👁" : "") + "</div>"; }).join("") || "<div style='opacity:.7;padding:6px'>Nobody by that name</div>";
    list._items = out;
  }
  function pick(o) {
    if (o.kind === "poi") { poiCard(o.ref); list.style.display = "none"; dirty = true; return; }
    if (o.kind === "home") { showHome(o.ref); return; }
    if (o.kind === "place") { var p = o.ref; view.x = p.x; view.z = p.z; view.k = Math.max(view.k, 0.9); showCard({ kind: "place", key: p.key, name: p.icon + " " + p.name, x: p.x, z: p.z, desc: p.desc }); }
    else if (o.kind === "auto") { var a = o.ref, m = a.car.mesh.position; view.x = m.x; view.z = m.z; view.k = Math.max(view.k, 1.2); showCard({ kind: "auto", ref: a, name: "🛺 " + a.plate, x: m.x, z: m.z, desc: a.driver ? a.driver.first + " is driving it" + (a.job ? " — on a fare" : "") : "parked, no driver" }); }
    else { var R = o.ref; view.x = R.x; view.z = R.z; view.k = Math.max(view.k, 1.4); showCard({ kind: "res", ref: R, name: R.first + (R.last ? " " + R.last : ""), x: R.x, z: R.z, desc: R.doing || "" }); }
    list.style.display = "none"; dirty = true;
  }

  /* ---------------- input ---------------- */
  function hit(px, py) {
    var d = dpr(), X = px * d, Y = py * d, best = null, bd = 22 * d;
    function test(x, z, o, r) { var dd = Math.hypot(toX(x) - X, toY(z) - Y); if (dd < (r || bd) && dd < (best ? best.d : 1e9)) best = { d: dd, o: o }; }
    if (LVS.Islands) LVS.Islands.places().forEach(function (p) { test(p.x, p.z, { kind: "place", ref: p }); });
    if (LVS.Autos) LVS.Autos.autos().forEach(function (a) { test(a.car.mesh.position.x, a.car.mesh.position.z, { kind: "auto", ref: a }, 12 * d); });
    if (view.k > 0.9 && LVS.Population && LVS.Population.residents) LVS.Population.residents().forEach(function (R) { if (!R.inside && !R.ride) test(R.x, R.z, { kind: "res", ref: R }, 9 * d); });
    pois.forEach(function (p) { if (!hidden[p.cat.k] && !p.place) test(p.x, p.z, { kind: "poi", ref: p }, 14 * d); });
    var hp = homeOf && homeOf.family && homeOf.family.home;
    if (hp) test(hp.x, hp.z - 18 / view.k, { kind: "home", ref: homeOf }, 18 * d);
    return best && best.o;
  }
  function tap(px, py) {
    var o = hit(px, py);
    if (o) { pick(o); return; }
    var w = fromXY(px, py), cityPlace = null, bd = 14;
    if (LVS.City) LVS.City.places().forEach(function (p) { if (p.kind !== "home" && p.label) { var dd = Math.hypot(p.x - w.x, p.z - w.z); if (dd < bd) { bd = dd; cityPlace = p; } } });
    if (cityPlace) showCard({ kind: "pin", name: cityPlace.label, x: cityPlace.x, z: cityPlace.z });
    else showCard({ kind: "pin", name: "📍 " + areaAt(w.x, w.z), x: w.x, z: w.z });
    dirty = true;
  }
  function zoomAt(f, px, py) {
    var before = fromXY(px, py);
    view.k *= f; clampView();
    var after = fromXY(px, py);
    view.x += before.x - after.x; view.z += before.z - after.z; clampView(); dirty = true;
  }
  function bindInput() {
    cv.addEventListener("pointerdown", function (e) {
      cv.setPointerCapture(e.pointerId);
      pointers[e.pointerId] = { x: e.offsetX, y: e.offsetY };
      var ids = Object.keys(pointers);
      if (ids.length === 1) drag = { x: e.offsetX, y: e.offsetY, vx: view.x, vz: view.z, moved: 0, t: performance.now() };
      else if (ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k }; drag = null;
      }
    });
    cv.addEventListener("pointermove", function (e) {
      if (!pointers[e.pointerId]) return;
      pointers[e.pointerId] = { x: e.offsetX, y: e.offsetY };
      var ids = Object.keys(pointers);
      if (pinch && ids.length === 2) {
        var a = pointers[ids[0]], b = pointers[ids[1]], dd = Math.hypot(a.x - b.x, a.y - b.y);
        zoomAt((pinch.k * dd / pinch.d) / view.k, (a.x + b.x) / 2, (a.y + b.y) / 2);
      } else if (drag) {
        var dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
        drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
        view.x = drag.vx - dx / view.k; view.z = drag.vz - dy / view.k; clampView(); dirty = true;
      }
    });
    function up(e) {
      if (drag && drag.moved < 8 && performance.now() - drag.t < 600) tap(e.offsetX, e.offsetY);
      delete pointers[e.pointerId];
      if (Object.keys(pointers).length < 2) pinch = null;
      drag = null;
    }
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", function (e) { delete pointers[e.pointerId]; pinch = null; drag = null; });
    cv.addEventListener("wheel", function (e) { e.preventDefault(); zoomAt(Math.pow(1.0015, -e.deltaY), e.offsetX, e.offsetY); }, { passive: false });
  }

  /* ---------------- open / close ---------------- */
  function openMap() {
    if (open) return;
    open = true; box.style.display = "block"; dirty = true;
    var me = playerXZ(); view.x = me.x; view.z = me.z;
    if (view.k < 0.2) view.k = 0.42;
    showCard(null); list.style.display = "none";
    refreshPois(); renderHomes();
    if (window.innerWidth < 520) legendBox.classList.add("fold");
    renderLegend();
    draw();
  }
  function closeMap() { open = false; box.style.display = "none"; showCard(null); }

  function build() {
    if (box) return;
    var css = document.createElement("style");
    css.textContent =
      "#worldmap{display:none;position:fixed;inset:0;z-index:2500;background:#0e0a1e;touch-action:none;font-family:system-ui,sans-serif;color:#fff}" +
      "#worldmap canvas{position:absolute;inset:0;width:100%;height:100%;cursor:grab}" +
      "#worldmap .wm-top{position:absolute;top:10px;left:10px;right:10px;display:flex;gap:6px;align-items:center;z-index:2}" +
      "#worldmap .wm-top input{flex:1;min-width:0;max-width:320px;padding:8px 10px;border-radius:18px;border:1px solid #4be8ff;background:rgba(14,10,30,.88);color:#fff;font-size:14px}" +
      "#worldmap button,#wm-panel button{background:rgba(14,10,30,.9);color:#fff;border:1px solid #4be8ff;border-radius:16px;padding:7px 11px;font-size:13px;cursor:pointer}" +
      "#worldmap .wm-zoom{position:absolute;right:10px;bottom:96px;display:flex;flex-direction:column;gap:6px;z-index:2}" +
      "#worldmap .wm-zoom button{width:40px;height:40px;padding:0;font-size:20px;border-radius:20px}" +
      "#wm-list{display:none;position:absolute;top:52px;left:10px;width:min(320px,80vw);max-height:55vh;overflow:auto;background:rgba(14,10,30,.95);border:1px solid #4be8ff;border-radius:12px;z-index:3}" +
      ".wm-li{padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.08);cursor:pointer;font-size:13px}.wm-li:hover{background:rgba(75,232,255,.15)}" +
      "#wm-panel{display:none;position:absolute;left:10px;right:10px;bottom:10px;max-width:440px;background:rgba(14,10,30,.94);border:1px solid #b48cff;border-radius:14px;padding:10px 12px;z-index:3}" +
      "#wm-guide{display:none;flex-direction:column;gap:4px;max-width:200px}" +
      ".wm-g{display:flex;align-items:center;gap:6px;background:rgba(14,10,30,.85);border:1px solid #b48cff;border-radius:14px;padding:3px 8px;font:600 11px system-ui,sans-serif;color:#fff;cursor:pointer;white-space:nowrap;overflow:hidden}" +
      ".wm-g span:nth-child(2){overflow:hidden;text-overflow:ellipsis}.wm-g b{margin-left:auto;opacity:.7;padding-left:4px}" +
      ".wm-arr{display:inline-block;transform-origin:50% 50%;color:#b48cff;font-size:14px;line-height:1}" +
      ".wm-arr{rotate:-90deg}" +
      "#minimap-wrap{cursor:pointer}" +
      "#worldmap .wm-top select{max-width:170px;min-width:0;padding:7px 8px;border-radius:16px;border:1px solid #ffd23f;background:rgba(14,10,30,.9);color:#ffd23f;font-size:13px}" +
      "#wm-legend{position:absolute;left:10px;top:54px;width:200px;max-height:calc(100% - 140px);overflow:auto;background:rgba(14,10,30,.88);border:1px solid #4be8ff;border-radius:12px;z-index:2;font-size:12px;overscroll-behavior:contain}" +
      "#wm-legend.fold{width:auto}#wm-legend.fold .wm-lg-b{display:none}" +
      ".wm-lg-h{padding:7px 10px;font-weight:700;cursor:pointer;display:flex;gap:8px;justify-content:space-between}" +
      ".wm-lg-r{display:flex;align-items:center;gap:6px;padding:3px 8px;cursor:pointer;border-top:1px solid rgba(255,255,255,.06)}.wm-lg-r.off{opacity:.35}" +
      ".wm-lg-r i{font-style:normal;width:20px;height:20px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0;border:1px solid #fff}" +
      ".wm-lg-r span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wm-lg-r b{opacity:.6;font-weight:600}" +
      ".wm-lg-r u{text-decoration:none;color:#4be8ff;padding:0 2px 0 4px}";
    document.head.appendChild(css);
    box = document.createElement("div"); box.id = "worldmap";
    box.innerHTML = "<canvas></canvas>" +
      "<div class='wm-top'><input type='search' placeholder='🔎 Find a place, person or auto…' autocomplete='off'><select id='wm-home' title='Show where a resident lives'></select><button data-w='list'>☰</button><button data-w='close'>✖ Close</button></div>" +
      "<div id='wm-list'></div><div id='wm-legend'></div>" +
      "<div class='wm-zoom'><button data-w='in'>＋</button><button data-w='out'>－</button><button data-w='me' title='Centre on you'>◎</button><button data-w='all' title='The whole world'>🌐</button></div>" +
      "<div id='wm-panel'></div>";
    document.body.appendChild(box);
    cv = box.querySelector("canvas"); ctx = cv.getContext("2d");
    panel = box.querySelector("#wm-panel"); list = box.querySelector("#wm-list"); search = box.querySelector("input");
    legendBox = box.querySelector("#wm-legend"); homeSel = box.querySelector("#wm-home");
    homeSel.addEventListener("change", function () { var i = +homeSel.value; showHome(i >= 0 && homeSel._rs ? homeSel._rs[i] : null); homeSel.blur(); });
    homeSel.addEventListener("focus", renderHomes);
    ["pointerdown", "wheel"].forEach(function (ev) { legendBox.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    bindInput();
    box.addEventListener("click", function (e) {
      var b = e.target.closest("[data-w]"); if (b) {
        var w = b.getAttribute("data-w"), r = cv.getBoundingClientRect();
        if (w === "close") closeMap();
        else if (w === "in") zoomAt(1.5, r.width / 2, r.height / 2);
        else if (w === "out") zoomAt(1 / 1.5, r.width / 2, r.height / 2);
        else if (w === "me") { var me = playerXZ(); view.x = me.x; view.z = me.z; view.k = Math.max(view.k, 1.2); dirty = true; }
        else if (w === "all") { view.x = 700; view.z = -400; view.k = Math.min(r.width / 1900, r.height / 1500); clampView(); dirty = true; }
        else if (w === "list") { list.style.display = list.style.display === "block" ? "none" : "block"; if (list.style.display === "block") renderList(); }
        return;
      }
      var nb = e.target.closest("[data-near]"); if (nb) { nearest(nb.getAttribute("data-near")); return; }
      var lg = e.target.closest("[data-lg]"); if (lg) {
        var k = lg.getAttribute("data-lg");
        if (k === "fold") legendBox.classList.toggle("fold"); else hidden[k] = !hidden[k];
        renderLegend(); dirty = true; draw(); return;
      }
      var c = e.target.closest("[data-c]"); if (c) { cardAction(c.getAttribute("data-c")); return; }
      var li = e.target.closest(".wm-li"); if (li && list._items) pick(list._items[+li.getAttribute("data-i")]);
    });
    search.addEventListener("input", function () { list.style.display = "block"; renderList(); });
    search.addEventListener("focus", function () { list.style.display = "block"; renderList(); });
    search.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter" && list._items && list._items[0]) pick(list._items[0]); });
    window.addEventListener("keydown", function (e) { if (open && e.key === "Escape") closeMap(); else if (!open && (e.key === "m" || e.key === "M") && st && st.appMode === "game" && !/input|textarea/i.test((document.activeElement || {}).tagName || "")) openMap(); });
    var mw = document.getElementById("minimap-wrap");
    if (mw) {
      mw.addEventListener("click", openMap);
      guide = document.createElement("div"); guide.id = "wm-guide";
      mw.parentNode.insertBefore(guide, mw.nextSibling);
      guide.addEventListener("click", function (e) {
        var g = e.target.closest("[data-g]"); if (!g) return;
        var k = g.getAttribute("data-g");
        if (k === "clr") setWaypoint(null);
        else if (k === "untrk") tracking = null;
        else openMap();
        updateGuide(); e.stopPropagation();
      });
    }
  }

  var tick = 0;
  function update(dt) {
    if (!box) return;
    tick += dt;
    if (waypoint) {
      var me = playerXZ();
      if (Math.hypot(waypoint.x - me.x, waypoint.z - me.z) < 12) {
        showToast("📍 You've arrived: " + waypoint.name);
        setWaypoint(null);
      } else {
        routeT += dt;
        // keep the line from you to the way: replan when you've wandered off it
        if (routeT > 1.5 && routeFor && Math.hypot(routeFor.x - me.x, routeFor.z - me.z) > 8) { routeT = 0; replan(); }
        if (routePts) routePts[0] = { x: me.x, z: me.z };
      }
    }
    if (tracking && tracking.kind === "res" && LVS.Population && LVS.Population.all().indexOf(tracking.ref) < 0) tracking = null;
    if (open && poiT >= 0) { poiT += dt; if (poiT > 4) refreshPois(); }
    if (tick > 0.2) { tick = 0; updateGuide(); if (open) draw(); }
  }

  return {
    build: build, update: update, open: openMap, close: closeMap, isOpen: function () { return open; },
    drawMini: drawMini, drawMiniMarks: drawMiniMarks,
    islandImage: function () { return island(); },
    waypoint: function () { return waypoint; }, setWaypoint: setWaypoint,
    track: function (R, name) { tracking = R ? { kind: R.car ? "auto" : "res", ref: R, name: name || R.first || R.plate } : null; },
    tracking: function () { return tracking; },
    route: function () { return routePts; }, routeLength: function () { return routeLen; },
    worldChanged: function () { dirty = true; if (!islandImg) islandTried = false; },
    init: function (state) { st = state; build(); }
  };
})();
