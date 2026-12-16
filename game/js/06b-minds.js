/* MODULE 6b: NPC MINDS — every walker has needs, a personality, goals and
   memories, and learns from what actually happens to them:

   - Place values (reinforcement learning): for each need, how good each
     place turned out to be, net of the walk there and any danger. Places
     have hidden qualities that drift, shuttered shops and unattended
     stalls give nothing, crowding dilutes service — so people keep
     re-learning where to go.
   - Road sense: how big a gap in traffic to wait for (safety margin), and
     which crossings feel dangerous (fear). Near misses teach caution;
     uneventful crossings slowly restore confidence.
   - Trust in the player: nearly being run over or bumped lowers it; calm
     company raises it. Low trust means keeping away or fleeing.
   - Social learning: chatting people swap place values and fears.
   - Police learn incident hotspots and patrol there; they chase on foot
     while the player is wanted.

   Minds persist in localStorage, so the city keeps learning across visits.
   LVS.Pedestrians calls think() per walker; LVS.Main calls update(). */
LVS.Minds = (function () {
  var STORE = "lvs-minds-v1";
  var NEEDS = ["hunger", "thirst", "rest", "social", "fun"];
  var NEED_ICON = { hunger: "🍛", thirst: "🍵", rest: "🪑", social: "💬", fun: "🌊" };
  var GROW = { hunger: 0.0040, thirst: 0.0055, rest: 0.0028, social: 0.0032, fun: 0.0036 };
  var CROSSINGS = [-160, -120, -80, -40, 0, 40, 80, 120, 160];
  var MALE = ["Aarav", "Rohan", "Vikram", "Arjun", "Kabir", "Rahul", "Ishaan", "Imran", "Sameer", "Dev"];
  var FEMALE = ["Priya", "Ananya", "Meera", "Kavya", "Sana", "Neha", "Pooja", "Ayesha", "Riya", "Tara"];
  var KIDS = ["little Aryan", "little Diya", "little Veer", "little Anika"];
  var COPS = ["Constable Patil", "Constable Shinde", "Constable Jadhav"];

  var st = null, places = [], minds = [], saved = null, ready = false;
  var saveT = 0, driftT = 0, uiT = 0;
  var bubbles = [], panel = null, panelOn = false, btn = null;
  var v3 = null;

  /* ---------- world knowledge: the places people can use ---------- */
  function rng(seed) { var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  function buildPlaces() {
    places = [];
    var SHOP_KIND = [
      { kind: "hotel", label: "Hotel Sagar", serves: { hunger: 1.0, social: 0.3 } },
      { kind: "tea", label: "Chai stall", serves: { thirst: 1.0, social: 0.6, rest: 0.3 } },
      { kind: "bazaar", label: "Mumbai Bazaar", serves: { fun: 1.0 } },
      { kind: "store", label: "General store", serves: { hunger: 0.6, thirst: 0.6 } },
      { kind: "medical", label: "Chemist", serves: { rest: 0.6 } },
      { kind: "jewel", label: "Jewellers", serves: { fun: 0.7 } }
    ];
    var bi = 0;
    for (var bz = -180; bz <= 180; bz += 20, bi++) {
      if (Math.abs(bz) > 160) continue; // walkers stay within ±162
      var sk = SHOP_KIND[bi % 6];
      // one shop in three is shuttered for the day (see LVS.WorldAssets)
      var closed = bi % 3 === 2;
      places.push({
        id: "shop" + bi, kind: sk.kind, label: sk.label + " #" + (bi + 1), serves: sk.serves,
        x: -17.0, z: bz, face: -Math.PI / 2, side: 0, spread: 3,
        quality: closed ? 0 : 0.45 + rng(bi) * 0.55, closed: closed, occ: 0
      });
    }
    var vendorAt = { "-90": 1, "-30": 1, "30": 1, "90": 1 };
    for (var mz = -150; mz <= 150; mz += 60) {
      places.push({
        id: "stall" + mz, kind: "stall", label: "Fruit stall at " + mz, serves: { hunger: 0.9, thirst: 0.4 },
        x: -11.8, z: mz, face: -Math.PI / 2, side: 0, spread: 1.2,
        quality: vendorAt[String(mz)] ? 0.55 + rng(mz + 7) * 0.45 : 0, closed: !vendorAt[String(mz)], occ: 0, vendorZ: mz
      });
    }
    for (var z = -168; z <= 168; z += 32) {
      if (Math.abs(z + 22) < 7) continue;
      places.push({ id: "bench" + z, kind: "bench", label: "Sea-view bench", serves: { rest: 1.0, fun: 0.4 },
        x: 14.0, z: z, face: Math.PI / 2, side: 1, spread: 0.6, quality: 0.7 + rng(z) * 0.3, occ: 0 });
    }
    places.push({ id: "bus", kind: "bus", label: "Bus stop", serves: { rest: 0.7, social: 0.3 },
      x: 11.3, z: -22, face: Math.PI / 2, side: 1, spread: 2.5, quality: 0.75, occ: 0 });
    [-130, -70, -10, 50, 110].forEach(function (bz2, k) {
      places.push({ id: "beach" + k, kind: "beach", label: "The beach", serves: { fun: 1.0, rest: 0.3 },
        x: 26 + (k % 3) * 6, z: bz2, face: Math.PI / 2, side: 2, spread: 4, quality: 0.6 + rng(k + 40) * 0.4, occ: 0 });
    });
    [-100, -20, 60, 140].forEach(function (wz, k) {
      places.push({ id: "wall" + k, kind: "wall", label: "Sea wall view", serves: { fun: 0.6, rest: 0.2 },
        x: 15.1, z: wz + 8, face: Math.PI / 2, side: 1, spread: 2, quality: 0.6 + rng(k + 90) * 0.3, occ: 0 });
    });
  }
  function placeById(id) { for (var i = 0; i < places.length; i++) if (places[i].id === id) return places[i]; return null; }

  /* ---------- persistence ---------- */
  function load() {
    try { saved = JSON.parse(localStorage.getItem(STORE) || "null"); } catch (e) { saved = null; }
    if (!saved || !saved.npcs) saved = { npcs: [] };
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({
        npcs: minds.map(function (m) {
          if (!m) return null;
          return { name: m.name, q: m.q, visits: m.visits, margin: m.margin, trust: m.trust, fear: m.fear,
            heat: m.heat, mem: m.mem.slice(-8), exp: m.exp, pers: m.pers };
        })
      }));
    } catch (e) { /* storage full or blocked: learning continues in memory */ }
  }

  /* ---------- a mind ---------- */
  function newMind(p, i) {
    var s = saved.npcs[i] || {};
    var pers = s.pers || {};
    NEEDS.forEach(function (n, k) { if (pers[n] === undefined) pers[n] = 0.7 + rng(i * 13 + k) * 0.6; });
    if (pers.curious === undefined) pers.curious = 0.5 + rng(i * 7 + 3) * 0.8;
    if (pers.brave === undefined) pers.brave = rng(i * 3 + 1);
    var m = {
      i: i, name: s.name || null,
      needs: {}, pers: pers,
      q: s.q || {}, visits: s.visits || {},
      margin: s.margin || (0.45 + pers.brave * 0.25), // gap in traffic, as a multiple of crossing time
      trust: s.trust === undefined ? 0.75 : s.trust,
      fear: s.fear || {},  // crossing z -> fear
      heat: s.heat || {},  // police: z bin -> incidents
      mem: s.mem || [], exp: s.exp || 0,
      state: "plan", path: [], goal: null, t: 0, travel: 0, wait: 0, danger: 0,
      face: p.mesh.rotation.y, nearT: {}, calmT: 0, fleeT: 0, partner: null, anim: "walk"
    };
    NEEDS.forEach(function (n, k) { m.needs[n] = 0.2 + rng(i * 5 + k + Date.now() % 97) * 0.5; });
    return m;
  }

  function nameFor(p, m) {
    if (m.name) return m.name;
    if (p.castName) return (m.name = p.castName);
    var role = p.role || "adult", g = p.entryG || (p.rig && p.rig.female ? "f" : "m");
    if (role === "police") m.name = COPS[m.i % COPS.length];
    else if (role === "kid") m.name = KIDS[m.i % KIDS.length];
    else m.name = (g === "f" ? FEMALE : MALE)[m.i % 10];
    return m.name;
  }

  function remember(m, text) {
    m.mem.push({ t: Math.round(st.elapsed), text: text });
    if (m.mem.length > 12) m.mem.shift();
  }

  /* ---------- routing: footpath ↔ road crossing ↔ promenade ↔ beach ---------- */
  function sideOf(x) { return x > 15.9 ? 2 : (x > 0 ? 1 : 0); }

  function pickCrossing(m, z0, z1) {
    var best = 0, bs = 1e9;
    CROSSINGS.forEach(function (zc) {
      var s = Math.abs(z0 - zc) + Math.abs(zc - z1) + (m.fear[zc] || 0) * 60;
      if (s < bs) { bs = s; best = zc; }
    });
    return best;
  }
  function nearestGap(z) {
    var best = 0, bd = 1e9;
    CROSSINGS.forEach(function (g) { var d = Math.abs(g - z); if (d < bd) { bd = d; best = g; } });
    return best;
  }

  function route(m, p, tx, tz) {
    var path = [], s0 = sideOf(p.x), s1 = sideOf(tx);
    if (s0 === 2 && s1 !== 2) { var g0 = nearestGap(p.z); path.push({ x: 17.4, z: g0 }, { x: 14.6, z: g0 }); s0 = 1; }
    if (s0 !== s1 && (s0 === 0 || s1 === 0)) {
      var zc = pickCrossing(m, p.z, tz);
      // kerb points sit just off the trees/palms that line each crossing
      var kz = zc + 1.2;
      if (s0 === 0) {
        path.push({ x: -9.2, z: kz, wait: "west", zc: zc }, { x: 0, z: kz, wait: "east", zc: zc, road: true }, { x: 9.2, z: kz, road: true, done: zc });
      } else {
        path.push({ x: 9.2, z: kz, wait: "east", zc: zc }, { x: 0, z: kz, wait: "west", zc: zc, road: true }, { x: -9.2, z: kz, road: true, done: zc });
      }
      s0 = s1 === 2 ? 1 : s1;
    }
    if (s1 === 2 && s0 !== 2) { var g1 = nearestGap(tz); path.push({ x: 14.6, z: g1 }, { x: 17.4, z: g1 }); }
    path.push({ x: tx, z: tz, final: true });
    return path;
  }

  /* Is it safe to step into this half of the road now? West half carries
     traffic heading +z, east half −z. */
  function safeToCross(m, p, half, zc) {
    var cross = 9.2 / Math.max(0.8, p.spd || 1.3);
    var need = cross * m.margin;
    var all = st.cars.concat(st.police || []);
    for (var k = 0; k < all.length; k++) {
      var c = all[k], cp = c.mesh.position;
      if ((half === "west") !== (cp.x < 0) || Math.abs(cp.x) > 9.5) continue;
      var sp = c.speed || 0, dz = zc - cp.z;
      if (Math.abs(dz) < 4) return false;
      if (Math.abs(sp) < 0.5) continue;
      if (dz * sp <= 0) continue; // moving away
      if (Math.abs(dz) / Math.abs(sp) < need) return false;
    }
    return true;
  }

  /* ---------- choosing what to do ---------- */
  function dominantNeed(m) {
    var best = null, bv = 0;
    NEEDS.forEach(function (n) { var v = m.needs[n] * m.pers[n]; if (v > bv) { bv = v; best = n; } });
    return { need: best, level: bv };
  }

  function qv(m, need, id) {
    var row = m.q[need];
    return row && row[id] !== undefined ? row[id] : null;
  }

  function choose(m, p) {
    var role = p.role || "adult";
    if (role === "police") return choosePatrol(m, p);
    var d = dominantNeed(m);
    if (d.level < 0.32) return { kind: "stroll", need: null, x: p.x < 0 ? -12.3 : 12.2, z: Math.max(-158, Math.min(158, p.z + (Math.random() - 0.5) * 80)), dur: 2 };
    if (d.need === "social") {
      var partner = findPartner(m, p);
      if (partner) return { kind: "chat", need: "social", partner: partner };
    }
    var best = null, bs = -1e9, scores = [];
    places.forEach(function (pl) {
      var w = pl.serves[d.need];
      if (!w) return;
      if (role === "kid" && pl.kind === "jewel") return;
      var dist = Math.abs(pl.x - p.x) + Math.abs(pl.z - p.z) + (sideOf(pl.x) !== sideOf(p.x) ? 25 : 0);
      var q = qv(m, d.need, pl.id);
      // unexplored places look promising in proportion to curiosity
      var val = q === null ? 0.45 + 0.25 * m.pers.curious * w : q;
      var s = val - dist * 0.0028 + (Math.random() - 0.5) * 0.08;
      scores.push(s);
      if (s > bs) { bs = s; best = pl; }
    });
    if (!best) return { kind: "stroll", need: null, x: p.x < 0 ? -12.3 : 12.2, z: p.z + 30, dur: 2 };
    return { kind: "place", need: d.need, place: best, expect: bs };
  }

  function choosePatrol(m, p) {
    var bins = [-140, -100, -60, -20, 20, 60, 100, 140], best = bins[0], bs = -1e9;
    bins.forEach(function (b) {
      var s = (m.heat[b] || 0) * 2 - Math.abs(b - p.z) * 0.004 + Math.random() * 0.5;
      if (s > bs) { bs = s; best = b; }
    });
    var west = (best / 40) % 2 === 0;
    return { kind: "patrol", need: null, x: west ? -12.0 : 12.0, z: best + (Math.random() - 0.5) * 20, dur: 6 };
  }

  function findPartner(m, p) {
    var best = null, bd = 30;
    for (var k = 0; k < st.peds.length; k++) {
      var o = st.peds[k];
      if (o === p || o.off || o.kind !== "walk" || !o.mind || o.role === "police") continue;
      var om = o.mind;
      if (om.state === "chat" || om.state === "flee" || om.state === "wait") continue;
      if (sideOf(o.x) !== sideOf(p.x)) continue;
      var d = Math.abs(o.x - p.x) + Math.abs(o.z - p.z);
      if (d < bd && om.needs.social > 0.25) { bd = d; best = o; }
    }
    return best;
  }

  function plan(m, p) {
    m.gained = undefined;
    var g = choose(m, p);
    m.goal = g; m.travel = 0; m.wait = 0; m.danger = 0; m.t = 0;
    if (g.kind === "chat") {
      var o = g.partner;
      m.partner = o; m.state = "go";
      m.path = route(m, p, (p.x + o.x) / 2, (p.z + o.z) / 2);
      // invite them over
      o.mind.goal = { kind: "chat", need: "social", partner: p };
      o.mind.partner = p; o.mind.state = "go"; o.mind.t = 0;
      o.mind.path = route(o.mind, o, (p.x + o.x) / 2 + 0.8, (p.z + o.z) / 2 + 0.6);
      return;
    }
    var tx, tz;
    if (g.kind === "place") {
      var pl = g.place, j = (Math.random() - 0.5) * 2 * pl.spread;
      tx = pl.x + (pl.kind === "beach" ? (Math.random() - 0.5) * 6 : 0);
      tz = pl.z + j;
    } else { tx = g.x; tz = g.z; }
    m.path = route(m, p, tx, tz);
    m.state = "go";
    m.bestD = undefined; m.stallT = 0;
  }

  /* ---------- learning ---------- */
  function learn(m, p, gained) {
    var g = m.goal;
    if (!g || g.kind !== "place") return;
    var pl = g.place;
    var r = gained - m.travel * 0.006 - m.wait * 0.004 - m.danger * 0.35;
    if (!m.q[g.need]) m.q[g.need] = {};
    var old = qv(m, g.need, pl.id);
    var n = (m.visits[pl.id] || 0) + 1;
    m.visits[pl.id] = n;
    var alpha = Math.max(0.2, 1 / n);
    var nv = old === null ? r : old + alpha * (r - old);
    m.q[g.need][pl.id] = Math.round(nv * 1000) / 1000;
    m.exp++;
    var verdict = pl.closed ? "was shut — not going back" : (r > 0.55 ? "was great" : r > 0.25 ? "was okay" : "was disappointing");
    remember(m, pl.label + " " + verdict + " — now rated " + nv.toFixed(2));
  }

  function share(a, b) {
    // a learns from b's experience where b knows more
    var told = null;
    NEEDS.forEach(function (n) {
      var row = b.q[n]; if (!row) return;
      if (!a.q[n]) a.q[n] = {};
      Object.keys(row).forEach(function (id) {
        var mine = a.q[n][id], theirs = row[id], va = a.visits[id] || 0, vb = b.visits[id] || 0;
        if (vb <= va) return;
        var nv = mine === undefined ? theirs * 0.8 : mine + 0.3 * (theirs - mine);
        a.q[n][id] = Math.round(nv * 1000) / 1000;
        if (!told || Math.abs(theirs) > Math.abs(told.v)) told = { id: id, v: theirs };
      });
    });
    Object.keys(b.fear).forEach(function (zc) {
      a.fear[zc] = Math.max(a.fear[zc] || 0, b.fear[zc] * 0.6);
    });
    if (told) {
      var pl = placeById(told.id);
      if (pl) remember(a, "Heard from " + (b.name || "a friend") + " that " + pl.label + (told.v > 0.4 ? " is good" : " isn't worth it"));
    }
  }

  function nearMiss(m, p, zc, byPlayer) {
    m.danger++;
    if (zc !== undefined) m.fear[zc] = Math.min(3, (m.fear[zc] || 0) + 0.6);
    m.margin = Math.min(2.2, m.margin + 0.22);
    remember(m, byPlayer ? "You nearly ran me over!" : "A car nearly hit me" + (zc !== undefined ? " at the " + zc + " crossing" : "") + " — waiting for bigger gaps now");
    if (byPlayer) m.trust = Math.max(0, m.trust - 0.25);
  }

  /* ---------- per-walker brain, called from LVS.Pedestrians ---------- */
  function think(p, i, dt) {
    if (!ready) return false;
    var m = p.mind;
    if (!m) m = p.mind = minds[i] = newMind(p, i);
    // name once we know who they are (realistic crowd loaded), or after a while
    if (!m.name && (p.entryG || st.elapsed > 20)) nameFor(p, m);
    var role = p.role || "adult";
    var inCar = !!st.player.inVehicle;
    var pv = inCar ? st.player.inVehicle : null;
    var px = inCar ? pv.mesh.position.x : st.player.x, pz = inCar ? pv.mesh.position.z : st.player.z;
    var dpx = p.x - px, dpz = p.z - pz, dPlayer = st.instructor ? 1e9 : Math.sqrt(dpx * dpx + dpz * dpz);   // 🎓 unseen: you aren't there

    // needs grow; walking tires you
    NEEDS.forEach(function (n) { m.needs[n] = Math.min(1, m.needs[n] + GROW[n] * dt * (n === "rest" && m.state === "go" ? 1.6 : 1)); });

    // --- danger sensing: fast cars brushing past ---
    var all = st.cars.concat(st.police || []);
    for (var k = 0; k < all.length; k++) {
      var c = all[k], cp = c.mesh.position, sp = Math.abs(c.speed || 0);
      if (sp < 2.5) continue;
      // only while actually in a traffic lane (not safe at the kerb or divider)
      var inLane = Math.abs(p.x) > 0.7 && Math.abs(p.x) < 9.0;
      if (!inLane && !c.isPlayer) continue;
      var dx = cp.x - p.x, dz = cp.z - p.z, d2 = dx * dx + dz * dz;
      var key = "c" + k;
      if (d2 < 2.4 * 2.4 && (!m.nearT[key] || st.elapsed - m.nearT[key] > 4)) {
        m.nearT[key] = st.elapsed;
        var onRoad = Math.abs(p.x) < 9.3;
        var zc = onRoad ? nearestGap(p.z) : undefined;
        nearMiss(m, p, zc, c.isPlayer);
        if (role !== "police" && (c.isPlayer || m.trust < 0.4)) { m.state = "flee"; m.fleeT = 2.5; }
      }
    }
    // the player on foot: bumps erode trust, calm company builds it
    if (!inCar && role !== "police") {
      if (dPlayer < 0.75) {
        if (!m.bumpT || st.elapsed - m.bumpT > 2) { m.bumpT = st.elapsed; m.trust = Math.max(0, m.trust - 0.04); if (m.trust < 0.5) remember(m, "You keep shoving me"); }
      } else if (dPlayer < 4 && !st.wanted) {
        m.calmT += dt;
        if (m.calmT > 4) { m.trust = Math.min(1, m.trust + dt * 0.01); }
      } else m.calmT = 0;
    }
    // wanted player nearby: civilians who don't trust you keep away
    if (role !== "police" && m.state !== "flee") {
      var fleeR = 3 + (1 - m.trust) * 7 + (st.wanted ? 6 : 0);
      if (dPlayer < fleeR && (m.trust < 0.35 || (st.wanted && m.trust < 0.7))) { m.state = "flee"; m.fleeT = 2 + (1 - m.trust) * 2; if (!m.fledT || st.elapsed - m.fledT > 20) { m.fledT = st.elapsed; remember(m, st.wanted ? "Kept away from you — the police want you" : "Kept my distance from you"); } }
    }
    // police: wanted player nearby -> pursue, and remember the hotspot
    if (role === "police" && st.wanted > 0 && dPlayer < 40) {
      var bin = Math.round((pz + 20) / 40) * 40 - 20;
      m.heat[bin] = Math.min(5, (m.heat[bin] || 0) + dt * 0.15);
      if (m.state !== "pursue") { m.state = "pursue"; remember(m, "Spotted the wanted suspect near z " + Math.round(pz)); }
    }
    if (role === "police") Object.keys(m.heat).forEach(function (b) { m.heat[b] *= (1 - dt * 0.0015); });

    var speed = p.spd || 1.3, tx = p.x, tz = p.z, moving = false, anim = "idle";

    switch (m.state) {
      case "plan":
        plan(m, p);
        break;

      case "go":
        m.travel += dt;
        var wp = m.path[0];
        if (!wp) { m.state = m.goal && m.goal.kind === "chat" ? "chat" : "act"; m.t = 0; break; }
        // progress check: an obstacle on a waypoint must never trap anyone
        var pdx = wp.x - p.x, pdz = wp.z - p.z, pd = Math.sqrt(pdx * pdx + pdz * pdz);
        if (m.bestD === undefined || pd < m.bestD - 0.05) { m.bestD = pd; m.stallT = 0; }
        else m.stallT = (m.stallT || 0) + dt;
        var stalled = m.stallT > 2;
        if (wp.wait && !wp.cleared) {
          if (pd < 0.7 || stalled) {
            if (safeToCross(m, p, wp.wait, wp.zc) || m.wait > 30) { wp.cleared = true; m.wasWaiting = m.wait; }
            else {
              m.wait += dt; anim = "idle";
              var nx = m.path[1] || wp; // look across the road while waiting
              m.face = Math.atan2(nx.x - p.x, nx.z - p.z);
              break;
            }
          }
        }
        tx = wp.x; tz = wp.z; moving = true; anim = "walk";
        // hurry across the carriageway if this crossing has scared us before
        if (wp.road && (m.fear[wp.zc] || 0) > 0.5) speed *= 1.5;
        var ex = tx - p.x, ez = tz - p.z;
        if (ex * ex + ez * ez < (wp.final ? 0.35 : 0.6) || stalled) {
          if (wp.done !== undefined) {
            // crossed: if it was uneventful after a long wait, get a little bolder
            if (!m.danger && (m.wasWaiting || 0) > 6) m.margin = Math.max(0.4, m.margin - 0.04);
            m.fear[wp.done] = Math.max(0, (m.fear[wp.done] || 0) - (m.danger ? 0 : 0.05));
          }
          m.path.shift();
          m.bestD = undefined; m.stallT = 0;
        }
        // a chat partner who wandered off
        if (m.goal && m.goal.kind === "chat" && (!m.partner || !m.partner.mind || m.partner.mind.partner !== p)) { m.state = "plan"; }
        break;

      case "act":
        m.t += dt;
        var g = m.goal;
        if (g && g.kind === "place") {
          var pl = g.place;
          m.face = pl.face;
          if (m.gained === undefined) m.gained = 0;
          var crowd = 1 + 0.5 * Math.max(0, pl.occ - 1);
          var rate = pl.quality * 0.09 / crowd;
          Object.keys(pl.serves).forEach(function (n) {
            var before = m.needs[n];
            m.needs[n] = Math.max(0, m.needs[n] - rate * pl.serves[n] * dt);
            m.gained += before - m.needs[n];
          });
          if (pl.vendorZ !== undefined) payVendor(pl.vendorZ, dt * rate * 40);
          var doneNeed = m.needs[g.need] < 0.08 || m.t > 14 || (pl.quality === 0 && m.t > 2.5);
          if (doneNeed) { learn(m, p, m.gained); m.gained = undefined; m.state = "plan"; }
        } else {
          // strolling / patrol pause
          if (m.t > (g && g.dur || 2)) m.state = "plan";
        }
        anim = "idle";
        break;

      case "chat":
        m.t += dt;
        var o = m.partner;
        if (!o || !o.mind || o.mind.partner !== p) { m.state = "plan"; m.partner = null; break; }
        m.face = Math.atan2(o.x - p.x, o.z - p.z);
        var close = Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 2.2;
        if (!close && m.t < 12) { tx = o.x; tz = o.z; moving = true; anim = "walk"; break; }
        m.needs.social = Math.max(0, m.needs.social - dt * 0.09);
        m.needs.fun = Math.max(0, m.needs.fun - dt * 0.02);
        if (m.t > 7) {
          // both walk away knowing what the other knew
          share(m, o.mind); share(o.mind, m);
          m.exp++; o.mind.exp++;
          remember(m, "Chatted with " + (o.mind.name || "a neighbour"));
          remember(o.mind, "Chatted with " + (m.name || "a neighbour"));
          o.mind.partner = null; o.mind.state = "plan";
          m.partner = null; m.state = "plan";
        }
        anim = "idle";
        break;

      case "flee":
        m.fleeT -= dt;
        var fx = p.x + dpx / (dPlayer || 1) * 5, fz = p.z + dpz / (dPlayer || 1) * 5;
        // stay on your own side of the road while fleeing
        if (sideOf(p.x) === 0) fx = Math.min(fx, -9.6);
        else if (sideOf(p.x) === 1) fx = Math.max(9.6, Math.min(15.2, fx));
        tx = fx; tz = fz; moving = true; speed = 3.0; anim = "run";
        if (m.fleeT <= 0) { m.state = "plan"; m.path = []; }
        break;

      case "pursue":
        if (!st.wanted || dPlayer > 45) { m.state = "plan"; break; }
        tx = px; tz = pz; moving = dPlayer > 1.6; speed = 3.2; anim = moving ? "run" : "idle";
        if (!moving) m.face = Math.atan2(px - p.x, pz - p.z);
        break;
    }

    // steering output for LVS.Pedestrians (it resolves collisions)
    p.vx = 0; p.vz = 0;
    if (moving) {
      var vx = tx - p.x, vz = tz - p.z, l = Math.sqrt(vx * vx + vz * vz);
      if (l > 0.05) {
        var s = Math.min(speed, l / Math.max(dt, 1e-3));
        p.vx = vx / l * s; p.vz = vz / l * s;
        m.face = Math.atan2(vx, vz);
      }
    }
    m.anim = anim;
    return true;
  }

  /* ---------- vendors earn from customers ---------- */
  var earnings = {};
  function payVendor(z, amount) { earnings[z] = (earnings[z] || 0) + amount; }

  /* ---------- world drift: places change, so learning never stops ---------- */
  function drift() {
    places.forEach(function (pl) {
      if (pl.closed) return;
      pl.quality = Math.max(0.15, Math.min(1, pl.quality + (Math.random() - 0.5) * 0.18));
    });
  }

  /* ---------- thought bubbles + minds panel ---------- */
  function goalText(m) {
    var g = m.goal;
    if (m.react && st.elapsed < m.react.until) return m.react.text;      // something about you (js/06l-react.js)
    if (m.state === "flee") return "😨 Getting away from you";
    if (m.state === "pursue") return "🚔 Chasing the suspect";
    if (!g) return "🤔 Thinking…";
    if (m.state === "go" && m.path[0] && m.path[0].wait && !m.path[0].cleared && m.wait > 0.3) return "🚦 Waiting for a safe gap";
    if (g.kind === "chat") return "💬 " + (m.state === "chat" ? "Chatting with " : "Going to chat with ") + ((g.partner && g.partner.mind && g.partner.mind.name) || "someone");
    if (g.kind === "patrol") return "👮 Patrolling" + (Object.keys(m.heat).length ? " a hotspot" : "");
    if (g.kind === "stroll") return "🚶 Just strolling";
    var pl = g.place, q = qv(m, g.need, pl.id);
    var verb = m.state === "act" ? "At " : "Off to ";
    return NEED_ICON[g.need] + " " + g.need[0].toUpperCase() + g.need.slice(1) + " → " + verb + pl.label +
      (q === null ? " (new to me)" : " (rated " + q.toFixed(2) + ")");
  }

  function ensureUi() {
    if (btn) return;
    for (var b = 0; b < 3; b++) {
      var el = document.createElement("div"); el.className = "mind-bubble";       // hidden by CSS whenever a studio is open
      el.style.cssText = "position:fixed;z-index:1500;pointer-events:none;transform:translate(-50%,-100%);" +
        "background:rgba(255,255,255,0.92);color:#1b1e27;border-radius:12px;padding:4px 9px;font:600 11px system-ui;" +
        "box-shadow:0 2px 8px rgba(0,0,0,0.25);white-space:nowrap;display:none;max-width:340px;overflow:hidden;text-overflow:ellipsis;";
      document.body.appendChild(el);
      bubbles.push(el);
    }
    btn = document.createElement("button");
    btn.id = "btn-minds"; btn.type = "button"; btn.textContent = "🧠 Minds";
    btn.style.cssText = "position:fixed;top:226px;right:12px;z-index:2000;background:rgba(27,30,39,0.85);color:#fff;" +
      "border:1px solid rgba(255,255,255,0.25);border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    btn.onclick = function () { panelOn = !panelOn; panel.style.display = panelOn ? "block" : "none"; renderPanel(); };
    LVS.State.sideButton(btn, 4);
    panel = document.createElement("div");
    panel.id = "minds-panel";
    panel.style.cssText = "position:fixed;top:12px;left:12px;bottom:12px;width:min(360px,86vw);z-index:2001;overflow:auto;" +
      "background:rgba(18,20,27,0.94);color:#eef;border-radius:14px;padding:12px;font:12px system-ui;display:none;";
    document.body.appendChild(panel);
    panel.addEventListener("click", function (e) {
      if (e.target && e.target.id === "minds-reset") {
        localStorage.removeItem(STORE); saved = { npcs: [] };
        st.peds.forEach(function (p, i) { if (p.mind && p.mesh) { p.mind = minds[i] = newMind(p, i); nameFor(p, p.mind); } });
        renderPanel();
      }
      if (e.target && e.target.id === "minds-close") { panelOn = false; panel.style.display = "none"; }
    });
  }

  function bar(v, col) {
    return '<span style="display:inline-block;width:38px;height:5px;background:#333a48;border-radius:3px;vertical-align:middle">' +
      '<span style="display:block;height:5px;width:' + Math.round(Math.min(1, v) * 38) + 'px;background:' + col + ';border-radius:3px"></span></span>';
  }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }

  function renderPanel() {
    if (!panelOn || !panel) return;
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
      '<b style="font-size:14px">🧠 City minds</b><span><button id="minds-reset" style="font:11px system-ui;margin-right:6px">Forget all</button>' +
      '<button id="minds-close" style="font:11px system-ui">✕</button></span></div>' +
      '<div style="opacity:0.7;margin-bottom:8px">They learn which places are good, how to cross safely, and whether to trust you. Memories persist between visits.</div>';
    st.peds.forEach(function (p) {
      var m = p.mind;
      if (!m || p.off) return;
      var fav = null, fv = -1;
      NEEDS.forEach(function (n) { var row = m.q[n]; if (row) Object.keys(row).forEach(function (id) { if (row[id] > fv) { fv = row[id]; fav = id; } }); });
      var favPl = fav && placeById(fav);
      var fears = Object.keys(m.fear).filter(function (z) { return m.fear[z] > 0.4; });
      h += '<div style="border-top:1px solid #2c3140;padding:7px 0">' +
        '<b>' + esc(m.name || "?") + '</b> <span style="opacity:0.6">' + esc(p.role || "adult") + ' · ' + m.exp + ' experiences</span><br>' +
        '<span style="opacity:0.9">' + esc(goalText(m)) + '</span><br>' +
        NEEDS.map(function (n) { return NEED_ICON[n] + bar(m.needs[n], "#e0a040"); }).join(" ") + '<br>' +
        (p.role === "police" ? "" : 'Trust in you ' + bar(m.trust, m.trust > 0.5 ? "#4caf50" : "#e05040") + ' · ') +
        'Gap they wait for ×' + m.margin.toFixed(2) +
        (favPl ? '<br>Favourite: ' + esc(favPl.label) + ' (' + fv.toFixed(2) + ')' : '') +
        (fears.length ? '<br>Avoids crossings at z ' + fears.join(", ") : '') +
        (m.mem.length ? '<br><span style="opacity:0.65">“' + esc(m.mem[m.mem.length - 1].text) + '”</span>' : '') +
        '</div>';
    });
    var vend = Object.keys(earnings);
    if (vend.length) h += '<div style="border-top:1px solid #2c3140;padding-top:7px;opacity:0.85">Stall takings: ' + vend.map(function (z) { return "z " + z + ": ₹" + Math.round(earnings[z]); }).join(" · ") + '</div>';
    panel.innerHTML = h;
  }

  function updateBubbles() {
    if (!st.camera) return;
    var px = st.player.inVehicle ? st.player.inVehicle.mesh.position.x : st.player.x;
    var pz = st.player.inVehicle ? st.player.inVehicle.mesh.position.z : st.player.z;
    var near = [];
    st.peds.forEach(function (p) {
      if (!p.mind || p.off || p.kind !== "walk") return;
      var d = Math.hypot(p.x - px, p.z - pz);
      if (d < 11) near.push({ p: p, d: d });
    });
    near.sort(function (a, b) { return a.d - b.d; });
    var W = window.innerWidth, H = window.innerHeight;
    for (var b = 0; b < bubbles.length; b++) {
      var el = bubbles[b], n = near[b];
      if (!n || st.appMode !== "game") { el.style.display = "none"; continue; }
      v3.set(n.p.x, (n.p.mesh.position.y || 0) + 2.05, n.p.z).project(st.camera);
      if (v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) { el.style.display = "none"; continue; }
      el.style.display = "block";
      el.style.left = ((v3.x + 1) / 2 * W) + "px";
      el.style.top = ((1 - v3.y) / 2 * H) + "px";
      el.textContent = (n.p.mind.name ? n.p.mind.name + ": " : "") + goalText(n.p.mind);
    }
  }

  /* ---------- lifecycle ---------- */
  function init(state) {
    st = state;
    v3 = new THREE.Vector3();
    load();
    buildPlaces();
    ensureUi();
    ready = true;
    window.addEventListener("pagehide", save);
  }

  function update(dt) {
    if (!ready) return;
    saveT += dt; driftT += dt; uiT += dt;
    // crowding: how many people are being served at each place right now
    places.forEach(function (pl) { pl.occ = 0; });
    minds.forEach(function (m) { if (m && m.state === "act" && m.goal && m.goal.kind === "place") m.goal.place.occ++; });
    if (saveT > 15) { saveT = 0; save(); }
    if (driftT > 90) { driftT = 0; drift(); }
    updateBubbles();
    if (uiT > 0.5) { uiT = 0; renderPanel(); }
  }

  return {
    init: init, update: update, think: think, save: save,
    get ready() { return ready; },
    // a passer-by reacts to something about you: a line in their bubble, maybe they back off (js/06l-react.js)
    react: function (p, text, flee, memo) {
      var m = p && p.mind; if (!m) return false;
      m.react = { text: text, until: st.elapsed + 4 };
      if (flee && (p.role || "adult") !== "police") { m.state = "flee"; m.fleeT = 3 + Math.random() * 2; }
      if (memo) remember(m, memo);
      return true;
    },
    // exposed for tests / debugging
    _places: function () { return places; }, _route: route, _safe: safeToCross
  };
})();
