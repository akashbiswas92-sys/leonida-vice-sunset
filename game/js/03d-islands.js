/* MODULE 3d: THE WIDER WORLD — the Navadweep islands, the Sagar Setu sea
   link and the northern outskirts.

   - The islands are the user's "Island of Reckoning" model (assets/world/
     island.glb): a 1.3 km archipelago of snow peaks, a desert oasis, a
     forest plateau, a lake island and a bazaar town joined by bridges,
     placed in the bay east of the city and turned so its harbour faces us.
   - Its ground is read straight off the model: every triangle is drawn
     into a height grid (3.3 m cells), so you walk and drive on what you
     see. Cliffs too steep to climb stop you; the channels are open sea.
   - Sagar Setu, a cable-stayed sea link, leaves the north end of the
     seafront road and lands at Navadweep Harbour.
   - The seafront road runs on north past the city to the outskirts, where
     Shri Jagannath Mandir stands (js/03e-temple.js).
   - A road network (seafront road, temple road, the bridge and tracks over
     the islands, found offline by A* over the island's slopes) that the
     autos drive (js/04b-autos.js), the world map routes on (js/11c-
     worldmap.js), and the named places people know about (js/06k-brain.js).

   LVS.Islands.ground(x, z) is consulted by LVS.Physics.groundY for every
   point off the old city strip; stand(x, z, y) says whether a person may
   stand there; step() moves someone with those rules. */
