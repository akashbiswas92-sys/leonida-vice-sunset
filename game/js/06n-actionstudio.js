/* =========================================================================
   LVS.ActionStudio — your own actions, with what they do to things and people
   (🎬 MoCap → 🤝 Action slot → ✔ APPLY, or 🎛 Studios → 🤝 Action Studio)

   An action is an animation (captured with MoCap, or one of the built-in
   moves) plus events on its timeline:
     📌 Pin to palm    an object goes into your right or left hand and moves
                       with the palm (the nearest one, or a ball, box, bottle,
                       bag, phone, book, stick or brick)
     🫳 Drop           let go of it: drop, place it down, or throw it
     ✊ Grab           take hold of the other person: the whole body (lift and
                       carry) or one part (head, neck, a shoulder, an arm, a
                       hand, the waist, a leg), shown highlighted; that part
                       then follows your palm
     👐 Let go         release them, with a push and, if you like, a fall
     🎭 Their reaction what the other person does (flinch, stagger, fall,
                       struggle, dangle, any built-in move, or one of your actions)
     💥 Hit            damage and knock-back
   Actions are played from the 🎬 Actions menu (G on a keyboard). What you
   hold stays in your hand after the move until an action drops it or you
   tap ✋ Let go / drop.

   Never with children: an action that works on a person only ever picks a
   grown-up. Saved on this device: actions in "lvs-actions", objects lying
   about in "lvs-objects".
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.ActionStudio = (function () {
  var st = null, KEY = "lvs-actions", OKEY = "lvs-objects";
  var HANDS = { R: { bone: 14, fing: 17, fb: 8 }, L: { bone: 13, fing: 15, fb: 5 } };
  var PARTS = {
    whole: { label: "Whole body (lift / carry)", bone: 0 }, head: { label: "Head", bone: 2, up: 0.1 }, neck: { label: "Neck", bone: 2 },
    shoulderL: { label: "Left shoulder", bone: 4 }, shoulderR: { label: "Right shoulder", bone: 7 },
    armL: { label: "Left arm", bone: 5 }, armR: { label: "Right arm", bone: 8 },
    handL: { label: "Left hand", bone: 13, alt: 5 }, handR: { label: "Right hand", bone: 14, alt: 8 },
    waist: { label: "Waist", bone: 1 }, legL: { label: "Left leg", bone: 10 }, legR: { label: "Right leg", bone: 12 }
  };
  var OBJ = {
    ball: { label: "⚽ Ball", c: 0xf2f2f2, geo: function () { return new THREE.SphereGeometry(0.11, 20, 14); } },
    box: { label: "📦 Box", c: 0xb48a5a, geo: function () { return new THREE.BoxGeometry(0.32, 0.24, 0.26); } },
    bottle: { label: "🍾 Bottle", c: 0x3c8a4c, geo: function () { return new THREE.CylinderGeometry(0.035, 0.04, 0.26, 12); } },
    bag: { label: "👜 Bag", c: 0x7a3a4a, geo: function () { return new THREE.BoxGeometry(0.3, 0.24, 0.1); } },
    phone: { label: "📱 Phone", c: 0x1c1c22, geo: function () { return new THREE.BoxGeometry(0.075, 0.15, 0.01); } },
    book: { label: "📕 Book", c: 0xa02828, geo: function () { return new THREE.BoxGeometry(0.17, 0.23, 0.035); } },
    stick: { label: "🦯 Stick", c: 0x8a6a3a, geo: function () { return new THREE.CylinderGeometry(0.018, 0.018, 1.0, 8); } },
    brick: { label: "🧱 Brick", c: 0xa4482e, geo: function () { return new THREE.BoxGeometry(0.22, 0.07, 0.1); } }
  };
  var EV = {
    pin: { icon: "📌", label: "Pin to palm" }, drop: { icon: "🫳", label: "Drop" }, grab: { icon: "✊", label: "Grab" },
    release: { icon: "👐", label: "Let go" }, react: { icon: "🎭", label: "Their reaction" }, hit: { icon: "💥", label: "Hit" },
    say: { icon: "💬", label: "Say something" }
  };
  var STARTS = { menu: "From 🎬 Actions only", button: "A button on screen", auto: "By itself when I come within reach" };
  // built-in reactions, in the animator's channels (js/08-animator.js)
  var REACT = {
    flinch: [[{}, { spineX: -0.25, headPitch: -0.2, uArmLX: -1.2, uArmRX: -1.2, fArmLX: -2.0, fArmRX: -2.0, hipsY: -0.03 }, { spineX: -0.2, headPitch: -0.15, uArmLX: -1.1, uArmRX: -1.1, fArmLX: -1.9, fArmRX: -1.9 }, {}], 1.1],
    stagger: [[{}, { spineX: -0.35, uArmLZ: 0.6, uArmRZ: -0.6, thLX: -0.4, shLX: 0.4, hipsY: -0.05 }, { spineX: -0.15, thRX: -0.5, shRX: 0.5, uArmLZ: 0.4, uArmRZ: -0.4 }, {}], 1.4],
    fall: [[{}, { spineX: -0.5, hipsY: -0.3, thLX: -0.8, thRX: -0.8, shLX: 1.2, shRX: 1.2, uArmLZ: 0.8, uArmRZ: -0.8 },
      { hipsY: -0.62, thLX: -1.45, thRX: -1.45, shLX: 2.0, shRX: 2.0, spineX: -0.6, uArmLX: 0.5, uArmRX: 0.5, headPitch: -0.2 },
      { hipsY: -0.62, thLX: -1.45, thRX: -1.45, shLX: 2.0, shRX: 2.0, spineX: -0.6, uArmLX: 0.5, uArmRX: 0.5, headPitch: -0.1 },
      { hipsY: -0.62, thLX: -1.45, thRX: -1.45, shLX: 2.0, shRX: 2.0, spineX: 0.1, uArmLX: -0.4, uArmRX: -0.4 }, {}], 4.2],
    struggle: [[{ uArmLX: -1.6, uArmRX: -0.8, fArmLX: -1.2, fArmRX: -1.6, spineY: 0.3, thLX: -0.3, shLX: 0.5 }, { uArmLX: -0.8, uArmRX: -1.6, fArmLX: -1.6, fArmRX: -1.2, spineY: -0.3, thRX: -0.3, shRX: 0.5 },
      { uArmLX: -1.6, uArmRX: -0.8, fArmLX: -1.2, fArmRX: -1.6, spineY: 0.3, thLX: -0.3, shLX: 0.5 }, { uArmLX: -0.8, uArmRX: -1.6, fArmLX: -1.6, fArmRX: -1.2, spineY: -0.3, thRX: -0.3, shRX: 0.5 }], 1.6],
    dangle: [[{ thLX: -0.2, shLX: 0.45, thRX: 0.1, shRX: 0.3, uArmLZ: 0.5, uArmRZ: -0.5, fArmLX: -0.8, fArmRX: -0.8, headPitch: 0.1 },
      { thLX: 0.1, shLX: 0.3, thRX: -0.2, shRX: 0.45, uArmLZ: 0.35, uArmRZ: -0.35, fArmLX: -0.6, fArmRX: -0.6, headPitch: 0.15 },
      { thLX: -0.2, shLX: 0.45, thRX: 0.1, shRX: 0.3, uArmLZ: 0.5, uArmRZ: -0.5, fArmLX: -0.8, fArmRX: -0.8, headPitch: 0.1 }], 2.0],
    // held off the ground: legs kick, arms wave about, helpless
    flail: [[{ thLX: -0.75, shLX: 1.0, thRX: 0.3, shRX: 0.15, uArmLX: -2.3, uArmLZ: 0.45, fArmLX: -0.5, uArmRX: -1.1, uArmRZ: -0.7, fArmRX: -1.3, headPitch: -0.3, spineY: 0.22, fingL: 0.2, fingR: 0.9 },
      { thLX: 0.3, shLX: 0.15, thRX: -0.75, shRX: 1.0, uArmLX: -1.1, uArmLZ: 0.7, fArmLX: -1.3, uArmRX: -2.3, uArmRZ: -0.45, fArmRX: -0.5, headPitch: -0.35, spineY: -0.22, fingL: 0.9, fingR: 0.2 },
      { thLX: -0.75, shLX: 1.0, thRX: 0.3, shRX: 0.15, uArmLX: -2.3, uArmLZ: 0.45, fArmLX: -0.5, uArmRX: -1.1, uArmRZ: -0.7, fArmRX: -1.3, headPitch: -0.3, spineY: 0.22, fingL: 0.2, fingR: 0.9 },
      { thLX: 0.3, shLX: 0.15, thRX: -0.75, shRX: 1.0, uArmLX: -1.1, uArmLZ: 0.7, fArmLX: -1.3, uArmRX: -2.3, uArmRZ: -0.45, fArmRX: -0.5, headPitch: -0.35, spineY: -0.22, fingL: 0.9, fingR: 0.2 }], 1.3]
  };
  /* ---------------- ready-made actions (added once; yours to change or delete) ---------------- */
  function full(frames) {         // every frame names every channel, so the in-betweens are smooth
    var keys = {}; frames.forEach(function (f) { for (var k in f) keys[k] = 1; });
    return frames.map(function (f) { var o = {}; for (var k in keys) o[k] = f[k] !== undefined ? f[k] : (k === "fArmLX" || k === "fArmRX" ? -0.15 : 0); return o; });
  }
  var STARTERS = [{
    id: "starter-neckgrab", name: "Rear neck grab", target: "person", reach: 1.8, speed: 1, start: "menu", holdEnd: true,
    clip: { duration: 1.6, loop: false, speed: 1, frames: full([
      {},
      { uArmRX: -1.4, uArmRZ: 0.2, fArmRX: -0.6, uArmLX: -1.2, fArmLX: -0.8, spineX: 0.15, fingR: 0.2, fingL: 0.2 },
      { uArmRX: -1.5, uArmRZ: 0.75, fArmRX: -2.0, uArmLX: -1.3, uArmLZ: -0.3, fArmLX: -1.7, spineX: -0.05, headPitch: -0.05, fingR: 1.2, fingL: 1.0 },
      { uArmRX: -2.25, uArmRZ: 0.7, fArmRX: -1.6, uArmLX: -2.0, uArmLZ: -0.35, fArmLX: -1.5, spineX: -0.25, hipsY: -0.03, thLX: -0.15, shLX: 0.25, headPitch: -0.1, fingR: 1.3, fingL: 1.1 }
    ]) },
    events: [
      { id: "e1", type: "grab", t: 0.7, hand: "R", part: "neck", from: "back", lift: 0.28 },
      { id: "e2", type: "react", t: 0.75, clip: "r_flail" }
    ]
  }];
  function seedStarters() {
    var done = {}; try { done = JSON.parse(localStorage.getItem("lvs-actions-starters") || "{}") || {}; } catch (e) {}
    var l = all(), ch = false;
    STARTERS.forEach(function (a) { if (done[a.id]) return; done[a.id] = 1; ch = true; if (!l.some(function (q) { return q.id === a.id; })) l.push(JSON.parse(JSON.stringify(a))); });
    if (ch) { try { localStorage.setItem("lvs-actions-starters", JSON.stringify(done)); } catch (e) {} saveAll(l); }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 1800); }
  function uid() { return "a" + Date.now().toString(36) + Math.floor(Math.random() * 1e4); }

  /* ---------------- saved actions ---------------- */
  function all() { try { return JSON.parse(localStorage.getItem(KEY) || "[]") || []; } catch (e) { return []; } }
  function saveAll(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) { toast("Couldn't save: storage full"); } defineReactions(); }
  function get(id) { return all().filter(function (a) { return a.id === id; })[0] || null; }
  function put(a) { var l = all(), i = l.findIndex(function (q) { return q.id === a.id; }); if (i >= 0) l[i] = a; else l.push(a); saveAll(l); hudDirty = true; }
  // every action can also be someone's reaction
  function defineReactions() {
    var G = LVS.Gestures; if (!G || !G.define) return;
    Object.keys(REACT).forEach(function (k) { G.define("r_" + k, REACT[k][0], REACT[k][1]); });
    all().forEach(function (a) { if (a.clip && a.clip.frames && !a.clip.native) G.define("act_" + a.id, a.clip.frames, a.clip.duration, true); });
    hudDirty = true;
  }

  /* ---------------- bodies: palms and parts ---------------- */
  var V = null; function v3() { return new THREE.Vector3(); }
  function bone(rig, i) { return rig && rig.bones && rig.bones[i] ? rig.bones[i] : null; }
  function palm(rig, hand, out) {
    var H = HANDS[hand], b = bone(rig, H.bone) || bone(rig, H.fb); if (!b) return null;
    b.getWorldPosition(out);
    var f = bone(rig, H.fing); if (f) { var q = f.getWorldPosition(v3()); out.lerp(q, 0.55); }
    return b;
  }
  function partPos(rig, part, out) {
    var P = PARTS[part] || PARTS.whole, b = bone(rig, P.bone) || bone(rig, P.alt); if (!b) return null;
    b.getWorldPosition(out);
    if (P.up) out.y += P.up * (rig.root ? rig.root.scale.y : 1);
    return b;
  }

  /* ---------------- objects ---------------- */
  var objs = [];      // { id, kind, mesh, vel, held }
  function makeObj(kind, x, y, z, yaw) {
    var K = OBJ[kind] || OBJ.box;
    var m = new THREE.Mesh(K.geo(), new THREE.MeshStandardMaterial({ color: K.c, roughness: kind === "bottle" ? 0.2 : 0.7, metalness: kind === "phone" ? 0.4 : 0 }));
    m.castShadow = true; m.receiveShadow = true; m.userData.noEdit = true; m.name = "obj-" + kind;
    m.position.set(x, y, z); m.rotation.y = yaw || 0;
    st.scene.add(m);
    var o = { id: uid(), kind: kind, mesh: m, vel: null, held: null, half: new THREE.Box3().setFromObject(m).getSize(v3()).y / 2 };
    objs.push(o);
    return o;
  }
  function saveObjs() {
    try { localStorage.setItem(OKEY, JSON.stringify(objs.filter(function (o) { return !o.held; }).map(function (o) { var p = o.mesh.position; return { k: o.kind, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), r: +o.mesh.rotation.y.toFixed(2) }; }))); } catch (e) {}
  }
  function loadObjs() { var l = []; try { l = JSON.parse(localStorage.getItem(OKEY) || "[]") || []; } catch (e) {} l.forEach(function (q) { makeObj(q.k, q.x, q.y, q.z, q.r); }); }
  function spawn(kind) {
    var p = st.player, x = p.x + Math.sin(p.yaw || 0) * 0.9, z = p.z + Math.cos(p.yaw || 0) * 0.9, o = makeObj(kind, x, LVS.Physics.groundY(x, z) + 0.6, z, p.yaw);
    o.vel = v3(); saveObjs(); return o;
  }
  function nearestObj(kind, reach) {
    var p = st.player, best = null, bd = reach * reach;
    objs.forEach(function (o) { if (o.held || (kind && kind !== "near" && o.kind !== kind)) return; var q = o.mesh.position, d = (q.x - p.x) * (q.x - p.x) + (q.z - p.z) * (q.z - p.z); if (d < bd) { bd = d; best = o; } });
    return best;
  }

  /* ---------------- people ---------------- */
  function adult(R) { return R && R.role !== "kid" && R.kind !== "girl" && R.kind !== "boy"; }
  function nearestPerson(reach) {
    var P = LVS.Population && LVS.Population.ready && LVS.Population.ready() ? LVS.Population : null; if (!P) return null;
    var p = st.player, best = null, bd = 1e9, fx = Math.sin(p.yaw || 0), fz = Math.cos(p.yaw || 0);
    P.residents().forEach(function (R) {
      if (!adult(R) || !R.root || !R.root.visible || !R.rig || R.inCar || R.driving || R.state === "ride" || R.lie || R.bathing) return;     // grown-ups only, never a child; not someone riding, lying down or bathing
      var dx = R.x - p.x, dz = R.z - p.z, d = Math.hypot(dx, dz); if (d > reach) return;
      var ahead = (dx * fx + dz * fz) / (d || 1), score = d - ahead * 0.6;
      if (score < bd) { bd = score; best = R; }
    });
    return best;
  }

  /* ---------------- running an action ---------------- */
  var run = null;            // { a, t0, fired:{}, target, obj }
  var held = [];             // { o, hand }
  var grip = null;           // { R, part, hand, local (Vector3 in the palm bone's frame), react }
  var slides = [];           // { R, vx, vz, t }
  function start(id) {
    if (st && st.instructor) return false;                     // 🎓 unseen: you can't grab or move anyone
    var a = typeof id === "object" ? id : get(id); if (!a) return false;
    // the same action again while you hold someone with it: let them go
    if (grip && grip.act === a.id && !run) { release(1.4, false); return true; }
    if (!a.clip || !a.clip.frames) { toast("“" + a.name + "” has no animation yet: capture it in 🎬 MoCap"); return false; }
    var p = st.player; if (!p.rig || p.rig.isProcedural || p.inVehicle) { toast("Play a rigged character on foot first"); return false; }
    var tgt = null;
    if (a.target === "person") {
      tgt = grip ? grip.R : nearestPerson(a.reach || 1.6);
      if (!tgt) toast("No grown-up within " + (a.reach || 1.6).toFixed(1) + " m — the move plays on its own");
      else p.yaw = Math.atan2(tgt.x - p.x, tgt.z - p.z);
    }
    if (a.target === "object") {
      var o = nearestObj("near", (a.reach || 1.6) + 0.6);
      if (o) p.yaw = Math.atan2(o.mesh.position.x - p.x, o.mesh.position.z - p.z);
    }
    run = { a: a, t0: st.elapsed, fired: {}, target: tgt };
    if (LVS.Actions && LVS.Actions.stop) LVS.Actions.stop();
    return true;
  }
  function stop() { run = null; }
  // the player's pose while an action plays (js/12-main.js); moving ends the move, not what you hold
  function playerAnim(moving) {
    if (preview) return { clips: { pose: preview.clip }, t: preview.t };
    if (!run && grip && grip.hold) {                             // keep hold of them: the last pose, walking legs if you move
      var a0 = get(grip.act); if (!a0 || !a0.clip) return null;
      if (a0.clip.native) return { native: a0.clip.native, t: a0.clip.duration * 0.999, held: true };     // the model's own clip: held on its last frame
      var last = Object.assign({}, a0.clip.frames[a0.clip.frames.length - 1]);
      if (moving) {
        var w = st.elapsed * 6.4, sw = Math.sin(w), cw = Math.cos(w);
        last.thLX = sw * 0.38; last.shLX = Math.max(0, -cw * 0.42); last.thRX = -sw * 0.38; last.shRX = Math.max(0, cw * 0.42); last.hipsY = Math.abs(sw) * 0.02;
      }
      return { clips: { pose: { frames: [last, last], duration: 1, loop: true } }, t: 0, held: true };
    }
    if (!run) return null;
    // walking doesn't end it: the action plays on the arms and body, the legs walk (js/12-main.js)
    var t = (st.elapsed - run.t0) * (run.a.speed || 1);
    if (run.a.clip.native) return { native: run.a.clip.native, t: Math.min(t, run.a.clip.duration * 0.999) };
    return { clips: { pose: run.a.clip }, t: t };
  }
  function fire(a, ev) {
    var p = st.player, rig = p.rig, T = run && run.target;
    if (ev.type === "pin") {
      var o = nearestObj(ev.obj || "near", (a.reach || 1.6) + 0.6);
      if (!o && ev.obj && ev.obj !== "near") o = spawn(ev.obj);
      if (!o) { toast("Nothing to pick up within reach"); return; }
      hold(o, ev.hand || "R");
    } else if (ev.type === "drop") {
      held.filter(function (h) { return ev.hand === "both" || h.hand === (ev.hand || "R"); }).forEach(function (h) { letGo(h, ev.how || "drop", ev.force || 6); });
    } else if (ev.type === "grab") {
      if (!T) return;
      grab(T, ev.part || "whole", ev.hand || "R", ev.from === "back");
      if (grip) { grip.act = a.id; grip.hold = !!a.holdEnd; grip.lift = Math.max(0, Math.min(0.8, +ev.lift || 0)); }
    } else if (ev.type === "release") {
      if (grip) release(ev.push || 0, !!ev.fall);
    } else if (ev.type === "react") {
      var R = T || (grip && grip.R); if (!R) return;
      if (grip && grip.R === R) grip.loop = ev.clip || "r_flinch";        // while held, they keep doing it
      react(R, ev.clip || "r_flinch");
    } else if (ev.type === "say") {
      var line = String(ev.text || "").slice(0, 120); if (!line) return;
      var R3 = T || (grip && grip.R);
      if (ev.who === "them" && R3) { if (LVS.Talk && LVS.Talk.shout) LVS.Talk.shout(R3, line); else toast(R3.first + ": " + line); }
      else toast("🗨 " + line, 2400);
    } else if (ev.type === "hit") {
      var R2 = T || (grip && grip.R); if (!R2 || !adult(R2)) return;
      if (LVS.Fight && LVS.Fight._hitResident && ev.damage > 0) { try { LVS.Fight._hitResident(R2, ev.damage, p.x, p.z); } catch (e) {} }
      if (ev.knock > 0 && !(grip && grip.R === R2)) { var dx = R2.x - p.x, dz = R2.z - p.z, d = Math.hypot(dx, dz) || 1; slides.push({ R: R2, vx: dx / d * ev.knock * 2, vz: dz / d * ev.knock * 2, t: 0.45 }); }
      if (LVS.SoftBody && R2.rig) LVS.SoftBody.poke(R2.rig, 1.2);
    }
  }
  function react(R, name) {
    var G = LVS.Gestures; if (!G) return;
    if (R.gest) { try { G.end(R); } catch (e) {} }
    G.play(R, name, { face: { x: st.player.x, z: st.player.z } });
  }
  function hold(o, hand) {
    var rig = st.player.rig, b = palm(rig, hand, v3()); if (!b) return;
    // the object's centre goes to the palm, then it rides with the hand bone
    var pp = palm(rig, hand, v3()) && palm(rig, hand, v3()), at = v3(); palm(rig, hand, at);
    o.mesh.position.copy(at); o.vel = null;
    b.attach(o.mesh);
    o.held = hand; held.push({ o: o, hand: hand, bone: b, rig: rig });
    saveObjs();
  }
  function letGo(h, how, force) {
    var o = h.o; st.scene.attach(o.mesh); o.held = null;
    held = held.filter(function (q) { return q !== h; });
    var p = st.player, fx = Math.sin(p.yaw || 0), fz = Math.cos(p.yaw || 0);
    if (how === "place") { var gy = LVS.Physics.groundY(o.mesh.position.x, o.mesh.position.z); o.mesh.position.y = gy + o.half; o.mesh.rotation.set(0, o.mesh.rotation.y, 0); o.vel = null; }
    else if (how === "throw") o.vel = new THREE.Vector3(fx * force, force * 0.45, fz * force);
    else o.vel = v3();
    saveObjs();
  }
  function letGoAll() { held.slice().forEach(function (h) { letGo(h, "drop", 0); }); if (grip) release(0.6, false); }
  function grab(R, part, hand, back) {
    var rig = st.player.rig, b = palm(rig, hand, v3()), q = partPos(R.rig, part, v3()); if (!b || !q) return;
    if (R.gest) { try { LVS.Gestures.end(R); } catch (e) {} }
    rig.root.updateMatrixWorld(true);
    var at = v3(); palm(rig, hand, at);
    // where the part sits relative to the palm, in the palm bone's own frame
    var inv = new THREE.Matrix4().copy(b.matrixWorld).invert();
    grip = { R: R, part: part, hand: hand, bone: b, local: at.clone().applyMatrix4(inv), t: 0, back: !!back };
    R.grabbed = true;
  }
  function release(push, fall) {
    var R = grip.R, p = st.player; grip = null; R.grabbed = false;
    if (R.gest && LVS.Gestures) { try { LVS.Gestures.end(R); } catch (e) {} }
    if (push > 0) { var dx = R.x - p.x, dz = R.z - p.z, d = Math.hypot(dx, dz) || 1; slides.push({ R: R, vx: dx / d * push, vz: dz / d * push, t: 0.5 }); }
    react(R, fall ? "r_fall" : push > 1.5 ? "r_stagger" : "r_flinch");
  }
  function linked(a, b) { return !!(grip && (grip.R === a || grip.R === b)); }
  function holding(R) { return !!(grip && grip.R === R); }

  var tmpA = null, tmpB = null, m4 = null;
  function update(dt) {
    if (!st) return;
    if (!tmpA) { tmpA = v3(); tmpB = v3(); m4 = new THREE.Matrix4(); }
    if (!loaded && st.scene && (st.appMode === "game")) { loaded = true; loadObjs(); defineReactions(); }
    // the action's events, as their time comes
    if (run) {
      var a = run.a, t = (st.elapsed - run.t0) * (a.speed || 1);
      (a.events || []).forEach(function (ev) { if (!run.fired[ev.id] && t >= ev.t) { run.fired[ev.id] = true; try { fire(a, ev); } catch (e) { if (window.console) console.warn("Action:", e); } } });
      if (run && t >= a.clip.duration) run = null;
    }
    // held things follow the palm (they're on the hand bone); a new body drops them
    held.slice().forEach(function (h) {
      var rig = st.player.rig;
      if (h.rig !== rig || !rig || !h.bone.parent) { st.scene.attach(h.o.mesh); h.o.held = null; h.o.vel = v3(); held = held.filter(function (q) { return q !== h; }); }
    });
    // the person you hold: the part you hold follows your palm
    if (grip) {
      var R = grip.R, rig2 = st.player.rig;
      if (!R.root || !R.rig || !rig2 || grip.bone.parent === null || R.played) { R.grabbed = false; grip = null; }
      else {
        grip.t += dt;
        rig2.root.updateMatrixWorld(true); R.root.updateMatrixWorld(true);
        var want = tmpA.copy(grip.local).applyMatrix4(grip.bone.matrixWorld), now = partPos(R.rig, grip.part, tmpB);
        if (now) {
          var dx = want.x - tmpB.x, dy = want.y - tmpB.y, dz = want.z - tmpB.z;
          R.root.position.x += dx; R.root.position.z += dz;
          var gy = LVS.Physics.groundY(R.root.position.x, R.root.position.z);
          R.root.position.y = Math.max(gy, R.root.position.y + dy);
          if (grip.lift > 0) R.root.position.y = Math.max(R.root.position.y, gy + grip.lift * Math.min(1, grip.t / 0.5));   // feet off the ground
          R.x = R.root.position.x; R.z = R.root.position.z;
          // held from behind: their back to your chest, facing where you face
          R.face = grip.back ? (st.player.yaw || 0) : Math.atan2(st.player.x - R.x, st.player.z - R.z);
          R.root.rotation.y = R.face;
          // they struggle (or dangle, lifted) unless an event gave them something else to do
          if (!R.gest && LVS.Gestures) LVS.Gestures.play(R, grip.loop || (R.root.position.y > gy + 0.25 ? "r_dangle" : "r_struggle"));
        }
      }
    }
    // pushed people slide
    slides = slides.filter(function (s) {
      s.t -= dt; if (s.t <= 0 || !s.R.root) return false;
      var k = Math.min(1, s.t / 0.5), nx = s.R.x + s.vx * k * dt, nz = s.R.z + s.vz * k * dt;
      var rs = LVS.Physics.resolveCircle(nx, nz, 0.25); s.R.x = rs.x; s.R.z = rs.z;
      return true;
    });
    // dropped and thrown things fall and come to rest
    var moved = false;
    objs.forEach(function (o) {
      if (o.held || !o.vel) return;
      var m = o.mesh.position; o.vel.y -= 9.8 * dt;
      m.x += o.vel.x * dt; m.y += o.vel.y * dt; m.z += o.vel.z * dt;
      var rs = LVS.Physics.resolveCircle(m.x, m.z, 0.12); if (rs.hit) { o.vel.x *= -0.3; o.vel.z *= -0.3; m.x = rs.x; m.z = rs.z; }
      var gy = LVS.Physics.groundY(m.x, m.z) + o.half;
      if (m.y <= gy) {
        m.y = gy; o.vel.y = -o.vel.y * 0.3; o.vel.x *= 0.6; o.vel.z *= 0.6;
        if (Math.abs(o.vel.y) < 0.6 && Math.hypot(o.vel.x, o.vel.z) < 0.15) { o.vel = null; o.mesh.rotation.x = 0; o.mesh.rotation.z = 0; moved = true; }
      } else { o.mesh.rotation.x += dt * 3 * Math.min(1, Math.hypot(o.vel.x, o.vel.z)); }
    });
    if (moved) saveObjs();
    // the highlighted part
    if (hl) {
      hl.t -= dt;
      var hp = hl.R && hl.R.rig ? partPos(hl.R.rig, hl.part, tmpA) : null;
      if (hl.t <= 0 || !hp) { st.scene.remove(hl.m); hl = null; }
      else { hl.m.position.copy(tmpA); hl.m.scale.setScalar(1 + 0.15 * Math.sin(performance.now() / 120)); }
    }
    // the scrubbed preview pose
    if (preview && !open) preview = null;
    syncBtn(); syncHud(); autoStart(dt);
  }
  var loaded = false;

  /* ---------------- highlight a part on the person nearest you ---------------- */
  var hl = null;
  function highlight(part) {
    var R = nearestPerson(6), who = R;
    var rig = R ? R.rig : st.player.rig; if (!rig) return;
    if (!hl) { var m = new THREE.Mesh(new THREE.SphereGeometry(part === "whole" ? 0.3 : 0.11, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.55, depthTest: false })); m.renderOrder = 20; st.scene.add(m); hl = { m: m }; }
    hl.m.geometry.dispose(); hl.m.geometry = new THREE.SphereGeometry(part === "whole" ? 0.3 : 0.11, 20, 14);
    hl.R = who || { rig: rig }; hl.part = part; hl.t = 3;
    toast("✨ " + PARTS[part].label + (R ? " — on " + R.name : " — shown on you (no grown-up nearby)"), 1600);
  }

  /* ---------------- the editor ---------------- */
  var panel = null, open = false, view = "list", cur = null, scrub = 0, preview = null;
  var BTN = "margin:2px;padding:5px 8px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:rgba(60,56,84,0.9);color:#fff;font:600 12px system-ui;cursor:pointer;";
  var ON = "background:rgba(224,69,123,0.85);", GO = "background:rgba(39,120,90,0.95);";
  function css() {
    var narrow = window.innerWidth < 700, mc = st && st.appMode === "mocap";
    // in MoCap the sheet sits over the controls, so the dancer on the stage stays in view
    return (narrow ? (mc ? "position:fixed;left:6px;right:6px;bottom:6px;max-height:50vh;" : "position:fixed;left:6px;right:6px;top:6px;max-height:46vh;") : "position:fixed;left:8px;top:8px;bottom:8px;width:350px;") +
      "z-index:4006;overflow:auto;padding:10px 12px 14px;border-radius:16px;background:rgba(18,16,28,0.96);border:1px solid rgba(255,255,255,0.18);color:#fff;font:13px system-ui;box-shadow:0 8px 24px rgba(0,0,0,0.5);-webkit-overflow-scrolling:touch;";
  }
  function sel(f, v, opts, id) { return '<select data-f="' + f + '"' + (id ? ' data-ev="' + id + '"' : "") + ' style="padding:3px;border-radius:6px;max-width:100%">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select>"; }
  function rng(f, v, a, b, s, id, unit) { return '<label style="display:block;font-size:12px">' + "<span>" + (unit || "") + "</span> <b>" + (+v).toFixed(s < 0.1 ? 2 : 1) + '</b><input type="range" data-f="' + f + '"' + (id ? ' data-ev="' + id + '"' : "") + ' min="' + a + '" max="' + b + '" step="' + s + '" value="' + v + '" style="width:100%"></label>'; }
  function reactOptions() {
    var o = [["r_flinch", "Flinch"], ["r_stagger", "Stagger back"], ["r_fall", "Fall down"], ["r_struggle", "Struggle"], ["r_dangle", "Dangle (lifted)"]];
    var G = LVS.Gestures; if (G && G.names) G.names().forEach(function (n) { if (!/^(r_|act_)/.test(n) && n !== "kiss") o.push([n, "Move: " + n.replace(/_/g, " ")]); });
    all().forEach(function (a) { o.push(["act_" + a.id, "Your action: " + a.name]); });
    return o;
  }
  function render() {
    if (!panel || !open) return;
    var h = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><b style="font-size:15px">🤝 Action Studio</b><span>' +
      (view === "edit" ? '<button data-a="back" style="' + BTN + '">← List</button>' : "") + '<button data-a="close" style="' + BTN + '">✕</button></span></div>';
    if (view === "list") {
      var L = all();
      h += '<div style="opacity:.75;font-size:11px;margin-bottom:6px">Make an animation do things: pin objects to a palm and drop them, grab a person (all of them or one part), and set how they react.</div>';
      h += "<b>Your actions</b>" + (L.length ? L.map(function (a) {
        return '<div style="margin:4px 0;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,0.06)"><b>' + esc(a.name) + '</b> <span style="opacity:.6;font-size:11px">' + (a.clip ? a.clip.duration.toFixed(1) + "s" : "⚠ no animation yet") + " · " + ({ none: "alone", object: "on an object", person: "on a person" }[a.target || "none"]) + " · " + (a.events || []).length + " events</span><div>" +
          '<button data-run="' + a.id + '" style="' + BTN + GO + '">▶ Do it</button><button data-edit="' + a.id + '" style="' + BTN + '">✏ Edit</button><button data-del="' + a.id + '" style="' + BTN + '">🗑</button></div></div>';
      }).join("") : '<div style="opacity:.6;font-size:12px">None yet.</div>');
      var mc = st.mocapClips || {}, caps = Object.keys(mc).filter(function (k) { return mc[k] && mc[k].frames; });
      h += '<div style="margin-top:8px"><b>＋ New action from</b><div>' + (caps.length ? caps.map(function (k) { return '<button data-newcap="' + k + '" style="' + BTN + '">🎬 MoCap: ' + k + "</button>"; }).join("") : '<span style="opacity:.6;font-size:12px">No MoCap capture yet (🎬 MoCap → 🤝 Action slot). </span>') + "</div>" +
        '<div style="margin-top:4px">' + sel("newmove", "", [["", "…or a built-in move"]].concat((LVS.Gestures && LVS.Gestures.names ? LVS.Gestures.names() : []).filter(function (n) { return !/^(r_|act_)/.test(n) && n !== "kiss"; }).map(function (n) { return [n, n.replace(/_/g, " ")]; }))) + "</div></div>";
      var mcl = modelClips();
      h += '<div style="margin-top:6px"><b>🎞 This model\'s own animations</b> <span style="opacity:.6;font-size:11px">' + mcl.length + " with it</span>" + (mcl.length ? '<div>' + sel("newnative", "", [["", "…make one into an action"]].concat(mcl.map(function (c) { return [c.name, prettyClip(c.name) + " (" + (c.duration || 0).toFixed(1) + "s)"]; }))) +
        '<button data-a="addnative" style="' + BTN + '">➕ Add them all</button></div>' : '<div style="opacity:.6;font-size:12px">Play a character loaded with its own animations (👥 Cast) to use them here.</div>') + "</div>";
      h += '<div style="margin-top:8px"><b>📦 Objects</b> <span style="opacity:.6;font-size:11px">put one in front of you</span><div>' + Object.keys(OBJ).map(function (k) { return '<button data-spawn="' + k + '" style="' + BTN + '">' + OBJ[k].label + "</button>"; }).join("") +
        '<button data-a="clearobj" style="' + BTN + '">🧹 Clear nearby</button></div></div>';
      if (held.length || grip) h += '<div style="margin-top:8px">' + held.map(function (q) { return "Holding: " + OBJ[q.o.kind].label + " (" + (q.hand === "R" ? "right" : "left") + " hand) "; }).join("<br>") + (grip ? "<br>Holding " + esc(grip.R.name) + " by the " + PARTS[grip.part].label.toLowerCase() : "") + ' <button data-a="letgo" style="' + BTN + '">✋ Let go / drop</button></div>';
    } else if (cur && !cur.clip) {
      h += '<input data-f="name" value="' + esc(cur.name) + '" style="width:100%;padding:6px;border-radius:8px;border:0;margin-bottom:6px">' +
        '<div style="font-size:12px;opacity:.85">This action has no animation yet. Capture one in 🎬 MoCap (pick “' + esc(cur.name) + '” there, then 🎬 Capture Motion), or use a built-in move:</div>' +
        '<div style="margin-top:4px">' + sel("usemove", "", [["", "— a built-in move —"]].concat(builtins(), modelClips().map(function (c) { return ["native:" + c.name, "🎞 " + prettyClip(c.name)]; }))) + "</div>";
    } else if (cur) {
      var a = cur, D = a.clip.duration;
      h += '<input data-f="name" value="' + esc(a.name) + '" style="width:100%;padding:6px;border-radius:8px;border:0;margin-bottom:4px">' +
        '<div style="font-size:12px">Works on ' + ["none", "object", "person"].map(function (k) { return '<button data-target="' + k + '" style="' + BTN + ((a.target || "none") === k ? ON : "") + '">' + { none: "Nothing", object: "An object", person: "A person" }[k] + "</button>"; }).join("") + "</div>" +
        rng("reach", a.reach || 1.6, 0.6, 4, 0.1, null, "Reach (m)") + rng("speed", a.speed || 1, 0.3, 2.5, 0.05, null, "Speed ×") +
        (a.target === "person" ? '<label style="display:block;font-size:12px;margin-top:3px"><input type="checkbox" data-f="holdEnd"' + (a.holdEnd ? " checked" : "") + '> Keep hold at the end (stay in the last pose; you can walk carrying them; do it again or ✋ to let go)</label>' : "") +
        '<div style="font-size:12px;margin-top:3px">Starts ' + sel("start", a.start || "menu", Object.keys(STARTS).map(function (k) { return [k, STARTS[k]]; })) + "</div>" +
        ((a.start === "auto" && (a.target || "none") === "none") ? '<div style="font-size:11px;opacity:.6">“By itself” needs Works on: an object or a person.</div>' : "") +
        '<div style="margin-top:6px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,0.06)"><b>Timeline</b> <span id="as-t">' + scrub.toFixed(2) + " / " + D.toFixed(2) + ' s</span><input type="range" data-f="scrub" min="0" max="' + D + '" step="0.01" value="' + scrub + '" style="width:100%">' +
        '<button data-a="prev" style="' + BTN + '">' + (preview && preview.play ? "⏸ Pause" : "▶ Preview on me") + '</button><button data-a="try" style="' + BTN + GO + '">🎯 Try it for real</button></div>';
      h += '<div style="margin-top:6px"><b>Events</b>' + ((a.events || []).length ? "" : ' <span style="opacity:.6;font-size:12px">none yet — scrub to a moment and add one</span>');
      (a.events || []).slice().sort(function (x, y) { return x.t - y.t; }).forEach(function (ev) {
        var E = EV[ev.type];
        h += '<div style="margin:4px 0;padding:6px 8px;border-radius:10px;background:rgba(92,225,255,0.08);border:1px solid rgba(92,225,255,0.25)"><div style="display:flex;justify-content:space-between"><b>' + E.icon + " " + E.label + '</b><span><button data-goto="' + ev.id + '" style="' + BTN + '">⏱ ' + ev.t.toFixed(2) + 's</button><button data-delev="' + ev.id + '" style="' + BTN + '">🗑</button></span></div>' +
          rng("t", ev.t, 0, D, 0.01, ev.id, "At (s)");
        if (ev.type === "pin") h += sel("hand", ev.hand, [["R", "Right palm"], ["L", "Left palm"]], ev.id) + " " + sel("obj", ev.obj, [["near", "the nearest object"]].concat(Object.keys(OBJ).map(function (k) { return [k, OBJ[k].label + " (nearest, or a new one)"]; })), ev.id);
        if (ev.type === "drop") h += sel("hand", ev.hand, [["R", "Right hand"], ["L", "Left hand"], ["both", "Both hands"]], ev.id) + " " + sel("how", ev.how, [["drop", "Drop it"], ["place", "Place it down"], ["throw", "Throw it"]], ev.id) + (ev.how === "throw" ? rng("force", ev.force || 6, 1, 20, 0.5, ev.id, "Throw force") : "");
        if (ev.type === "grab") h += sel("hand", ev.hand, [["R", "With the right hand"], ["L", "With the left hand"]], ev.id) + " " + sel("part", ev.part, Object.keys(PARTS).map(function (k) { return [k, PARTS[k].label]; }), ev.id) + " " + sel("from", ev.from || "front", [["front", "facing you"], ["back", "from behind (their back to you)"]], ev.id) + rng("lift", ev.lift || 0, 0, 0.8, 0.02, ev.id, "Lift off the ground (m)") + ' <button data-hl="' + ev.id + '" style="' + BTN + '">✨ Show</button>';
        if (ev.type === "release") h += rng("push", ev.push || 0, 0, 8, 0.1, ev.id, "Push (m/s)") + '<label style="font-size:12px"><input type="checkbox" data-f="fall" data-ev="' + ev.id + '"' + (ev.fall ? " checked" : "") + "> They fall down</label>";
        if (ev.type === "react") h += sel("clip", ev.clip, reactOptions(), ev.id);
        if (ev.type === "hit") h += rng("damage", ev.damage || 0, 0, 50, 1, ev.id, "Damage") + rng("knock", ev.knock || 0, 0, 4, 0.1, ev.id, "Knock back");
        if (ev.type === "say") h += sel("who", ev.who || "me", [["me", "I say"]].concat(a.target === "person" ? [["them", "They say"]] : []), ev.id) + ' <input data-f="text" data-ev="' + ev.id + '" value="' + esc(ev.text || "") + '" placeholder="what is said" style="width:60%;padding:4px;border-radius:6px;border:0">';
        h += "</div>";
      });
      h += '</div><div style="margin-top:4px"><b>Add at ' + scrub.toFixed(2) + 's</b><div>' + Object.keys(EV).filter(function (k) { return a.target === "person" || !/grab|release|react|hit/.test(k); }).map(function (k) { return '<button data-add="' + k + '" style="' + BTN + '">' + EV[k].icon + " " + EV[k].label + "</button>"; }).join("") + "</div>" +
        (a.target !== "person" ? '<div style="font-size:11px;opacity:.6">Grab, Let go, Their reaction and Hit come with "Works on: A person".</div>' : '<div style="font-size:11px;opacity:.6">A person is the nearest grown-up in front of you, within reach. Never a child.</div>') + "</div>";
    }
    panel.innerHTML = h;
  }
  function evById(id) { return (cur.events || []).filter(function (e) { return e.id === id; })[0]; }
  function commit() { if (cur) { put(cur); if (onChange) try { onChange(); } catch (e) {} } }
  function newAction(clip, name) {
    var c = JSON.parse(JSON.stringify(clip)); c.loop = false; c.speed = 1;
    cur = { id: uid(), name: name || "My action", clip: c, target: "none", reach: 1.6, speed: 1, events: [] };
    put(cur); view = "edit"; scrub = 0; render();
  }
  function onClick(e) {
    var t = e.target.closest("button"); if (!t) return;
    var d = t.dataset, a = d.a;
    if (a === "close") { toggle(false); return; }
    if (a === "back") { commit(); view = "list"; cur = null; preview = null; render(); if (onChange) onChange(); return; }
    if (d.run) { toggle(false); start(d.run); return; }
    if (d.edit) { cur = get(d.edit); view = "edit"; scrub = 0; render(); return; }
    if (d.del) { if (confirm("Delete this action?")) { saveAll(all().filter(function (q) { return q.id !== d.del; })); render(); } return; }
    if (d.newcap) { newAction(st.mocapClips[d.newcap], "Captured " + d.newcap); return; }
    if (d.spawn) { spawn(d.spawn); toast(OBJ[d.spawn].label + " put down in front of you"); return; }
    if (a === "clearobj") { var p = st.player; objs = objs.filter(function (o) { if (o.held || Math.hypot(o.mesh.position.x - p.x, o.mesh.position.z - p.z) > 8) return true; st.scene.remove(o.mesh); return false; }); saveObjs(); return; }
    if (a === "addnative") { var nn = addModelClips(); toast(nn ? "Added " + nn + " of this model's animations" : "They're all here already"); render(); if (onChange) onChange(); return; }
    if (a === "letgo") { letGoAll(); render(); return; }
    if (!cur) return;
    if (d.target) { cur.target = d.target; commit(); render(); return; }
    if (a === "prev") { if (preview && preview.play) preview.play = false; else preview = { clip: cur.clip, t: scrub, play: true }; render(); return; }
    if (a === "try") {
      commit(); toggle(false); var id = cur.id;
      if (st.appMode === "mocap") {                         // back to the city first
        var cl = document.getElementById("mc-close"); if (cl) cl.click();
        setTimeout(function () { if (st.appMode === "game") start(id); else toast("Start the game to try it"); }, 150);
      } else start(id);
      return;
    }
    if (d.add) {
      var ev = { id: uid(), type: d.add, t: +scrub.toFixed(2) };
      if (d.add === "pin") { ev.hand = "R"; ev.obj = "near"; }
      if (d.add === "drop") { ev.hand = "R"; ev.how = "drop"; ev.force = 6; }
      if (d.add === "grab") { ev.hand = "R"; ev.part = "whole"; }
      if (d.add === "release") { ev.push = 1.5; ev.fall = false; }
      if (d.add === "react") ev.clip = "r_flinch";
      if (d.add === "hit") { ev.damage = 10; ev.knock = 1; }
      if (d.add === "say") { ev.who = "me"; ev.text = ""; }
      (cur.events = cur.events || []).push(ev); commit(); render(); return;
    }
    if (d.delev) { cur.events = cur.events.filter(function (q) { return q.id !== d.delev; }); commit(); render(); return; }
    if (d.goto) { var g = evById(d.goto); if (g) { scrub = g.t; preview = { clip: cur.clip, t: scrub, play: false }; render(); } return; }
    if (d.hl) { var g2 = evById(d.hl); if (g2) highlight(g2.part || "whole"); return; }
  }
  function onInput(e) {
    var t = e.target, f = t.dataset.f; if (!f) return;
    if (f === "newnative") { if (!t.value) return; var nc = nativeClip(t.value); if (nc) { cur = { id: uid(), name: "🎞 " + prettyClip(t.value).slice(0, 36), clip: nc, target: "none", reach: 1.6, speed: 1, events: [] }; put(cur); view = "edit"; scrub = 0; render(); } return; }
    if (f === "newmove") { if (!t.value) return; var g = moveClip(t.value); if (g) newAction(g, t.value.replace(/_/g, " ")); return; }
    if (f === "usemove") { if (!t.value || !cur) return; var g1 = /^native:/.test(t.value) ? nativeClip(t.value.slice(7)) : moveClip(t.value); if (g1) { cur.clip = g1; commit(); scrub = 0; render(); } return; }
    if (!cur) return;
    var v = t.type === "checkbox" ? t.checked : t.type === "range" ? +t.value : t.value;
    if (f === "scrub") { scrub = v; preview = { clip: cur.clip, t: scrub, play: false }; var lb = panel.querySelector("#as-t"); if (lb) lb.textContent = scrub.toFixed(2) + " / " + cur.clip.duration.toFixed(2) + " s"; if (e.type === "change") render(); return; }
    if (t.dataset.ev) { var ev = evById(t.dataset.ev); if (!ev) return; ev[f] = v; if (f === "part" && e.type === "change") highlight(v); if (f === "text") { commit(); return; } }
    else cur[f] = v;
    commit();
    if (t.type === "range") { var b = t.parentNode.querySelector("b"); if (b) b.textContent = (+v).toFixed(+t.step < 0.1 ? 2 : 1); if (e.type === "change" && f === "t") render(); }
    else if (e.type === "change" && f !== "name") render();
  }
  function toggle(on) {
    open = on === undefined ? !open : !!on;
    if (open && !panel) {
      panel = document.createElement("div"); panel.id = "action-studio";
      panel.addEventListener("click", onClick); panel.addEventListener("input", onInput); panel.addEventListener("change", onInput);
      ["pointerdown", "touchstart", "keydown", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      document.body.appendChild(panel);
    }
    if (panel) { panel.style.cssText = css(); panel.style.display = open ? "block" : "none"; }
    if (open) { defineReactions(); render(); } else { if (cur) commit(); preview = null; if (onChange) onChange(); }
  }
  function builtins() { return (LVS.Gestures && LVS.Gestures.names ? LVS.Gestures.names() : []).filter(function (n) { return !/^(r_|act_)/.test(n) && n !== "kiss"; }).map(function (n) { return [n, n.replace(/_/g, " ")]; }); }
  /* 🎞 the animations a loaded model came with (Mixamo, Meshy …) as actions too: the clip
     stays the model's own (played by its own bones), the events work the same */
  function modelClips() { var p = st && st.player; return LVS.FightPad && LVS.FightPad.clipsOf ? LVS.FightPad.clipsOf(p && p.rig) : []; }
  function prettyClip(n) { return String(n).replace(/^.*\|/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim() || n; }
  function nativeClip(name) {
    var c = modelClips().filter(function (q) { return q.name === name; })[0]; if (!c) return null;
    return { native: c.name, frames: [{}, {}], duration: Math.max(0.2, c.duration || 1), loop: false, speed: 1 };
  }
  function addModelClips() {
    var have = {}; all().forEach(function (a) { if (a.clip && a.clip.native) have[a.clip.native] = 1; });
    var n = 0, L = all();
    modelClips().forEach(function (c) {
      if (have[c.name]) return;
      L.push({ id: uid(), name: "🎞 " + prettyClip(c.name).slice(0, 36), clip: nativeClip(c.name), target: "none", reach: 1.6, speed: 1, start: "menu", events: [] }); n++;
    });
    saveAll(L); hudDirty = true;
    return n;
  }
  function moveClip(name) { var g = LVS.Gestures && LVS.Gestures._LIB && LVS.Gestures._LIB[name]; return g ? { frames: JSON.parse(JSON.stringify(g.frames)), duration: g.dur, loop: false, speed: 1 } : null; }

  /* ---------------- for 🎬 MoCap: many named actions, each with its own capture ---------------- */
  var onChange = null;
  function create(name) {
    var a = { id: uid(), name: String(name || "").trim().slice(0, 40) || "Action " + (all().length + 1), clip: null, target: "none", reach: 1.6, speed: 1, start: "menu", events: [] };
    put(a); return a;
  }
  function setClip(id, clip) {
    var a = get(id); if (!a || !clip || !clip.frames) return null;
    var c = JSON.parse(JSON.stringify(clip)); c.loop = false; c.speed = 1;
    // keep events inside the new length
    (a.events || []).forEach(function (ev) { ev.t = Math.min(ev.t, c.duration); });
    a.clip = c; put(a); if (cur && cur.id === id) { cur = a; render(); } return a;
  }
  function rename(id, name) { var a = get(id); if (!a) return; a.name = String(name || "").trim().slice(0, 40) || a.name; put(a); if (cur && cur.id === id) cur.name = a.name; }
  function remove(id) { saveAll(all().filter(function (q) { return q.id !== id; })); if (cur && cur.id === id) { cur = null; view = "list"; render(); } }
  function edit(id) { var a = get(id); if (!a) return; toggle(true); cur = a; view = "edit"; scrub = 0; preview = a.clip ? { clip: a.clip, t: 0, play: false } : null; render(); }
  function previewPose() { return open && preview && cur && cur.clip ? { clip: cur.clip, t: preview.t, native: cur.clip.native } : null; }
  function reflow() { if (panel) { var d = panel.style.display; panel.style.cssText = css(); panel.style.display = d; } }

  /* ---------------- how actions start: buttons on screen, or by themselves ---------------- */
  var hud = null, hudDirty = true, autoCd = {};
  function syncHud() {
    var show = st.appMode === "game" && !open;
    if (hudDirty) {
      hudDirty = false;
      var L = all().filter(function (a) { return a.start === "button" && a.clip; });
      if (!L.length) { if (hud) hud.innerHTML = ""; }
      else {
        if (!hud) {
          hud = document.createElement("div"); hud.id = "action-hud";
          hud.style.cssText = "position:fixed;left:10px;top:38%;z-index:2001;display:flex;flex-direction:column;gap:6px;";
          hud.addEventListener("pointerdown", function (e) { var b = e.target.closest("button"); if (!b) return; e.preventDefault(); e.stopPropagation(); start(b.dataset.id); });
          document.body.appendChild(hud);
        }
        hud.innerHTML = L.map(function (a) { return '<button type="button" data-id="' + a.id + '" style="max-width:120px;padding:7px 10px;border-radius:16px;border:1px solid rgba(255,255,255,.3);background:rgba(27,30,39,.85);color:#fff;font:600 12px system-ui;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🤝 ' + esc(a.name) + "</button>"; }).join("");
      }
    }
    if (hud) hud.style.display = show ? "flex" : "none";
  }
  var autoT = 0;
  function autoStart(dt) {
    if ((autoT -= dt) > 0) return; autoT = 0.4;
    var p = st.player; if (run || preview || open || st.appMode !== "game" || !p.rig || p.rig.isProcedural || p.inVehicle) return;
    all().forEach(function (a) {
      if (run || a.start !== "auto" || !a.clip) return;
      var tgt = a.target === "person" ? nearestPerson(a.reach || 1.6) : a.target === "object" ? nearestObj("near", a.reach || 1.6) : null;
      if (!tgt) return;
      var k = a.id + ":" + (tgt.id || ""); if (autoCd[k] && st.elapsed - autoCd[k] < 8) return;   // not again on the same one straight away
      autoCd[k] = st.elapsed; start(a.id);
    });
  }
  // MoCap's 🤝 Action slot → straight into the editor with the capture
  function fromCapture(clip) { toggle(true); if (clip && clip.frames) newAction(clip, "Captured action"); }
  // the preview plays on while ▶ is on
  function tick(dt) { if (preview && preview.play && cur && cur.clip) { preview.t += dt * (cur.speed || 1); if (preview.t > cur.clip.duration) preview.t = 0; scrub = preview.t; var lb = panel && panel.querySelector("#as-t"); if (lb) lb.textContent = scrub.toFixed(2) + " / " + cur.clip.duration.toFixed(2) + " s"; } }

  /* ---------------- the ✋ button while you hold something ---------------- */
  var btn = null;
  function syncBtn() {
    var want = (held.length || grip) && st.appMode === "game";
    if (!want) { if (btn) btn.style.display = "none"; return; }
    if (!btn) {
      btn = document.createElement("button"); btn.type = "button"; btn.id = "btn-letgo"; btn.textContent = "✋ Let go";
      btn.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 120px);z-index:2005;padding:9px 16px;border-radius:20px;border:1px solid rgba(255,255,255,.3);background:rgba(224,69,123,.92);color:#fff;font:700 14px system-ui;cursor:pointer";
      btn.addEventListener("click", function (e) { e.stopPropagation(); letGoAll(); });
      document.body.appendChild(btn);
    }
    btn.style.display = "block";
  }

  function init(state) { st = state; seedStarters(); }
  return {
    init: init, update: function (dt) { tick(dt); update(dt); }, toggle: toggle, isOpen: function () { return open; }, start: start, stop: stop, playerAnim: playerAnim,
    list: all, get: get, fromCapture: fromCapture, create: create, setClip: setClip, rename: rename, remove: remove, edit: edit, previewPose: previewPose, previewTick: function (dt) { tick(dt); syncBtn(); syncHud(); }, reflow: reflow,
    onChange: function (fn) { onChange = fn; }, STARTS: STARTS, linked: linked, holding: holding, letGoAll: letGoAll, running: function () { return run; },
    PARTS: PARTS, OBJ: OBJ, _held: function () { return held; }, _near: function (r) { return nearestPerson(r); }, _grip: function () { return grip; }, _objs: function () { return objs; }, _spawn: spawn
  };
})();
