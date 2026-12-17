/* MODULE 6c: THE CAST — everyone you can be.

   🎭 3D characters: the hero, Zia, Ria, Anya and every model you load. They
   roam the city freely (no goals, no family, no plans). "Play" makes you
   that character; the one you leave roams on where you left them.

   ➕ Load 3D (.glb / .gltf / .fbx / .obj, from a file or a URL): a model that
   comes rigged (Mixamo, Meshy ...) keeps its own skeleton, skin weights and
   animations. The load window lists its animations: pick which replace the
   game's Idle, Walk, Run, Jump and Emote; the rest become the character's
   extra actions (🎬 Actions, on the fight pad). A model without a skeleton is
   auto-rigged (fix it later in 🎛 Studios → Re-Rig). Loaded characters are
   kept on the device (IndexedDB) and come back on the next visit.

   🏘 City residents: the families of the district (js/06d-population.js),
   who live by a daily routine. Tap one to see what they're doing, then:
     👁 Watch  the camera goes to them and follows their day.
     🎮 Play   you become them and live their day: a goal at the top of the
               screen (and a beam in the world) shows where to go next.
     🔁 Swap   they live their day in a 3D character's body (its rig, skin
               weights and animations); ↩ gives them their own body back. */
LVS.Cast = (function () {
  var DEFS = [
    // heights in metres, including the hair bun (models are normalised to 1.75)
    { id: "zia", name: "Zia", file: "assets/zia.glb", height: 1.57, outfit: "Campus", at: [-12.2, 34], dir: -1 },
    { id: "ria", name: "Ria", file: "assets/ria.glb", height: 1.66, outfit: "Linen day", at: [12.0, 18], dir: 1 },
    { id: "anya", name: "Anya", file: "assets/anya.glb", height: 1.63, outfit: "Silk saree", at: [-12.0, -24], dir: 1, nails: true },
    // the two women's bodies with their full rig, 75 clips and face keys (js/06t-women.js):
    // loaded when asked (they are big); all their hair styles come along (💇 Hair Studio)
    { id: "naina", name: "Naina", file: "assets/people/women/naina.glb", height: 1.61, outfit: "Linen day", at: [-12.2, 6], dir: -1, onDemand: true, women: true },
    { id: "zara", name: "Zara", file: "assets/people/women/zara.glb", height: 1.52, outfit: "Campus", at: [12.0, -6], dir: 1, onDemand: true, women: true }
  ];
  // their hair styles all come with them; 💇 Hair Studio picks the one worn (a bun at first)
  var STYLES = ["bun", "ponytail", "open"];
  function wearStyle(src, id) {
    var c = null; try { c = JSON.parse(localStorage.getItem("lvs-hair-cast:" + id) || "null"); } catch (e) {}
    var want = (c && c.style) || "bun";
    src.traverse(function (o) { var q = o.isMesh && [].concat(o.material)[0]; if (q && q.userData.hairStyle) o.visible = q.userData.hairStyle === want; });
  }
  var st = null, recs = {}, order = [], active = "hero", btn = null, panel = null, started = false;
  var POP = function () { return LVS.Population && LVS.Population.ready && LVS.Population.ready() ? LVS.Population : null; };

  function base() { return location.origin + location.pathname.replace(/[^\/]*$/, ""); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 1800); }

  /* What makes a character the player's (st.player keeps these). */
  var KEYS = ["customSrc", "rig", "root", "joints", "extraBones", "coreImpact", "coreEdits", "restPose", "flipped"];
  function snapshot(p) { var s = {}; KEYS.forEach(function (k) { s[k] = p[k]; }); return s; }

  /* ---------------- 3D characters roam the city ---------------- */
  function makePed(rec, snap, x, z, yaw) {
    var p = rec.ped;
    if (!p) {
      p = rec.ped = { kind: "walk", dir: 1, spd: 1.2, phase: 0, r: 0.28, role: "adult", entryG: "f",
        cast: rec.id, castName: rec.name, animT: Math.random() * 3 };
      st.peds.push(p);
    }
    p.cast = rec.id; p.castName = rec.name;
    p.mind = null;                      // no goals: they just roam (see wander)
    p.mesh = snap.root; p.cust = snap; p.off = false;
    p.x = x; p.z = z; p.vx = 0; p.vz = 0; p.wd = null;
    p.dir = Math.cos(yaw) >= 0 ? 1 : -1;
    snap.root.position.set(x, LVS.Physics.groundY(x, z), z);
    snap.root.rotation.set(0, yaw, 0);
    snap.root.visible = true;
    if (!snap.root.parent) st.scene.add(snap.root);
    p.bareGo = null; p.dressT = 1.5 + Math.random() * 1.5;   // left bare (or in underwear)? in a moment they notice (dressLeftBodies)
    return p;
  }
  /* ---------------- left undressed after a swap ----------------
     A 3D character you stop playing, left with no clothes on (or only underwear), notices after a
     moment and reacts in character: shy ones are mortified and run home, bold ones shrug and stroll.
     Grown-ups who see them on the way say something (children don't). They put their clothes back
     on only once they're inside their home: the one they moved into (🏠 in their card), or else a
     home of their own the game gives them (the nearest empty house or flat, kept in
     lvs-cast-home-<id>). Bodies that came with their own clothes are left as they are. */
  var BARE = {
    shy:   { naked: ["Hai Ram! Where are my clothes?!", "Oh no, oh no! Don't look at me!", "Nobody look! I'm going home!"],
             undies: ["Oh no, I'm in my underwear!", "Don't look, don't look! I'm going home!"] },
    mid:   { naked: ["Arre! How did I come out like this? Home, quick.", "Wait… where are my clothes? I'm going home."],
             undies: ["Arre, I forgot to get dressed! Home, quickly.", "Underwear in the street? Home, now."] },
    bold:  { naked: ["What? It's hot today.", "Arre, never seen a body before? I'm going home anyway."],
             undies: ["Underwear is clothes too, na? …fine, I'll go and change.", "Oops. Well, I was going home anyway."] }
  };
  var DONE = { shy: ["Phew… much better. Nobody saw. I hope.", "Never again!"], mid: ["That's better.", "Ah, much better."], bold: ["Right, dressed. Happy now?", "There. Show's over."] };
  function pickL(a) { return a[Math.floor(Math.random() * a.length)]; }
  function bareKind(snap) {
    var src = snap && snap.customSrc; if (!src || !src.userData || !src.userData.baseBody || !LVS.Main.currentOutfit) return null;
    var o = LVS.Main.currentOutfit(src);
    if (!o) return "naked";
    return LVS.Brain && LVS.Brain.bareOutfit && LVS.Brain.bareOutfit(o) ? "undies" : null;
  }
  // how bold they are: their own, the same every time (0 shy … 1 bold)
  function boldOf(id) { var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return (h % 1000) / 1000; }
  function castHome(q) {
    var P = POP(); if (!P || !LVS.City || !LVS.City.places) return null;
    var L = LVS.City.places().filter(function (h) { return h.kind === "house" || h.kind === "flat"; });
    if (!L.length) return null;
    var key = "lvs-cast-home-" + q.cast, id = null; try { id = localStorage.getItem(key); } catch (e) {}
    var h = id && L.filter(function (x) { return x.id === id; })[0];
    if (!h) {
      var free = P.freeHomes ? P.freeHomes() : [], pool = free.length ? free : L;
      h = pool.slice().sort(function (a, b) { return Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z); })[0];
      try { localStorage.setItem(key, h.id); } catch (e) {}
    }
    return h;
  }
  /* The 3D characters walking about react too when they see someone undressed (a resident, or another
     3D character): by their own boldness, the same lines as everyone (js/06l-react.js LINES), a child
     with a child's lines. One at a time, and not again at the same person for 40 s. */
  var lookT = 0;
  function onlookers(S, k, t, L) {
    if (t - lookT < 1.6 || !L) return;
    var best = null, bd = 12;
    Object.keys(recs).forEach(function (id) {
      var o = recs[id].ped; if (!o || o.off || !o.cust || o.bareGo || (S.id === "cast-" + id)) return;
      var d = Math.hypot(o.x - S.x, o.z - S.z);
      if (d < bd && !(o.seenT && o.seenT[S.id] > t - 40)) { bd = d; best = o; }
    });
    if (!best) return;
    (best.seenT = best.seenT || {})[S.id] = t; lookT = t;
    var b = boldOf(best.cast), kid = best.role === "kid";
    var line = kid ? pickL(L.kid) : b > 0.8 ? pickL(L.laugh) : pickL(L.adult);
    sayQ(best, line);
    if (best.wd) { best.wd.wait = Math.max(best.wd.wait || 0, 2.5); best.wface = Math.atan2(S.x - best.x, S.z - best.z); best.wd.face = best.wface; }   // stop and look
  }
  // the way home: onto the footpath first if they're out in the road, then the residents' own street routes
  function routeHome(q, home) {
    var P = POP(), T = home.inside || home, b = home.building, door = b && b.door ? b.door : { x: home.x, z: home.z };
    // from wherever they are to their front door: a path found over the real walls (they may be out in
    // the road or on the seafront, off the residents' street network); then in, the residents' own way
    var out = gridPath(q.x, q.z, door.x, door.z) || [{ x: door.x, z: door.z }];
    var inside = P && P.approachPath ? P.approachPath(door.x, door.z, T) : [{ x: T.x, z: T.z }];
    return out.concat(inside);
  }
  /* A* on a 1 m grid over the physics colliders (8 ways), in a box around the two ends, then
     straightened (a point is dropped when the way past it is clear). null when there's no way. */
  function gridPath(ax, az, bx, bz) {
    var PH = LVS.Physics, M = 25, x0 = Math.floor(Math.min(ax, bx) - M), z0 = Math.floor(Math.min(az, bz) - M);
    var W = Math.ceil(Math.max(ax, bx) + M) - x0, H = Math.ceil(Math.max(az, bz) + M) - z0;
    if (W * H > 90000) return null;
    var free = new Int8Array(W * H).fill(-1);
    // the way from one cell centre to the next is clear too (walls are thinner than a cell)
    function between(i, j, i2, j2) {
      for (var u = 0.25; u < 1; u += 0.25) if (PH.resolveCircle(x0 + i + 0.5 + (i2 - i) * u, z0 + j + 0.5 + (j2 - j) * u, 0.3, 0, 0).hit) return false;
      return true;
    }
    function ok(i, j) { var k = j * W + i; if (free[k] < 0) free[k] = PH.resolveCircle(x0 + i + 0.5, z0 + j + 0.5, 0.32, 0, 0).hit ? 0 : 1; return free[k] === 1; }
    var si = Math.max(0, Math.min(W - 1, Math.floor(ax - x0))), sj = Math.max(0, Math.min(H - 1, Math.floor(az - z0)));
    var ti = Math.max(0, Math.min(W - 1, Math.floor(bx - x0))), tj = Math.max(0, Math.min(H - 1, Math.floor(bz - z0)));
    var g = new Float32Array(W * H).fill(1e9), from = new Int32Array(W * H).fill(-1), shut = new Uint8Array(W * H);
    var open = [sj * W + si]; g[sj * W + si] = 0; free[sj * W + si] = 1; free[tj * W + ti] = 1;     // the ends count as clear (a doorway)
    var D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]], goal = tj * W + ti, n = 0;
    function h(k) { return Math.hypot(k % W - ti, Math.floor(k / W) - tj); }
    while (open.length && n++ < 40000) {
      var bi = 0, bf = 1e9;
      for (var o = 0; o < open.length; o++) { var f = g[open[o]] + h(open[o]); if (f < bf) { bf = f; bi = o; } }
      var c = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (c === goal) break;
      if (shut[c]) continue; shut[c] = 1;
      var ci = c % W, cj = Math.floor(c / W);
      for (var d = 0; d < 8; d++) {
        var ni = ci + D[d][0], nj = cj + D[d][1]; if (ni < 0 || nj < 0 || ni >= W || nj >= H || !ok(ni, nj)) continue;
        if (D[d][2] > 1 && (!ok(ci + D[d][0], cj) || !ok(ci, cj + D[d][1]))) continue;        // no cutting corners
        if (!between(ci, cj, ni, nj)) continue;                                                // a thin wall between two clear cells
        var k = nj * W + ni, ng = g[c] + D[d][2];
        if (ng < g[k]) { g[k] = ng; from[k] = c; open.push(k); }
      }
    }
    if (from[goal] < 0) return null;
    var cells = []; for (var k2 = goal; k2 >= 0 && k2 !== sj * W + si; k2 = from[k2]) cells.push(k2); cells.reverse();
    var pts = cells.map(function (k3) { return { x: x0 + k3 % W + 0.5, z: z0 + Math.floor(k3 / W) + 0.5 }; });
    pts[pts.length - 1] = { x: bx, z: bz };
    // straighten
    var outP = [], cur = { x: ax, z: az }, i2 = 0;
    function clear(a, b2) { var L = Math.hypot(b2.x - a.x, b2.z - a.z), n2 = Math.ceil(L / 0.5); for (var t = 1; t < n2; t++) { var u = t / n2; if (PH.resolveCircle(a.x + (b2.x - a.x) * u, a.z + (b2.z - a.z) * u, 0.3, 0, 0).hit) return false; } return true; }
    while (i2 < pts.length) {
      var far = i2; for (var j2 = pts.length - 1; j2 > i2; j2--) if (clear(cur, pts[j2])) { far = j2; break; }
      outP.push(pts[far]); cur = pts[far]; i2 = far + 1;
    }
    return outP;
  }
  function speaker(q) {
    var who = { id: "cast-" + q.cast, root: q.mesh, first: q.castName || "", name: q.castName || "", role: q.role || "adult" };
    Object.defineProperty(who, "x", { get: function () { return q.x; } });
    Object.defineProperty(who, "z", { get: function () { return q.z; } });
    Object.defineProperty(who, "y", { get: function () { return q.mesh ? q.mesh.position.y : 0; } });
    return who;
  }
  function sayQ(q, line) { if (LVS.Talk && LVS.Talk.shout) try { LVS.Talk.shout(q.spk || (q.spk = speaker(q)), line); } catch (e) {} }
  function dressLeftBodies(dt) {
    Object.keys(recs).forEach(function (k) {
      var q = recs[k].ped; if (!q || q.off || !q.cust) return;
      if (q.dressT !== undefined && q.dressT !== null) {              // just left: do they notice they're bare?
        q.dressT -= dt; if (q.dressT > 0) return;
        q.dressT = null;
        var kind = bareKind(q.cust); if (!kind) return;
        var home = castHome(q); if (!home) return;
        var b = boldOf(q.cast), mood = b > 0.7 ? "bold" : b < 0.35 ? "shy" : "mid";
        q.bareGo = { kind: kind, mood: mood, home: home, path: routeHome(q, home), i: 0, t: 0, spd0: q.spd, re: 0 };
        q.spd = mood === "shy" ? 3.4 : mood === "mid" ? 2.2 : 1.3;
        sayQ(q, pickL(BARE[mood][kind]));
        return;
      }
      var G = q.bareGo; if (!G) return;
      if (!bareKind(q.cust)) { q.bareGo = null; q.spd = G.spd0 || 1.2; return; }     // dressed some other way
      // everyone who sees them on the way reacts, in character, and remembers it (js/06l-react.js)
      var S = q.spk || (q.spk = speaker(q));
      if (LVS.React && LVS.React.witnessBare) try { LVS.React.witnessBare(S, G.kind); } catch (e) {}
      if (!G.noted && LVS.Brain && LVS.Brain.note) {
        G.noted = true;
        try { LVS.Brain.note("sight", S.name + " was out in the street " + (G.kind === "naked" ? "with no clothes on" : "in only underwear"), q.x, q.z, { r: 18 }); } catch (e) {}
      }
      // inside their home: get dressed, there and only there
      var hb = G.home.building, inB = LVS.City.buildingAt ? LVS.City.buildingAt(q.x, q.z) : null;
      if ((hb && inB === hb) || (!hb && Math.hypot(q.x - G.home.x, q.z - G.home.z) < 2)) {
        G.t += dt; q.vx = q.vz = 0;
        if (G.t < 2) return;
        var o = LVS.Main.redressBody && LVS.Main.redressBody(q.cust);
        q.bareGo = null; q.spd = G.spd0 || 1.2;
        if (o) {
          sayQ(q, pickL(DONE[G.mood]));
          if (q.wd) { q.wd.ax = q.x; q.wd.az = q.z; q.wd.lane = null; }         // they potter about at home a while
        }
      }
    });
  }
  // walking home along the street, then in at the door (wander() hands over to this)
  function goHome(p, dt) {
    var G = p.bareGo, pt = G.path[G.i];
    if (!pt) { p.vx = p.vz = 0; p.wface = p.wface || 0; return true; }
    var dx = pt.x - p.x, dz = pt.z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.45) { G.i++; p.vx = p.vz = 0; return true; }
    G.stuckT = (G.stuckT || 0) + dt;
    if (G.stuckT > 2) {                                    // not getting any closer: work the way out again from here
      if (G.lastD !== undefined && G.lastD - d < 0.3) {
        if (G.re++ < 4) { G.path = routeHome(p, G.home); G.i = 0; }
        else { G.i++; G.re = 0; }                         // still stuck: try the next point on
      }
      G.lastD = d; G.stuckT = 0;
    }
    p.vx = dx / d * p.spd; p.vz = dz / d * p.spd; p.wface = Math.atan2(p.vx, p.vz);
    return true;
  }
  /* Free roaming: stroll to a spot nearby, stand a while, stroll on. On a
     seafront footpath they keep to it; anywhere else they wander around
     where they were left. Returns true (it moves them). */
  function wander(p, dt) {
    if (p.bareGo) return goHome(p, dt);
    var w = p.wd;
    if (!w) {
      var lane = Math.abs(p.x + 12.2) < 3.5 ? -12.2 : (Math.abs(p.x - 12.0) < 3.5 ? 12.0 : null);
      w = p.wd = { lane: lane, ax: p.x, az: p.z, tx: p.x, tz: p.z, wait: 1 + Math.random() * 3, face: p.mesh ? p.mesh.rotation.y : 0 };
    }
    if (w.wait > 0) {
      w.wait -= dt; p.vx = p.vz = 0;
      if (w.wait <= 0) {
        if (w.lane !== null) { w.tx = w.lane + (Math.random() - 0.5) * 2.4; w.tz = Math.max(-160, Math.min(160, p.z + (Math.random() - 0.5) * 50)); }
        else { var a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 8; w.tx = w.ax + Math.sin(a) * r; w.tz = w.az + Math.cos(a) * r; }
        w.t0 = 0;
      }
    } else {
      var dx = w.tx - p.x, dz = w.tz - p.z, d = Math.hypot(dx, dz);
      w.t0 = (w.t0 || 0) + dt;
      if (d < 0.4 || w.t0 > 40) { w.wait = 2 + Math.random() * 7; p.vx = p.vz = 0; }
      else { p.vx = dx / d * p.spd; p.vz = dz / d * p.spd; w.face = Math.atan2(p.vx, p.vz); }
    }
    p.wface = w.face;
    return true;
  }
  /* Pedestrians call this for cast NPCs: the same animator as the player. */
  function animate(p, dt, moving, speed) {
    var c = p.cust;
    if (!c || !c.rig) return;
    p.animT += dt * (moving ? Math.max(0.6, Math.min(1.5, speed / 1.3)) : 1);
    LVS.Animator.update(c.rig, moving ? "walk" : "idle", p.animT, c.restPose, null);
    // blinking and the odd smile, close to the player only
    var pl = LVS.State.state.player, m = p.mesh;
    if (LVS.Face && m && pl && (m.position.x - pl.x) * (m.position.x - pl.x) + (m.position.z - pl.z) * (m.position.z - pl.z) < 400) LVS.Face.updateNpc(c.rig, dt, p);
  }

  /* ---------------- the model's animations: which plays when ---------------- */
  function clipMapOf(id) { try { return JSON.parse(localStorage.getItem("lvs-clipmap-" + id) || "null"); } catch (e) { return null; } }
  function setClipMap(id, map) { try { localStorage.setItem("lvs-clipmap-" + id, JSON.stringify(map)); } catch (e) {} }
  function rigOf(id) {
    var r = recs[id]; if (!r) return null;
    if (id === active && !st.player.resident) return st.player.rig;
    if (r.ped && r.ped.cust) return r.ped.cust.rig;
    if (r.inResident && r.inResident.body) return r.inResident.body.rig;
    return null;
  }
  function srcOf(id) {
    var r = recs[id]; if (!r) return null;
    if (id === active && !st.player.resident) return st.player.customSrc;
    if (r.ped && r.ped.cust) return r.ped.cust.customSrc;
    if (r.inResident && r.inResident.body) return r.inResident.body.customSrc;
    return null;
  }

  /* ---------------- loading characters ---------------- */
  function load(def) {
    var got = def.src ? Promise.resolve(def.src) : def.buf ? loadBuf(def)
      : def.women ? LVS.Character.loadParts(base() + def.file, STYLES.map(function (k) { return base() + def.file.replace(/\.glb$/, "_hair_" + k + ".glb"); }), STYLES)
        .then(function (src) { wearStyle(src, def.id); return src; })
      : LVS.Character.loadFromUrl(base() + def.file);
    return got.then(function (src) {
      if (def.bare !== false && !def.added) src.userData.baseBody = true;
      if (def.added && def.bare) src.userData.baseBody = true;
      src.userData.charId = def.id;
      if (def.outfit) src.userData.defaultOutfit = def.outfit;
      src.userData.heroScale = def.height / 1.75;
      var na = src.userData.nativeAnim;
      if (na) na.clipMap = clipMapOf(def.id) || def.clipMap || null;
      // the character's saved Rig Studio settings, or its own skeleton, or a fresh auto-rig
      var d = LVS.Main.buildSavedRig(src), rig = d.rig;
      LVS.Main.prepCustomRig(rig, d.joints, src);
      rig._charId = def.id;
      if (def.nails && LVS.Wardrobe.paintNails) LVS.Wardrobe.paintNails(rig);     // red polish on her toe and finger nails
      var snap = { customSrc: src, rig: rig, root: rig.root, joints: d.joints, extraBones: d.extraBones, coreImpact: d.coreImpact,
        coreEdits: d.coreEdits, restPose: d.restPose, flipped: d.flipped };
      var rec = recs[def.id] = { id: def.id, name: def.name, def: def, added: !!def.added };
      if (order.indexOf(def.id) < 0) order.push(def.id);
      st.scene.add(rig.root);
      makePed(rec, snap, def.at[0], def.at[1], def.dir > 0 ? 0 : Math.PI);
      reapplySwaps();
      renderPanel();
      return rec;
    });
  }
  function loadBuf(def) {
    var file = new File([def.buf], def.fileName || (def.id + ".glb"));
    var url = URL.createObjectURL(file);
    return LVS.Character.loadFile({ file: file, blobUrl: url }).finally(function () { URL.revokeObjectURL(url); });
  }
  function makeId() { return "c" + Date.now().toString(36); }
  function dbOpen() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error("no IndexedDB"));
      var r = indexedDB.open("lvs-cast", 1);
      r.onupgradeneeded = function () { r.result.createObjectStore("chars", { keyPath: "id" }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function dbDo(mode, fn) {
    return dbOpen().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction("chars", mode), os = tx.objectStore("chars"), out = fn(os);
        tx.oncomplete = function () { res(out && out.result); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  // a spot a few metres ahead of the player
  function aheadOfPlayer() { var p = st.player, a = p.yaw || 0; return [p.x + Math.sin(a) * 2.5, p.z + Math.cos(a) * 2.5]; }
  /* A model read by the load window joins the city (and is saved). */
  function addLoaded(src, o) {
    var def = { id: makeId(), name: o.name || "Guest", height: o.height || 1.7, bare: !!o.bare, outfit: o.bare ? "Street denim" : null,
      at: aheadOfPlayer(), dir: 1, added: true, src: src, clipMap: o.clipMap || null };
    if (o.clipMap) setClipMap(def.id, o.clipMap);
    return load(def).then(function (rec) {
      if (o.buf) dbDo("readwrite", function (os) { return os.put({ id: def.id, name: def.name, height: def.height, bare: def.bare, fileName: o.fileName, buf: o.buf, clipMap: o.clipMap || null }); })
        .catch(function () { toast("Couldn't save " + def.name + " for next time", 2200); });
      return rec;
    });
  }
  // kept for other modules: add a file straight away, with the guessed clips
  function addCharacter(file, name, height, bare) {
    if (!file) return Promise.reject(new Error("no file"));
    return file.arrayBuffer().then(function (buf) {
      return loadBuf({ buf: buf, fileName: file.name }).then(function (src) {
        return addLoaded(src, { name: name, height: height, bare: bare, buf: buf, fileName: file.name });
      });
    });
  }
  function removeCharacter(id) {
    var r = recs[id];
    if (!r || !r.added || id === active) return;
    if (r.inResident) unswap(r.inResident);
    if (r.ped) { if (r.ped.mesh && r.ped.mesh.parent) r.ped.mesh.parent.remove(r.ped.mesh); r.ped.off = true; r.ped.cust = null; r.ped.mesh = null; }
    delete recs[id]; order = order.filter(function (o) { return o !== id; });
    ["lvs-outfit-name-", "lvs-rig-", "lvs-outfit-name-custom-", "lvs-clipmap-"].forEach(function (k) { localStorage.removeItem(k + id); });
    dbDo("readwrite", function (os) { return os.delete(id); }).catch(function () {});
    renderPanel();
  }
  function loadSaved() {
    return dbDo("readonly", function (os) { return os.getAll(); }).then(function (list) {
      return (list || []).reduce(function (chain, c, k) {
        return chain.then(function () {
          return load({ id: c.id, name: c.name, height: c.height, bare: c.bare, outfit: c.bare ? "Street denim" : null,
            at: [-12.2 + (k % 2) * 24.2, -60 + k * 9], dir: 1, added: true, buf: c.buf, fileName: c.fileName, clipMap: c.clipMap });
        }).catch(function (e) { if (window.console) console.warn("Cast: saved " + c.name + " failed:", e && e.message ? e.message : e); });
      }, Promise.resolve());
    }).catch(function () {});
  }

  /* Starts once the hero is rigged, so the cast never slows her down. */
  var pendingLoad = null;
  function start(state) {
    if (started) return;
    started = true; st = state;
    recs.hero = { id: "hero", name: "Hero" };
    order.push("hero");
    var wait = setInterval(function () {
      var p = st.player;
      if (!(p.customSrc && p.rig && !p.rig.isProcedural && p.joints && st.peds)) return;
      clearInterval(wait);
      makeButton();
      if (pendingLoad) { var pl = pendingLoad; pendingLoad = null; openLoad(pl); }
      DEFS.forEach(function (def) { status[def.id] = def.onDemand ? "ondemand" : "waiting"; });
      DEFS.reduce(function (chain, def) {
        return def.onDemand ? chain : chain.then(function () { return tryLoad(def); });
      }, Promise.resolve()).then(loadSaved).then(function () {
        var want = localStorage.getItem("lvs-active-char");
        if (want && want.indexOf("res:") === 0) {
          var tries = 0, wt = setInterval(function () {
            var P = POP(); if (!P && ++tries < 240) return; clearInterval(wt);
            var R = P && P.all().filter(function (x) { return "res:" + x.id === want; })[0];
            if (R && R.root) playResident(R, true);
          }, 500);
        } else if (want && want !== "hero" && recs[want] && recs[want].ped) playAs(want, true);
      });
    }, 500);
  }
  // each built-in cast member's state, shown in the panel until she arrives
  var status = {};
  function tryLoad(def) {
    status[def.id] = "loading"; renderPanel();
    return load(def).then(function () { delete status[def.id]; renderPanel(); }).catch(function (e) {
      var tg = e && e.target, msg = e && e.message ? e.message
        : tg && tg.status ? "download failed (HTTP " + tg.status + ")" : "download failed (network)";
      status[def.id] = "failed: " + msg.slice(0, 60);
      if (window.console) console.warn("Cast: " + def.name + " failed to load:", msg);
      renderPanel();
    });
  }

  /* ---------------- who you play ---------------- */
  // the body you're in goes back to its life: a 3D character roams, a resident resumes their day
  function leaveCurrent() {
    var p = st.player, R = p.resident, P = LVS.Population;
    if (R) {
      R.played = false; p.resident = null;
      R.x = p.x; R.z = p.z; R.yaw = p.yaw; R.face = null; R.goalAct = null; R.goalDone = false;
      if (R.root) R.root.rotation.set(0, R.yaw, 0);
      if (P) { P.release(R); R.act = null; P.begin(R, P.wanted(R, P.hourNow()), false); }
      showGoal(null);
      return;
    }
    var from = recs[active] || (recs[active] = { id: active, name: active });
    makePed(from, snapshot(p), p.x, p.z, p.yaw);
  }
  function canSwitch() {
    var p = st.player;
    if (p.inVehicle) { toast("Get out of the vehicle first"); return false; }
    if (!(p.rig && !p.rig.isProcedural)) return false;
    return true;
  }
  function playAs(id, quiet) {
    var p = st.player, to = recs[id];
    if (!to || (id === active && !p.resident)) return false;
    if (to.inResident) { toast(to.name + " is living as " + to.inResident.first + " now: give " + to.inResident.first + " their own body back first", 2600); return false; }
    if (!to.ped || to.ped.off || !to.ped.cust) return false;
    if (!canSwitch()) return false;
    stopWatch();
    leaveCurrent();
    var tp = to.ped, take = tp.cust;
    if (LVS.Pedestrians.fullDetail) LVS.Pedestrians.fullDetail(tp);           // you play them close up
    tp.off = true; tp.cust = null; tp.mesh = null;
    p.x = tp.x; p.z = tp.z; p.y = LVS.Physics.groundY(p.x, p.z); p.vy = 0; p.onGround = true;
    p.yaw = take.root.rotation.y;
    KEYS.forEach(function (k) { p[k] = take[k]; });
    p.humanRig = null;
    p.root.position.set(p.x, p.y, p.z);
    active = id;
    localStorage.setItem("lvs-active-char", id);
    LVS.Main.playerChanged();
    renderPanel();
    if (!quiet) toast("You are now " + to.name, 1800);
    return true;
  }
  /* Become a resident and live their day. */
  function playResident(R, quiet) {
    var p = st.player, P = LVS.Population;
    if (!R || R.played || !P) return false;
    if (!R.root) { toast(R.first + " hasn't arrived in the city yet"); return false; }
    if (!canSwitch()) return false;
    stopWatch();
    leaveCurrent();
    P.release(R);
    R.undressed = false;                                  // (their own body stays as it is; a shared one is dressed)
    R.played = true; R.state = "stay"; R.path = []; R.talk = null; R.goalAct = null; R.goalDone = false;
    p.x = R.x; p.z = R.z; p.y = LVS.Physics.groundY(p.x, p.z); p.vy = 0; p.onGround = true; p.yaw = R.yaw;
    if (R.body) {
      KEYS.forEach(function (k) { p[k] = R.body[k]; });
    } else {
      var K = P.kindOf(R.kind);
      p.customSrc = null; p.rig = R.rig; p.root = R.root; p.joints = K.joints;
      p.extraBones = []; p.coreImpact = {}; p.coreEdits = {}; p.restPose = K.restPose || {}; p.flipped = false;
    }
    p.root.visible = true; p.root.rotation.set(0, p.yaw, 0);
    p.root.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) o.castShadow = true; });
    p.humanRig = null; p.resident = R;
    active = "res:" + R.id;
    localStorage.setItem("lvs-active-char", active);
    LVS.Main.playerChanged();
    renderPanel();
    if (!quiet) story(R);
    // 🤖 with an AI brain: who they are and what they mean to do today
    if (LVS.Brain && LVS.Brain.on()) LVS.Brain.meet(R).then(function (pl) {
      if (p.resident !== R || !R.brain) return;
      toast("🤖 " + R.first + ": " + R.brain.traits.slice(0, 3).join(", ") + (pl && pl.intention ? ". Today: " + pl.intention : ""), 6000);
    });
    goalT = 0;
    return true;
  }

  /* ---------------- residents: watch, swap ---------------- */
  var watchEl = null;
  function watch(R) {
    if (!R || R.played) return;
    st.watch = R; st.focus = { x: R.x, z: R.z, y: R.y || 0 };
    watchFrom = { x: st.player.x, z: st.player.z };
    if (!watchEl) {
      watchEl = document.createElement("div"); watchEl.id = "watch-pill";
      // low at the bottom middle, between the stick and the buttons: out of the way of the view
      watchEl.style.cssText = "position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 10px);transform:translateX(-50%);z-index:2001;display:none;" +
        "background:rgba(18,16,28,0.72);color:#fff;border:1px solid rgba(255,255,255,0.16);border-radius:14px;padding:4px 6px 4px 10px;font:11px system-ui;max-width:min(420px,44vw);align-items:center;gap:6px;";
      document.body.appendChild(watchEl);
      watchEl.addEventListener("click", function (e) {
        var b = e.target.closest("[data-w]"); if (!b) return;
        if (b.dataset.w === "stop") stopWatch();
        if (b.dataset.w === "play" && st.watch) playResident(st.watch);
      });
    }
    watchEl.style.display = "flex";
    if (panel) panel.style.display = "none";
    toast("👁 Watching " + R.name + " — move to stop", 2000);
  }
  var watchFrom = null;
  /* 🚶 your character walks to R (along the footpaths, in at their door), and stops beside them.
     Any move of yours takes the controls back. */
  function approach(R) {
    var p = st.player;
    if (p.inVehicle) { toast("Get out of the vehicle first"); return; }
    if (R.played) return;
    stopWatch();
    st.autoWalk = { R: R, pts: null, i: 0, t: 0, stuck: 0, lx: p.x, lz: p.z, plan: 0 };
    toast("🚶 Walking to " + R.first + " — move to take over", 2200);
  }
  // instructor mode moves your unseen self along with the one you watch: that isn't "you moved"
  function followed(x, z) { if (watchFrom) { watchFrom.x = x; watchFrom.z = z; } }
  function stopWatch() {
    if (!st || !st.watch) return;
    st.watch = null; st.focus = null;
    if (watchEl) watchEl.style.display = "none";
  }
  function residentById(id) { var P = LVS.Population; return P ? P.all().filter(function (R) { return R.id === id; })[0] : null; }
  // the resident you play takes on whatever body they have now
  function syncPlayedBody(R) {
    var p = st.player, P = POP(); if (!P || p.resident !== R) return;
    if (R.body) KEYS.forEach(function (k) { p[k] = R.body[k]; });
    else {
      var K = P.kindOf(R.kind);
      p.customSrc = null; p.rig = R.rig; p.root = R.root; p.joints = K.joints;
      p.extraBones = []; p.coreImpact = {}; p.coreEdits = {}; p.restPose = K.restPose || {}; p.flipped = false;
    }
    p.root.visible = true; p.root.position.set(p.x, p.y, p.z); p.root.rotation.set(0, p.yaw, 0);
    p.humanRig = null; R.playClips = null;
    LVS.Main.playerChanged();
  }
  /* Swap from the picker: any 3D character. The one you play: you go on
     as the resident, in that body. One living in another resident: it
     moves over. */
  function swapFromPicker(R, id) {
    var p = st.player, rec = recs[id]; if (!R || !rec) return false;
    if (rec.inResident === R) return true;
    if (id === active && !p.resident) {
      if (!playResident(R, true)) return false;
      return swap(R, id);
    }
    if (rec.inResident) unswap(rec.inResident, true);
    return swap(R, id);
  }
  function swap(R, id, restoring) {
    var rec = recs[id], P = LVS.Population;
    if (!R || !rec || !P) return false;
    if (!rec.ped || rec.ped.off || !rec.ped.cust) { toast(rec.name + " isn't free right now"); return false; }
    if (R.bodyOf) unswap(R, true);
    var snap = rec.ped.cust;
    if (LVS.Pedestrians.fullDetail) LVS.Pedestrians.fullDetail(rec.ped);      // a resident lives in it now
    rec.ped.off = true; rec.ped.cust = null; rec.ped.mesh = null;
    rec.inResident = R; R.bodyOf = id;
    P.setBody(R, snap);
    syncPlayedBody(R);
    if (restoring) return true;
    saveSwaps(); renderPanel();
    toast(R.first + " now lives in " + rec.name + "'s body", 2000);
    return true;
  }
  function unswap(R, quiet) {
    var P = LVS.Population;
    if (!R || !R.bodyOf || !P) return false;
    var snap = P.restoreBody(R), rec = recs[R.bodyOf];
    R.bodyOf = null;
    if (rec) { rec.inResident = null; makePed(rec, snap, R.x + 0.8, R.z, R.yaw); }
    syncPlayedBody(R);
    if (!quiet) { saveSwaps(); renderPanel(); toast(R.first + " has their own body back"); }
    return true;
  }
  function saveSwaps() {
    var m = {}; order.forEach(function (id) { var r = recs[id]; if (r && r.inResident) m[r.inResident.id] = id; });
    try { localStorage.setItem("lvs-swaps", JSON.stringify(m)); } catch (e) {}
  }
  // swaps from the last visit, once both the resident and the character are here
  /* ---------------- a resident's own body ----------------
     Residents of a kind share one body, so studios, the wardrobe and the
     Rig Studio first give the resident you play a copy of their own
     (js/06d-population.js personalize). It stays theirs, also while they
     live on their own, and comes back on the next visit (lvs-res-own). */
  function OWN() { try { return JSON.parse(localStorage.getItem("lvs-res-own") || "[]"); } catch (e) { return []; } }
  function setOWN(l) { try { localStorage.setItem("lvs-res-own", JSON.stringify(l)); } catch (e) {} }
  function giveOwnBody(R, quiet) {
    var P = POP(); if (!P || !R || R.personal || !R.root) return !!(R && R.personal);
    var snap = P.personalize(R); if (!snap) { if (!quiet) toast("Couldn't make " + R.first + "'s own body"); return false; }
    var p = st.player, playing = p.resident === R;
    if (!R.bodyOf) {                       // (under a swap it waits until the swap ends)
      var old = R.root;
      snap.root.position.copy(old.position); snap.root.rotation.copy(old.rotation);
      P.setBody(R, snap);
      if (playing) {
        KEYS.forEach(function (k) { p[k] = snap[k]; });
        p.root.visible = true; p.root.position.set(p.x, p.y, p.z); p.root.rotation.set(0, p.yaw, 0);
        p.humanRig = null;
        LVS.Main.playerChanged();
      }
    }
    var l = OWN(); if (l.indexOf(R.id) < 0) { l.push(R.id); setOWN(l); }
    if (LVS.Editor && LVS.Editor.reapply) LVS.Editor.reapply("res" + R.id);
    if (!quiet) { toast("✨ " + R.first + " now has a body of their own: edits change only them", 2600); renderPanel(); }
    return true;
  }
  function needsOwnBody() { var R = st && st.player.resident; return !!(R && !R.body); }
  function ensureOwnBody(then) {
    var R = st.player.resident;
    if (!R || R.body) { if (then) then(); return; }
    toast("Making " + R.first + "'s own body…", 1500);
    setTimeout(function () { if (giveOwnBody(R) && then) then(); }, 60);   // let the toast show first
  }
  function forgetOwn(R) {
    var P = POP(); if (!P || !R || !R.personal || R.played || R.bodyOf) return;
    var snap = R.personal; R.personal = null;
    if (R.body === snap) P.restoreBody(R);
    if (snap.root.parent) snap.root.parent.remove(snap.root);
    LVS.Character.disposeObject(snap.root);
    var id = "res-" + R.id;
    ["lvs-rig-" + id, "lvs-outfit-name-" + id, "lvs-look-" + id].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    setOWN(OWN().filter(function (x) { return x !== R.id; }));
    toast(R.first + " is back in the shared body and clothes"); renderPanel();
  }
  // after the Rig Studio rebuilds the body of the resident you play
  function playerRebuilt() {
    if (!st) return;                       // (the first install, before the cast starts)
    var p = st.player, R = p.resident; if (!R || !R.body) return;
    KEYS.forEach(function (k) { R.body[k] = p[k]; });
    R.rig = p.rig; R.root = p.root; R.clips = {}; R.playClips = null;
    R.meshes = []; p.root.traverse(function (o) { if (o.isMesh || o.isSkinnedMesh) { o.castShadow = true; o.frustumCulled = false; R.meshes.push(o); } });
  }
  function reapplyOwn() {
    var left = 0;
    OWN().forEach(function (rid) {
      var R = residentById(rid); if (!R) return;
      if (R.personal) return;
      if (!R.root) { left++; return; }
      giveOwnBody(R, true);
    });
    return !left;
  }

  function reapplySwaps() {
    var P = POP(); if (!P) return false;
    var m; try { m = JSON.parse(localStorage.getItem("lvs-swaps") || "{}"); } catch (e) { m = {}; }
    var left = 0;
    Object.keys(m).forEach(function (rid) {
      var R = residentById(rid), rec = recs[m[rid]];
      if (!R || R.bodyOf || R.played) return;
      if (OWN().indexOf(rid) >= 0 && !R.personal) { left++; return; }     // their own body first
      if (!rec || !R.root || !rec.ped || !rec.ped.cust || rec.ped.off) { left++; return; }
      swap(R, m[rid], true);
    });
    return !left;
  }

  /* ---------------- living a resident's day: goals ---------------- */
  var GOAL = { sleep: "Go to bed", nap: "Have a nap", bath: "Have a bath", wash: "Wash up", cook: "Cook for the family", eat: "Eat with the family",
    tv: "Relax at home", study: "Do your homework", idle: "Be at home", school: "Go to school", park: "Take a walk in the park", play: "Play in the park" };
  function goalText(R) {
    var a = R.goalAct;
    if (a === "work" && R.job.veh !== undefined) return "Go to work: " + (R.job.place.label || "the car");
    if (a === "work") return "Go to work: " + (R.job.kind === "shopkeeper" ? (R.job.place.label || "the shop") : R.job.kind === "doctor" ? "the hospital" : R.job.kind === "teacher" ? "the school" : "the police station");
    if (a === "visit" && R.then && R.then.friend) return "Visit the " + R.then.friend.surname + " family";
    if (a === "errand" && R.then && R.then.shop) return "Shopping at " + (R.then.shop.label || "a shop");
    return GOAL[a] || "Be at home";
  }
  function hhmm(h) { h = ((h % 24) + 24) % 24; var m = Math.round(h * 60), hh = Math.floor(m / 60) % 24, mm = m % 60; return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm; }
  function nextChange(R, h) {
    var P = LVS.Population, now = P.wanted(R, h);
    for (var k = 1; k <= 288; k++) { var hh = h + k / 12, w = P.wanted(R, hh % 24); if (w !== now) return { at: hh, act: w }; }
    return null;
  }
  function story(R) {
    var fam = R.family.members.filter(function (m) { return m !== R; }).map(function (m) { return m.first; });
    var job = R.job ? (R.job.kind === "shopkeeper" ? "You mind " + (R.job.place.label || "a shop") + ". " : "You work as a " + R.job.kind + ". ") :
      R.role === "kid" ? "You go to the school down the road. " : R.role === "elder" ? "You've lived here longer than anyone. " : "";
    toast("🎮 You are " + R.name + ". " + job + "Home: " + (R.family.home.label || "the " + R.family.surname + "s'") +
      (fam.length ? ", with " + fam.join(", ") : "") + ". Follow the 🎯 goals through your day.", 6500);
  }
  var goalEl = null, beam = null, goalT = 0;
  function showGoal(html) {
    if (!goalEl) {
      goalEl = document.createElement("div"); goalEl.id = "goal-pill";
      goalEl.style.cssText = "position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 118px);transform:translateX(-50%);z-index:1500;pointer-events:none;" +
        "background:rgba(18,16,28,0.88);color:#fff;border:1px solid rgba(255,210,122,0.55);border-radius:14px;padding:6px 12px;font:600 12px system-ui;max-width:88vw;text-align:center;display:none;";
      document.body.appendChild(goalEl);
    }
    goalEl.style.display = html ? "block" : "none";
    if (html) goalEl.innerHTML = html;
    if (beam) beam.visible = false;
  }
  function placeBeam(x, z) {
    if (!beam) {
      beam = new THREE.Group();
      var mat = new THREE.MeshBasicMaterial({ color: 0xffc04d, transparent: true, opacity: 0.35, depthWrite: false });
      var col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 6, 12, 1, true), mat); col.position.y = 3;
      var ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.62, 28), new THREE.MeshBasicMaterial({ color: 0xffc04d, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04;
      beam.add(col); beam.add(ring); beam.renderOrder = 5;
      st.scene.add(beam);
    }
    beam.position.set(x, LVS.Physics.groundY(x, z), z);
    beam.visible = true;
  }
  function updateGoal(dt) {
    var p = st.player, R = p.resident, P = LVS.Population;
    if (!R || !P) return;
    goalT -= dt;
    var h = P.hourNow();
    if (goalT <= 0) {
      goalT = 0.5;
      var want = P.wanted(R, h);
      if (want !== R.goalAct) {
        R.goalAct = want; R.goalDone = false;
        R.x = p.x; R.z = p.z;
        P.begin(R, want, false);
        R.state = "stay"; R.path = [];
        R.x = p.x; R.z = p.z;
        R.goalFar = R.dest ? Math.hypot(R.dest.x - p.x, R.dest.z - p.z) > 3 : false;
        toast("🎯 " + goalText(R), 2200);
      }
    }
    var d = R.dest, dist = d ? Math.hypot(d.x - p.x, d.z - p.z) : 0;
    if (d && !R.goalDone && dist < 1.4) {
      R.goalDone = true;
      R.x = p.x; R.z = p.z;
      P.arrive(R);
      // settle on the spot: the chair, the bed, the counter
      if (R.pose || R.lie) { p.x = R.x; p.z = R.z; if (R.face !== null && R.face !== undefined) p.yaw = R.face; }
      R.x = p.x; R.z = p.z;
      if (R.goalFar) {           // a real trip pays
        st.cash = (st.cash || 0) + 15;
        var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + st.cash.toLocaleString();
        toast("✅ " + (R.doing || "Done") + "  +$15", 2000);
      }
    }
    var nx = nextChange(R, h), next = "";
    if (nx) { var keep = R.goalAct; R.goalAct = nx.act; next = " · " + hhmm(nx.at) + ": " + goalText(R).toLowerCase(); R.goalAct = keep; }
    if (R.goalDone || !d) { showGoal("✅ " + esc(R.first) + ": " + esc(R.doing || goalText(R)) + '<span style="opacity:.7;font-weight:400">' + next + "</span>"); }
    else {
      // which way, seen from the camera
      var cam = st.camera, fx = 0, fz = -1;
      if (cam) { var e = cam.matrixWorld.elements; fx = -e[8]; fz = -e[10]; }
      var ang = Math.atan2(d.x - p.x, d.z - p.z) - Math.atan2(fx, fz);
      var arrows = ["⬆", "↗", "➡", "↘", "⬇", "↙", "⬅", "↖"], k = Math.round(-ang / (Math.PI / 4));
      showGoal("🎯 " + P.clockText() + " · " + esc(goalText(R)) + " · " + Math.round(dist) + " m " + arrows[((k % 8) + 8) % 8]);
      placeBeam(d.x, d.z);
    }
  }
  /* While you live a resident's day: the pose of what you're doing once you
     get there (sitting at the table, at the counter, asleep ...). */
  function playerPose(moving) {
    var p = st.player, R = p.resident;
    if (!R || !R.goalDone || moving || !R.dest) return null;
    if (Math.hypot(R.x - p.x, R.z - p.z) > 0.6) return null;
    var clips = LVS.Population.poseFor(R, p.rig);
    return clips || R.lie ? { clips: clips, lie: R.lie || 0 } : null;
  }

  function update(dt) {
    if (!st) return;
    dressLeftBodies(dt);
    if (st.watch) {
      var R = st.watch, p = st.player;
      // you moving takes you off them (🎓 unseen, only your own input counts: nothing else can move you)
      var moved = st.instructor ? !!(st.joyX || st.joyY || ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].some(function (k) { return st.keys[k]; }))
        : !!(watchFrom && Math.hypot(p.x - watchFrom.x, p.z - watchFrom.z) > 0.3);
      if (R.played || R.gone || moved || p.inVehicle) stopWatch();
      else {
        st.focus.x = R.x; st.focus.z = R.z; st.focus.y = R.y || LVS.Physics.groundY(R.x, R.z);
        if (watchEl && (!watchEl._t || st.elapsed - watchEl._t > 0.5)) {
          watchEl._t = st.elapsed;
          var txt = watchEl.querySelector("[data-txt]");
          if (!txt) {
            watchEl.innerHTML = '<span data-txt style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></span>' +
              '<button type="button" data-w="play" style="' + BTN + 'background:linear-gradient(90deg,#ff3e8a,#ff8a3d);border:none">🎮 Play</button>' +
              '<button type="button" data-w="stop" style="' + BTN + '">✕</button>';
            txt = watchEl.querySelector("[data-txt]");
          }
          var line = '👁 <b>' + esc(R.name) + '</b> · <span style="opacity:.8">' + esc(R.doing) + '</span>';
          if (txt.innerHTML !== line) txt.innerHTML = line;
        }
      }
    }
    updateGoal(dt);
  }

  /* ---------------- the load window ---------------- */
  var SLOT_ICON = { idle: "🧍", walk: "🚶", sprint: "🏃", jump: "🦘", emote: "💃" };
  var loadState = null;      // { stage, name, src, buf, fileName, err, map, height, bare }
  function openLoad(arg) {
    if (!started || !btn) { pendingLoad = arg; toast("The city is loading… your character comes next", 2200); return; }
    if (loadState && loadState.src && !loadState.done) LVS.Character.disposeObject(loadState.src);
    var fileName = arg.file ? arg.file.name : String(arg.url || "").split("?")[0].split("/").pop() || "model.glb";
    loadState = { stage: "reading", fileName: fileName, name: fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 20), height: 1.7, bare: false };
    showPanel(); renderPanel();
    var ls = loadState;
    var bufP = arg.file ? arg.file.arrayBuffer() : fetch(arg.url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); });
    bufP.then(function (buf) {
      ls.buf = buf;
      return loadBuf({ buf: buf, fileName: fileName });
    }).then(function (src) {
      if (loadState !== ls) { LVS.Character.disposeObject(src); return; }
      ls.src = src; ls.stage = "ready";
      var na = src.userData.nativeAnim;
      ls.map = {};
      if (na) {
        var g = LVS.NativeAnim.guess(na);
        LVS.NativeAnim.SLOTS.forEach(function (sl) { ls.map[sl[0]] = g[sl[0]] || ""; });
        ls.joints = LVS.NativeAnim.joints(na, false);
      }
      ls.pad = LVS.FightPad ? LVS.FightPad.guess(na ? na.clips : []) : null;     // 🎮 A B X Y
      renderPanel();
    }).catch(function (e) {
      if (loadState !== ls) return;
      ls.stage = "error"; ls.err = (e && e.message) || String(e); renderPanel();
    }).finally(function () {
      try { if (arg.blobUrl) URL.revokeObjectURL(arg.blobUrl); } catch (e) {}
      try { if (arg.inputEl) arg.inputEl.value = ""; } catch (e) {}
    });
  }
  function readLoadForm() {
    var ls = loadState; if (!ls || !panel) return;
    var n = panel.querySelector("#ld-name"), h = panel.querySelector("#ld-h"), b = panel.querySelector("#ld-bare");
    if (n) ls.name = n.value.trim().slice(0, 20) || ls.name;
    if (h) ls.height = Math.max(0.5, Math.min(2.4, parseFloat(h.value) || 1.7));
    if (b) ls.bare = b.checked;
    readClipForm(ls.map);
    if (ls.pad && LVS.FightPad) LVS.FightPad.read(panel, ls.pad);
  }
  function readClipForm(map) {
    if (!panel || !map) return;
    Array.prototype.forEach.call(panel.querySelectorAll("select[data-slot]"), function (sel) { map[sel.dataset.slot] = sel.value; });
  }
  function finishLoad(andPlay) {
    readLoadForm();
    var ls = loadState; if (!ls || !ls.src) return;
    ls.stage = "adding"; renderPanel();
    addLoaded(ls.src, { name: ls.name, height: ls.height, bare: ls.bare, clipMap: ls.src.userData.nativeAnim ? ls.map : null, buf: ls.buf, fileName: ls.fileName })
      .then(function (rec) {
        if (ls.pad && LVS.FightPad) LVS.FightPad.save(rec.id, ls.pad);
        ls.done = true; loadState = null;
        toast(rec.name + " is in the city", 2000);
        if (andPlay) { playAs(rec.id); if (panel) panel.style.display = "none"; }
        renderPanel();
      }).catch(function (e) { ls.stage = "error"; ls.err = (e && e.message) || String(e); renderPanel(); });
  }
  function cancelLoad() {
    if (loadState && loadState.src && !loadState.done) LVS.Character.disposeObject(loadState.src);
    loadState = null; renderPanel();
  }
  // the slot selectors: Idle, Walk, Run, Jump, Emote -> one of the model's clips or the game's own
  function clipTable(na, map) {
    var h = '<div style="margin:6px 0 2px;font-weight:700">🎞 Animations (' + na.clips.length + ')</div>' +
      '<div style="opacity:.7;font-size:11px;margin-bottom:4px">Pick which of the model\'s animations replace the game\'s own. The rest become extra actions (🎬 on the fight pad); any of them can also go on a fight button below.</div>';
    LVS.NativeAnim.SLOTS.forEach(function (sl) {
      h += '<label style="display:flex;align-items:center;gap:6px;margin:3px 0"><span style="width:62px">' + SLOT_ICON[sl[0]] + ' ' + sl[1] + '</span>' +
        '<select data-slot="' + sl[0] + '" style="flex:1;min-width:0;padding:5px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:12px system-ui">' +
        '<option value="">— the game\'s own —</option>' +
        na.clips.map(function (c) { return '<option value="' + esc(c.name) + '"' + (map[sl[0]] === c.name ? " selected" : "") + '>' + esc(c.name) + ' (' + c.duration.toFixed(1) + 's)</option>'; }).join("") +
        '</select></label>';
    });
    var used = {}; Object.keys(map).forEach(function (k) { if (map[k]) used[map[k]] = 1; });
    var ex = na.clips.filter(function (c) { return !used[c.name]; });
    h += '<div style="font-size:11px;margin-top:4px;opacity:.85">🎬 Extra actions: ' + (ex.length ? ex.map(function (c) { return esc(c.name); }).join(", ") : "none") + '</div>';
    return h;
  }
  function loadView() {
    var ls = loadState, inp = 'style="width:100%;box-sizing:border-box;margin:3px 0;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:12px system-ui"';
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:15px">➕ New 3D character</b>' +
      '<button type="button" data-c="ld-cancel" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>' +
      '<div style="opacity:.75;font-size:11px;margin-bottom:6px">' + esc(ls.fileName) + '</div>';
    if (ls.stage === "reading") return h + '<div style="padding:16px 0;text-align:center">⏳ Reading the model…</div>';
    if (ls.stage === "error") return h + '<div style="color:#ff9a9a;margin:8px 0">⚠ ' + esc(ls.err) + '</div>' + bigBtn("ld-cancel", "Close", "#444");
    if (ls.stage === "adding") return h + '<div style="padding:16px 0;text-align:center">⏳ Rigging and dressing…</div>';
    var na = ls.src.userData.nativeAnim;
    h += '<div style="background:rgba(255,255,255,.06);border-radius:10px;padding:7px 9px;margin-bottom:6px;font-size:12px">' +
      (na && ls.joints ? "✅ Rigged model: its own skeleton (" + na.bones.length + " bones) and skin weights are used as they are." +
        (na.clips.length ? " " + na.clips.length + " animation" + (na.clips.length > 1 ? "s" : "") + "." : " No animations in the file: the game's own are used.")
        : "🦴 No skeleton the game can read: it will be auto-rigged. Fix bones and weights any time in 🎛 Studios → Re-Rig.") + '</div>';
    h += '<input id="ld-name" placeholder="Name" maxlength="20" value="' + esc(ls.name) + '" ' + inp + '>' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:12px;margin:3px 0">Height <input id="ld-h" type="number" min="0.5" max="2.4" step="0.01" value="' + ls.height.toFixed(2) + '" style="width:72px;padding:4px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff"> m</label>' +
      '<label style="display:flex;align-items:center;gap:6px;font-size:12px;margin:3px 0"><input id="ld-bare" type="checkbox"' + (ls.bare ? " checked" : "") + '> Bare body: the wardrobe dresses them</label>';
    if (na && na.clips.length) h += clipTable(na, ls.map);
    if (ls.pad && LVS.FightPad) h += LVS.FightPad.table(na ? na.clips : [], ls.pad);
    h += '<div style="display:flex;gap:6px;margin-top:10px">' + bigBtn("ld-add", "Add to the city", "#5ce1ff", "#111") + bigBtn("ld-play", "Add & play", "linear-gradient(90deg,#ff3e8a,#ff8a3d)") + '</div>';
    return h;
  }
  function bigBtn(c, label, bg, col) {
    return '<button type="button" data-c="' + c + '" style="flex:1;padding:9px;border-radius:14px;border:none;background:' + bg + ';color:' + (col || "#fff") + ';font:700 12px system-ui;cursor:pointer">' + label + '</button>';
  }
  // the animations of a character already in the city
  var animFor = null;
  function animView() {
    var id = animFor, src = srcOf(id), na = src && src.userData.nativeAnim;
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:15px">🎞 ' + esc(recs[id] ? recs[id].name : "") + '\'s animations</b>' +
      '<button type="button" data-c="an-close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>';
    var AS = LVS.AnimSet ? '<div style="font-weight:700;margin:2px 0">🎞 When you play ' + esc(recs[id] ? recs[id].name : "them") + '</div>' + LVS.AnimSet.view("cast:" + id, BTN) +
      '<div style="border-top:1px solid rgba(255,255,255,.15);margin:10px 0 6px"></div>' : '';
    h += AS;
    if (!na || !na.clips.length) return h + '<div style="opacity:.8;font-size:12px">This character has no animations of its own (its own clip slots and fight buttons need some).</div>';
    h += '<div style="font-weight:700;margin:2px 0 4px">🦴 Its own clips: slots and fight buttons</div>';
    var map = animFor && animMap ? animMap : (animMap = Object.assign({}, na.clipMap || LVS.NativeAnim.guess(na)));
    if (!animPad && LVS.FightPad) animPad = LVS.FightPad.mapFor(id, na.clips);
    return h + clipTable(na, map) + (animPad ? LVS.FightPad.table(na.clips, animPad) : '') + '<div style="display:flex;gap:6px;margin-top:10px">' + bigBtn("an-save", "Save", "#5ce1ff", "#111") + '</div>';
  }
  var animMap = null, animPad = null;
  function saveAnims() {
    var id = animFor, src = srcOf(id), na = src && src.userData.nativeAnim;
    if (!na) return;
    readClipForm(animMap);
    if (animPad && LVS.FightPad) { LVS.FightPad.save(id, LVS.FightPad.read(panel, animPad)); LVS.FightPad.sync(); }
    na.clipMap = Object.assign({}, animMap);
    setClipMap(id, na.clipMap);
    LVS.NativeAnim.remap(rigOf(id));
    if (LVS.Actions) LVS.Actions.refresh();
    animFor = null; animMap = null; animPad = null;
    toast("Animations and fight buttons saved");
    renderPanel();
  }

  /* ---------------- 🏠 a 3D character moves into the city (js/06p-society.js) ----------------
     A new citizen with a home of their own, a new member of a family, or
     someone who takes a resident's place for good (a lasting swap). */
  var moveFor = null;
  function moveView() {
    var P = POP(), r = recs[moveFor], S = LVS.Society; if (!P || !r || !S) { moveFor = null; return ""; }
    var inp = 'style="padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:12px system-ui;box-sizing:border-box"';
    var free = P.freeHomes().length;
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:15px">🏠 ' + esc(r.name) + ' moves into the city</b>' +
      '<button type="button" data-c="mv-close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12px">Name <input id="mv-name" value="' + esc(r.name) + '" maxlength="20" ' + inp + ' size="10"> Surname <input id="mv-sur" placeholder="(family\'s)" maxlength="20" ' + inp + ' size="9"></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12px;margin-top:6px">Age <input id="mv-age" type="number" min="1" max="99" value="28" ' + inp + ' style="width:60px"> ' +
      '<select id="mv-g" ' + inp + '><option value="woman">Female</option><option value="man">Male</option></select>' +
      '<span style="opacity:.6;font-size:11px">under 18 = a child · 60+ = an elder</span></div>' +
      '<div style="margin-top:8px;font-size:12px"><b>Where they live</b></div><select id="mv-where" ' + inp + ' style="width:100%;margin-top:3px">' +
      '<option value="new"' + (free ? '' : ' disabled') + '>🏠 A home of their own (' + free + ' empty)</option>' +
      P.families().map(function (f) { return '<option value="' + f.id + '">👪 Join the ' + esc(f.surname) + ' family (' + f.members.length + ')</option>'; }).join("") + '</select>' +
      '<div style="font-size:12px;margin-top:5px">In the family, as <select id="mv-as" ' + inp + '><option value="relative">a relative (brother, sister, cousin)</option><option value="child">a son or daughter</option>' +
      '<option value="spouse">husband or wife (if one grown-up is single)</option><option value="parent">a grandparent (60+)</option></select></div>' +
      '<div style="margin-top:8px;font-size:12px"><b>Job</b> <select id="mv-job" ' + inp + '><option value="">none</option>' +
      S.jobs().map(function (j) { return '<option value="' + j.id + '">' + esc((j.icon || "") + " " + j.name) + '</option>'; }).join("") + '</select> <span style="opacity:.6;font-size:11px">(make jobs in 🏛 Society)</span></div>' +
      '<div style="opacity:.7;font-size:11px;margin-top:6px">' + (LVS.Brain && LVS.Brain.on() ? "🤖 Their AI mind gives them a personality, likes and a dream." : "Turn on 🤖 AI minds to give them a personality of their own.") +
      ' A child always lives with a family, and every child rule holds for them.</div>' +
      bigBtn("mv-go", "🏠 Move in", "#5ce1ff", "#111").replace("flex:1;", "width:100%;margin-top:8px;") +
      '<div style="margin-top:12px;border-top:1px solid rgba(255,255,255,.15);padding-top:8px;font-size:12px"><b>…or take a resident\'s place for good</b><br><select id="mv-repl" ' + inp + ' style="width:100%;margin-top:3px"><option value="">—</option>' +
      P.all().filter(function (R) { return !R.played && !R.bodyOf; }).map(function (R) { return '<option value="' + R.id + '">' + esc(R.name) + (R.role === "kid" ? " (child)" : "") + '</option>'; }).join("") + '</select>' +
      '<div style="opacity:.65;font-size:11px;margin-top:3px">They live that person\'s life — family, home, job, memories — in ' + esc(r.name) + '\'s body, and stay so on the next visit. ↩ Own body in their card undoes it.</div></div>';
    return h;
  }
  function moveIn() {
    var id = moveFor, q = function (s) { return panel.querySelector(s); }, P = POP();
    if (!id || !P) return;
    var repl = q("#mv-repl").value;
    if (repl) {
      var RR = residentById(repl);
      if (RR && swapFromPicker(RR, id)) { moveFor = null; renderPanel(); toast("🏠 " + recs[id].name + " now lives " + RR.first + "'s life", 2600); }
      return;
    }
    var where = q("#mv-where").value, R = LVS.Society.addCitizen({ first: q("#mv-name").value.trim() || recs[id].name, surname: q("#mv-sur").value.trim(), age: +q("#mv-age").value,
      kind: q("#mv-g").value, famId: where === "new" ? null : where, famRole: q("#mv-as").value, job: q("#mv-job").value });
    if (!R) return;
    moveFor = null; renderPanel();
    toast("🏠 " + R.name + " moved in at " + R.family.home.label, 2600);
    // into the character's body as soon as theirs has arrived
    var tries = 0, t = setInterval(function () {
      if (R.gone || ++tries > 120) { clearInterval(t); return; }
      if (!R.root) return;
      clearInterval(t);
      if (recs[id] && recs[id].ped && !recs[id].ped.off && recs[id].ped.cust) swap(R, id);
      else if (id === active && !st.player.resident) { swapFromPicker(R, id); }
    }, 500);
  }

  /* ---------------- the panel ---------------- */
  var BTN = "padding:5px 10px;border-radius:13px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.06);color:#fff;font:600 12px system-ui;cursor:pointer;";
  var openRes = null, swapPick = false, fileInp = null, asOpen = null, asAll = false;
  function asAllView() {
    return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:15px">🎞 Everyone\'s animations</b>' +
      '<button type="button" data-c="as-close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>' +
      '<div style="opacity:.7;font-size:11px">Every grown-up resident. 🛡 Children, toddlers and babies always keep the game\'s own animations.</div>' + LVS.AnimSet.view("all", BTN);
  }
  function showPanel() {
    makeButton();
    if (!panel) {
      panel = document.createElement("div");
      panel.id = "cast-panel";
      panel.style.cssText = "position:fixed;top:12px;right:12px;width:min(360px,94vw);max-height:calc(100vh - 24px);overflow:auto;z-index:2002;background:rgba(18,16,28,0.95);" +
        "color:#fff;border:1px solid rgba(255,255,255,0.18);border-radius:16px;padding:12px;font:13px system-ui;display:none;box-sizing:border-box;";
      document.body.appendChild(panel);
      panel.addEventListener("click", onPanelClick);
      // no redraw under a finger: a tap that lands mid-redraw would be lost
      ["pointerdown", "touchstart", "wheel", "scroll"].forEach(function (ev) { panel.addEventListener(ev, function () { touchedAt = Date.now(); }, { passive: true }); });
      panel.addEventListener("change", function (e) {
        if (e.target.matches("select[data-aslot]") && LVS.AnimSet) { LVS.AnimSet.onChange(e.target); renderPanel(true); return; }
        if (e.target.matches("select[data-slot]")) { if (loadState) readLoadForm(); else if (animMap) readClipForm(animMap); renderPanel(true); }
        if (e.target.matches("select[data-pad-slot]") && LVS.FightPad) { if (loadState && loadState.pad) LVS.FightPad.read(panel, loadState.pad); else if (animPad) LVS.FightPad.read(panel, animPad); }
      });
    }
    panel.style.display = "block";
    if (!panelTimer) panelTimer = setInterval(function () {
      if (!panel || panel.style.display === "none") { clearInterval(panelTimer); panelTimer = 0; return; }
      var typing = document.activeElement && panel.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) ||
        (LVS.Brain && LVS.Brain.editing && LVS.Brain.editing());        // ✏️ a mind open for editing keeps what you typed
      if (!loadState && !animFor && !moveFor && !asAll && !asOpen && !typing && Date.now() - touchedAt > 3000) renderPanel(false, true);      // distances, what people are doing
    }, 1000);
  }
  var panelTimer = 0, touchedAt = 0, lastHtml = "";
  function pickFile() {
    if (!fileInp) {
      fileInp = document.createElement("input"); fileInp.type = "file"; fileInp.accept = ".glb,.gltf,.fbx,.obj"; fileInp.style.display = "none";
      document.body.appendChild(fileInp);
      fileInp.onchange = function () {
        var f = fileInp.files && fileInp.files[0]; if (!f) return;
        openLoad({ file: f, inputEl: fileInp });
      };
    }
    fileInp.click();
  }
  function onPanelClick(e) {
    var b = e.target.closest("[data-c]"); if (!b) return;
    var c = b.dataset.c, P = LVS.Population;
    if (c === "close") { panel.style.display = "none"; return; }
    if (c === "ld-file") { pickFile(); return; }
    if (c === "ld-url") { var u = prompt("Link to a .glb, .gltf, .fbx or .obj model:", "https://"); if (u && /^https?:\/\/.+/i.test(u.trim())) openLoad({ url: u.trim() }); return; }
    if (c === "ld-cancel") { cancelLoad(); return; }
    if (c === "ld-add") { finishLoad(false); return; }
    if (c === "ld-play") { finishLoad(true); return; }
    if (c === "an-close") { animFor = null; animMap = null; animPad = null; renderPanel(); return; }
    if (c === "an-save") { saveAnims(); return; }
    if (c === "as-all") { asAll = true; renderPanel(); return; }
    if (c === "as-close") { asAll = false; renderPanel(); return; }
    if (c === "as-reset" && LVS.AnimSet) { LVS.AnimSet.reset(b.dataset.aw); renderPanel(); return; }
    if (c === "movein") { moveFor = b.dataset.id; renderPanel(); return; }
    if (c === "mv-close") { moveFor = null; renderPanel(); return; }
    if (c === "mv-go") { moveIn(); return; }
    if (c === "anims") { animFor = b.dataset.id; animMap = null; animPad = null; renderPanel(); return; }
    if (c === "retry") { var dd = DEFS.filter(function (x) { return x.id === b.dataset.id; })[0]; if (dd) tryLoad(dd); return; }
    if (c === "rm") { if (confirm("Remove " + recs[b.dataset.id].name + " from the city?")) removeCharacter(b.dataset.id); return; }
    if (c === "play") { if (playAs(b.dataset.id)) panel.style.display = "none"; return; }
    if (c === "speed" && P) { P.clock.speed = +b.dataset.v; renderPanel(); return; }
    if (c === "rel" && LVS.Relations) { LVS.Relations.openIn(panel); return; }
    if (c === "voices" && LVS.Talk) { LVS.Talk.cycleVoices(); renderPanel(); return; }
    var R = b.dataset.r ? residentById(b.dataset.r) : null;
    if (/^ai-/.test(c) && LVS.Brain && LVS.Brain.onClick(c, R, panel, function () { renderPanel(); }, b)) return;   // 🤖 (js/06k-brain.js)
    if (c === "res") {
      openRes = openRes === b.dataset.r ? null : b.dataset.r; swapPick = false; renderPanel();
      if (openRes && R && LVS.Brain && R.brain) LVS.Brain.meet(R).then(function () { renderPanel(); });   // today's plan
      return;
    }
    if (!R) return;
    if (c === "watch") { watch(R); if (LVS.Brain) LVS.Brain.meet(R); return; }
    if (c === "as-res") { asOpen = asOpen === R.id ? null : R.id; renderPanel(); return; }
    if (c === "approach") { approach(R); panel.style.display = "none"; return; }
    if (c === "rplay") { if (playResident(R)) panel.style.display = "none"; return; }
    if (c === "swap") { swapPick = !swapPick; renderPanel(); return; }
    if (c === "swapto") { swapFromPicker(R, b.dataset.id); swapPick = false; renderPanel(); return; }
    if (c === "unswap") { unswap(R); return; }
    if (c === "unown") { forgetOwn(R); return; }
  }
  function makeButton() {
    if (btn) return;
    btn = document.createElement("button");
    btn.id = "btn-cast"; btn.type = "button"; btn.textContent = "👥 Cast";
    btn.style.cssText = "background:rgba(27,30,39,0.85);color:#fff;border:1px solid rgba(255,255,255,0.25);border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    btn.onclick = function () {
      if (panel && panel.style.display !== "none") { panel.style.display = "none"; return; }
      showPanel(); renderPanel();
    };
    LVS.State.sideButton(btn, 3);
  }
  var ICON = { man: "👨", woman: "👩", boy: "👦", girl: "👧" };
  function who(R) { return R.role === "elder" ? (R.kind === "man" ? "👴" : "👵") : ICON[R.kind]; }
  function renderPanel(keepForm, timed) {
    if (!panel || panel.style.display === "none") return;
    if (loadState) { if (!keepForm) readLoadForm(); var sc0 = panel.scrollTop; panel.innerHTML = loadView(); panel.scrollTop = sc0; return; }
    if (animFor) { var sc1 = panel.scrollTop; panel.innerHTML = animView(); panel.scrollTop = sc1; return; }
    if (asAll && LVS.AnimSet) { var sc3 = panel.scrollTop; panel.innerHTML = asAllView(); panel.scrollTop = sc3; return; }
    if (moveFor) { if (!keepForm) { var sc2 = panel.scrollTop; panel.innerHTML = moveView(); panel.scrollTop = sc2; } return; }
    if (LVS.Relations && LVS.Relations.isOpen()) { if (!timed) LVS.Relations.openIn(panel); return; }      // 💞 (js/06o-relations.js)
    var p = st.player, P = POP(), sc = panel.scrollTop;
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
      '<b style="font-size:15px">👥 Cast</b><button type="button" data-c="close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>';
    // --- 3D characters
    h += '<div style="font-weight:700;margin:4px 0 2px">🎭 3D characters</div>' +
      '<div style="opacity:.65;font-size:11px;margin-bottom:4px">They roam the city freely. Play as anyone; the one you leave roams on.</div>';
    order.forEach(function (id) {
      var r = recs[id]; if (!r) return;
      var me = id === active && !p.resident, ped = r.ped, src = srcOf(id), na = src && src.userData.nativeAnim;
      var where = me ? "you" : r.inResident ? "living as " + esc(r.inResident.first) : (ped && !ped.off ? Math.round(Math.hypot(ped.x - p.x, ped.z - p.z)) + " m" : "…");
      h += '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 0;border-top:1px solid rgba(255,255,255,.08)">' +
        '<span style="min-width:0"><b>' + esc(r.name) + '</b> <span style="opacity:.6;font-size:11px">' + where + (na && na.clips.length ? " · 🎞 " + na.clips.length : "") + '</span></span><span style="white-space:nowrap">' +
        '<button type="button" data-c="anims" data-id="' + id + '" title="Animations" style="' + BTN + 'margin-right:4px">🎞' + (LVS.AnimSet && LVS.AnimSet.count("cast:" + id) ? "•" : "") + '</button>' +
        (r.added && !me ? '<button type="button" data-c="rm" data-id="' + id + '" title="Remove" style="' + BTN + 'margin-right:4px">🗑</button>' : '') +
        (!me && !r.inResident && LVS.Society && POP() ? '<button type="button" data-c="movein" data-id="' + id + '" title="Move into the city: a home, a family, a job" style="' + BTN + 'margin-right:4px">🏠</button>' : '') +
        (me ? '<span style="color:#5ce1ff;font-weight:700">Playing</span>'
          : '<button type="button" data-c="play" data-id="' + id + '" style="' + BTN + 'border:none;background:linear-gradient(90deg,#ff3e8a,#ff8a3d)"' + (r.inResident ? " disabled" : "") + '>Play</button>') +
        '</span></div>';
    });
    DEFS.forEach(function (def) {
      var stt = status[def.id]; if (!stt || recs[def.id]) return;
      var failed = stt.indexOf("failed") === 0;
      if (stt === "ondemand") {
        h += '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 0;border-top:1px solid rgba(255,255,255,.08)">' +
          '<span style="min-width:0"><b>' + def.name + '</b> <span style="opacity:.6;font-size:11px">full rig · 75 moves · face keys · hair: bald, bun, ponytail, open (💇 Hair Studio)</span></span>' +
          '<button type="button" data-c="retry" data-id="' + def.id + '" style="' + BTN + '">Load</button></div>';
        return;
      }
      h += '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-top:1px solid rgba(255,255,255,.08)">' +
        '<span><b>' + def.name + '</b> <span style="opacity:.6;font-size:11px">' + (failed ? "⚠ couldn't load" : stt === "loading" ? "⏳ loading…" : "waiting…") + '</span></span>' +
        (failed ? '<button type="button" data-c="retry" data-id="' + def.id + '" style="' + BTN + '">Retry</button>' : '') + '</div>';
    });
    h += '<div style="display:flex;gap:6px;margin:6px 0 4px">' +
      '<button type="button" data-c="ld-file" style="' + BTN + 'flex:1;padding:8px;background:#5ce1ff;color:#111;border:none">➕ Load 3D</button>' +
      '<button type="button" data-c="ld-url" style="' + BTN + 'flex:1;padding:8px">🔗 From URL</button></div>' +
      '<div style="opacity:.55;font-size:10px;margin-bottom:6px">.glb · .gltf · .fbx · .obj — rigged models (Mixamo, Meshy) keep their own rig, weights and animations.</div>';
    // --- residents
    h += '<div style="font-weight:700;margin:10px 0 2px;border-top:1px solid rgba(255,255,255,.2);padding-top:8px">🏘 City residents</div>';
    if (!P) h += '<div style="opacity:.7;padding:6px 0">⏳ The families are on their way…</div>';
    else {
      var fams = P.families(), res = P.all(), home = 0, work = 0, out = 0;
      res.forEach(function (R) { if (R.act === "work" && R.state === "stay") work++; else if (R.inside && R.inside === R.family.home.building) home++; else out++; });
      h += '<div style="opacity:.65;font-size:11px;margin-bottom:4px">They live by a daily routine. Tap someone to see what they\'re doing, then Watch, Play their day, or Swap their body for a 3D character\'s.</div>' +
        (LVS.Relations ? '<button type="button" data-c="rel" style="' + BTN + 'width:100%;margin:2px 0 6px;padding:8px;border:none;background:linear-gradient(90deg,#ff6fa8,#9b8cff)">💞 Relations — how two people feel about each other</button>' : '') +
        (LVS.AnimSet ? '<button type="button" data-c="as-all" style="' + BTN + 'width:100%;margin:0 0 6px;padding:7px">🎞 Everyone\'s animations' + (LVS.AnimSet.count("all") ? " • " + LVS.AnimSet.count("all") + " set" : "") + '</button>' : '') +
        (LVS.Brain ? LVS.Brain.settingsHtml(BTN) : '') +
        '<div style="margin-bottom:5px;font-size:12px">🕰 ' + P.clockText() + ' · Day ' + P.clock.day + ' ' + [1, 5, 20, 60].map(function (v) {
          return '<button type="button" data-c="speed" data-v="' + v + '" style="margin-left:2px;border-radius:9px;border:1px solid rgba(255,255,255,.3);cursor:pointer;padding:1px 6px;color:#fff;font:11px system-ui;background:' + (P.clock.speed === v ? '#c0567a' : 'rgba(255,255,255,.08)') + '">×' + v + '</button>';
        }).join('') + '</div>' +
        (LVS.Talk ? '<div style="margin-bottom:5px;font-size:11px"><button type="button" data-c="voices" style="' + BTN + 'padding:2px 8px;font-weight:400">' + LVS.Talk.voiceLabel() + '</button> <span style="opacity:.6">walk up to anyone and press T to talk</span></div>' : '') +
        '<div style="opacity:.7;font-size:11px;margin-bottom:4px">' + res.length + ' residents · ' + fams.length + ' families · ' + home + ' at home · ' + work + ' at work · ' + out + ' out</div>';
      fams.forEach(function (f) {
        h += '<div style="border-top:1px solid rgba(255,255,255,.1);padding:4px 0 2px"><b>The ' + esc(f.surname) + ' family</b> <span style="opacity:.55;font-size:11px">· ' + esc(f.home.label) + ' · ' + Math.round(Math.hypot(f.home.x - p.x, f.home.z - p.z)) + ' m</span></div>';
        f.members.forEach(function (R) {
          var open = openRes === R.id, body = R.bodyOf ? recs[R.bodyOf] : null;
          h += '<div data-c="res" data-r="' + R.id + '" style="padding:4px 6px;margin:1px 0;border-radius:8px;cursor:pointer;background:' + (open ? "rgba(92,225,255,.12)" : "transparent") + '">' +
            who(R) + ' ' + esc(R.first) + (R.job ? ' <span style="color:#ffd27a;font-size:11px">(' + R.job.kind + ')</span>' : '') +
            (R.played ? ' <span style="color:#5ce1ff;font-weight:700;font-size:11px">· you</span>' : '') +
            (body ? ' <span style="color:#c9a7ff;font-size:11px">· in ' + esc(body.name) + '\'s body</span>' : '') +
            (R.personal && !body ? ' <span style="color:#ffb3d9;font-size:11px">· own look</span>' : '') +
            ' — <span style="opacity:.7;font-size:12px">' + esc(R.doing) + '</span></div>';
          if (!open) return;
          var d = Math.round(Math.hypot(R.x - p.x, R.z - p.z));
          h += '<div style="margin:2px 0 6px 22px;font-size:12px"><div style="opacity:.8;margin-bottom:4px">' + esc(R.name) + ' · ' + (R.role === "kid" ? "child" : R.role) +
            (R.job ? ' · ' + R.job.kind : '') + ' · ' + d + ' m away</div>';
          if (R.played) h += '<div style="color:#5ce1ff;margin-bottom:4px">You are living ' + esc(R.first) + '\'s day.</div>';
          {
            h += '<div style="display:flex;gap:5px;flex-wrap:wrap">' +
              (R.played ? '' : '<button type="button" data-c="watch" data-r="' + R.id + '" style="' + BTN + '">👁 Watch</button>' +
              '<button type="button" data-c="rplay" data-r="' + R.id + '" style="' + BTN + 'border:none;background:linear-gradient(90deg,#ff3e8a,#ff8a3d)">🎮 Play</button>' +
              '<button type="button" data-c="approach" data-r="' + R.id + '" style="' + BTN + '" title="Your character walks over to ' + esc(R.first) + '">🚶 Approach</button>') +
              '<button type="button" data-c="swap" data-r="' + R.id + '" style="' + BTN + (swapPick ? 'background:rgba(201,167,255,.3);' : '') + '">🔁 Swap</button>' +
              (R.bodyOf ? '<button type="button" data-c="unswap" data-r="' + R.id + '" style="' + BTN + '">↩ Own body</button>' : '') +
              (R.personal && !R.bodyOf && !R.played ? '<button type="button" data-c="unown" data-r="' + R.id + '" style="' + BTN + '" title="Back to the shared body, rig and clothes">↺ Reset look</button>' : '') + '</div>';
            // 🎞 their animations (js/06w-animset.js) — 🛡 never for a child
            if (LVS.AnimSet && !LVS.AnimSet.isChild(R)) {
              var an = asOpen === R.id, nset = LVS.AnimSet.count("res:" + R.id);
              h += '<button type="button" data-c="as-res" data-r="' + R.id + '" style="' + BTN + 'margin-top:5px;width:100%;' + (an ? 'background:rgba(92,225,255,.22);' : '') + '">🎞 Animations' + (nset ? " • " + nset + " set" : "") + (an ? " ▴" : " ▾") + '</button>';
              if (an) h += '<div style="margin:4px 0 2px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,.04)">' + LVS.AnimSet.view("res:" + R.id, BTN) +
                (R.played ? '<div style="font-weight:700;margin:8px 0 2px">🎮 When you play ' + esc(R.first) + '</div>' + LVS.AnimSet.view("play:" + R.id, BTN) : '') + '</div>';
            }
            if (LVS.Brain) h += LVS.Brain.residentHtml(R, BTN);
            if (swapPick) {
              // every 3D character: the one you play (you go on as the resident,
              // in that body), ones in other residents (they move over)
              var all = order.filter(function (id) { var r = recs[id]; return r && r.inResident !== R; });
              h += '<div style="margin-top:5px;font-size:11px;opacity:.8">Live ' + esc(R.first) + '\'s day in the body of:</div><div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:3px">' +
                (all.length ? all.map(function (id) {
                  var r = recs[id], you = id === active && !p.resident, ready = you || r.inResident || (r.ped && !r.ped.off && r.ped.cust);
                  var note = you ? " (you: become " + R.first + ")" : r.inResident ? " (now in " + r.inResident.first + ")" : ready ? "" : " (not in the city yet)";
                  return '<button type="button" data-c="swapto" data-r="' + R.id + '" data-id="' + id + '" style="' + BTN + (ready ? "" : "opacity:.45;") + '"' + (ready ? "" : " disabled") + '>' +
                    esc(r.name) + '<span style="opacity:.65;font-weight:400">' + esc(note) + '</span></button>';
                }).join("")
                  : '<span style="opacity:.7">No 3D character loaded yet: ➕ Load 3D above.</span>') + '</div>';
            }
          }
          h += '</div>';
        });
        // 👶 babies and toddlers (js/06q-ages.js): not residents you can play or swap
        if (LVS.Ages) LVS.Ages.babiesOf(f).forEach(function (B) {
          h += '<div style="padding:3px 6px;margin:1px 0;opacity:.92">' + (B.toddler ? '🧒' : '👶') + ' ' + esc(B.name) +
            ' <span style="opacity:.6;font-size:11px">(' + B.ageText + ')</span> — <span style="opacity:.7;font-size:12px">' + esc(B.doing) + '</span></div>';
        });
      });
    }
    if (timed && h === lastHtml) return;
    lastHtml = h;
    panel.innerHTML = h;
    panel.scrollTop = sc;
  }

  // swaps from the last visit wait for the residents to arrive
  setInterval(function () {
    if (!started || !POP()) return;
    if (!reapplyOwn.done) reapplyOwn.done = reapplyOwn();
    if (!reapplySwaps.done) reapplySwaps.done = reapplySwaps();
  }, 2000);

  return { rigOf: rigOf, approach: approach, start: start, update: update, onlookers: onlookers, playAs: playAs, playResident: playResident, watch: watch, stopWatch: stopWatch, followed: followed, swap: swap, unswap: unswap,
    openLoad: openLoad, addCharacter: addCharacter, removeCharacter: removeCharacter, animate: animate, wander: wander, playerPose: playerPose,
    active: function () { return active; }, recs: recs, needsOwnBody: needsOwnBody, ensureOwnBody: ensureOwnBody, playerRebuilt: playerRebuilt,
    giveOwnBody: giveOwnBody, forgetOwn: forgetOwn, open: function () { showPanel(); renderPanel(); },
    closeRelations: function () { lastHtml = ""; renderPanel(); } };
})();
