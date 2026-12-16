/* MODULE 6f: FIGHTING — hand-to-hand fights with the people of the city.

   You (the 🎮 fight pad, js/06j-fightpad.js, sets which button does what):
   - 👊 Punch combo: jab, cross, hook, then a kick if you keep pressing.
     Single moves (jab, cross, hook, kick) and the character's own
     animations work the same way. You turn to face whoever is in front.
   - Hold 🛡 Block to guard: hits from the front do a fifth of the
     damage, and you move slowly.
   - A health bar sits under the minimap. It refills slowly once nobody has
     hit you for a few seconds.
   - Knocked out: you wake up at City Hospital (₹100 bill), or at the police
     station with a ₹250 fine if the police were the ones who put you down.

   The residents (js/06d-population.js) react like people:
   - Hit an adult and they fight back or run away shouting for help,
     depending on how brave they are. Elders always get away.
   - Their family steps in to defend them; bystanders shout and keep away.
   - Children are never part of it: punches pass them by, and they run off
     from any fight nearby.
   - People who are knocked out lie dazed for a few seconds, get up and
     leave. Nobody is badly hurt: no blood, nothing lasting.
   - Fights raise your wanted level. On-duty police officers from the
     station come running to stop you.
   Street pedestrians (js/06-pedestrians.js) stagger, run, and can be
   knocked over, but they don't fight back. */