LVS.Islands = (function () {
  var st = null, scene = null;
  // the island: model units → metres, turned half a revolution, its sea level at y = 0
  var S = 700, SEA = -0.112, CX = 950, CZ = -352;
  // the model sits 0.6 m lower than its own sea line, so the real sea covers all its painted water;
  // COAST: below this a point is sea (the shore, in the model's terms, as before)
  var DROP = 0.6, COAST = 0.35 - DROP;
  var BZ = -235, BW = 12;              // the sea link runs east along z = BZ from the seafront road
  var NORTH = -212;                    // the old city strip ends here; the outskirts go on to -470
  var H = null, HN = 400, HX0 = -0.95, HX1 = 0.95, HZ0 = -0.97, HZ1 = 0.97;
  var deckY = 8, BX1 = 420, ready = false, island = null;
  var nodes = [], places = [], roadsDrawn = false, meshGeo = null, trackMesh = null;

  function smooth01(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function toW(lx, lz) { return { x: CX - lx * S, z: CZ - lz * S }; }
  function toL(x, z) { return { x: (CX - x) / S, z: (CZ - z) / S }; }

  /* ---------------- the island's height grid ---------------- */
  function raster(geo) {
    var P = geo.attributes.position.array, I = geo.index ? geo.index.array : null, n = I ? I.length : P.length / 3;
    H = new Float32Array(HN * HN).fill(-9);
    var sx = HN / (HX1 - HX0), sz = HN / (HZ1 - HZ0);
    for (var t = 0; t < n; t += 3) {
      var a = I ? I[t] : t, b = I ? I[t + 1] : t + 1, c = I ? I[t + 2] : t + 2;
      var ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
      var d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
      var i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - HX0) * sx)), i1 = Math.min(HN - 1, Math.floor((Math.max(ax, bx, cx) - HX0) * sx) + 1);
      var j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - HZ0) * sz)), j1 = Math.min(HN - 1, Math.floor((Math.max(az, bz, cz) - HZ0) * sz) + 1);
      for (var j = j0; j <= j1; j++) {
        var z = HZ0 + (j + 0.5) / sz;
        for (var i = i0; i <= i1; i++) {
          var x = HX0 + (i + 0.5) / sx;
          var l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
          if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
          var y = l1 * ay + l2 * by + l3 * cy, k = j * HN + i;
          if (y > H[k]) H[k] = y;
        }
      }
    }
  }
  // metres above the sea at a world point, or null over open water
  function islandY(x, z) {
    if (!H) return null;
    var L = toL(x, z);
    var fx = (L.x - HX0) / (HX1 - HX0) * HN - 0.5, fz = (L.z - HZ0) / (HZ1 - HZ0) * HN - 0.5;
    var i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= HN - 1 || j >= HN - 1) return null;
    var u = fx - i, v = fz - j, k = j * HN + i;
    var h00 = H[k], h10 = H[k + 1], h01 = H[k + HN], h11 = H[k + HN + 1];
    if (h00 < -1 || h10 < -1 || h01 < -1 || h11 < -1) {
      var nearest = (u < 0.5 ? (v < 0.5 ? h00 : h01) : (v < 0.5 ? h10 : h11));
      return nearest < -1 ? null : (nearest - SEA) * S - DROP;
    }
    var h = (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
    return (h - SEA) * S - DROP;
  }

  /* ---------------- the sea link's deck ---------------- */
  var RAMP0 = 9, RAMP1 = 82;
  function bridgeY(x) {
    if (x <= RAMP1) return deckY * smooth01((x - RAMP0) / (RAMP1 - RAMP0));
    return deckY;
  }
  function onBridge(x, z) { return Math.abs(z - BZ) <= BW / 2 && x >= RAMP0 && x <= BX1 + 4; }

  /* ---------------- ground and footing ---------------- */
  // null: not ours (the old city strip, or open water)
  /* the island tracks are a ribbon laid 0.3 m over the land (buildTracks): on one, that's what you
     stand on and drive on, so feet and tyres sit on the asphalt and not inside it */
  var ROAD_LIFT = 0.3, roadGrid = new Map(), RC = 12;
  function roadKey(i, j) { return i * 100003 + j; }
  function onRoad(x, z) {
    var i0 = Math.floor(x / RC), j0 = Math.floor(z / RC);
    for (var i = i0 - 1; i <= i0 + 1; i++) for (var j = j0 - 1; j <= j0 + 1; j++) {
      var L = roadGrid.get(roadKey(i, j)); if (!L) continue;
      for (var k = 0; k < L.length; k++) {
        var sg = L[k], dx = sg[2] - sg[0], dz = sg[3] - sg[1], l2 = dx * dx + dz * dz || 1;
        var t = Math.max(0, Math.min(1, ((x - sg[0]) * dx + (z - sg[1]) * dz) / l2)), ex = sg[0] + dx * t - x, ez = sg[1] + dz * t - z;
        if (ex * ex + ez * ez < 2.9 * 2.9) return true;
      }
    }
    return false;
  }
  function ground(x, z) {
    var g = groundBase(x, z);
    if (g !== null && roadGrid.size && (z <= NORTH || x >= 56) && !onBridge(x, z) && onRoad(x, z)) g += ROAD_LIFT;
    return g;
  }
  function groundBase(x, z) {
    if (LVS.Ferry && LVS.Ferry.pierY) { var py = LVS.Ferry.pierY(x, z); if (py !== null) return py; }   // the ferry piers (js/03n-ferry.js)
    if (z > NORTH && x < 56) return null;
    if (LVS.World && LVS.World.onBeach && LVS.World.onBeach(x, z)) return LVS.World.beachY(x, z);     // the sand slopes down into the sea
    if (onBridge(x, z)) {
      var by = bridgeY(x);
      if (x > BX1 - 30) { var iy = islandY(x, z); if (iy !== null && iy > by - 0.6) return Math.max(by, iy); }
      return by;
    }
    if (x <= 56 && x >= -152 && z >= -470 && z <= NORTH + 2) {
      if (LVS.Temple && LVS.Temple.ground) { var ty = LVS.Temple.ground(x, z); if (ty !== null) return ty; }
      return 0;
    }
    if (LVS.Settlements && LVS.Settlements.ground) { var sy = LVS.Settlements.ground(x, z); if (sy !== null) return sy; }   // floors of the islands' buildings
    var h = islandY(x, z);
    return h === null ? null : h;
  }
  function stand(x, z, y, climb) {
    if (LVS.Ferry && LVS.Ferry.pierY && LVS.Ferry.pierY(x, z) !== null) return true;
    if (z > NORTH && x < 56) return (x >= -157.6 && x <= 54 && z <= 195) || !!(LVS.World && LVS.World.onBeach && LVS.World.onBeach(x, z));          // the old city strip (and its beach)
    // the sea link: the deck between the railings (they stand 0.1 in from its edges); the last half
    // metre is the rail itself, and past it is the sea unless there's land below
    if (onBridge(x, z) && Math.abs(z - BZ) <= BW / 2 - 0.45) return true;
    var W = LVS.World;
    if (W && W.onBeach && x > 15.9 && z > -210 && z < 210) return W.onBeach(x, z);   // the city beach, as far as wading depth
    if (x <= 54 && x >= -157.6 && z >= -468 && z <= NORTH + 2) {
      return !(LVS.Temple && LVS.Temple.blocked && LVS.Temple.blocked(x, z));
    }
    var h = islandY(x, z);
    if (h === null || h < COAST) return false;                                    // the sea
    if (y !== undefined && h - y > (climb || 1.1)) return false;               // a cliff face
    return true;
  }
  // open water you could swim in (js/03o-swim.js): the bay east of the seafront and the channels
  // between the islands; never inland, under a pier or on the sea link
  function sea(x, z) {
    var W = LVS.World, city = W && W.shoreX && z > -210 && z < 210;
    if (x <= (city ? W.shoreX(z) + 2.5 : 54)) return false;         // the city beach: wade out a little first
    if (LVS.Ferry && LVS.Ferry.pierY && LVS.Ferry.pierY(x, z) !== null) return false;
    if (z > NORTH && x < 56) return true;
    var h = islandY(x, z);
    return h === null || h < COAST;
  }
  // move from (ox, oz) toward (nx, nz): slide along whatever stops you
  function step(ox, oz, nx, nz, y, climb) {
    if (stand(nx, nz, y, climb)) return { x: nx, z: nz, ok: true };
    if (stand(nx, oz, y, climb)) return { x: nx, z: oz, ok: false };
    if (stand(ox, nz, y, climb)) return { x: ox, z: nz, ok: false };
    return { x: ox, z: oz, ok: false };
  }

  /* ---------------- road network ---------------- */
  // island tracks, found offline (A* over the model's slopes, Douglas-Peucker), in model units
  var TRACKS = {
    town: [0.7576,-0.1673,0.7529,-0.1673,0.7339,-0.1479,0.7244,-0.1479,0.6056,-0.0218,0.4631,-0.0218,0.4489,-0.0073,0.4204,-0.0073,0.4061,0.0024,0.3871,0.0024,0.3729,0.0121,0.2969,0.0121,0.2921,0.0073,0.2589,0.0073,0.2541,0.0121,0.2399,0.0121,0.2304,0.0218,0.1686,0.0267,0.0974,0.1043,0.0641,0.0994,0.0261,0.0655,-0.0119,0.0655,-0.0356,0.0412],
    desert: [0.7576,-0.1673,0.7339,-0.1625,0.7149,-0.1867,0.7149,-0.2013,0.6864,-0.2304,0.6436,-0.2304,0.6009,-0.274,0.5771,-0.308,0.5106,-0.3759,0.5106,-0.3904],
    forest: [0.7576,-0.1673,0.7529,-0.1673,0.7339,-0.1479,0.7244,-0.1479,0.7196,-0.1431,0.7196,-0.1334,0.7054,-0.1091,0.7006,-0.0655,0.6484,-0.0073,0.6436,-0.0073,0.6484,-0.0024,0.6341,-0.0024,0.6389,0.0024,0.6246,0.0073,0.6199,0.017,0.5819,0.017,0.5439,0.0606,0.5486,0.0655,0.5581,0.0655,0.5534,0.0752,0.5629,0.08,0.5629,0.1091,0.5676,0.114,0.5676,0.1479,0.5486,0.1673,0.5534,0.1722,0.5486,0.177,0.5534,0.1819,0.5914,0.1819,0.5961,0.1867,0.6056,0.1819,0.6341,0.2158,0.6246,0.2304,0.6436,0.2498,0.6151,0.2449,0.6104,0.2401,0.6056,0.2449,0.5961,0.2449,0.6009,0.2498,0.5961,0.2498,0.5819,0.2401],
    lake: [-0.0356,0.0412,-0.0309,0.0461,-0.0309,0.0655,-0.0261,0.0752,-0.0024,0.0994,-0.0024,0.1091,0.0024,0.114,0.0024,0.1722,0.0214,0.1916,0.0214,0.2207,-0.0024,0.2449,-0.0024,0.3225,-0.0119,0.3322,-0.0119,0.3613,-0.0024,0.3662,0.0119,0.3516,0.0356,0.3759,0.0356,0.3856,0.0404,0.3904,0.0404,0.4826,0.0261,0.4971,0.0261,0.5068,0.0071,0.5262,0.0166,0.5262],
    peaks: [-0.0356,0.0412,-0.0499,0.0267,-0.0784,0.0267,-0.1069,-0.0024,-0.1021,-0.0994,-0.0974,-0.1043,-0.0926,-0.1285,-0.1116,-0.1576,-0.1544,-0.1964,-0.1544,-0.2255,-0.1591,-0.2207,-0.1591,-0.2255,-0.1639,-0.2207,-0.1639,-0.2255,-0.1734,-0.2207,-0.1734,-0.2304,-0.1781,-0.2255,-0.1781,-0.2352,-0.1829,-0.2304,-0.1876,-0.2304,-0.1876,-0.2352,-0.1924,-0.2304,-0.1924,-0.2498,-0.1971,-0.2449,-0.1971,-0.2546,-0.1924,-0.2595,-0.1971,-0.2643,-0.1971,-0.3177,-0.2351,-0.3516,-0.2446,-0.3516,-0.2636,-0.371,-0.2636,-0.3953,-0.2541,-0.405,-0.2541,-0.4244,-0.2589,-0.4292,-0.2826,-0.4292,-0.3016,-0.4486],
    jetty: [-0.0356,0.0412,-0.0356,0.0655,-0.0451,0.0897,-0.0451,0.1382,-0.0689,0.1673,-0.0689,0.1867,-0.0736,0.1916,-0.0736,0.2595,-0.0784,0.2643,-0.0784,0.2837,-0.0926,0.3031,-0.0926,0.3225,-0.0784,0.3419,-0.0784,0.3759,-0.0879,0.3856,-0.0879,0.4389,-0.0831,0.4438,-0.0831,0.468,-0.0879,0.4729,-0.0879,0.5117,-0.0831,0.5165,-0.0831,0.759,-0.0879,0.7639,-0.0879,0.7833,-0.0926,0.793,-0.1116,0.8124,-0.0974,0.8269,-0.0974,0.8415,-0.0879,0.8512,-0.0689,0.8512]
  };
  var TRACK_FROM = { town: "harbour", desert: "harbour", forest: "harbour", lake: "town", peaks: "town", jetty: "town" };

  /* The named places of the wider world (the city's own homes, shops and
     park come from LVS.City.places). kind "stop": autos stop there. */
  var PLACE_DEFS = [
    { key: "stand", name: "Auto stand", kind: "stop", area: "Seafront Road", icon: "🛺", desc: "where the autos wait, on the seafront road opposite the alley at the middle of the city" },
    { key: "temple", name: "Shri Jagannath Mandir", kind: "stop", area: "North outskirts", icon: "🛕", desc: "the great temple of Lord Jagannath on the north outskirts, at the end of the seafront road; inside the main hall Jagannath, Balabhadra and Subhadra sit on the jewelled throne" },
    { key: "bridge", name: "Sagar Setu sea link", kind: "sight", area: "The bay", icon: "🌉", desc: "the cable-stayed bridge from the north end of the seafront road across the bay to the islands" },
    { key: "harbour", name: "Navadweep Harbour", kind: "stop", area: "Navadweep Islands", icon: "⚓", desc: "where the sea link lands on the islands, by the piers" },
    { key: "town", name: "Navapur Bazaar", kind: "stop", area: "Navadweep Islands", icon: "🏘", desc: "the old bazaar town on the middle island, joined to the others by bridges" },
    { key: "desert", name: "Sona Ret Oasis", kind: "stop", area: "Navadweep Islands", icon: "🏜", desc: "golden dunes and an oasis pool on the north island" },
    { key: "forest", name: "Jambul Forest", kind: "stop", area: "Navadweep Islands", icon: "🌳", desc: "a wide forest plateau on the big south island" },
    { key: "lake", name: "Talav Lake", kind: "stop", area: "Navadweep Islands", icon: "🏞", desc: "a green island with a round lake, west of the bazaar" },
    { key: "peaks", name: "Himgiri Foothills", kind: "stop", area: "Navadweep Islands", icon: "🏔", desc: "the foot of the snow peaks on the far east island" },
    { key: "jetty", name: "Dakshin Jetty", kind: "stop", area: "Navadweep Islands", icon: "🛥", desc: "the old jetty at the far west tip of the lake island" },
    { key: "ferryC", name: "Sagar Ferry Ghat", kind: "stop", area: "North outskirts", icon: "⛴", desc: "the ferry pier on the north shore beside the sea link; the ferry crosses to Navadweep and back every few minutes, ₹40 a head, ₹120 with a car" },
    { key: "ferryI", name: "Navadweep Ferry Pier", kind: "stop", area: "Navadweep Islands", icon: "⛴", desc: "the island end of the ferry, on the shore north of the harbour" }
  ];

  function addNode(x, z, kind) { nodes.push({ id: nodes.length, x: x, z: z, kind: kind || "road", nb: [] }); return nodes.length - 1; }
  function link(a, b) { if (a === b) return; if (nodes[a].nb.indexOf(b) < 0) nodes[a].nb.push(b); if (nodes[b].nb.indexOf(a) < 0) nodes[b].nb.push(a); }
  function chaikin(P, k) {
    for (var it = 0; it < k; it++) {
      var Q = [P[0]];
      for (var i = 0; i < P.length - 1; i++) {
        var a = P[i], b = P[i + 1];
        Q.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
      }
      Q.push(P[P.length - 1]); P = Q;
    }
    return P;
  }
  function resample(P, step) {
    var out = [P[0]], acc = 0;
    for (var i = 1; i < P.length; i++) {
      var a = out[out.length - 1], b = P[i], d = Math.hypot(b.x - a.x, b.z - a.z);
      while (d >= step) { var t = step / d; a = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }; out.push(a); d = Math.hypot(b.x - a.x, b.z - a.z); }
    }
    var last = P[P.length - 1], lo = out[out.length - 1];
    if (Math.hypot(last.x - lo.x, last.z - lo.z) > step * 0.4) out.push(last); else out[out.length - 1] = last;
    return out;
  }
  var stops = {}, tracksW = {};
  function buildGraph() {
    nodes = []; stops = {};
    // the seafront road (centre line x = 0), every 20 m, from the south end to the temple road
    var chain = [], z;
    for (z = 190; z >= -230; z -= 20) chain.push(addNode(0, z));
    var jB = addNode(0, BZ); chain.push(jB);
    var jT = addNode(0, -252); chain.push(jT);
    for (var i = 0; i < chain.length - 1; i++) link(chain[i], chain[i + 1]);
    chain.forEach(function (id) { if (nodes[id].z === -30) stops.stand = id; });
    // the temple road: west along z = -256 to the gate
    var t1 = addNode(-14, -256), t2 = addNode(-30, -256), tg = addNode(-46, -256, "stop");
    link(jT, t1); link(t1, t2); link(t2, tg); stops.temple = tg;
    // the sea link
    var prev = jB;
    for (var x = 12; x < BX1; x += 26) { var b = addNode(x, BZ, "bridge"); link(prev, b); prev = b; }
    var hb = addNode(BX1 + 6, BZ, "stop"); link(prev, hb); stops.harbour = hb;
    // island tracks
    var hw = toW(0.7576, -0.1673); nodes[hb].x = hw.x; nodes[hb].z = hw.z;
    // the ferry (js/03n-ferry.js): its ghat at the end of a spur off the seafront road, its pier on the island shore
    var fc1 = addNode(0, -275), fc = addNode(44, -275, "stop"); link(jT, fc1); link(fc1, fc); stops.ferryC = fc;
    var fi = addNode(400, -275, "stop"); link(fi, hb); stops.ferryI = fi;
    ["town", "desert", "forest", "lake", "peaks", "jetty"].forEach(function (k) {
      var A = TRACKS[k], P = [];
      for (var j = 0; j < A.length; j += 2) P.push(toW(A[j], A[j + 1]));
      P = resample(chaikin(P, 2), 14);
      tracksW[k] = P;
      var from = stops[TRACK_FROM[k]], last = from;
      for (var q = 1; q < P.length - 1; q++) { var id = addNode(P[q].x, P[q].z, "track"); link(last, id); last = id; }
      var end = addNode(P[P.length - 1].x, P[P.length - 1].z, "stop"); link(last, end); stops[k] = end;
    });
    // the places
    places = PLACE_DEFS.map(function (d) {
      var p = Object.assign({}, d);
      if (d.key === "bridge") { p.x = 200; p.z = BZ; }
      else { var nd = nodes[stops[d.key]]; p.x = nd.x; p.z = nd.z; p.stop = stops[d.key]; }
      if (d.key === "stand") p.x = -11;
      return p;
    });
  }
  function nearestNode(x, z, filter) {
    var best = -1, bd = 1e18;
    for (var i = 0; i < nodes.length; i++) {
      if (filter && !filter(nodes[i])) continue;
      var d = (nodes[i].x - x) * (nodes[i].x - x) + (nodes[i].z - z) * (nodes[i].z - z);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  // shortest way along the roads from node a to node b: a list of node ids
  function route(a, b) {
    if (a < 0 || b < 0) return [];
    var n = nodes.length, dist = new Float64Array(n).fill(1e18), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    dist[a] = 0;
    for (;;) {
      var u = -1, du = 1e18;
      for (var k = 0; k < n; k++) if (!done[k] && dist[k] < du) { du = dist[k]; u = k; }
      if (u < 0 || u === b) break;
      done[u] = 1;
      nodes[u].nb.forEach(function (v) {
        var d = du + Math.hypot(nodes[v].x - nodes[u].x, nodes[v].z - nodes[u].z);
        if (d < dist[v]) { dist[v] = d; prev[v] = u; }
      });
    }
    if (a !== b && prev[b] < 0) return [];
    var out = [];
    for (var c = b; c >= 0; c = prev[c]) out.unshift(c);
    return out;
  }
  function routeLength(ids) { var L = 0; for (var i = 1; i < ids.length; i++) L += Math.hypot(nodes[ids[i]].x - nodes[ids[i - 1]].x, nodes[ids[i]].z - nodes[ids[i - 1]].z); return L; }

  /* ---------------- what's where (for people, the map and the HUD) ---------------- */
  function areaAt(x, z) {
    if (z > NORTH && x < 56) return x > -9 ? "Seafront" : "the city";
    if (onBridge(x, z)) return "Sagar Setu sea link";
    if (x <= 56 && z >= -470) return LVS.Temple && LVS.Temple.inside && LVS.Temple.inside(x, z) ? "Shri Jagannath Mandir" : "the north outskirts";
    var h = islandY(x, z);
    if (h === null || h < COAST) return "the bay";
    var ws = LVS.WorldStudio && LVS.WorldStudio.at ? LVS.WorldStudio.at(x, z) : null;
    if (ws) return ws.name;
    var rm = LVS.Settlements && LVS.Settlements.roomAt ? LVS.Settlements.roomAt(x, z) : null;
    if (rm) return rm.name;
    var vg = LVS.Settlements && LVS.Settlements.groups ? LVS.Settlements.groups().filter(function (g) { return Math.hypot(g.x - x, g.z - z) < Math.min(g.r, 110); })[0] : null;
    if (vg) return vg.name;
    var best = null, bd = 1e18;
    places.forEach(function (p) { if (p.area !== "Navadweep Islands") return; var d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } });
    return best ? (bd < 120 ? best.name : "Navadweep Islands, near " + best.name) : "Navadweep Islands";
  }
  function place(key) { for (var i = 0; i < places.length; i++) if (places[i].key === key) return places[i]; return null; }

  /* ---------------- building it ---------------- */
  function canvasTex(w, h, draw, rx, ry) {
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (rx) t.repeat.set(rx, ry || rx);
    return t;
  }
  function grain(ctx, w, h, amt) {
    var img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) { var n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    ctx.putImageData(img, 0, 0);
  }
  var deckTex = null;
  /* The road outside the city (the temple road, the sea link): the same scanned asphalt as the
     city's streets, with its lane markings painted on. A plain grey stands in until the photo has
     loaded; every copy of the texture shares the one canvas, so they all change together. */
  var roadCopies = [];
  function paintMarks(ctx, w, h) {
    var k = w / 128;
    ctx.fillStyle = "#e9e6dc"; ctx.fillRect(w / 2 - 2 * k, 0, 4 * k, h * 0.45);
    ctx.fillStyle = "#e1b83c"; ctx.fillRect(4 * k, 0, 3 * k, h); ctx.fillRect(w - 7 * k, 0, 3 * k, h);
  }
  function roadTex() {
    if (deckTex) return deckTex;
    deckTex = canvasTex(512, 1024, function (ctx, w, h) {
      ctx.fillStyle = "#43454a"; ctx.fillRect(0, 0, w, h); grain(ctx, w, h, 26);
      paintMarks(ctx, w, h);
    });
    roadCopies.push(deckTex);
    var img = new Image();
    img.onload = function () {
      var c = deckTex.image, ctx = c.getContext("2d"), w = c.width, h = c.height;
      ctx.drawImage(img, 0, 0, w, h / 2); ctx.drawImage(img, 0, h / 2, w, h / 2);    // two tiles down the length
      ctx.fillStyle = "rgba(40,42,48,0.18)"; ctx.fillRect(0, 0, w, h);                // a touch darker, like the city's
      paintMarks(ctx, w, h);
      roadCopies.forEach(function (t) { t.needsUpdate = true; });
    };
    img.src = "assets/world/asphalt_diff.jpg";
    return deckTex;
  }
  function roadClone() { var t = roadTex().clone(); roadCopies.push(t); return t; }
  // the city road's own material (scanned asphalt: colour, normal and roughness maps, js/03c-worldassets.js),
  // tiled every ~5 m like the city's, onto a mesh once those maps have loaded: the road outside the
  // city looks exactly like the road inside it. rx, ry: tiles across and along (null: the mesh's UVs tile)
  function cityAsphalt(mesh, rx, ry, extra) {
    var tries = 0, iv = setInterval(function () {
      var src = st && st.worldRefs && st.worldRefs.road && st.worldRefs.road.material;
      if ((!src || !src.normalMap || !src.map || !src.map.image) && ++tries < 240) return;
      clearInterval(iv);
      if (!src || !src.map) return;
      var m = src.clone();
      ["map", "normalMap", "roughnessMap"].forEach(function (k) {
        if (!src[k]) return;
        var t = src[k].clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); t.needsUpdate = true; m[k] = t;
      });
      if (extra) Object.keys(extra).forEach(function (k) { m[k] = extra[k]; });
      m.needsUpdate = true;
      var old = mesh.material; mesh.material = m;
      if (old && old.dispose) old.dispose();
    }, 500);
  }
  // white lane dashes like the city's (js/03-world.js), along a straight stretch
  function dashes(g, x0, z0, x1, z1, offs) {
    var mat = new THREE.MeshBasicMaterial({ color: 0xcfd2d8 }), geo = new THREE.PlaneGeometry(0.16, 3.2);
    var L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, yaw = Math.atan2(ux, uz);
    for (var d = 2; d < L - 1; d += 9) offs.forEach(function (o) {
      var m = new THREE.Mesh(geo, mat);
      m.rotation.order = "YXZ"; m.rotation.set(-Math.PI / 2, yaw, 0);          // turned to the road, then laid flat
      m.position.set(x0 + ux * d + uz * o, 0.02, z0 + uz * d - ux * o); g.add(m);
    });
  }

  function buildOutskirts() {
    var g = new THREE.Group(); g.name = "outskirts";
    var tl = new THREE.TextureLoader();
    var grassMat = new THREE.MeshStandardMaterial({ color: 0x9a9a7a, roughness: 1 });
    tl.load("assets/city/grass_diff.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 50); t.colorSpace = THREE.SRGBColorSpace; grassMat.map = t; grassMat.color.set(0xb8b49a); grassMat.needsUpdate = true; });
    var gr = new THREE.Mesh(new THREE.PlaneGeometry(170, 262), grassMat);
    gr.rotation.x = -Math.PI / 2; gr.position.set(-67, -0.05, -339); gr.receiveShadow = true; g.add(gr);
    var sandMat = new THREE.MeshStandardMaterial({ color: 0xdcc49a, roughness: 1 });
    var sand = new THREE.Mesh(new THREE.PlaneGeometry(44, 262), sandMat);
    sand.rotation.x = -Math.PI / 2; sand.position.set(40, -0.04, -339); sand.receiveShadow = true; g.add(sand);
    tl.load("assets/world/sand_diff.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(11, 65); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; sandMat.map = t; sandMat.color.set(0xf2e6d2); sandMat.needsUpdate = true; });
    tl.load("assets/world/sand_nor.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(11, 65); sandMat.normalMap = t; sandMat.needsUpdate = true; });
    // the seafront road runs on north, then west to the temple gate
    // (the city's own asphalt and lane dashes: the road doesn't change where the city ends)
    var r1 = new THREE.Mesh(new THREE.PlaneGeometry(18, 52), new THREE.MeshStandardMaterial({ color: 0x45474c, roughness: 0.94 }));
    r1.rotation.x = -Math.PI / 2; r1.position.set(0, 0.0, -235); r1.receiveShadow = true; g.add(r1);
    cityAsphalt(r1, 3.6, 52 / 5);
    dashes(g, 0, -209, 0, -252, [-4.4, 4.4]);
    var r2 = new THREE.Mesh(new THREE.PlaneGeometry(64, 9), new THREE.MeshStandardMaterial({ color: 0x45474c, roughness: 0.94 }));
    r2.rotation.x = -Math.PI / 2; r2.position.set(-23, 0.004, -256); r2.receiveShadow = true; g.add(r2);
    cityAsphalt(r2, 64 / 5, 9 / 5);
    dashes(g, -9, -256, -54, -256, [0]);
    // a paved forecourt before the gate
    var pv = new THREE.Mesh(new THREE.PlaneGeometry(46, 8), new THREE.MeshStandardMaterial({ color: 0xc9b89c, roughness: 0.9 }));
    pv.rotation.x = -Math.PI / 2; pv.position.set(-48, 0.006, -264); pv.receiveShadow = true; g.add(pv);
    // flower sellers' stalls along the temple road (marigold heaps under tarps)
    var stallMat = new THREE.MeshStandardMaterial({ color: 0x7a4a2a, roughness: 0.8 });
    var tarp = new THREE.MeshStandardMaterial({ color: 0xc8501e, roughness: 0.8, side: THREE.DoubleSide });
    var mari = new THREE.MeshStandardMaterial({ color: 0xff9a10, roughness: 0.7, emissive: 0x401800, emissiveIntensity: 0.3 });
    [-62, -70, -26, -18].forEach(function (sx, k) {
      var s = new THREE.Group();
      var tb = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 1.2), stallMat); tb.position.y = 0.4; s.add(tb);
      var hp = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mari); hp.scale.set(1.6, 0.6, 0.9); hp.position.y = 0.8; s.add(hp);
      var tp = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), tarp); tp.rotation.x = -Math.PI / 2 + 0.25; tp.position.set(0, 2.2, 0); s.add(tp);
      [[-1.3, -0.6], [1.3, -0.6], [-1.3, 0.6], [1.3, 0.6]].forEach(function (pp) { var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 5), stallMat); pole.position.set(pp[0], 1.15, pp[1]); s.add(pole); });
      s.position.set(sx, 0, -268.5); s.rotation.y = Math.PI; g.add(s);
      LVS.Physics.addBox(sx, -268.5, 2.6, 1.4);
      s.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    });
    scene.add(g);
  }

  function buildBridge() {
    var g = new THREE.Group(); g.name = "sea-link";
    var conc = new THREE.MeshStandardMaterial({ color: 0xc9c6bf, roughness: 0.85 });
    var deckMat = new THREE.MeshStandardMaterial({ map: roadTex(), roughness: 0.92 });
    var steel = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.35, metalness: 0.6 });
    var lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffd68a, emissiveIntensity: 1.2 });
    var barrier = new THREE.MeshStandardMaterial({ color: 0xd9d6cf, roughness: 0.8 });
    var cableMat = new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.4, metalness: 0.3 });
    // smooth pale concrete like the real link's towers (the scanned concrete, when its maps are in)
    var tl = new THREE.TextureLoader();
    tl.load("assets/world/concrete_diff.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 6); t.colorSpace = THREE.SRGBColorSpace; conc.map = t; conc.color.set(0xf0ece4); conc.needsUpdate = true; var t2 = t.clone(); t2.repeat.set(8, 1); t2.needsUpdate = true; barrier.map = t2; barrier.needsUpdate = true; });
    tl.load("assets/world/concrete_nor.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 6); conc.normalMap = t; conc.needsUpdate = true; });
    // the deck, ramp and all, as one strip: top, sides and underside, sampled every 2 m
    var xs = []; for (var x = RAMP0; x <= BX1 + 4; x += 2) xs.push(x);
    var top = [], uv = [], idx = [], hw = BW / 2;
    xs.forEach(function (x, i) {
      var y = bridgeY(x) + 0.02;
      top.push(x, y, BZ - hw, x, y, BZ + hw);
      uv.push(0, x / 16, 1, x / 16);
      if (i) { var a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    var dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.Float32BufferAttribute(top, 3)); dg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    dg.setIndex(idx); dg.computeVertexNormals();
    var deck = new THREE.Mesh(dg, deckMat); deck.receiveShadow = true; g.add(deck);
    // the slab's sides and underside (on the ramp: an embankment wall down to the sand)
    var side = [], sidx = [];
    [BZ - hw, BZ + hw].forEach(function (zz, s) {
      var base = side.length / 3;
      xs.forEach(function (x, i) {
        var y = bridgeY(x), lo = x < 56 ? -0.1 : y - 1.4;
        side.push(x, y + 0.02, zz, x, lo, zz);
        if (i) { var a = base + (i - 1) * 2; if (s) sidx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else sidx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      });
    });
    var sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(side, 3)); sg.setIndex(sidx); sg.computeVertexNormals();
    var sm = new THREE.Mesh(sg, conc); sm.castShadow = true; sm.receiveShadow = true; g.add(sm);
    var under = new THREE.Mesh(new THREE.PlaneGeometry(BX1 - RAMP1, BW), conc);       // only where the deck is level: on the ramp it would poke through
    under.rotation.x = Math.PI / 2; under.position.set((RAMP1 + BX1) / 2, deckY - 1.4, BZ); g.add(under);
    // concrete crash barriers both sides (a parapet with a steel rail on top), lamps and piers
    var parGeo = new THREE.BoxGeometry(2.04, 0.85, 0.32), railGeo = new THREE.BoxGeometry(2.05, 0.08, 0.1);
    var pars = new THREE.InstancedMesh(parGeo, barrier, xs.length * 2), rails = new THREE.InstancedMesh(railGeo, steel, xs.length * 2);
    var m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), ri = 0, pi = 0;
    xs.forEach(function (x, i) {
      if (i === 0) return;
      var y0 = bridgeY(x - 2), y1 = bridgeY(x), ang = Math.atan2(y1 - y0, 2);
      [BZ - hw + 0.16, BZ + hw - 0.16].forEach(function (zz) {
        e.set(0, 0, ang); q.setFromEuler(e);
        p.set(x - 1, (y0 + y1) / 2 + 0.42, zz); m.compose(p, q, sc); pars.setMatrixAt(pi++, m);
        p.set(x - 1, (y0 + y1) / 2 + 1.1, zz); m.compose(p, q, sc); rails.setMatrixAt(ri++, m);
      });
    });
    pars.count = pi; rails.count = ri; pars.castShadow = true; pars.receiveShadow = true; g.add(pars); g.add(rails);
    // rail posts every 2 m between parapet and rail
    var postGeo = new THREE.BoxGeometry(0.07, 0.3, 0.07), posts = new THREE.InstancedMesh(postGeo, steel, xs.length * 2), qi = 0;
    xs.forEach(function (x) { [BZ - hw + 0.16, BZ + hw - 0.16].forEach(function (zz) { m.makeTranslation(x, bridgeY(x) + 0.98, zz); posts.setMatrixAt(qi++, m); }); });
    posts.count = qi; g.add(posts);
    for (var lx = 30; lx < BX1; lx += 40) {
      [BZ - hw + 0.3, BZ + hw - 0.3].forEach(function (zz, s) {
        var y = bridgeY(lx) + 0.85;
        var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 7, 6), steel); pole.position.set(lx, y + 3.5, zz); g.add(pole);
        var arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.6), steel); arm.position.set(lx, y + 7, zz + (s ? -0.8 : 0.8)); g.add(arm);
        var lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.3), lampMat); lamp.position.set(lx, y + 6.9, zz + (s ? -1.5 : 1.5)); g.add(lamp);
      });
    }
    // piers: a tapered column under the deck's middle with a hammerhead cap, standing in the sea
    var pierGeo = new THREE.CylinderGeometry(1.5, 1.9, 1, 16);
    for (var px = 70; px < BX1 - 4; px += 30) {
      var ph = bridgeY(px) - 2.4 + 8;
      var pr = new THREE.Mesh(pierGeo, conc); pr.scale.set(1, ph, 1.5); pr.position.set(px, -8 + ph / 2, BZ); pr.castShadow = true; g.add(pr);
      var cap = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, BW - 0.6), conc); cap.position.set(px, bridgeY(px) - 1.95, BZ); cap.castShadow = true; g.add(cap);
    }
    // the cable-stayed towers, like the sea link's: an inverted Y whose legs stand clear either side of
    // the deck, meet well above the traffic and rise as one tall mast; two planes of stays fan down
    // from the mast to the deck's edges
    var towerX = [175, 265], cab = [];
    function prism(a, b, w0, w1, d0, d1) {        // a tapered four-sided column from point a to point b
      var dir = new THREE.Vector3().subVectors(b, a), L = dir.length();
      var geo = new THREE.CylinderGeometry(1, 1, L, 4, 1);
      var P = geo.attributes.position;
      for (var i = 0; i < P.count; i++) { var t = (P.getY(i) + L / 2) / L, w = w0 + (w1 - w0) * t, d = d0 + (d1 - d0) * t; P.setX(i, P.getX(i) * w); P.setZ(i, P.getZ(i) * d); }
      geo.rotateY(Math.PI / 4); geo.computeVertexNormals();
      var mesh = new THREE.Mesh(geo, conc);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      mesh.castShadow = true; mesh.receiveShadow = true;
      return mesh;
    }
    towerX.forEach(function (tx) {
      var y = bridgeY(tx), TH = 96, join = y + 26, legZ = hw + 2.2;
      [-1, 1].forEach(function (sd) {
        g.add(prism(new THREE.Vector3(tx, -6, BZ + sd * legZ), new THREE.Vector3(tx, join, BZ + sd * 0.9), 2.2, 1.5, 2.0, 1.4));
      });
      g.add(prism(new THREE.Vector3(tx, join - 1.5, BZ), new THREE.Vector3(tx, y + TH, BZ), 2.4, 1.1, 1.9, 0.9));
      var strut = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.6, 2 * legZ + 1.5), conc); strut.position.set(tx, y - 2.2, BZ); strut.castShadow = true; g.add(strut);
      for (var k = 1; k <= 14; k++) {
        [-1, 1].forEach(function (dir) {
          var ax = tx + dir * (8 + k * 6.2), ay = bridgeY(ax) + 1.2, my = join + 12 + k * 3.8;
          [-1, 1].forEach(function (sd) { cab.push([tx, my, BZ + sd * 0.7, ax, ay, BZ + sd * (hw + 0.35)]); });
        });
      }
    });
    // the stays as real cables (thin cylinders), every one an instance
    var cg = new THREE.CylinderGeometry(0.07, 0.07, 1, 5, 1), cm = new THREE.InstancedMesh(cg, cableMat, cab.length), va = new THREE.Vector3(), vb = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    cab.forEach(function (c, i) {
      va.set(c[0], c[1], c[2]); vb.set(c[3], c[4], c[5]);
      var d = new THREE.Vector3().subVectors(vb, va), L = d.length();
      q.setFromUnitVectors(up, d.normalize()); p.copy(va).add(vb).multiplyScalar(0.5); sc.set(1, L, 1);
      m.compose(p, q, sc); cm.setMatrixAt(i, m);
    });
    sc.set(1, 1, 1); g.add(cm);
    scene.add(g);
  }

  // the island tracks: a packed-earth ribbon laid over the ground
  function buildTracks() {
    if (roadsDrawn || !H) return;
    roadsDrawn = true;
    var mat = trackMesh ? trackMesh.material : null;            // the same material when the land is reshaped (no new shader)
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: 0x9c8a6c, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      mat.map = canvasTex(64, 256, function (ctx, w, h) {
        ctx.fillStyle = "#a39070"; ctx.fillRect(0, 0, w, h); grain(ctx, w, h, 40);
        ctx.fillStyle = "rgba(80,64,44,0.35)"; ctx.fillRect(w * 0.22, 0, w * 0.12, h); ctx.fillRect(w * 0.66, 0, w * 0.12, h);
      });
      mat.color.set(0xffffff);
    }
    var pos = [], uv = [], idx = [], W = 2.8, ground = groundBase;   // (the bare land: the ribbon goes over it)
    roadGrid = new Map();
    Object.keys(tracksW).forEach(function (k) {
      var P = resample(tracksW[k], 3), base = pos.length / 3, along = 0;
      for (var q = 1; q < P.length; q++) {
        var sg = [P[q - 1].x, P[q - 1].z, P[q].x, P[q].z];
        var ia = Math.floor(Math.min(sg[0], sg[2]) / RC), ib = Math.floor(Math.max(sg[0], sg[2]) / RC), ja = Math.floor(Math.min(sg[1], sg[3]) / RC), jb = Math.floor(Math.max(sg[1], sg[3]) / RC);
        for (var gi = ia; gi <= ib; gi++) for (var gj = ja; gj <= jb; gj++) { var kk = roadKey(gi, gj), Lr = roadGrid.get(kk); if (!Lr) roadGrid.set(kk, Lr = []); Lr.push(sg); }
      }
      P.forEach(function (pt, i) {
        var a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
        var nx = -dz / l, nz = dx / l;
        if (i) along += Math.hypot(pt.x - P[i - 1].x, pt.z - P[i - 1].z);
        // five points across, each lifted over the land under it, so a hillside can't poke through the middle
        [-1, -0.5, 0, 0.5, 1].forEach(function (s) {
          var x = pt.x + nx * W * s, z = pt.z + nz * W * s, y = ground(x, z);
          if (y === null) y = ground(pt.x, pt.z) || 0;
          pos.push(x, y + 0.3, z); uv.push((s + 1) / 2, along / (W * 2));
        });
        if (i) for (var j = 0; j < 4; j++) { var c = base + (i - 1) * 5 + j; idx.push(c, c + 1, c + 5, c + 1, c + 6, c + 5); }
      });
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    var mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.name = "island-tracks";
    // asphalt like the city's (not a blurry packed-earth strip), as soon as its maps are in
    if (!trackMesh) cityAsphalt(mesh, 1, 1, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    if (trackMesh) { scene.remove(trackMesh); trackMesh.geometry.dispose(); }
    trackMesh = mesh;
    scene.add(mesh);
  }

  function loadIsland() {
    return LVS.ensureGLTFLoader().then(function () {
      return new Promise(function (res, rej) { new THREE.GLTFLoader().load("assets/world/island.glb", res, null, rej); });
    }).then(function (gl) {
      var mesh = null; gl.scene.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
      if (!mesh) throw new Error("no mesh");
      meshGeo = mesh.geometry;
      raster(mesh.geometry);
      var m = mesh.material; m.side = THREE.FrontSide; m.metalness = 0; m.roughness = 1; m.envMapIntensity = 0.6;
      if (LVS.Terrain) LVS.Terrain.island(m, { sea: 0 });       // real ground scans over the painted atlas (js/03r-terrain.js)
      island = gl.scene;
      island.scale.set(S, S, S); island.rotation.y = Math.PI; island.position.set(CX, -SEA * S - DROP, CZ);
      island.traverse(function (o) { if (o.isMesh) { o.receiveShadow = true; o.castShadow = false; } });
      scene.add(island);
      // the deck meets the island at the harbour's own height
      var hw = toW(0.7576, -0.1673), hy = islandY(hw.x, hw.z);
      if (hy !== null && hy > 3 && hy < 20) deckY = hy + 0.05;
      ready = true;
      buildBridge();
      buildTracks();
      if (LVS.WorldMap && LVS.WorldMap.worldChanged) LVS.WorldMap.worldChanged();
    });
  }

  function build(sc, state) {
    scene = sc; st = state;
    buildGraph();
    buildOutskirts();
    // the sea goes on past the bay to the horizon
    var far = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshPhongMaterial({ color: 0x1a6a8c, specular: 0x9fc8da, shininess: 70 }));
    far.rotation.x = -Math.PI / 2; far.position.set(600, -0.22, -300); far.name = "far-sea";
    scene.add(far);
    loadIsland().catch(function (e) {
      if (window.console) console.warn("Islands:", e && e.message ? e.message : e);
      buildBridge();          // the bridge still stands (to a sandbank) if the model can't load
    });
  }

  // split every triangle in four (shared edge midpoints, every attribute averaged): a finer
  // surface for the World Studio's land brush. Once only.
  var subdivided = false;
  function subdivide() {
    if (subdivided || !meshGeo) return false;
    subdivided = true;
    var g = meshGeo, I = g.index ? g.index.array : null, n0 = g.attributes.position.count, names = Object.keys(g.attributes);
    if (!I) { I = new Uint32Array(n0); for (var q = 0; q < n0; q++) I[q] = q; }
    var mid = new Map(), extra = [];
    function m(a, b) { var k = a < b ? a * 4194304 + b : b * 4194304 + a, v = mid.get(k); if (v === undefined) { v = n0 + extra.length / 2; extra.push(a, b); mid.set(k, v); } return v; }
    var NI = new Uint32Array(I.length * 4), o = 0;
    for (var t = 0; t < I.length; t += 3) {
      var a = I[t], b = I[t + 1], c = I[t + 2], ab = m(a, b), bc = m(b, c), ca = m(c, a);
      NI.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], o); o += 12;
    }
    var n1 = n0 + extra.length / 2;
    names.forEach(function (nm) {
      var A = g.attributes[nm], sz = A.itemSize, GET = ["getX", "getY", "getZ", "getW"], src;
      if (A.isInterleavedBufferAttribute) { src = new Float32Array(n0 * sz); for (var v = 0; v < n0; v++) for (var kk = 0; kk < sz; kk++) src[v * sz + kk] = A[GET[kk]](v); }
      else src = A.array;
      var out = new (src.constructor)(n1 * sz);
      out.set(src.subarray(0, n0 * sz));
      for (var e = 0; e < extra.length; e += 2) { var i = n0 + e / 2, pa = extra[e] * sz, pb = extra[e + 1] * sz; for (var k = 0; k < sz; k++) out[i * sz + k] = (src[pa + k] + src[pb + k]) / 2; }
      g.setAttribute(nm, new THREE.BufferAttribute(out, sz, A.normalized));
    });
    g.setIndex(new THREE.BufferAttribute(NI, 1));
    if (g.groups && g.groups.length) g.groups.forEach(function (gr) { gr.start *= 4; gr.count *= 4; });
    return true;
  }

  return {
    build: build, ground: ground, stand: stand, sea: sea, step: step, islandY: islandY,
    nodes: function () { return nodes; }, stops: function () { return stops; }, places: function () { return places; }, place: place,
    route: route, routeLength: routeLength, nearestNode: nearestNode, areaAt: areaAt, onBridge: onBridge, roadTexture: roadClone,
    ready: function () { return ready; }, tracks: function () { return tracksW; }, object: function () { return island; },
    // the island's footprint on the map (world rect, turned half a revolution)
    mapRect: { x0: CX - 0.95 * S, x1: CX + 0.95 * S, z0: CZ - 0.97 * S, z1: CZ + 0.97 * S },
    BZ: BZ, BW: BW, COAST: COAST, bridgeX1: function () { return BX1; },
    // for the island's life (js/03g-islandlife.js): the model's own mesh, its height grid, and a fresh grid after edits
    geometry: function () { return meshGeo; },
    grid: function () { return { H: H, N: HN, x0: HX0, x1: HX1, z0: HZ0, z1: HZ1, S: S, SEA: SEA, DROP: DROP, CX: CX, CZ: CZ }; },
    reraster: function () { if (meshGeo) { raster(meshGeo); meshGeo.computeVertexNormals(); meshGeo.attributes.position.needsUpdate = true; meshGeo.computeBoundingSphere(); roadsDrawn = false; buildTracks(); } },
    toW: toW, toL: toL, subdivide: subdivide
  };
})();
