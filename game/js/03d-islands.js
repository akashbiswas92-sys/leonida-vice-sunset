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
  var nodes = [], places = [], roadsDrawn = false, meshGeo = null, trackMesh = null, roadInfo = null;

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
  // metres above the sea at a world point, or null over open water: the land as graded to the
  // roads (their cuttings and embankments, GF below) or, away from them, as it is
  function islandY(x, z) {
    var h = rawY(x, z);
    if (h === null || !GF) return h;
    var g = gradedAt(x, z);
    return g === null ? h : g;
  }
  function rawY(x, z) {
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
  /* the island roads (buildTracks) are real roads: a level, graded carriageway that cuts through
     ridges, runs on embankments and viaducts over hollows, and through tunnels under the hills.
     On one, the road is what you stand and drive on. Inside a tunnel's footprint there are two
     surfaces (the road under the hill, the hilltop over it): yh, the height you're at, says which
     (without it, the road). */
  var RW = 4.5, roadGrid = new Map(), RC = 12;
  function roadKey(i, j) { return i * 100003 + j; }
  function roadAt(x, z, reach) {
    var i0 = Math.floor(x / RC), j0 = Math.floor(z / RC), best = null, rr = reach || RW + 0.35, bd = rr * rr;
    for (var i = i0 - 1; i <= i0 + 1; i++) for (var j = j0 - 1; j <= j0 + 1; j++) {
      var L = roadGrid.get(roadKey(i, j)); if (!L) continue;
      for (var k = 0; k < L.length; k++) {
        var sg = L[k], dx = sg[2] - sg[0], dz = sg[3] - sg[1], l2 = dx * dx + dz * dz || 1;
        var t = Math.max(0, Math.min(1, ((x - sg[0]) * dx + (z - sg[1]) * dz) / l2)), ex = sg[0] + dx * t - x, ez = sg[1] + dz * t - z, d2 = ex * ex + ez * ez;
        if (d2 < bd) { bd = d2; best = { y: sg[4] + (sg[5] - sg[4]) * t, kind: sg[6] }; }
      }
    }
    return best;
  }
  function onRoad(x, z) { return !!roadAt(x, z); }
  function ground(x, z, yh) {
    var g = groundBase(x, z);
    if (roadGrid.size && (z <= NORTH || x >= 56) && !onBridge(x, z)) {
      var r = roadAt(x, z);
      if (r && !(yh !== undefined && yh !== null && g !== null && Math.abs(yh - r.y) > 3.5 && Math.abs(yh - g) < Math.abs(yh - r.y))) return r.y;
    }
    return g;
  }
  function groundBase(x, z) {
    if (LVS.Ferry && LVS.Ferry.pierY) { var py = LVS.Ferry.pierY(x, z); if (py !== null) return py; }   // the ferry piers (js/03n-ferry.js)
    if (JET && x >= JET.x1 && x <= JET.x0 && Math.abs(z - JET.z) <= JET.hw) return jettyY(x);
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
    if (roadGrid.size && (z <= NORTH || x >= 56)) { var rr = roadAt(x, z); if (rr && !(y !== undefined && Math.abs(y - rr.y) > 3.5 && rr.kind !== "fill")) return true; }   // on the road (not over a tunnel, or under a viaduct)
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
  // a smooth line through the points (Catmull-Rom), every few metres
  function curve(P) {
    if (P.length < 3) return P.map(function (p) { return { x: p.x, z: p.z }; });
    var out = [];
    for (var i = 0; i < P.length - 1; i++) {
      var a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)], n = Math.max(2, Math.ceil(Math.hypot(c.x - b.x, c.z - b.z) / 2));
      for (var k = 0; k < n; k++) {
        var t = k / n, t2 = t * t, t3 = t2 * t;
        out.push({ x: 0.5 * (2 * b.x + (-a.x + c.x) * t + (2 * a.x - 5 * b.x + 4 * c.x - d.x) * t2 + (-a.x + 3 * b.x - 3 * c.x + d.x) * t3),
          z: 0.5 * (2 * b.z + (-a.z + c.z) * t + (2 * a.z - 5 * b.z + 4 * c.z - d.z) * t2 + (-a.z + 3 * b.z - 3 * c.z + d.z) * t3) });
      }
    }
    out.push({ x: P[P.length - 1].x, z: P[P.length - 1].z });
    return out;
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
    tl.load("assets/city/grass_diff.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 50); t.colorSpace = THREE.SRGBColorSpace; grassMat.map = t; grassMat.color.set(0xa9b583); grassMat.needsUpdate = true; });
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
    var pv = new THREE.Mesh(new THREE.PlaneGeometry(46, 8), new THREE.MeshStandardMaterial({ color: 0xb4a58c, roughness: 0.92, map: canvasTex(256, 256, function (ctx, w, h) {
      // laid sandstone flags, each a little different, with dark joints
      ctx.fillStyle = "#3e3a33"; ctx.fillRect(0, 0, w, h);
      for (var r = 0; r < 4; r++) for (var c = 0; c < 4; c++) {
        var o = (r % 2) * 32, l = 150 + Math.random() * 40 | 0;
        ctx.fillStyle = "rgb(" + l + "," + (l - 12) + "," + (l - 34) + ")";
        ctx.fillRect(((c * 64 + o) % w) + 2, r * 64 + 2, 60, 60);
        if (c * 64 + o + 64 > w) ctx.fillRect(2 - (w - c * 64 - o), r * 64 + 2, 60, 60);
      }
      grain(ctx, w, h, 26);
    }, 46 / 4, 8 / 4) }));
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

  /* ---------------- the island roads ----------------
     Each track (found over the model's slopes) becomes a two-lane road, 9 m kerb to kerb:
     - its level: the land under it smoothed over ~40 m, then held to a gentle grade (8.5 %), so it
       climbs round the hills instead of riding every bump;
     - where the land stands above it, it runs in a cutting with rock faces both sides (the hill
       is cut away over the road: js/03r-terrain.js), and where a hill stands well above it
       (7.5 m and more) it goes through a lit concrete tunnel with portals at both ends;
     - where the land falls away, it runs on an embankment with a striped crash barrier, and over
       a deep hollow on a viaduct on piers.
     Where one road runs on along another (they share their first stretch out of a town), it is
     built once. */
  var roadGroup = null, ROAD_G = 0.085;
  /* 🛣 Grading. A real road is cut into a hillside and built up over a hollow, and the land meets
     it in sloping banks, not walls. GF is the land as graded, a metre to a cell around every road:
     under the carriageway and its verges just below the road, then a bank as steep as the ground
     will stand (a cutting about 1 in 1.3, an embankment 1 in 1.8) out to the land as it was.
     Tunnels and viaducts leave the land alone. The ground you walk on, the trees and houses
     (islandY) follow it; the island's own surface above it is not drawn (js/03r-terrain.js), and
     soil banks (banks) are drawn in its place. */
  var GRADE = true, GF = null, BANK_IN = RW + 1.0, BANK_OUT = BANK_IN + 22;
  function buildField(segs) {
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, Rch = BANK_OUT + 1;
    segs.forEach(function (sg) { x0 = Math.min(x0, sg[0], sg[2]); x1 = Math.max(x1, sg[0], sg[2]); z0 = Math.min(z0, sg[1], sg[3]); z1 = Math.max(z1, sg[1], sg[3]); });
    if (!segs.length) return;
    x0 = Math.floor(x0 - Rch); z0 = Math.floor(z0 - Rch); x1 = Math.ceil(x1 + Rch); z1 = Math.ceil(z1 + Rch);
    var W = x1 - x0, Hh = z1 - z0, dist = new Float32Array(W * Hh).fill(1e9), lev = new Float32Array(W * Hh), own = new Uint8Array(W * Hh), shut = new Float32Array(W * Hh).fill(1e9);
    segs.forEach(function (sg) {
      var ia = Math.max(0, Math.floor(Math.min(sg[0], sg[2]) - Rch - x0)), ib = Math.min(W - 1, Math.ceil(Math.max(sg[0], sg[2]) + Rch - x0));
      var ja = Math.max(0, Math.floor(Math.min(sg[1], sg[3]) - Rch - z0)), jb = Math.min(Hh - 1, Math.ceil(Math.max(sg[1], sg[3]) + Rch - z0));
      var dx = sg[2] - sg[0], dz = sg[3] - sg[1], l2 = dx * dx + dz * dz || 1, open = sg[6] !== "tun" && sg[6] !== "via";
      for (var j = ja; j <= jb; j++) for (var i = ia; i <= ib; i++) {
        var x = x0 + i + 0.5, z = z0 + j + 0.5, t = Math.max(0, Math.min(1, ((x - sg[0]) * dx + (z - sg[1]) * dz) / l2));
        var ex = sg[0] + dx * t - x, ez = sg[1] + dz * t - z, d = Math.sqrt(ex * ex + ez * ez), o = j * W + i;
        // the open road nearest; and how near a tunnel or a viaduct comes (their ground stays)
        if (!open) { if (d < shut[o]) shut[o] = d; continue; }
        if (d < dist[o]) { dist[o] = d; lev[o] = sg[4] + (sg[5] - sg[4]) * t - 0.05; own[o] = 1; }
      }
    });
    var D = new Float32Array(W * Hh).fill(NaN), F = new Float32Array(W * Hh);
    for (var j = 0; j < Hh; j++) for (var i = 0; i < W; i++) {
      var o = j * W + i, d = dist[o]; if (d > BANK_OUT || !own[o] || (shut[o] < d && d > BANK_IN)) continue;
      var h = rawY(x0 + i + 0.5, z0 + j + 0.5); if (h === null) continue;
      var base = lev[o] - 0.16, diff = h - base, f = 0;
      if (d > BANK_IN) {
        var w = Math.max(2.5, Math.min(22, Math.abs(diff) * (diff > 0 ? 1.3 : 1.8)));
        if (d >= BANK_IN + w) continue;
        f = (d - BANK_IN) / w; f = f * f * (3 - 2 * f);
      }
      D[o] = base + diff * f; F[o] = f;
    }
    GF = { x0: x0, z0: z0, W: W, H: Hh, D: D, F: F };
  }
  // the graded land at a point (bilinear over the cells that have it), or null away from the roads
  function gradedAt(x, z) {
    var g = GF, fx = x - g.x0 - 0.5, fz = z - g.z0 - 0.5, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= g.W - 1 || j >= g.H - 1) return null;
    var u = fx - i, v = fz - j, k = j * g.W + i, a = g.D[k], b = g.D[k + 1], c = g.D[k + g.W], d = g.D[k + g.W + 1];
    if (a === a && b === b && c === c && d === d) return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    var n = u < 0.5 ? (v < 0.5 ? a : c) : (v < 0.5 ? b : d);
    return n === n ? n : null;
  }
  // the graded land drawn as soil (verges, cutting sides, embankments), every 1.5 m: just under
  // the island's own surface where the two meet, so that one shows there
  function fieldMesh(acc) {
    var g = GF, st2 = 1.5, nx = Math.floor((g.W - 1) / st2), nz = Math.floor((g.H - 1) / st2), idx = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
    for (var j = 0; j <= nz; j++) for (var i = 0; i <= nx; i++) {
      var x = g.x0 + 0.5 + i * st2, z = g.z0 + 0.5 + j * st2, c = Math.floor(z - g.z0) * g.W + Math.floor(x - g.x0);
      var y = gradedAt(x, z); if (y === null) continue;
      var f = g.F[c] === g.F[c] ? g.F[c] : 1;
      idx[j * (nx + 1) + i] = acc.p.length / 3;
      acc.p.push(x, y - 0.03 - 0.08 * f - 1.6 * f * f * f * f, z);    // tucked under the hillside at the rim acc.u.push(x / 3, z / 3);
    }
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
      var a = idx[j * (nx + 1) + i], b = idx[j * (nx + 1) + i + 1], c2 = idx[(j + 1) * (nx + 1) + i], d = idx[(j + 1) * (nx + 1) + i + 1];
      if (a >= 0 && b >= 0 && c2 >= 0 && d >= 0) acc.i.push(a, c2, b, b, c2, d);
      else if (a >= 0 && b >= 0 && c2 >= 0) acc.i.push(a, c2, b);
      else if (b >= 0 && c2 >= 0 && d >= 0) acc.i.push(b, c2, d);
      else if (a >= 0 && c2 >= 0 && d >= 0) acc.i.push(a, c2, d);
      else if (a >= 0 && b >= 0 && d >= 0) acc.i.push(a, d, b);
    }
  }
  // the island's surface over the graded land is not drawn (a little leeway where the banks meet it)
  function fieldMask() {
    if (!GF || !LVS.Terrain || !LVS.Terrain.roadMask) return;
    var M = new Float32Array(GF.W * GF.H);
    // only where the soil mesh surely covers (two cells in from the field's edge), and with more
    // leeway towards the rim, where the island's own surface and the bank meet: no holes, no saw-teeth
    var W = GF.W, Hh = GF.H;
    for (var j = 0; j < Hh; j++) for (var i = 0; i < W; i++) {
      var o = j * W + i, v = GF.D[o], ok = v === v;
      for (var dj = -2; ok && dj <= 2; dj++) for (var di = -2; ok && di <= 2; di++) {
        var ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= Hh) { ok = false; break; }
        var w2 = GF.D[jj * W + ii]; if (w2 !== w2) ok = false;
      }
      var f = GF.F[o]; M[o] = ok ? v + 0.02 + 0.3 * f * f + 2.2 * f * f * f * f : -1e5;
    }
    var t = new THREE.DataTexture(M, GF.W, GF.H, THREE.RedFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    LVS.Terrain.roadMask(t, new THREE.Vector4(GF.x0, GF.z0, GF.W, GF.H));
  }

  function buildTracks() {
    if (roadsDrawn || !H) return;
    roadsDrawn = true;
    var t0 = performance.now();
    var WALL = RW + 0.6, step = 3;
    var concrete = new THREE.MeshStandardMaterial({ color: 0xa29d94, roughness: 0.9 });
    var tunnelMat = new THREE.MeshStandardMaterial({ color: 0x6a6862, roughness: 0.9, side: THREE.BackSide, envMapIntensity: 0.25 });    // the lining (seen from inside)
    var lineMat = new THREE.MeshStandardMaterial({ color: 0xe9e8e2, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    var asphalt = new THREE.MeshStandardMaterial({ color: 0x55575b, roughness: 0.93 });
    var R = LVS.Terrain && LVS.Terrain.rockMat;
    var rockM = R ? R(0x7d7972, true) : concrete, soilM = R ? R(0x7a6e58, true) : concrete;
    rockM.side = soilM.side = THREE.DoubleSide; concrete.side = THREE.DoubleSide;
    var stripe = canvasTex(128, 32, function (ctx, w, h) { ctx.fillStyle = "#f4f2ec"; ctx.fillRect(0, 0, w, h); ctx.fillStyle = "#16171a"; ctx.fillRect(0, 0, w / 2, h); grain(ctx, w, h, 14); });
    var barrierMat = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.8 });
    var lampMat = new THREE.MeshBasicMaterial({ color: 0xffe9b8 });

    function Acc() { return { p: [], u: [], i: [] }; }
    var A = { deck: Acc(), line: Acc(), rock: Acc(), soil: Acc(), conc: Acc(), tun: Acc() };
    // a strip between two cross-sections (same number of points): [x, y, z, u] each, v along
    function quadStrip(acc, s0, s1, v0, v1) {
      var b = acc.p.length / 3;
      s0.forEach(function (q) { acc.p.push(q[0], q[1], q[2]); acc.u.push(q[3], v0); });
      s1.forEach(function (q) { acc.p.push(q[0], q[1], q[2]); acc.u.push(q[3], v1); });
      var m = s0.length;
      for (var k = 0; k < m - 1; k++) acc.i.push(b + k, b + k + 1, b + m + k, b + k + 1, b + m + k + 1, b + m + k);
    }
    var barriers = [], piers = [], lamps = [], portals = [], allS = [], segs = [], PH = LVS.Physics;
    var stats = { km: 0, tunnels: 0, tunM: 0, via: 0, cut: 0 };
    GF = null;                                    // the roads' levels are found from the land as it is
    function nearS(x, z) { for (var q = 0; q < allS.length; q++) { var a = allS[q]; if ((a.x - x) * (a.x - x) + (a.z - z) * (a.z - z) < 6.25) return a; } return null; }

    // your own roads (🏗 World Studio → ⛰ Land → 🛣 Road), drawn through the points you set, rounded
    Object.keys(tracksW).forEach(function (k) { if (k.indexOf("ws:") === 0) delete tracksW[k]; });
    var mine = LVS.WorldStudio && LVS.WorldStudio.roads ? LVS.WorldStudio.roads() : [];
    mine.forEach(function (r) { if (r.pts && r.pts.length >= 2) tracksW["ws:" + r.id] = curve(r.pts); });
    Object.keys(tracksW).forEach(function (k) {
      var P = resample(tracksW[k], step), n = P.length; if (n < 3) return;
      var T = P.map(function (p) { var h = rawY(p.x, p.z); return h === null ? COAST : h; });
      var pin = P.map(function (p) { var a = nearS(p.x, p.z); return a ? a.R : null; }), shared = pin.map(function (v) { return v !== null; });
      // its level: the land smoothed, held to the grade, its ends on the land (or the road it joins)
      var Rr = T.map(function (_, i) { var sw = 0, sv = 0; for (var j = Math.max(0, i - 14); j <= Math.min(n - 1, i + 14); j++) { var w = Math.exp(-Math.pow((j - i) / 7, 2)); sw += w; sv += w * T[j]; } return sv / sw; });
      var G = ROAD_G * step;
      for (var it = 0; it < 8; it++) {
        Rr[0] = pin[0] !== null ? pin[0] : T[0]; Rr[n - 1] = pin[n - 1] !== null ? pin[n - 1] : T[n - 1];
        for (var i = 0; i < n; i++) if (pin[i] !== null) Rr[i] = pin[i];
        for (i = 1; i < n; i++) Rr[i] = Math.max(Rr[i - 1] - G, Math.min(Rr[i - 1] + G, Rr[i]));
        for (i = n - 2; i >= 0; i--) Rr[i] = Math.max(Rr[i + 1] - G, Math.min(Rr[i + 1] + G, Rr[i]));
      }
      for (i = 0; i < n; i++) { if (pin[i] !== null) Rr[i] = pin[i]; Rr[i] = Math.max(Rr[i], COAST + 0.9); }
      // what it is at each point: cutting, tunnel, embankment, viaduct
      // (a hill over the road: the higher of its middle and its lower shoulder; a cutting deeper than a
      // tunnel's height becomes a tunnel)
      var N = P.map(function (p, i) { var a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: -dz / l, z: dx / l, tx: dx / l, tz: dz / l }; });
      function at(i, s, y) { return [P[i].x + N[i].x * s, y, P[i].z + N[i].z * s]; }
      function edgeY(i, side) { var q = at(i, side * WALL, 0), h = rawY(q[0], q[2]); return h === null ? COAST - 1 : h; }
      var E = P.map(function (_, i) { return [edgeY(i, -1), edgeY(i, 1)]; });
      var kind = T.map(function (t, i) { var over = Math.max(t, Math.min(E[i][0], E[i][1])); return over - Rr[i] > 7.5 ? "tun" : Rr[i] - t > 6 ? "via" : "road"; });
      function runs(name, minLen) {
        for (var a = 0; a < n;) {
          if (kind[a] !== name) { a++; continue; }
          var b = a; while (b + 1 < n && kind[b + 1] === name) b++;
          if (b - a + 1 < minLen) for (var c = a; c <= b; c++) kind[c] = "road";
          a = b + 1;
        }
      }
      runs("tun", 4); runs("via", 3);
      for (i = 0; i < n; i++) if (shared[i]) kind[i] = "road";
      var along = 0, V = [0];
      for (i = 1; i < n; i++) { along += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); V.push(along); }
      // sections, then strips between neighbours
      function deckSec(i) { var y = Rr[i]; return [-1, -0.5, 0, 0.5, 1].map(function (s) { var q = at(i, s * RW, y + 0.05 * (1 - Math.abs(s))); q.push((s + 1)); return q; }); }
      function lineSec(i, c) { var y = Rr[i] + 0.035 * (1 - Math.abs(c) / RW) + 0.012; return [at(i, c - 0.08, y).concat([0]), at(i, c + 0.08, y).concat([1])]; }
      function wallSec(i, side) {
        var e = E[i][side < 0 ? 0 : 1], y = Rr[i];
        if (GRADE || kind[i] !== "road" || e < y - 0.3) return null;
        var top = Math.max(e + 0.4, y + 0.5), lean = 0.2 * (top - y);
        return [at(i, side * WALL, y - 0.4).concat([0]), at(i, side * (WALL + lean), top).concat([(top - y) / 3]), at(i, side * (WALL + lean + 3.0), top + 0.05).concat([(top - y) / 3 + 0.8])];
      }
      function fillSec(i, side) {
        var e = E[i][side < 0 ? 0 : 1], y = Rr[i];
        if (GRADE || kind[i] !== "road" || e >= y - 0.3) return null;
        var drop = y - e, out = RW + 0.35 + 1.5 * drop, q = at(i, side * out, 0), toe = rawY(q[0], q[2]); if (toe === null) toe = COAST - 1;
        return [at(i, side * (RW + 0.3), y - 0.02).concat([0]), at(i, side * out, Math.min(toe, y) - 0.4).concat([drop / 3])];
      }
      function viaSec(i) {
        if (kind[i] !== "via") return null; var y = Rr[i];
        return [at(i, -RW - 0.3, y).concat([0]), at(i, -RW - 0.3, y - 1.4).concat([0.3]), at(i, RW + 0.3, y - 1.4).concat([1.5]), at(i, RW + 0.3, y).concat([1.8])];
      }
      function tunSec(i) {
        if (kind[i] !== "tun") return null; var y = Rr[i], r = RW + 0.5, out = [], wh = 4.4;
        out.push(at(i, -r, y - 0.2).concat([0]), at(i, -r, y + wh).concat([wh / 6]));
        for (var a = 1; a < 10; a++) { var th = Math.PI - a / 10 * Math.PI; out.push(at(i, Math.cos(th) * r, y + wh + Math.sin(th) * r).concat([(wh + a / 10 * Math.PI * r) / 6])); }
        out.push(at(i, r, y + wh).concat([(wh + Math.PI * r) / 6]), at(i, r, y - 0.2).concat([(2 * wh + Math.PI * r) / 6]));
        return out;
      }
      var prev = null;
      for (i = 0; i < n; i++) {
        var cur = { deck: deckSec(i), l1: lineSec(i, -RW + 0.45), l2: lineSec(i, RW - 0.45), wl: wallSec(i, -1), wr: wallSec(i, 1), fl: fillSec(i, -1), fr: fillSec(i, 1), via: viaSec(i), tun: tunSec(i) };
        if (prev && !(shared[i] && shared[i - 1])) {
          var v0 = V[i - 1] / 9, v1 = V[i] / 9;
          quadStrip(A.deck, prev.deck, cur.deck, v0, v1);
          quadStrip(A.line, prev.l1, cur.l1, v0, v1); quadStrip(A.line, prev.l2, cur.l2, v0, v1);
          if (Math.floor(i / 2) % 2 === 0) quadStrip(A.line, prev.lc, lineSec(i, 0), v0, v1);
          if (prev.wl && cur.wl) quadStrip(A.rock, prev.wl, cur.wl, V[i - 1] / 3, V[i] / 3);
          if (prev.wr && cur.wr) quadStrip(A.rock, cur.wr.slice(), prev.wr.slice(), V[i] / 3, V[i - 1] / 3);
          if (prev.fl && cur.fl) quadStrip(A.soil, cur.fl, prev.fl, V[i] / 3, V[i - 1] / 3);
          if (prev.fr && cur.fr) quadStrip(A.soil, prev.fr, cur.fr, V[i - 1] / 3, V[i] / 3);
          if (prev.via && cur.via) quadStrip(A.conc, prev.via, cur.via, v0, v1);
          if (prev.tun && cur.tun) quadStrip(A.tun, prev.tun, cur.tun, V[i - 1] / 6, V[i] / 6);
          stats.km += (V[i] - V[i - 1]) / 1000;
          // segments for footing (with the kind under them)
          segs.push([P[i - 1].x, P[i - 1].z, P[i].x, P[i].z, Rr[i - 1] + 0.05, Rr[i] + 0.05, kind[i] === "tun" || kind[i - 1] === "tun" ? "tun" : kind[i] === "via" || kind[i - 1] === "via" ? "via" : (E[i][0] < Rr[i] - 0.3 || E[i][1] < Rr[i] - 0.3) ? "fill" : "road"]);
        }
        cur.lc = lineSec(i, 0);
        // crash barriers where it falls away; parapets on a viaduct
        if (!shared[i] && i % 1 === 0) [-1, 1].forEach(function (side) {
          var e = E[i][side < 0 ? 0 : 1];
          if (kind[i] === "via" || (kind[i] === "road" && e < Rr[i] - 1.0)) barriers.push({ x: P[i].x + N[i].x * side * (RW + 0.1), z: P[i].z + N[i].z * side * (RW + 0.1), y: Rr[i], yaw: Math.atan2(N[i].tx, N[i].tz) });
        });
        if (kind[i] === "via" && i % 8 === 4) piers.push({ x: P[i].x, z: P[i].z, top: Rr[i] - 1.4, bot: T[i] - 1, yaw: Math.atan2(N[i].tx, N[i].tz) });
        if (kind[i] === "tun" && i % 4 === 0) lamps.push({ x: P[i].x, z: P[i].z, y: Rr[i] + 4.4 + RW + 0.2, yaw: Math.atan2(N[i].tx, N[i].tz) });
        if (kind[i] === "tun" && (i === 0 || kind[i - 1] !== "tun")) { portals.push({ i: i, P: P[i], N: N[i], y: Rr[i], dir: -1 }); stats.tunnels++; }
        if (kind[i] === "tun" && (i === n - 1 || kind[i + 1] !== "tun")) portals.push({ i: i, P: P[i], N: N[i], y: Rr[i], dir: 1 });
        if (kind[i] === "tun") stats.tunM += step; if (kind[i] === "via") stats.via += step;
        if (kind[i] === "road" && (E[i][0] > Rr[i] + 0.5 || E[i][1] > Rr[i] + 0.5)) stats.cut += step;
        prev = cur;
        allS.push({ x: P[i].x, z: P[i].z, R: Rr[i], kind: kind[i] });
      }
    });

    // the land graded to the roads, and its banks
    if (GRADE) { buildField(segs.concat([[BX1 - 46, BZ, BX1 + 4, BZ, deckY + 0.05, deckY + 0.05, "road"]])); fieldMesh(A.soil); }   // and the sea link's landing: the hill cut back to its deck
    // the meshes
    if (roadGroup) { scene.remove(roadGroup); roadGroup.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); }
    roadGroup = new THREE.Group(); roadGroup.name = "island-roads"; roadGroup.userData.noEdit = true;
    function mesh(acc, mat, shadow) {
      if (!acc.i.length) return null;
      var g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(acc.p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(acc.u, 2));
      g.setIndex(acc.i); g.computeVertexNormals(); g.computeBoundingSphere();
      var m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = !!shadow; roadGroup.add(m); return m;
    }
    var deck = mesh(A.deck, asphalt); mesh(A.line, lineMat); mesh(A.rock, rockM, true); mesh(A.soil, soilM); mesh(A.conc, concrete, true); var tunIn = mesh(A.tun, tunnelMat, true);
    if (tunIn) { var tunOut = new THREE.Mesh(tunIn.geometry, R ? R(0x7a7468, true) : concrete); tunOut.receiveShadow = true; roadGroup.add(tunOut); }      // its back, where it shows over a dip in the hill: covered rock
    if (deck) { deck.name = "island-tracks"; cityAsphalt(deck, 2, 1); }
    // portals: a concrete face round the tunnel mouth, a head wall over it
    portals.forEach(function (pt) {
      var r = RW + 0.5, wh = 4.4, hw = r + 5, top = wh + r + 3.5;
      var sh = new THREE.Shape([new THREE.Vector2(-hw, -0.6), new THREE.Vector2(hw, -0.6), new THREE.Vector2(hw, top), new THREE.Vector2(-hw, top)]);
      var hole = new THREE.Path(); hole.moveTo(-r, -0.2); hole.lineTo(-r, wh); hole.absarc(0, wh, r, Math.PI, 0, true); hole.lineTo(r, -0.2); hole.lineTo(-r, -0.2);
      sh.holes.push(hole);
      var g = new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false, curveSegments: 18 });
      var m = new THREE.Mesh(g, concrete); m.castShadow = true; m.receiveShadow = true;
      // its x across the road, y up, depth along the road (out of the hill)
      var M = new THREE.Matrix4().makeBasis(new THREE.Vector3(pt.N.x, 0, pt.N.z), new THREE.Vector3(0, 1, 0), new THREE.Vector3(pt.N.tx * pt.dir, 0, pt.N.tz * pt.dir));
      M.setPosition(pt.P.x, pt.y, pt.P.z); m.applyMatrix4(M);
      roadGroup.add(m);
    });
    // crash barriers (black-and-white striped concrete), piers, tunnel lights: instanced
    function inst(geo, mat, list, fn) {
      if (!list.length) return;
      var im = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4();
      list.forEach(function (o, i) { fn(o, m4); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); roadGroup.add(im);
    }
    var q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    var bGeo = new THREE.BoxGeometry(0.4, 0.85, 3.0); bGeo.translate(0, 0.42, 0);
    inst(bGeo, barrierMat, barriers, function (o, m4) { q.setFromAxisAngle(up, o.yaw); m4.compose(new THREE.Vector3(o.x, o.y, o.z), q, one); });
    var pGeo = new THREE.BoxGeometry(2.2, 1, 1.6); pGeo.translate(0, 0.5, 0);
    inst(pGeo, concrete, piers, function (o, m4) { q.setFromAxisAngle(up, o.yaw); m4.compose(new THREE.Vector3(o.x, o.bot, o.z), q, new THREE.Vector3(1, Math.max(1, o.top - o.bot), 1)); });
    var lGeo = new THREE.BoxGeometry(0.5, 0.12, 1.6);
    inst(lGeo, lampMat, lamps, function (o, m4) { q.setFromAxisAngle(up, o.yaw); m4.compose(new THREE.Vector3(o.x, o.y - 0.15, o.z), q, one); });
    scene.add(roadGroup);
    trackMesh = deck;

    // footing: the road's surface, by segment
    roadGrid = new Map();
    segs.forEach(function (sg) {
      var pad = WALL + 1, ia = Math.floor((Math.min(sg[0], sg[2]) - pad) / RC), ib = Math.floor((Math.max(sg[0], sg[2]) + pad) / RC), ja = Math.floor((Math.min(sg[1], sg[3]) - pad) / RC), jb = Math.floor((Math.max(sg[1], sg[3]) + pad) / RC);
      for (var gi = ia; gi <= ib; gi++) for (var gj = ja; gj <= jb; gj++) { var kk = roadKey(gi, gj), Lr = roadGrid.get(kk); if (!Lr) roadGrid.set(kk, Lr = []); Lr.push(sg); }
    });
    // barriers and piers stop you (you can hop a barrier: 0.85 m)
    if (PH) {
      if (roadInfo && roadInfo.cols) roadInfo.cols.forEach(function (c) { if (PH.remove) PH.remove(c); });
      var cols = [];
      barriers.forEach(function (o) { cols.push(PH.addCircle(o.x, o.z, 0.45, "prop", 0.85)); cols.push(PH.addCircle(o.x + Math.sin(o.yaw) * 1.1, o.z + Math.cos(o.yaw) * 1.1, 0.45, "prop", 0.85)); cols.push(PH.addCircle(o.x - Math.sin(o.yaw) * 1.1, o.z - Math.cos(o.yaw) * 1.1, 0.45, "prop", 0.85)); });
      piers.forEach(function (o) { cols.push(PH.addCircle(o.x, o.z, 1.2, "building")); });
    }
    roadInfo = { samples: allS, cols: cols, stats: stats };
    if (GRADE) fieldMask(); else roadMask(allS, WALL + 2.2);
    if (window.console) console.log("LOG Roads: " + stats.km.toFixed(1) + " km, " + stats.tunnels + " tunnels (" + stats.tunM + " m), " + stats.cut + " m in cuttings, " + stats.via + " m of viaduct, " + Math.round(performance.now() - t0) + " ms");
  }
  // the hill cut away over the road (js/03r-terrain.js reads it): the road's level wherever the
  // ground over it is to go, a metre to a texel
  function roadMask(S, rad) {
    if (!LVS.Terrain || !LVS.Terrain.roadMask || !S.length) return;
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    S.forEach(function (s) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); });
    x0 = Math.floor(x0 - rad - 2); z0 = Math.floor(z0 - rad - 2); x1 = Math.ceil(x1 + rad + 2); z1 = Math.ceil(z1 + rad + 2);
    var W = x1 - x0, Hh = z1 - z0, D = new Float32Array(W * Hh).fill(-1e5), r2 = rad * rad;
    S.forEach(function (s) {
      if (s.kind === "tun") return;
      var ia = Math.max(0, Math.floor(s.x - rad - x0)), ib = Math.min(W - 1, Math.ceil(s.x + rad - x0)), ja = Math.max(0, Math.floor(s.z - rad - z0)), jb = Math.min(Hh - 1, Math.ceil(s.z + rad - z0));
      for (var j = ja; j <= jb; j++) for (var i = ia; i <= ib; i++) {
        var dx = x0 + i + 0.5 - s.x, dz = z0 + j + 0.5 - s.z; if (dx * dx + dz * dz > r2) continue;
        var o = j * W + i; if (s.R > D[o]) D[o] = s.R;
      }
    });
    var t = new THREE.DataTexture(D, W, Hh, THREE.RedFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    LVS.Terrain.roadMask(t, new THREE.Vector4(x0, z0, W, Hh));
  }

  /* Dakshin Jetty: the road ends high above a walled basin; a timber stair goes down to a
     landing stage at the water, on piles, with rails and bollards. Walkable (groundBase). */
  var JET = null;
  function jettyY(x) {
    var J = JET; if (x >= J.xs) return J.y0;
    if (x > J.xd) return J.h[Math.min(J.n - 1, Math.floor((J.xs - x) / J.tr))];
    return J.y1;
  }
  function buildJetty() {
    var pl = place("jetty"); if (!pl || JET) return;
    var x0 = pl.x - 1, z = pl.z, y0 = islandY(x0, z); if (y0 === null || y0 < 3) return;
    var y1 = 1.15, xs = x0 - 2, xw = xs - 4;
    // the stair runs down the quay's face to the water's edge
    for (; xw > xs - 30; xw -= 0.5) { var gw = islandY(xw, z); if (gw === null || gw < y1 + 0.3) break; }
    var run = Math.max(6, xs - xw), n = Math.max(8, Math.ceil((y0 - y1) / 0.2)), trd = run / n, xd = xs - run, h = [];
    for (var i = 0; i < n; i++) {
      var hx = xs - (i + 0.5) * trd, lin = y0 - (i + 1) * (y0 - y1) / n, gt = islandY(hx, z);
      var hh = Math.max(lin, gt === null ? -9 : gt + 0.12); if (i) hh = Math.min(hh, h[i - 1]); h.push(Math.min(hh, y0));
    }
    // the landing stage: out over the water until the far side's ground (or 18 m)
    var x1 = xd - 3;
    for (var k = 0; k < 18; k++) { var gy = islandY(x1 - 1, z); if (gy !== null && gy > y1 - 0.3) break; x1 -= 1; }
    JET = { x0: x0, xs: xs, xd: xd, x1: x1, z: z, hw: 1.45, y0: y0, y1: y1, n: n, tr: trd, h: h };
    var g = new THREE.Group();
    var pt = canvasTex(128, 256, function (ctx, w, hgt) {
      for (var q = 0; q < 8; q++) { var v = 92 + ((q * 37) % 40); ctx.fillStyle = "rgb(" + v + "," + Math.round(v * 0.74) + "," + Math.round(v * 0.52) + ")"; ctx.fillRect(0, q * 32, w, 31); ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(0, q * 32 + 31, w, 1); }
      grain(ctx, w, hgt, 18);
    });
    var wood = new THREE.MeshStandardMaterial({ map: pt, roughness: 0.9 }), dark = new THREE.MeshStandardMaterial({ color: 0x3b2f25, roughness: 0.95 });
    var box = new THREE.BoxGeometry(1, 1, 1), m4 = new THREE.Matrix4(), qn = new THREE.Quaternion(), V = THREE.Vector3;
    // treads, each on a block down to the slope
    var tr = new THREE.InstancedMesh(box, wood, n), bl = new THREE.InstancedMesh(box, dark, n);
    for (i = 0; i < n; i++) {
      var tx = xs - (i + 0.5) * trd, gb = islandY(tx, z), bot = gb === null ? -2.5 : Math.min(gb, h[i] - 0.1) - 0.3;
      m4.compose(new V(tx, h[i] - 0.05, z), qn, new V(trd + 0.04, 0.1, JET.hw * 2)); tr.setMatrixAt(i, m4);
      m4.compose(new V(tx, (h[i] - 0.1 + bot) / 2, z), qn, new V(trd, Math.max(0.05, h[i] - 0.1 - bot), JET.hw * 2 - 0.3)); bl.setMatrixAt(i, m4);
    }
    tr.castShadow = tr.receiveShadow = bl.receiveShadow = true; g.add(tr); g.add(bl);
    // the top landing on the road's level, and the stage at the water
    var top = new THREE.Mesh(box, wood); top.scale.set(x0 + 1 - xs, 0.12, JET.hw * 2); top.position.set((x0 + 1 + xs) / 2, y0 - 0.06, z); g.add(top);
    var st2 = new THREE.Mesh(box, wood); st2.scale.set(xd - x1, 0.2, JET.hw * 2 + 1.2); st2.position.set((xd + x1) / 2, y1 - 0.1, z); st2.receiveShadow = st2.castShadow = true; g.add(st2);
    // hand rails: posts along both sides, a rail from post top to post top
    var posts = [], railH = 1.0;
    for (var px = xs; px > x1 - 0.01; px -= 2) posts.push(px);
    if (posts[posts.length - 1] > x1 + 0.3) posts.push(x1 + 0.2);
    var pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 1, 8), dark, posts.length * 2), rl = new THREE.InstancedMesh(box, dark, (posts.length - 1) * 2), pi = 0, ri = 0;
    function topAt(x) { return x >= xd ? jettyY(x) : y1; }
    [-1, 1].forEach(function (sd) {
      var zz = z + sd * (JET.hw - 0.05), prev = null;
      posts.forEach(function (px2) {
        var zp = px2 > xd ? zz : z + sd * (JET.hw + 0.5), ty = topAt(px2) + railH, gb2 = islandY(px2, zp), bot2 = gb2 === null ? -3.5 : Math.min(gb2, ty - railH - 0.2) - 0.3;
        if (px2 <= xd) bot2 = -3.5;
        m4.compose(new V(px2, (ty + bot2) / 2, zp), qn, new V(1, ty - bot2, 1)); pm.setMatrixAt(pi++, m4);
        var cur = new V(px2, ty, zp);
        if (prev) {
          var mid = prev.clone().add(cur).multiplyScalar(0.5), dl = cur.clone().sub(prev), len2 = dl.length();
          var qr = new THREE.Quaternion().setFromUnitVectors(new V(1, 0, 0), dl.normalize());
          m4.compose(mid, qr, new V(len2, 0.07, 0.07)); rl.setMatrixAt(ri++, m4);
        }
        prev = cur;
      });
    });
    pm.count = pi; rl.count = ri; pm.castShadow = true; g.add(pm); g.add(rl);
    // bollards at the stage's end, tyre fenders hung over its side
    [-1, 1].forEach(function (sd) { var bo = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.55, 10), new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.6 })); bo.position.set(x1 + 0.8, y1 + 0.27, z + sd * (JET.hw + 0.1)); g.add(bo); });
    var tyreG = new THREE.TorusGeometry(0.32, 0.12, 8, 16), tyreM = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9 });
    for (var tx2 = xd - 2; tx2 > x1 + 1; tx2 -= 3.5) { var ty2 = new THREE.Mesh(tyreG, tyreM); ty2.position.set(tx2, y1 - 0.45, z - JET.hw - 0.62); g.add(ty2); }
    scene.add(g);
    if (LVS.Physics && LVS.Physics.addRect) { LVS.Physics.addRect(x1, xd, z - JET.hw - 0.7, z - JET.hw - 0.5, "prop", 1.1); LVS.Physics.addRect(x1, xd, z + JET.hw + 0.5, z + JET.hw + 0.7, "prop", 1.1); }
  }

  function loadIsland() {
    return LVS.ensureGLTFLoader().then(function () {
      return new Promise(function (res, rej) { new THREE.GLTFLoader().load("assets/world/island.glb", res, null, rej); });
    }).then(function (gl) {
      var mesh = null; gl.scene.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
      if (!mesh) throw new Error("no mesh");
      meshGeo = mesh.geometry;
      subdivide();                        // a finer surface (the hills round off after IslandLife has pressed its towns: smoothPeaks)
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
      try { buildJetty(); } catch (e) { if (window.console) console.warn("Jetty:", e.message); }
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

  /* The model's mountains end in sharp pyramids: relax the high ground (heights only, a few
     passes, weighted from ~8 m up so the coast, the towns and the roads' land stay as they are). */
  function smoothPeaks(hold) {      // hold: per vertex, 1 = keep (the pressed towns and villages)
    var g = meshGeo; if (!g) return;
    var P = g.attributes.position, n = P.count, I = g.index ? g.index.array : null; if (!I) return;
    var id = new Int32Array(n), keys = new Map(), m = 0;
    for (var v = 0; v < n; v++) { var k = Math.round(P.getX(v) * 2e4) + "," + Math.round(P.getZ(v) * 2e4), e = keys.get(k); if (e === undefined) { e = m++; keys.set(k, e); } id[v] = e; }
    var Y = new Float32Array(m), nb = [], keep = new Uint8Array(m);
    for (v = 0; v < n; v++) { Y[id[v]] = P.getY(v); if (hold && hold[v]) keep[id[v]] = 1; }
    for (var q = 0; q < m; q++) nb.push([]);
    for (var t = 0; t < I.length; t += 3) for (var a = 0; a < 3; a++) {
      var p0 = id[I[t + a]], p1 = id[I[t + (a + 1) % 3]];
      if (nb[p0].indexOf(p1) < 0) nb[p0].push(p1); if (nb[p1].indexOf(p0) < 0) nb[p1].push(p0);
    }
    function wY(ly) { return (ly - SEA) * S - DROP; }
    for (var it = 0; it < 5; it++) {
      var Y2 = new Float32Array(Y);
      for (q = 0; q < m; q++) {
        var L = nb[q]; if (L.length < 3 || keep[q]) continue;
        var wy = wY(Y[q]), w = smooth01((wy - 8) / 26) * 0.6; if (w <= 0) continue;
        var avg = 0; for (var j = 0; j < L.length; j++) avg += Y[L[j]]; avg /= L.length;
        Y2[q] = Y[q] + (avg - Y[q]) * w;
      }
      Y = Y2;
    }
    for (v = 0; v < n; v++) P.setY(v, Y[id[v]]);
    P.needsUpdate = true;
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
    ready: function () { return ready; }, tracks: function () { return tracksW; }, roadAt: roadAt, roads: function () { return roadInfo; }, redrawRoads: function () { if (!H) return; roadsDrawn = false; buildTracks(); }, object: function () { return island; },
    // the island's footprint on the map (world rect, turned half a revolution)
    mapRect: { x0: CX - 0.95 * S, x1: CX + 0.95 * S, z0: CZ - 0.97 * S, z1: CZ + 0.97 * S },
    BZ: BZ, BW: BW, COAST: COAST, bridgeX1: function () { return BX1; },
    // for the island's life (js/03g-islandlife.js): the model's own mesh, its height grid, and a fresh grid after edits
    geometry: function () { return meshGeo; },
    grid: function () { return { H: H, N: HN, x0: HX0, x1: HX1, z0: HZ0, z1: HZ1, S: S, SEA: SEA, DROP: DROP, CX: CX, CZ: CZ }; },
    reraster: function () { if (meshGeo) { raster(meshGeo); meshGeo.computeVertexNormals(); meshGeo.attributes.position.needsUpdate = true; meshGeo.computeBoundingSphere(); roadsDrawn = false; buildTracks(); } },
    toW: toW, toL: toL, subdivide: subdivide, smoothPeaks: smoothPeaks
  };
})();