LVS.Fight = (function () {
  var st = null, P = null, PH = null;
  var me = { hp: 100, max: 100, move: null, combo: 0, comboT: 0, hitT: 0, hurtT: 0, down: 0, downT: 0, lie: 0, lastAct: -99 };
  var fighters = [];          // residents under fight control
  var koPeds = [];            // pedestrians lying down
  var lastTarget = null, lastTargetT = 0;
  var hud = null, hpFill = null, flash = null, overlay = null, bars = [];
  var policeT = 0;

  function now() { return st.elapsed; }
  function hour() { return P.clock.min / 60; }
  function rngF(seed) { var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function shout(R, text) { if (LVS.Talk && LVS.Talk.shout) LVS.Talk.shout(R, text); }
  // what AI residents nearby see (js/06k-brain.js); {you} = the player
  function seen(text, x, z, r) { if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("fight", text, x, z, { r: r || 26 }); }
  function pickR(a) { return a[Math.floor(Math.random() * a.length) % a.length]; }

  /* ================= poses ================= */
  function F(o, base) { var f = Object.assign({}, base || {}); for (var k in o) f[k] = o[k]; return f; }
  var G = { hipsY: -0.02, spineX: 0.12, headPitch: -0.05, uArmLX: -1.0, uArmRX: -0.8, fArmLX: -2.0, fArmRX: -2.1,
    thLX: -0.25, shLX: 0.3, thRX: 0.15, shRX: 0.2, fingL: 1.4, fingR: 1.4, thumbL: 0.8, thumbR: 0.8 };
  var B = F({ hipsY: -0.04, spineX: 0.22, headPitch: 0.2, uArmLX: -1.25, uArmRX: -1.25, fArmLX: -2.35, fArmRX: -2.35, shLX: 0.35, shRX: 0.3 }, G);
  function clip(frames, dur, loop) { return { pose: { frames: frames, duration: dur, loop: !!loop } }; }
  var CLIP = {
    guard: clip([G, F({ hipsY: -0.035, spineX: 0.15 }, G), G], 0.9, true),
    block: clip([B, F({ hipsY: -0.05 }, B), B], 0.8, true),
    jab: clip([G, F({ uArmLX: -1.55, fArmLX: -0.12, spineY: -0.25, spineX: 0.18 }, G), G], 0.36),
    cross: clip([G, F({ uArmRX: -1.55, fArmRX: -0.12, spineY: 0.35, spineX: 0.2, thRX: 0.25 }, G), G], 0.42),
    hook: clip([G, F({ uArmLX: -1.2, fArmLX: -1.5, spineY: 0.2 }, G), F({ uArmLX: -1.45, fArmLX: -1.15, spineY: -0.6, spineX: 0.2 }, G), G], 0.5),
    kick: clip([G, F({ thRX: -1.2, shRX: 1.5, spineX: -0.05 }, G), F({ thRX: -1.5, shRX: 0.1, spineX: -0.22, uArmRX: -0.3, fArmRX: -1.2 }, G), F({ thRX: -1.1, shRX: 1.3 }, G), G], 0.65),
    hit: clip([G, F({ spineX: -0.3, headPitch: -0.45, uArmLX: -0.5, uArmRX: -0.4, fArmLX: -1.2, fArmRX: -1.3, hipsY: -0.03 }, G), G], 0.42),
    down: clip([{ uArmLX: -0.25, uArmRX: -0.15, fArmLX: -0.5, fArmRX: -0.3, headY: 0.35, thLX: -0.1, shLX: 0.25 },
      { uArmLX: -0.25, uArmRX: -0.15, fArmLX: -0.5, fArmRX: -0.3, headY: -0.3, thLX: -0.1, shLX: 0.25 }], 2.4, true)
  };
  /* Arms are aimed in body space (x: out to that arm's side, y: up, z: forward),
     after the animator has posed everything else. Bending a forearm by angle
     only works for rigs whose arms hang in the bind pose; aiming works for all. */
  var DIR = {
    // u: upper arm, f: forearm, n: which way the palm faces (body space, x
    // for the left arm; mirrored for the right)
    guard: { u: [0.3, -0.6, 0.75], f: [-0.35, 0.85, 0.4], n: [-1, 0, -0.45] },
    block: { u: [0.15, -0.3, 0.95], f: [-0.4, 0.92, 0.05], n: [-0.25, 0, -1] },
    punch: { u: [-0.06, 0.1, 1], f: [-0.06, 0.12, 1], n: [0, -1, 0] },
    hook: { u: [0.7, 0.05, 0.7], f: [-0.85, 0.12, 0.5], n: [0, -1, 0] },
    hang: null
  };
  function armsFor(name, t, dur, hitAt) {
    // which pose each arm takes, and how far towards it (w) from the guard
    var w = t < hitAt ? t / hitAt : Math.max(0, 1 - (t - hitAt) / Math.max(0.01, dur - hitAt));
    if (name === "jab") return { L: ["punch", w], R: ["guard", 0] };
    if (name === "cross") return { L: ["guard", 0], R: ["punch", w] };
    if (name === "hook") return { L: ["hook", w], R: ["guard", 0] };
    if (name === "block") return { L: ["block", 1], R: ["block", 1] };
    return { L: ["guard", 0], R: ["guard", 0] };
  }
  var _a = null, _b = null, _c = null, _q = null, _q2 = null, _q3 = null, _rq = null;
  function aimBone(b, child, dirW) {
    b.getWorldPosition(_a); child.getWorldPosition(_b);
    _b.sub(_a); if (_b.lengthSq() < 1e-10) return;
    _b.normalize();
    _q.setFromUnitVectors(_b, dirW);
    b.getWorldQuaternion(_q2);
    b.parent.getWorldQuaternion(_q3);
    _q2.premultiply(_q);
    b.quaternion.copy(_q3.invert ? _q3.invert() : _q3.inverse()).multiply(_q2);
    b.updateMatrixWorld(true);
  }
  function poseArms(rig, spec) {
    if (!rig || !rig.bones || rig.bones.length < 15) return;
    if (!_a) { _a = new THREE.Vector3(); _b = new THREE.Vector3(); _c = new THREE.Vector3(); _q = new THREE.Quaternion(); _q2 = new THREE.Quaternion(); _q3 = new THREE.Quaternion(); _rq = new THREE.Quaternion(); }
    var bn = rig.bones;
    rig.root.updateMatrixWorld(true);
    rig.root.getWorldQuaternion(_rq);
    var inv = _rq.clone(); inv = inv.invert ? inv.invert() : inv.inverse();
    var hips = new THREE.Vector3(); bn[0].getWorldPosition(hips);
    [["L", 4, 5, 13], ["R", 7, 8, 14]].forEach(function (a) {
      if (!rig.restQuats) return;
      var sp = spec[a[0]], up = bn[a[1]], fo = bn[a[2]], hand = bn[a[3]];
      if (!up || !fo || !hand) return;
      up.getWorldPosition(_c); _c.sub(hips).applyQuaternion(inv);
      var s = _c.x >= 0 ? 1 : -1;
      var g = DIR.guard, d = DIR[sp[0]] || g, w = sp[1];
      _c.set(s * (g.u[0] + (d.u[0] - g.u[0]) * w), g.u[1] + (d.u[1] - g.u[1]) * w, g.u[2] + (d.u[2] - g.u[2]) * w).normalize().applyQuaternion(_rq);
      aimBone(up, fo, _c.clone());
      _c.set(s * (g.f[0] + (d.f[0] - g.f[0]) * w), g.f[1] + (d.f[1] - g.f[1]) * w, g.f[2] + (d.f[2] - g.f[2]) * w).normalize().applyQuaternion(_rq);
      var fDir = _c.clone();
      aimBone(fo, hand, fDir);
      // turn the forearm half way and the fist the whole way so the palm
      // faces n: knuckles forward and palm down at full reach
      var S = s > 0 ? "L" : "R", nW = new THREE.Vector3(s * (g.n[0] + (d.n[0] - g.n[0]) * w), g.n[1] + (d.n[1] - g.n[1]) * w, g.n[2] + (d.n[2] - g.n[2]) * w).normalize().applyQuaternion(_rq);
      var knuck = bn[S === "L" ? 15 : 17];
      if (rig.detail && rig.detail[S] && rig.detail[S].hand.palm) {
        rollTo(fo, fDir, palmLocal(rig, a[2], S), nW, 0.5);
        hand.quaternion.copy(rig.restQuats[a[3]]); hand.updateMatrixWorld(true);
        if (knuck) aimBone(hand, knuck, fDir);
        rollTo(hand, fDir, palmLocal(rig, a[3], S), nW, 1);
      }
    });
  }
  // the palm's direction in bone k's own frame, from the rig's bind pose
  function palmLocal(rig, k, S) {
    var c = rig._palmLoc || (rig._palmLoc = {}), key = k + S;
    if (c[key]) return c[key];
    var q = new THREE.Quaternion(), chain = [], b = rig.bones[k];
    while (b && rig.bones.indexOf(b) >= 0) { chain.unshift(rig.bones.indexOf(b)); b = b.parent; }
    chain.forEach(function (i) { q.multiply(rig.restQuats[i]); });
    var p = rig.detail[S].hand.palm;
    return (c[key] = new THREE.Vector3(p[0], p[1], p[2]).applyQuaternion(q.invert ? q.invert() : q.inverse()));
  }
  // turn bone b about axisW (world) so its palm direction comes to nW (frac of the way)
  var _rw, _rp, _rn, _rx, _rr;
  function rollTo(b, axisW, pLocal, nW, frac) {
    if (!_rw) { _rw = new THREE.Quaternion(); _rp = new THREE.Vector3(); _rn = new THREE.Vector3(); _rx = new THREE.Vector3(); _rr = new THREE.Quaternion(); }
    b.getWorldQuaternion(_rw);
    _rp.copy(pLocal).applyQuaternion(_rw); _rp.addScaledVector(axisW, -_rp.dot(axisW));
    _rn.copy(nW).addScaledVector(axisW, -nW.dot(axisW));
    if (_rp.lengthSq() < 1e-6 || _rn.lengthSq() < 1e-6) return;
    _rp.normalize(); _rn.normalize();
    var ang = Math.atan2(_rx.crossVectors(_rp, _rn).dot(axisW), _rp.dot(_rn));
    _rw.premultiply(_rr.setFromAxisAngle(axisW, ang * frac));
    b.parent.getWorldQuaternion(_rr);
    b.quaternion.copy(_rr.invert ? _rr.invert() : _rr.inverse()).multiply(_rw);
    b.updateMatrixWorld(true);
  }
  var MOVES = [
    { name: "jab", dur: 0.36, hitAt: 0.14, dmg: 9, range: 1.2 },
    { name: "cross", dur: 0.42, hitAt: 0.17, dmg: 11, range: 1.2 },
    { name: "hook", dur: 0.5, hitAt: 0.24, dmg: 14, range: 1.15 },
    { name: "kick", dur: 0.65, hitAt: 0.3, dmg: 20, range: 1.45, push: 0.7 }
  ];

  /* ================= the player ================= */
  function canAct() { var p = st.player; return st.appMode === "game" && !st.instructor && !p.inVehicle && !me.down && p.onGround !== false; }   // 🎓 unseen: no fists
  function punch() {
    if (!canAct()) return;
    if (me.move) { if (me.move.t > me.move.def.hitAt) me.queued = "combo"; return; }
    var idx = now() - me.comboT < 0.55 ? (me.combo + 1) % MOVES.length : 0;
    me.combo = idx;
    startMove(MOVES[idx]);
  }
  /* one move from the fight pad: "jab" … "kick", "combo", or "clip:<name>"
     (one of the character's own animations: the hit lands part-way in) */
  function moveDef(a) {
    for (var i = 0; i < MOVES.length; i++) if (MOVES[i].name === a) return MOVES[i];
    if (!/^clip:/.test(a)) return null;
    var nm = a.slice(5), rig = st.player.rig, nv = rig && rig.native, c = null;
    if (nv && nv.na) for (var k = 0; k < nv.na.clips.length; k++) if (nv.na.clips[k].name === nm) c = nv.na.clips[k];
    if (!c) return null;
    var kick = /kick/i.test(nm), heavy = /uppercut|hook|elbow|heavy|knee/i.test(nm), dur = Math.max(0.3, Math.min(3, c.duration));
    return { name: "clip", clip: nm, dur: dur, hitAt: dur * 0.45, dmg: kick ? 20 : heavy ? 15 : 11, range: kick ? 1.45 : 1.25, push: kick ? 0.7 : 0 };
  }
  // opts.power: a 🔥 combo finisher (js/06j-fightpad.js) hits harder
  function act(a, opts) {
    if (!a || !canAct()) return;
    if (a === "combo" && !(opts && opts.power)) { punch(); return; }
    if (me.move) { if (me.move.t > me.move.def.hitAt) { me.queued = a; me.queuedOpts = opts || null; } return; }
    var def = moveDef(a === "combo" ? "hook" : a); if (def) startMove(def, opts);
  }
  function startMove(def, opts) {
    if (opts && opts.power) {
      def = Object.assign({}, def, { dmg: Math.round(def.dmg * opts.power), push: (def.push || 0.25) * 1.5, range: def.range + 0.15 });
      if (window.showToast) window.showToast("🔥 " + (opts.label || "Combo!"), 1100);
    }
    if (LVS.Talk && LVS.Talk._convo && LVS.Talk._convo()) LVS.Talk.close();
    me.move = { def: def, t: 0, hit: false };
    me.lastAct = now();
    // turn to the nearest person in front of you
    var t = findTarget(2.4, 1.3);
    if (t) st.player.yaw = Math.atan2(t.x - st.player.x, t.z - st.player.z);
    if (LVS.Audio.whoosh) LVS.Audio.whoosh();
  }
  // people you can hit: adults standing up (never children)
  function targets() {
    var out = [];
    if (P) P.residents().forEach(function (R) {
      if (!R.root || R.role === "kid" || R.bathing || (R.lie && R.state === "stay") || (R.ctl && R.ctlLie > 0.2)) return;
      out.push({ x: R.x, z: R.z, R: R });
    });
    (st.peds || []).forEach(function (p) {
      if (p.kind !== "walk" || p.off || p.role === "kid" || p.ko || !p.mesh || !p.mesh.visible) return;
      out.push({ x: p.x, z: p.z, ped: p });
    });
    return out;
  }
  function findTarget(range, cone) {
    var p = st.player, best = null, bs = 1e9;
    targets().forEach(function (t) {
      var dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      if (d > range) return;
      var a = Math.atan2(dx, dz) - p.yaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      if (a > cone) return;
      var s = d + a * 0.8;
      if (s < bs) { bs = s; best = t; }
    });
    return best;
  }
  function landPlayerHit(def) {
    var t = findTarget(def.range + 0.25, 0.95);
    if (!t) return;
    var p = st.player, dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz) || 1, push = def.push || 0.25;
    if (LVS.Audio.hit) LVS.Audio.hit();
    if (t.R) hitResident(t.R, def.dmg, dx / d * push, dz / d * push);
    else hitPed(t.ped, def.dmg, dx / d * push, dz / d * push);
    st.wanted = Math.max(st.wanted || 0, 1); st.wantedTimer = 0;
  }
  function hurtPlayer(dmg, from) {
    if (me.down) return;
    var p = st.player;
    if (LVS.SoftBody && p.rig) LVS.SoftBody.poke(p.rig, Math.min(2, 0.5 + dmg / 15));
    if (st.blocking && from) {
      var a = Math.atan2(from.x - p.x, from.z - p.z) - p.yaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      if (a < 1.2) dmg *= 0.2;
    }
    me.hp = Math.max(0, me.hp - dmg);
    me.hurtT = now();
    if (dmg >= 3) { me.hitT = 0.32; me.move = null; }
    if (LVS.Audio.hit) LVS.Audio.hit(dmg < 3);
    if (flash) { flash.style.opacity = Math.min(0.55, 0.15 + dmg / 30); }
    if (me.hp <= 0) knockOutPlayer(from);
    else if (from && from.first && !from.hitYou) { from.hitYou = 1; seen(from.name + " punched {you}", p.x, p.z); }
  }
  function knockOutPlayer(by) {
    me.down = 1; me.downT = 0; me.move = null; me.hitT = 0;
    me.byPolice = fighters.some(function (R) { return R.ctl && R.ctl.police && R.ctl.mode === "fight"; }) || !!(by && by.ctl && by.ctl.police);
    if (LVS.Audio.thud) LVS.Audio.thud();
    var p = st.player;
    seen(by && by.first ? (me.byPolice ? "police officer " + by.name + " beat {you} down and arrested them" : by.name + " knocked {you} out cold") : "{you} collapsed, knocked out", p.x, p.z);
    if (by && by.first) shout(by, by.ctl && by.ctl.police ? "Got you. You're coming to the station." : pickR(["That'll teach you!", "Don't mess with us again!", "Stay down!"]));
  }
  function wakeUp() {
    var p = st.player, P2 = LVS.City.places(), police = me.byPolice;
    var pl = P2.filter(function (q) { return q.kind === (police ? "police" : "hospital"); })[0];
    var fee = police ? 250 : 100;
    st.cash = Math.max(0, (st.cash || 0) - fee);
    var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + st.cash.toLocaleString();
    if (pl) { p.x = pl.x; p.z = pl.z + 0.0; p.y = PH.groundY(p.x, p.z); p.yaw = Math.PI; }
    me.hp = me.max; me.down = 0; me.lie = 0;
    st.wanted = 0; st.wantedTimer = 0;
    fighters.slice().forEach(function (R) { release(R); });
    showOverlay(police ? "🚓 Arrested. Fined ₹250 at the police station." : "🏥 You were knocked out. Treated at City Hospital — ₹100.");
  }

  /* ================= residents ================= */
  function brave(R) {
    var ai = LVS.Brain && R.brain ? LVS.Brain.bravery(R) : null;      // an AI brain's own courage (js/06k-brain.js)
    if (ai !== null) return ai + (R.job && R.job.kind === "police" ? 1 : 0);
    return rngF(R.seed * 7.31) + (R.kind === "man" ? 0.3 : 0) + (R.job && R.job.kind === "police" ? 1 : 0); }
  function maxHp(R) { return R.job && R.job.kind === "police" ? 90 : (R.role === "elder" ? 35 : (R.kind === "man" ? 60 : 45)); }
  function take(R, mode, extra) {
    if (R.ctl) { R.ctl.mode = mode; return R.ctl; }
    if (LVS.Talk && LVS.Talk._convo && LVS.Talk._convo() && LVS.Talk._convo().R === R) LVS.Talk.close();
    if (P._release) P._release(R);
    R.talk = false; R.convo = null; R.path = []; R.state = "ctl"; R.pose = null; R.seatH = 0; R.lie = 0;
    R.ctl = Object.assign({ mode: mode, hp: maxHp(R), max: maxHp(R), cd: 0.6 + Math.random() * 0.6, t: 0, move: null, hitT: 0, calm: 0, shouted: false }, extra || {});
    R.ctlLie = 0; R.ctlMove = false; R.ctlClip = null; R.ctlT = 0; R.ctlSpeed = 0;
    if (fighters.indexOf(R) < 0) fighters.push(R);
    return R.ctl;
  }
  function release(R) {
    var i = fighters.indexOf(R); if (i >= 0) fighters.splice(i, 1);
    if (!R.ctl) return;
    R.ctl = null; R.ctlLie = 0; R.ctlMove = false; R.ctlClip = null; R.state = "stay";
    try { P._begin(R, P._wanted(R, hour()), false); } catch (e) {}
  }
  function hitResident(R, dmg, px, pz) {
    if (R.ride) return;          // in an auto's seat (driving it, or a fare): never hit, knocked down or sent running there
    lastTarget = R; lastTargetT = now();
    var fresh = !R.ctl;
    if (fresh) {
      R.hitYou = 0;
      seen("{you} attacked " + R.name + " for no reason", R.x, R.z);
      var fightBack = R.role === "adult" && brave(R) > 0.75 || (R.job && R.job.kind === "police");
      take(R, fightBack ? "fight" : "flee", { police: !!(R.job && R.job.kind === "police") });
      shout(R, fightBack ? pickR(["Hey! You want a fight? Come on!", "What's your problem?!", "How dare you!"]) : pickR(["Help! Police!", "Bachao! Someone help!", "Leave me alone!"]));
      rally(R);
    }
    if (LVS.Relations && st.player.resident) LVS.Relations.hurt(R, st.player.resident);   // 💞 they won't forget it
    var c = R.ctl;
    if (LVS.SoftBody && R.rig) LVS.SoftBody.poke(R.rig, Math.min(2, 0.5 + dmg / 15));
    c.hp -= dmg; c.hitT = 0.4; c.move = null; c.calm = 0;
    R.x += px; R.z += pz;
    var rs = PH.resolveCircle(R.x, R.z, 0.25); R.x = rs.x; R.z = rs.z;
    if (c.hp <= 0 && c.mode !== "down") {
      c.mode = "down"; c.downT = 7 + Math.random() * 4; c.hitT = 0;
      seen("{you} knocked " + R.name + " to the ground", R.x, R.z);
      st.wanted = Math.min(3, (st.wanted || 0) + 1); st.wantedTimer = 0;
      if (LVS.Audio.thud) LVS.Audio.thud();
    } else if (!fresh && c.mode !== "fight" && c.mode !== "down" && Math.random() < 0.15) shout(R, "Stop! Please!");
  }
  // family steps in; bystanders shout and keep away; children run
  function rally(V) {
    var said = 0, kidSaid = 0;
    function say(O, t, kid) { if (kid ? kidSaid++ < 1 : said++ < 3) shout(O, t); }
    P.residents().forEach(function (O) {
      if (O === V || !O.root || O.ctl || O.ride || O.bathing || (O.lie && O.state === "stay")) return;
      var d = Math.hypot(O.x - V.x, O.z - V.z);
      if (O.role === "kid") { if (d < 18) { take(O, "flee"); if (d < 10) say(O, O.family === V.family ? (V.kind === "man" ? "Papa!" : "Mummy!") : "Run!", true); } return; }
      if (O.family === V.family && d < 22 && O.role === "adult" && brave(O) > 0.45) {
        take(O, "fight"); say(O, "Hey! Leave " + V.first + " alone!"); return;
      }
      if (d < 11) {
        if (O.role === "adult" && brave(O) > 1.05) { take(O, "fight"); say(O, "Arre! Stop it, you bully!"); }
        else { take(O, "flee"); if (Math.random() < 0.5) say(O, pickR(["Arre! Someone call the police!", "Stop fighting!", "Hai Ram!"])); }
      }
    });
  }
  function callPolice() {
    if (!(st.wanted > 0)) return;
    var p = st.player;
    P.residents().forEach(function (R) {
      if (!R.root || !R.job || R.job.kind !== "police" || R.ctl || R.ride || (R.lie && R.state === "stay") || R.bathing) return;
      if (Math.hypot(R.x - p.x, R.z - p.z) > 160) return;
      take(R, "fight", { police: true, hp: 90, max: 90 });
      R.ctl.shouted = false;
    });
  }
  var _v = { x: 0, z: 0 };
  function stepResident(R, dt) {
    var c = R.ctl, p = st.player, dx = p.x - R.x, dz = p.z - R.z, d = Math.hypot(dx, dz) || 0.001;
    c.t += dt;
    R.ctlMove = false; R.ctlSpeed = 0;
    // knocked down: fall, lie dazed, get up and go
    if (c.mode === "down") {
      c.downT -= dt;
      R.ctlClip = CLIP.down; R.ctlT = c.t;
      R.ctlLie = c.downT > 0.6 ? Math.min(1, R.ctlLie + dt * 2.5) : Math.max(0, R.ctlLie - dt * 2);
      if (c.downT <= 0 && R.ctlLie <= 0) { c.mode = "flee"; c.t = 0; c.hp = c.max * 0.5; c.leave = true; }
      return;
    }
    if (c.hitT > 0) { c.hitT -= dt; R.ctlClip = CLIP.hit; R.ctlT = 0.42 - c.hitT; return; }
    if (c.mode === "flee") {
      var tl = c.leave ? 6 : (R.role === "kid" ? 6 : 8);
      if (c.t > tl || (d > 28 && c.t > 2.5)) return release(R);
      var ax = -dx / d, az = -dz / d;
      if (d > 25) { ax = 0; az = 0; }
      move(R, ax, az, R.role === "elder" ? 2.2 : 3.6, dt);
      return;
    }
    // fight (🎓 there's nobody to fight while you're unseen: they calm down at once)
    if (st.instructor) { R.ctlClip = null; return release(R); }
    if (p.inVehicle || me.down || d > (c.police ? 60 : 30)) {
      c.calm += dt;
      R.ctlClip = null;
      if (c.calm > 2.5) { if (!me.down && Math.random() < 0.6) shout(R, c.police ? "Next time we'll catch you!" : "Coward! Running away?"); return release(R); }
      return;
    }
    if (c.police && !c.shouted && d < 25) { c.shouted = true; shout(R, pickR(["Stop! Police!", "You're under arrest! Stop right there!"])); }
    R.face = Math.atan2(dx, dz);
    if (c.move) {
      c.move.t += dt;
      R.ctlClip = CLIP[c.move.name]; R.ctlT = c.move.t;
      if (!c.move.hit && c.move.t >= c.move.hitAt) {
        c.move.hit = true;
        var a = Math.atan2(dx, dz) - R.yaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
        if (d < c.move.range + 0.15 && a < 0.9) hurtPlayer(c.dmg * (c.move.name === "kick" ? 1.6 : 1), R);
      }
      if (c.move.t >= c.move.dur) c.move = null;
      return;
    }
    if (d > 1.05) { move(R, dx / d, dz / d, c.police ? 4.0 : 3.4, dt); return; }
    R.ctlClip = CLIP.guard; R.ctlT = c.t;
    c.cd -= dt;
    if (c.cd <= 0) {
      var kick = R.kind === "man" && Math.random() < 0.2, nm = kick ? "kick" : (Math.random() < 0.5 ? "jab" : "cross");
      var def = MOVES.filter(function (m) { return m.name === nm; })[0];
      c.move = { name: nm, t: 0, hitAt: def.hitAt + 0.12, dur: def.dur + 0.12, range: def.range, hit: false };
      c.dmg = c.police ? 11 : (R.kind === "man" ? 8 : 6);
      c.cd = (c.police ? 0.9 : 1.1) + Math.random() * 0.7;
    }
  }
  function move(R, ax, az, spd, dt) {
    if (!ax && !az) { R.ctlClip = null; return; }
    var ox = R.x, oz = R.z;
    R.x += ax * spd * dt; R.z += az * spd * dt;
    var rs = PH.resolveCircle(R.x, R.z, 0.25); R.x = rs.x; R.z = rs.z;
    // blocked by a wall for a while: give up
    var c = R.ctl;
    if (c) { if (Math.hypot(R.x - ox, R.z - oz) < spd * dt * 0.3) c.stuck = (c.stuck || 0) + dt; else c.stuck = 0; if (c.stuck > 2.5) { release(R); return; } }
    var so = st.instructor ? null : PH.separate(R.x, R.z, 0.25, st.player.x, st.player.z, 0.35); if (so) { R.x = so.x; R.z = so.z; }
    if (LVS.Islands && LVS.Islands.stand && !LVS.Islands.stand(R.x, R.z)) { R.x = ox; R.z = oz; }      // never off into the sea
    R.face = Math.atan2(ax, az);
    R.ctlMove = true; R.ctlSpeed = spd; R.ctlClip = null;
  }

  /* ================= pedestrians ================= */
  function hitPed(q, dmg, px, pz) {
    lastTarget = q; lastTargetT = now();
    if (q.fightHp === undefined) seen("{you} punched a passer-by", q.x, q.z, 20);
    q.fightHp = (q.fightHp === undefined ? 40 : q.fightHp) - dmg;
    q.x += px; q.z += pz;
    if (q.mind) { q.mind.trust = Math.max(0, (q.mind.trust || 0.5) - 0.4); q.mind.state = "flee"; q.mind.fleeT = 5; }
    if (q.fightHp <= 0 && !q.cust) {
      q.ko = { t: 0, dur: 8 + Math.random() * 3, yaw: q.mesh.rotation.y };
      q.off = true; koPeds.push(q);
      seen("{you} knocked a passer-by out cold", q.x, q.z, 22);
      st.wanted = Math.min(3, (st.wanted || 0) + 1); st.wantedTimer = 0;
      if (LVS.Audio.thud) LVS.Audio.thud();
    } else q.stagger = 0.35;
  }
  function stepPeds(dt) {
    for (var i = koPeds.length - 1; i >= 0; i--) {
      var q = koPeds[i], k = q.ko;
      k.t += dt;
      var lie = k.t < k.dur - 0.6 ? Math.min(1, k.t * 2.5) : Math.max(0, (k.dur - k.t) / 0.6);
      q.mesh.rotation.order = "YXZ";
      q.mesh.rotation.set(-Math.PI / 2 * lie, k.yaw, 0);
      q.mesh.position.set(q.x, PH.groundY(q.x, q.z) + 0.12 * lie, q.z);
      if (k.t >= k.dur) {
        q.mesh.rotation.set(0, k.yaw, 0); q.ko = null; q.off = false; q.fightHp = 40;
        if (q.mind) { q.mind.state = "flee"; q.mind.fleeT = 4; }
        koPeds.splice(i, 1);
      }
    }
    (st.peds || []).forEach(function (q) {
      if (q.stagger > 0 && q.mesh && !q.ko) { q.stagger -= dt; q.mesh.rotation.x = -Math.sin(Math.max(0, q.stagger) / 0.35 * Math.PI) * 0.25; if (q.stagger <= 0) q.mesh.rotation.x = 0; }
    });
  }

  /* ================= HUD ================= */
  function buildHud() {
    if (hud) return;
    hud = document.createElement("div");
    hud.id = "hp-bar";
    hud.style.cssText = "margin-top:6px;width:100%;min-width:82px;height:9px;border-radius:6px;background:rgba(16,12,32,0.82);border:1px solid rgba(255,255,255,0.2);overflow:hidden;";
    hpFill = document.createElement("div");
    hpFill.style.cssText = "height:100%;width:100%;background:linear-gradient(90deg,#ff4d6d,#ffb347);transition:width .15s;";
    hud.appendChild(hpFill);
    var left = document.querySelector("#hud-top .hud-left");
    if (left) left.appendChild(hud);
    else { hud.style.cssText += "position:fixed;left:12px;top:132px;width:90px;z-index:120;"; document.body.appendChild(hud); }
    flash = document.createElement("div");
    flash.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:1400;opacity:0;transition:opacity .25s;box-shadow:inset 0 0 120px 40px rgba(220,20,40,0.85);";
    document.body.appendChild(flash);
    overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;z-index:2400;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,0.0);transition:background .6s;pointer-events:none;";
    overlay.innerHTML = '<div style="background:rgba(18,16,28,0.92);color:#fff;border-radius:16px;padding:14px 18px;font:600 15px system-ui;max-width:86vw;text-align:center"></div>';
    document.body.appendChild(overlay);
    // touch buttons: the 🎮 fight pad (js/06j-fightpad.js); this row only without it
    var pad = !LVS.FightPad && document.querySelector("#touch-controls .pad-right");
    if (pad) {
      var row = document.createElement("div"); row.className = "pad-row";
      row.innerHTML = '<button id="btn-block" class="act-btn" type="button"><span>🛡</span><span>BLOCK</span></button>' +
        '<button id="btn-punch" class="act-btn" type="button" style="border-color:#ff6b8b"><span>👊</span><span>PUNCH</span></button>';
      pad.insertBefore(row, pad.firstChild);
      var pb = row.querySelector("#btn-punch"), bb = row.querySelector("#btn-block");
      pb.addEventListener("pointerdown", function (e) { e.preventDefault(); punch(); });
      var on = function (e) { e.preventDefault(); st.blocking = true; bb.classList.add("on"); };
      var off = function () { st.blocking = false; bb.classList.remove("on"); };
      bb.addEventListener("pointerdown", on); bb.addEventListener("pointerup", off); bb.addEventListener("pointerleave", off); bb.addEventListener("pointercancel", off);
    }
  }
  function showOverlay(text) {
    overlay.firstChild.textContent = text;
    overlay.style.display = "flex"; overlay.style.background = "rgba(0,0,0,0.55)";
    setTimeout(function () { overlay.style.background = "rgba(0,0,0,0)"; }, 2600);
    setTimeout(function () { overlay.style.display = "none"; }, 3400);
  }
  var V = null;
  function drawBars() {
    if (!V) V = new THREE.Vector3();
    var list = fighters.filter(function (R) { return R.ctl && R.ctl.mode !== "flee" && R.root && R.root.visible && Math.hypot(R.x - st.player.x, R.z - st.player.z) < 16; })
      .map(function (R) { return { x: R.x, y: R.y + (R.root.scale.y * 1.75) + 0.12 - R.ctlLie * 1.4, z: R.z, f: Math.max(0, R.ctl.hp / R.ctl.max), police: R.ctl.police }; });
    if (lastTarget && lastTarget.mesh && now() - lastTargetT < 3 && lastTarget.fightHp !== undefined) list.push({ x: lastTarget.x, y: 2.0, z: lastTarget.z, f: Math.max(0, lastTarget.fightHp / 40) });
    while (bars.length < 5) {
      var el = document.createElement("div");
      el.style.cssText = "position:fixed;left:0;top:0;width:46px;height:5px;border-radius:3px;background:rgba(0,0,0,.6);transform:translate(-50%,-50%);z-index:1450;pointer-events:none;display:none;overflow:hidden;";
      el.innerHTML = "<div style='height:100%;background:#ff5a6e'></div>";
      document.body.appendChild(el); bars.push(el);
    }
    var W = window.innerWidth, H = window.innerHeight;
    for (var i = 0; i < bars.length; i++) {
      var b = bars[i], e = list[i];
      if (!e || st.appMode !== "game") { b.style.display = "none"; continue; }
      V.set(e.x, e.y, e.z).project(st.camera);
      if (V.z > 1) { b.style.display = "none"; continue; }
      b.style.display = "block";
      b.style.left = ((V.x + 1) / 2 * W) + "px"; b.style.top = ((1 - V.y) / 2 * H) + "px";
      b.firstChild.style.width = Math.round(e.f * 100) + "%";
      b.firstChild.style.background = e.police ? "#5ca8ff" : "#ff5a6e";
    }
  }

  /* ================= per frame ================= */
  function update(dt) {
    if (!st || !P) return;
    buildHud();
    if (LVS.FightPad) LVS.FightPad.poll();    // a real gamepad's A B X Y
    var p = st.player;
    // your move
    if (me.move) {
      me.move.t += dt;
      if (!me.move.hit && me.move.t >= me.move.def.hitAt) { me.move.hit = true; landPlayerHit(me.move.def); me.comboT = now(); }
      if (me.move.t >= me.move.def.dur) { me.move = null; if (me.queued) { var q = me.queued, qo = me.queuedOpts; me.queued = false; me.queuedOpts = null; if (q === "combo" && !qo) punch(); else act(q, qo); } }
    }
    if (me.hitT > 0) me.hitT -= dt;
    if (me.down) {
      me.downT += dt;
      me.lie = Math.min(1, me.downT * 2.2);
      if (me.downT > 3.2) wakeUp();
    } else if (me.lie > 0) me.lie = 0;
    st.fightLock = !!(me.move || me.hitT > 0 || me.down);
    st.fightSlow = !!(me.move && !(me.hitT > 0) && !me.down);     // punching or kicking: you can still walk, slower
    if (p.root) {
      if (me.lie > 0) { p.root.rotation.order = "YXZ"; p.root.rotation.x = -Math.PI / 2 * me.lie; p.root.position.y += 0.12 * me.lie; }
      else if (p.root.rotation.x && !p.swim && !p._lying) p.root.rotation.x = 0;          // (a swimmer lies in the water: js/03o-swim.js)
    }
    // aim the arms for guard, punches and block (after the animator posed the rest)
    var pa = !me.down && !(me.hitT > 0) && p.rig && !p.humanRig && !p.inVehicle ? playerAnim("idle", true) : null;
    if (pa && pa.arms) poseArms(p.rig, pa.arms);
    // health comes back when nobody has hit you for a while
    if (!me.down && me.hp < me.max && now() - me.hurtT > 6) me.hp = Math.min(me.max, me.hp + dt * 4);
    if (hpFill) hpFill.style.width = (me.hp / me.max * 100).toFixed(1) + "%";
    if (hud) hud.style.display = st.appMode === "game" ? "" : "none";
    if (flash && parseFloat(flash.style.opacity) > 0) flash.style.opacity = Math.max(0, parseFloat(flash.style.opacity) - dt * 1.5);
    // the people in it
    for (var i = fighters.length - 1; i >= 0; i--) {
      var R = fighters[i];
      if (!R.ctl) { fighters.splice(i, 1); continue; }
      stepResident(R, dt);
    }
    fighters.forEach(function (R) {
      var c = R.ctl;
      if (!c || c.mode !== "fight" || c.hitT > 0 || R.ctlMove || !R.root || !R.root.visible) return;
      if (Math.hypot(R.x - p.x, R.z - p.z) > 20) return;
      poseArms(R.rig, c.move ? armsFor(c.move.name, c.move.t, c.move.dur, c.move.hitAt) : armsFor("guard", 0, 1, 1));
    });
    stepPeds(dt);
    policeT -= dt;
    if (policeT <= 0) { policeT = 1; callPolice(); }
    if (fighters.some(function (R) { return R.ctl && R.ctl.mode === "fight"; })) st.wantedTimer = 0;   // no cooling down mid-fight
    drawBars();
  }
  // what the player's body does this frame (null: the usual walk/idle)
  function playerAnim(mode, forArms) {
    if (!st) return null;
    if (!forArms) lastMode = mode;
    if (me.down) return { t: me.downT, clips: CLIP.down };
    if (me.hitT > 0) return { t: 0.42 - me.hitT, clips: CLIP.hit };
    if (me.move) {
      var d = me.move.def;
      if (d.clip) return { t: me.move.t, native: d.clip };          // the character's own animation
      return { t: me.move.t, clips: CLIP[d.name], arms: armsFor(d.name, me.move.t, d.dur, d.hitAt) };
    }
    if (st.blocking && mode !== "jump") {
      if (st.blockClip) {                                              // its own block: up to its middle, then held
        var bc = moveDef("clip:" + st.blockClip);
        if (bc) return { t: Math.min(now() - (st.blockT0 || 0), bc.dur * 0.5), native: st.blockClip };
      }
      return { t: now(), clips: CLIP.block, arms: armsFor("block", 0, 1, 1) };
    }
    var engaged = now() - me.lastAct < 2.5 || fighters.some(function (R) { return R.ctl && R.ctl.mode === "fight" && Math.hypot(R.x - st.player.x, R.z - st.player.z) < 4; });
    if (engaged && (mode === "idle" || (forArms && lastMode === "idle"))) return { t: now(), clips: CLIP.guard, arms: armsFor("guard", 0, 1, 1) };
    return null;
  }
  var lastMode = "idle";

  var inited = false;
  function init(state, pop) {
    st = state; P = pop; PH = LVS.Physics;
    if (inited) return;
    inited = true;
    buildHud();
    window.addEventListener("keydown", function (e) {
      if (!st || st.appMode !== "game" || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return;
      if (LVS.FightPad) return;                 // the pad has the keys (Q R C V)
      if (e.code === "KeyQ" && !e.repeat) punch();
      if (e.code === "KeyC") st.blocking = true;
    });
    window.addEventListener("keyup", function (e) { if (!LVS.FightPad && e.code === "KeyC") st.blocking = false; });
  }

  // an AI brain decided to start a fight (js/06k-brain.js)
  function provoke(R) { if (!R || R.role === "kid" || R.ctl || R.ride) return; take(R, "fight"); }
  function flee(R) { if (!R || R.ctl || R.ride) return; take(R, "flee"); }
  return { init: init, update: update, punch: punch, act: act, playerAnim: playerAnim, provoke: provoke, flee: flee, calmAll: function () { fighters.slice().forEach(function (R) { release(R); }); },
    _me: me, _fighters: function () { return fighters; }, _hitResident: hitResident, _hurtPlayer: hurtPlayer };
})();
