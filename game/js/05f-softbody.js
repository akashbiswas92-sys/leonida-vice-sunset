/* =========================================================================
   LVS.SoftBody — soft, bouncy, firm, stiff or curvable body parts
   (🎛 Studios → 🫧 Soft Body, or the 🫧 button in the Rig Studio)

   - a part is a soft region of the skin: the chest, the bottom, the belly,
     the thighs, or a spot you place yourself (height, side, front/back, size)
   - each region carries a spring: when the body moves (walking, running,
     landing, turning, a hit) the flesh lags, overshoots and settles,
     softly or bouncily or hardly at all, depending on its feel
   - a part can change shape during an event: breathing, walking, running,
     jumping, a hit or a fight (swell or tighten by up to -40% / +60%)
   - it runs on the GPU: every skinned mesh of the character (the body and
     the clothes fitted to it) weighs each vertex by its rest position in the
     shader (no extra vertex attributes) and moves the skin after skinning, so clothes move with it
   - adult women (the hero, the cast and grown-up resident women) get a soft,
     bouncy chest and bottom by default. CHILDREN NEVER DO: a child's body
     (a resident child, or anyone played as one) gets no soft parts at all,
     and the panel offers none.
   - saved on this device (localStorage "lvs-soft"), one setting per
     character (each cast member, the hero, resident women share one)
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.SoftBody = (function () {
  var st = null, KEY = "lvs-soft", NS = 9;
  // regions: height from the feet and sideways offset as fractions of the body's height;
  // side: which surface the soft flesh sits under (front, back, or the middle of the limb)
  var REG = {
    chestL: { y: 0.722, x: 0.054, side: 1, r: 0.056 }, chestR: { y: 0.722, x: -0.054, side: 1, r: 0.056 },
    buttL: { y: 0.49, x: 0.048, side: -1, r: 0.066 }, buttR: { y: 0.49, x: -0.048, side: -1, r: 0.066 },
    belly: { y: 0.6, x: 0, side: 1, r: 0.068 },
    thighL: { y: 0.4, x: 0.055, side: 0, r: 0.06 }, thighR: { y: 0.4, x: -0.055, side: 0, r: 0.06 },
    spotL: null, spotR: null
  };
  var SLOT = { chestL: 0, chestR: 1, buttL: 2, buttR: 3, belly: 4, thighL: 5, thighR: 6, spotL: 7, spotR: 8 };
  var GROUPS = [
    { id: "chest", name: "Chest", regs: ["chestL", "chestR"], adultOnly: true },
    { id: "butt", name: "Bottom", regs: ["buttL", "buttR"], adultOnly: true },
    { id: "belly", name: "Belly", regs: ["belly"] },
    { id: "thighs", name: "Thighs", regs: ["thighL", "thighR"] },
    { id: "spot", name: "Your own spot", regs: ["spotL", "spotR"], custom: true }
  ];
  // k: spring stiffness, c: damping, m: how much the movement throws it, max: furthest it goes (x height)
  var FEEL = {
    off: null,
    soft: { k: 55, c: 4.0, m: 0.55, max: 0.026, label: "Soft" },
    bouncy: { k: 75, c: 1.6, m: 0.65, max: 0.032, label: "Bouncy" },
    firm: { k: 170, c: 9, m: 0.3, max: 0.01, label: "Firm" },
    stiff: { k: 650, c: 48, m: 0.08, max: 0.0035, label: "Stiff" },
    curvable: { k: 28, c: 3.0, m: 0.9, max: 0.046, label: "Curvable" }
  };
  var EVENTS = { none: "No change", breath: "Breathing", walk: "Walking", run: "Running", jump: "Jumping / landing", hit: "A hit or a fight",
    // 💞 a feeling this person holds towards someone nearby (js/06o-relations.js) — grown-up bodies only, like all soft parts
    rel_happy: "💞 Feels happy with someone", rel_anger: "💞 Feels angry with someone", rel_love: "💞 Feels love for someone", rel_lust: "💞 Feels attracted to someone", rel_fear: "💞 Feels scared of someone" };
  function defaults(woman) {
    return { on: true, parts: {
      chest: { feel: woman ? "bouncy" : "off", amt: 1, ev: woman ? "breath" : "none", evs: 0.04 },
      butt: { feel: woman ? "soft" : "off", amt: 1, ev: "none", evs: 0 },
      belly: { feel: woman ? "soft" : "off", amt: 0.5, ev: woman ? "breath" : "none", evs: 0.05 },
      thighs: { feel: woman ? "soft" : "off", amt: 0.5, ev: "none", evs: 0 },
      spot: { feel: "off", amt: 1, ev: "none", evs: 0, y: 0.6, x: 0.05, side: 1, r: 0.05, mirror: true }
    } };
  }
  function all() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function cfgFor(who) {
    var c = all()[who.key];
    if (!c) return defaults(who.woman);
    var d = defaults(who.woman);
    Object.keys(d.parts).forEach(function (g) { c.parts[g] = Object.assign({}, d.parts[g], c.parts[g] || {}); });
    return c;
  }
  function saveCfg(who, c) { var a = all(); a[who.key] = c; try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} }

  /* ---------------- who is this body ---------------- */
  // never for a child, whatever body they're in
  function kidR(R) { return !!R && (R.role === "kid" || R.kind === "girl" || R.kind === "boy"); }
  function playerWho() {
    var p = st && st.player; if (!p || !p.rig || p.rig.isProcedural) return null;
    if (p.resident) return kidR(p.resident) ? { kid: true, name: p.resident.name } : { key: "resident:" + p.resident.kind, woman: p.resident.kind === "woman", name: p.resident.name, R: p.resident };
    var id = LVS.Cast && LVS.Cast.active ? LVS.Cast.active() : "hero", rec = LVS.Cast && LVS.Cast.recs ? LVS.Cast.recs[id] : null;
    return { key: "cast:" + id, woman: id === "hero" || !!(rec && rec.def && !rec.def.added && rec.def.id !== undefined), name: rec ? rec.name : "the hero" };
  }

  /* ---------------- the regions on a body ---------------- */
  var v3 = null, v3b = null, m4 = null;
  function tmp() { if (!v3) { v3 = new THREE.Vector3(); v3b = new THREE.Vector3(); m4 = new THREE.Matrix4(); } }
  function skinned(root, skeleton) {
    var out = [];
    root.traverse(function (o) { if (o.isSkinnedMesh && o.skeleton === skeleton && o.geometry && o.geometry.attributes.position) out.push(o); });
    return out;
  }
  function bodyOf(meshes) { var b = null; meshes.forEach(function (m) { if (!m.userData.isCloth && (!b || m.geometry.attributes.position.count > b.geometry.attributes.position.count)) b = m; }); return b || meshes[0]; }
  // in the skeleton's bind space (bindMatrix * geometry position)
  function measure(body) {
    tmp();
    var P = body.geometry.attributes.position, B = body.bindMatrix, n = P.count, minY = 1e9, maxY = -1e9, cx = 0;
    var pts = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) { v3.fromBufferAttribute(P, i).applyMatrix4(B); pts[i * 3] = v3.x; pts[i * 3 + 1] = v3.y; pts[i * 3 + 2] = v3.z; if (v3.y < minY) minY = v3.y; if (v3.y > maxY) maxY = v3.y; cx += v3.x; }
    cx /= n; var H = maxY - minY;
    // which way the body faces: the toes reach further forward than the heels' tops
    var zs = 0, ns = 0, za = 0, na = 0;
    for (i = 0; i < n; i++) { var y = pts[i * 3 + 1] - minY; if (y < 0.012 * H) { zs += pts[i * 3 + 2]; ns++; } else if (y > 0.04 * H && y < 0.075 * H) { za += pts[i * 3 + 2]; na++; } }
    var fwd = ns && na && zs / ns < za / na ? -1 : 1;
    return { pts: pts, n: n, minY: minY, H: H, cx: cx, fwd: fwd };
  }
  // a region's centre and size (bind space), or null
  function place(M, R) {
    var y = M.minY + R.y * M.H, x = M.cx + R.x * M.H, r = R.r * M.H, slab = 0.035 * M.H, best = null, sum = 0, cnt = 0;
    for (var i = 0; i < M.n; i++) {
      var py = M.pts[i * 3 + 1], px = M.pts[i * 3]; if (Math.abs(py - y) > slab || Math.abs(px - x) > slab * 0.8) continue;
      var pz = M.pts[i * 3 + 2] * M.fwd;
      if (R.side === 0) { sum += pz; cnt++; } else if (best === null || (R.side > 0 ? pz > best : pz < best)) best = pz;
    }
    var z;
    if (R.side === 0) { if (!cnt) return null; z = sum / cnt; }
    else { if (best === null) return null; z = best - R.side * r * 0.38; }      // just under the skin, so the surface gets the full movement
    return { c: [x, y, z * M.fwd], r: r, side: R.side, fwd: M.fwd };
  }
  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  // the shader: after skinning, each region's offset and swell
  function patch(mesh, U) {
    var mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material], out = [];
    mats.forEach(function (m) {
      if (!m) { out.push(m); return; }
      if (m.userData.softOwner && m.userData.softOwner !== mesh.uuid) {
        var n = null;
        try { n = m.clone(); n.onBeforeCompile = m.userData.softPrev || function () {}; n.customProgramCacheKey = m.userData.softPrevKey || function () { return ""; }; n.userData = {}; } catch (e) { n = null; }
        if (!n) { out.push(m); return; }
        m = n;
      }
      if (!m.userData.softOwner) {
        var prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
        m.userData.softPrev = prev; m.userData.softPrevKey = prevKey;
        m.onBeforeCompile = function (sh, r) {
          if (prev) prev.call(this, sh, r);
          if (!this.userData.softU) return;            // a copy made elsewhere, on a mesh that isn't soft
          sh.uniforms.uSoftO = this.userData.softU.uSoftO; sh.uniforms.uSoftC = this.userData.softU.uSoftC;
          // no extra vertex attributes (bodies with morph targets have no slots to spare): each
          // vertex's weight comes from its rest position in the skeleton's bind space
          sh.uniforms.uSoftB = this.userData.softU.uSoftB; sh.uniforms.uSoftS = this.userData.softU.uSoftS;
          sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform vec3 uSoftO[9];\nuniform vec4 uSoftC[9];\nuniform vec4 uSoftB[9];\nuniform float uSoftS[9];")
            .replace("#include <skinning_vertex>", "#include <skinning_vertex>\n#ifdef USE_SKINNING\n{ vec3 p0 = transformed; vec3 bp = (bindMatrix * vec4(position, 1.0)).xyz; vec3 add = vec3(0.0);\n" +
              "for (int i = 0; i < 9; i++) { float r = uSoftB[i].w; if (r <= 0.0) continue; vec3 d = bp - uSoftB[i].xyz;\n" +
              "  float e = sqrt(d.x * d.x / 0.8 + d.y * d.y + d.z * d.z / 1.15) / r; if (e >= 1.0) continue;\n" +
              "  float w = smoothstep(0.0, 1.0, (1.0 - e) / 0.55); if (uSoftS[i] != 0.0) w *= smoothstep(0.0, 1.0, (d.z * uSoftS[i] / r + 0.35) / 0.6);\n" +
              "  add += w * (uSoftO[i] + (p0 - uSoftC[i].xyz) * uSoftC[i].w); }\n" +
              "transformed += add; }\n#endif");
        };
        m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : "") + (this.userData.softU ? "|soft" : ""); };
        m.needsUpdate = true;
      }
      m.userData.softOwner = mesh.uuid; m.userData.softU = U;
      out.push(m);
    });
    mesh.material = Array.isArray(mesh.material) ? out : out[0];
    mesh.userData.softDone = U;
  }
  function uniforms() {
    var o = [], c = []; for (var i = 0; i < NS; i++) { o.push(new THREE.Vector3()); c.push(new THREE.Vector4()); }
    var b = [], sd = []; for (i = 0; i < NS; i++) { b.push(new THREE.Vector4()); sd.push(0); }
    return { uSoftO: { value: o }, uSoftC: { value: c }, uSoftB: { value: b }, uSoftS: { value: sd } };
  }

  /* ---------------- a soft body ---------------- */
  var bodies = [];       // { rig, who, cfg, M, regs, spr[], meshes[], body, anchors[], last }
  function sig(cfg) { var g = cfg.parts.spot; return JSON.stringify([cfg.on, g.y, g.x, g.side, g.r, g.mirror, GROUPS.map(function (G) { return cfg.parts[G.id].feel === "off" ? 0 : 1; })]); }
  function regsFor(M, cfg, who) {
    var regs = new Array(NS);
    if (!cfg.on) return regs;
    GROUPS.forEach(function (G) {
      var pt = cfg.parts[G.id]; if (!pt || pt.feel === "off" || !FEEL[pt.feel]) return;
      G.regs.forEach(function (k, j) {
        var R = REG[k];
        if (G.custom) { if (j === 1 && !pt.mirror) return; R = { y: pt.y, x: j === 0 ? pt.x : -pt.x, side: pt.side, r: pt.r }; }
        var g = place(M, R); if (g) { g.group = G.id; regs[SLOT[k]] = g; }
      });
    });
    return regs;
  }
  function attach(rig, who) {
    if (!rig || !rig.skeleton || !rig.root || who.kid) return null;
    tmp();
    var meshes = skinned(rig.root, rig.skeleton); if (!meshes.length) return null;
    var body = bodyOf(meshes), cfg = cfgFor(who), M = body.userData.softM || (body.userData.softM = measure(body));
    var sb = { rig: rig, who: who, cfg: cfg, sig: sig(cfg), M: M, body: body, meshes: [], U: null, spr: [], anchors: [], last: null, t: 0, ev: {}, scan: 0 };
    build(sb);
    rig.softBody = sb;
    bodies.push(sb);
    return sb;
  }
  function build(sb) {
    sb.regs = regsFor(sb.M, sb.cfg, sb.who);
    sb.U = sb.U || uniforms();
    // the anchor of each region: the body's vertex nearest its centre (followed through the skinning)
    var Bi = new THREE.Matrix4().copy(sb.body.bindMatrix).invert ? new THREE.Matrix4().copy(sb.body.bindMatrix).invert() : new THREE.Matrix4().getInverse(sb.body.bindMatrix);
    sb.anchors = sb.regs.map(function (g) {
      if (!g) return -1;
      var best = -1, bd = 1e18, P = sb.M.pts;
      for (var i = 0; i < sb.M.n; i++) { var dx = P[i * 3] - g.c[0], dy = P[i * 3 + 1] - g.c[1], dz = P[i * 3 + 2] - g.c[2], d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; best = i; } }
      return best;
    });
    sb.spr = sb.regs.map(function () { return { p: new THREE.Vector3(), v: new THREE.Vector3(), w: null, wv: new THREE.Vector3(), scale: 0 }; });
    sb.regs.forEach(function (g, i) {
      if (g) sb.U.uSoftB.value[i].set(g.c[0], g.c[1], g.c[2], g.r); else sb.U.uSoftB.value[i].set(0, 0, 0, 0);
      sb.U.uSoftS.value[i] = g ? g.side * g.fwd : 0;
    });
    sb.meshes = [];
    rescan(sb, true);
  }
  function rescan(sb, force) {
    skinned(sb.rig.root, sb.rig.skeleton).forEach(function (m) {
      var mats = Array.isArray(m.material) ? m.material : [m.material];
      if (m.userData.softDone !== sb.U || mats.some(function (q) { return q && q.userData.softU !== sb.U; })) patch(m, sb.U);
      if (sb.meshes.indexOf(m) < 0) sb.meshes.push(m);
    });
    sb.meshes = sb.meshes.filter(function (m) { return m.parent; });
  }
  // a shader this device can't build: take the soft body back off, so the body is drawn as before
  var broken = false;
  function healthy(sb) {
    var R = st.renderer; if (!R || !R.properties) return true;
    var bad = false;
    sb.meshes.forEach(function (m) { (Array.isArray(m.material) ? m.material : [m.material]).forEach(function (q) {
      if (!q || !q.userData.softU) return;
      var pr = R.properties.get(q), prog = pr && (pr.program || pr.currentProgram);
      if (prog && prog.diagnostics && prog.diagnostics.runnable === false) bad = true;
    }); });
    return !bad;
  }
  function strip(sb) {
    sb.meshes.forEach(function (m) { (Array.isArray(m.material) ? m.material : [m.material]).forEach(function (q) { if (q && q.userData.softU) { q.userData.softU = null; q.userData.softOwner = null; q.needsUpdate = true; } }); m.userData.softDone = null; });
  }
  function detach(sb) {
    bodies = bodies.filter(function (b) { return b !== sb; });
    if (sb.U) { sb.U.uSoftO.value.forEach(function (v) { v.set(0, 0, 0); }); sb.U.uSoftC.value.forEach(function (v) { v.set(0, 0, 0, 0); }); }
    if (sb.rig && sb.rig.softBody === sb) sb.rig.softBody = null;
    if (!sb.rig.root.parent || broken) strip(sb);
  }

  /* ---------------- the springs ---------------- */
  var acc3 = null, wp = null, inv = null, a0 = null, a1 = null;
  function step(sb, dt) {
    if (!acc3) { acc3 = new THREE.Vector3(); wp = new THREE.Vector3(); inv = new THREE.Matrix4(); a0 = new THREE.Vector3(); a1 = new THREE.Vector3(); }
    var body = sb.body, H = sb.M.H * Math.abs(body.matrixWorld.elements[5] || 1), cfg = sb.cfg;
    sb.rig.root.updateMatrixWorld(true);
    sb.t += dt;
    // events
    var root = sb.rig.root, rp = root.getWorldPosition(a0), ev = sb.ev;
    if (!ev.last) ev.last = rp.clone();
    var vx = (rp.x - ev.last.x) / dt, vy = (rp.y - ev.last.y) / dt, vz = (rp.z - ev.last.z) / dt, sp = Math.hypot(vx, vz); ev.last.copy(rp);
    ev.sp = (ev.sp || 0) + (Math.min(sp, 12) - (ev.sp || 0)) * Math.min(1, dt * 4);
    var E = {
      none: 0,
      breath: 0.5 + 0.5 * Math.sin(sb.t * 2 * Math.PI * 0.27),
      walk: smooth((ev.sp - 0.4) / 0.8) * (1 - smooth((ev.sp - 3) / 1.2)),
      run: smooth((ev.sp - 2.6) / 1.5),
      jump: Math.min(1, Math.abs(vy) / 3),
      hit: ev.hit || 0
    };
    // feelings: ramp in above the line the part sets (never for a child: they never get here)
    var RR = sb.who && sb.who.R, RL = LVS.Relations, relNow = (sb.relT = (sb.relT || 0) - dt) <= 0;
    if (relNow) sb.relT = 0.5;
    if (RR && RL && !kidR(RR)) ["happy", "anger", "love", "lust", "fear"].forEach(function (k) {
      var used = false; for (var q in cfg.parts) if (cfg.parts[q].ev === "rel_" + k) used = true;
      if (!used) return;
      if (relNow || !ev["f_" + k]) ev["f_" + k] = { v: RL.felt(RR, k, 8) };
      var line = 0.5; for (var q2 in cfg.parts) if (cfg.parts[q2].ev === "rel_" + k && isFinite(cfg.parts[q2].evt)) line = cfg.parts[q2].evt;
      var tgt = smooth((ev["f_" + k].v - line) / 0.2);
      ev["e_" + k] = (ev["e_" + k] || 0) + (tgt - (ev["e_" + k] || 0)) * Math.min(1, dt * 1.5);
      E["rel_" + k] = ev["e_" + k];
    });
    ev.hit = Math.max(0, (ev.hit || 0) - dt * 1.5);
    var n = Math.min(4, Math.max(1, Math.ceil(dt / 0.012))), h = Math.min(dt, 0.05) / n;
    for (var s = 0; s < NS; s++) {
      var g = sb.regs[s], S = sb.spr[s], Uo = sb.U.uSoftO.value[s], Uc = sb.U.uSoftC.value[s];
      if (!g || sb.anchors[s] < 0) { Uo.set(0, 0, 0); Uc.set(0, 0, 0, 0); continue; }
      var pt = cfg.parts[g.group], F = FEEL[pt.feel]; if (!F) { Uo.set(0, 0, 0); Uc.set(0, 0, 0, 0); continue; }
      body.boneTransform(sb.anchors[s], wp); var local = a1.copy(wp); wp.applyMatrix4(body.matrixWorld);
      if (!S.w) { S.w = wp.clone(); S.wv.set(0, 0, 0); }
      var nv = acc3.copy(wp).sub(S.w).divideScalar(Math.max(dt, 1e-3));
      var ax = (nv.x - S.wv.x) / Math.max(dt, 1e-3), ay = (nv.y - S.wv.y) / Math.max(dt, 1e-3), az = (nv.z - S.wv.z) / Math.max(dt, 1e-3);
      S.wv.copy(nv); S.w.copy(wp);
      if (dt > 0.2 || !isFinite(ax)) { S.p.set(0, 0, 0); S.v.set(0, 0, 0); continue; }       // a teleport or a hitch: settle
      var lim = 60; ax = Math.max(-lim, Math.min(lim, ax)); ay = Math.max(-lim, Math.min(lim, ay)); az = Math.max(-lim, Math.min(lim, az));
      var m = F.m * pt.amt, k = F.k, c = F.c;
      if (sb.kick) { S.v.y -= sb.kick * (s % 2 ? 0.95 : 1.05) * m * 1.6; S.v.x += sb.kick * 0.25 * (s % 2 ? -1 : 1) * m; }
      for (var it = 0; it < n; it++) {
        S.v.x += (-k * S.p.x - c * S.v.x - ax * m) * h; S.v.y += (-k * S.p.y - c * S.v.y - ay * m) * h; S.v.z += (-k * S.p.z - c * S.v.z - az * m) * h;
        S.p.x += S.v.x * h; S.p.y += S.v.y * h; S.p.z += S.v.z * h;
      }
      var mx = F.max * H * Math.max(0.3, pt.amt), L = S.p.length(); if (L > mx) { S.p.multiplyScalar(mx / L); S.v.multiplyScalar(0.5); }
      // event: swell or tighten
      var e = E[pt.ev] || 0; S.scale += ((pt.evs || 0) * e - S.scale) * Math.min(1, dt * 6);
      // into the mesh's own space
      inv.copy(body.matrixWorld).invert ? inv.copy(body.matrixWorld).invert() : inv.getInverse(body.matrixWorld);
      a0.copy(wp).add(S.p).applyMatrix4(inv).sub(local);
      Uo.copy(a0); Uc.set(local.x, local.y, local.z, S.scale);
    }
    sb.kick = 0;
  }

  /* ---------------- whose bodies, every second ---------------- */
  var scanT = 0;
  function want() {
    var out = [], p = st.player, cam = st.camera ? st.camera.position : null;
    var w = playerWho(); if (w && !w.kid && p.rig) out.push({ rig: p.rig, who: w });
    // grown-up resident women nearby (never a child)
    var POP = LVS.Population && LVS.Population.ready && LVS.Population.ready() ? LVS.Population : null;
    if (POP && cam) POP.residents().forEach(function (R) {
      if (kidR(R) || R.kind !== "woman" || !R.rig || !R.root || !R.root.visible) return;
      if (R.root.position.distanceTo(cam) > 30) return;
      out.push({ rig: R.rig, who: { key: "resident:woman", woman: true, name: R.name, R: R } });
    });
    // the cast roaming the city
    if (LVS.Cast && LVS.Cast.recs && cam) Object.keys(LVS.Cast.recs).forEach(function (id) {
      var rec = LVS.Cast.recs[id], pe = rec.ped; if (!pe || pe.off || !pe.cust || !pe.cust.rig || pe.cust.rig === p.rig || rec.inResident) return;
      if (!pe.cust.root || pe.cust.root.position.distanceTo(cam) > 30) return;
      out.push({ rig: pe.cust.rig, who: { key: "cast:" + id, woman: !!(rec.def && !rec.def.added), name: rec.name } });
    });
    return out;
  }
  function update(dt) {
    if (!st || !window.THREE) return;
    scanT -= dt;
    if (scanT <= 0) {
      scanT = 1;
      var W = want(), keep = [];
      W.forEach(function (o) {
        var sb = o.rig.softBody;
        if (sb && sb.who.key !== o.who.key) { detach(sb); sb = null; }
        if (broken) return;
        if (!sb) { try { sb = attach(o.rig, o.who); } catch (e) { if (window.console) console.warn("SoftBody:", e); sb = null; } }
        if (sb) { sb.who.R = o.who.R || null; keep.push(sb); try { rescan(sb, false); } catch (e) {} }
      });
      bodies.slice().forEach(function (sb) { if (keep.indexOf(sb) < 0) detach(sb); });
      bodies.slice().forEach(function (sb) {
        if (healthy(sb)) return;
        broken = true; strip(sb); detach(sb);
        if (window.console) console.warn("SoftBody: this device can't build the soft-body shader; turned off");
      });
    }
    var d = Math.min(dt, 0.1);
    bodies.forEach(function (sb) { try { step(sb, d); } catch (e) { if (window.console) console.warn("SoftBody step:", e); detach(sb); } });
  }
  // a hit or a hard landing: the flesh is thrown
  function poke(rig, strength) { if (rig && rig.softBody) { rig.softBody.kick = (strength || 1) * 0.6; rig.softBody.ev.hit = 1; } }
  function reconfigure(key) {
    bodies.slice().forEach(function (sb) { if (sb.who.key === key) { sb.cfg = cfgFor(sb.who); var ns = sig(sb.cfg); if (ns !== sb.sig) { sb.sig = ns; build(sb); } } });
  }

  /* ---------------- the panel ---------------- */
  var panel = null, open = false;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function css() {
    var narrow = window.innerWidth < 700;
    return (narrow ? "position:fixed;left:6px;right:6px;top:6px;max-height:38vh;" : "position:fixed;right:8px;top:8px;bottom:8px;width:330px;") + CSS;
  }
  var CSS = "z-index:4005;overflow:auto;padding:10px 12px 14px;border-radius:16px;" +
    "background:rgba(18,16,28,0.95);border:1px solid rgba(255,255,255,0.18);color:#fff;font:13px system-ui;box-shadow:0 8px 24px rgba(0,0,0,0.5);-webkit-overflow-scrolling:touch;";
  var BTN = "margin:2px;padding:5px 8px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:rgba(60,56,84,0.9);color:#fff;font:600 12px system-ui;cursor:pointer;";
  function render() {
    if (!panel || !open) return;
    var w = playerWho(), h = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><b style="font-size:15px">🫧 Soft Body</b><button data-a="close" style="' + BTN + '">✕</button></div>';
    if (!w) { panel.innerHTML = h + '<div style="opacity:.8">Play a rigged character first (the hero, a cast member, or a resident with a body of their own).</div>'; return; }
    if (w.kid) { panel.innerHTML = h + '<div style="opacity:.85">' + esc(w.name) + " is a child. Children's bodies are never given soft or bouncy parts.</div>"; return; }
    var c = cfgFor(w);
    h += '<div style="opacity:.75;font-size:11px;margin-bottom:6px">' + esc(w.name) + ': how each part of the body moves. Soft and bouncy flesh lags and wobbles as you move; stiff hardly moves; curvable swings and bends the most. A part can also change shape during an event.</div>';
    h += '<button data-a="onoff" style="' + BTN + (c.on ? "background:rgba(39,120,90,0.95)" : "") + '">' + (c.on ? "✔ Soft body ON" : "Soft body OFF") + '</button> <button data-a="kick" style="' + BTN + '">🔔 Shake test</button>';
    GROUPS.forEach(function (G) {
      var pt = c.parts[G.id];
      h += '<div style="margin-top:8px;padding:7px 8px;border-radius:12px;background:rgba(255,255,255,0.06)"><b>' + G.name + "</b><div>" +
        Object.keys(FEEL).map(function (f) { return '<button data-g="' + G.id + '" data-feel="' + f + '" style="' + BTN + (pt.feel === f ? "background:rgba(224,69,123,0.85);" : "") + '">' + (f === "off" ? "Off" : FEEL[f].label) + "</button>"; }).join("") + "</div>";
      if (pt.feel !== "off") {
        h += sl(G.id, "amt", "Amount", pt.amt, 0.2, 2, 0.1, "×") +
          '<div style="font-size:12px;margin-top:3px">Shape change during <select data-g="' + G.id + '" data-k="ev" style="padding:3px;border-radius:6px">' + Object.keys(EVENTS).map(function (e) { return '<option value="' + e + '"' + (pt.ev === e ? " selected" : "") + ">" + EVENTS[e] + "</option>"; }).join("") + "</select></div>" +
          (pt.ev !== "none" ? sl(G.id, "evs", "Swell (+) / tighten (−)", pt.evs, -0.4, 0.6, 0.01, "") : "") +
          (/^rel_/.test(pt.ev) ? sl(G.id, "evt", "When the feeling is above (0–1)", isFinite(pt.evt) ? pt.evt : 0.5, 0, 1, 0.05, "") +
            '<div style="font-size:10px;opacity:.6">Towards anyone within 8 m — set feelings in 👥 Cast → 💞 Relations. ' + (w.R ? "" : "Only residents have feelings: this works while you play a resident.") + "</div>" : "");
        if (G.custom) h += sl(G.id, "y", "Height on the body", pt.y, 0.05, 0.98, 0.005, "") + sl(G.id, "x", "Out to the side", pt.x, 0, 0.2, 0.005, "") + sl(G.id, "r", "Size", pt.r, 0.015, 0.15, 0.005, "") +
          '<div><button data-g="spot" data-side="1" style="' + BTN + (pt.side === 1 ? "background:rgba(224,69,123,0.85);" : "") + '">Front</button><button data-g="spot" data-side="-1" style="' + BTN + (pt.side === -1 ? "background:rgba(224,69,123,0.85);" : "") + '">Back</button><button data-g="spot" data-side="0" style="' + BTN + (pt.side === 0 ? "background:rgba(224,69,123,0.85);" : "") + '">Inside the limb</button>' +
          '<button data-g="spot" data-a="mirror" style="' + BTN + (pt.mirror ? "background:rgba(39,120,90,0.95);" : "") + '">🪞 Both sides</button></div>';
      }
      h += "</div>";
    });
    h += '<div style="margin-top:8px;font-size:11px;opacity:.65">Saved for ' + esc(w.name) + (w.key === "resident:woman" ? " and the other grown-up women of the district" : "") + ".</div>";
    panel.innerHTML = h;
  }
  function sl(g, k, label, v, a, b, s, unit) {
    return '<label style="display:block;font-size:12px;margin-top:3px">' + label + ' <b>' + (+v).toFixed(s < 0.01 ? 3 : 2) + unit + '</b><input type="range" data-g="' + g + '" data-k="' + k + '" min="' + a + '" max="' + b + '" step="' + s + '" value="' + v + '" style="width:100%"></label>';
  }
  function edit(fn) {
    var w = playerWho(); if (!w || w.kid) return;
    var c = cfgFor(w); fn(c); saveCfg(w, c); reconfigure(w.key);
  }
  function onClick(e) {
    var t = e.target.closest("button"); if (!t) return;
    var a = t.dataset.a, g = t.dataset.g;
    if (a === "close") { toggle(false); return; }
    if (a === "onoff") { edit(function (c) { c.on = !c.on; }); render(); return; }
    if (a === "kick") {
      var p = st.player; if (!p.rig) return;
      if (!p.rig.softBody) { if (window.showToast) window.showToast("Soft body is off for this character — pick a feel for a part first"); return; }
      [0, 380, 760].forEach(function (ms) { setTimeout(function () { poke(p.rig, 1.6); }, ms); });          // three little hops
      return;
    }
    if (t.dataset.feel) { edit(function (c) { c.parts[g].feel = t.dataset.feel; }); render(); return; }
    if (t.dataset.side !== undefined && g) { edit(function (c) { c.parts[g].side = +t.dataset.side; }); render(); return; }
    if (a === "mirror") { edit(function (c) { c.parts.spot.mirror = !c.parts.spot.mirror; }); render(); return; }
  }
  function onInput(e) {
    var t = e.target, g = t.dataset.g, k = t.dataset.k; if (!g || !k) return;
    edit(function (c) { c.parts[g][k] = k === "ev" ? t.value : +t.value; });
    if (e.type === "change") render();
    else { var b = t.parentNode.querySelector("b"); if (b) b.textContent = (+t.value).toFixed(+t.step < 0.01 ? 3 : 2) + (k === "amt" ? "×" : ""); }
  }
  function toggle(on) {
    open = on === undefined ? !open : !!on;
    if (open && !panel) {
      panel = document.createElement("div"); panel.id = "soft-studio";
      panel.addEventListener("click", onClick); panel.addEventListener("input", onInput); panel.addEventListener("change", onInput);
      ["pointerdown", "touchstart", "keydown", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      document.body.appendChild(panel);
    }
    if (panel) { panel.style.cssText = css(); panel.style.display = open ? "block" : "none"; }
    if (open) render();
  }
  function init(state) { st = state; }
  return { init: init, update: update, poke: poke, toggle: toggle, isOpen: function () { return open; }, bodies: function () { return bodies; }, FEEL: FEEL, GROUPS: GROUPS, _who: playerWho };
})();
