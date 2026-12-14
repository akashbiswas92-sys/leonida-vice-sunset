/* MODULE 6m: 🎭 GESTURES — residents move their bodies: on their own, in
   their chats, when they react to you, and with each other.

   - A library of moves, as pose keyframes for the animator's channels
     (js/08-animator.js): wave, namaste, point, clap, shrug, laugh, cry,
     facepalm, cheer, dance, bow, cross arms, hands on hips, beckon, thumbs
     up, stretch, think, nod, shake head, jump, sit on the ground …
   - Moves with someone else: hug, handshake, high five, pat on the back,
     push. The one who starts walks up to the other; both play their half
     (a push sends the other back a step, and they react).
   - Learning: when an AI brain (js/06k-brain.js) wants a move nobody has
     yet ("salute", "bhangra", "air guitar"), the text model is asked for
     its keyframes. They're checked (known channels, limits, 2–8 frames)
     and kept in this browser (lvs-gestures-learned), so every resident can
     use the move from then on. 🎭 in the AI settings lists what they've
     learned; you can delete a move there.
   - Without AI, residents still gesture in their chats (a namaste for a
     greeting, a laugh at a joke, a shrug at a question …).

   Population (js/06d-population.js) hands a resident with R.gest to step()
   for moving and to frame() for the pose; nothing else changes. */
LVS.Gestures = (function () {
  var st = null;
  function F(o, base) { var f = Object.assign({}, base || {}); for (var k in o) f[k] = o[k]; return f; }
  var S = { fArmLX: -0.15, fArmRX: -0.15 };                       // standing, arms down
  function seq(frames, dur, loop) { return { frames: frames.map(function (f) { return F(f, S); }), dur: dur, loop: !!loop }; }
  var LIB = {
    wave: seq([{}, { uArmRX: -1.1, uArmRZ: -1.35, fArmRX: -1.3 }, { uArmRX: -1.1, uArmRZ: -1.35, fArmRX: -0.7 }, { uArmRX: -1.1, uArmRZ: -1.35, fArmRX: -1.3 }, { uArmRX: -1.1, uArmRZ: -1.35, fArmRX: -0.7 }, {}], 2.2),
    namaste: seq([{}, { uArmLX: -0.45, uArmRX: -0.45, uArmLZ: -0.25, uArmRZ: 0.25, fArmLX: -2.2, fArmRX: -2.2, headPitch: 0.15, spineX: 0.12, fingL: 0, fingR: 0 },
      { uArmLX: -0.45, uArmRX: -0.45, uArmLZ: -0.25, uArmRZ: 0.25, fArmLX: -2.2, fArmRX: -2.2, headPitch: 0.25, spineX: 0.22, fingL: 0, fingR: 0 }, {}], 2.2),
    point: seq([{}, { uArmRX: -1.5, fArmRX: -0.1, fingR: 0.3 }, { uArmRX: -1.55, fArmRX: -0.1, fingR: 0.3, headY: 0.1 }, {}], 1.8),
    clap: seq([{}, { uArmLX: -0.9, uArmRX: -0.9, fArmLX: -1.4, fArmRX: -1.4, uArmLZ: 0.25, uArmRZ: -0.25 }, { uArmLX: -0.9, uArmRX: -0.9, fArmLX: -1.4, fArmRX: -1.4, uArmLZ: -0.12, uArmRZ: 0.12 },
      { uArmLX: -0.9, uArmRX: -0.9, fArmLX: -1.4, fArmRX: -1.4, uArmLZ: 0.25, uArmRZ: -0.25 }, { uArmLX: -0.9, uArmRX: -0.9, fArmLX: -1.4, fArmRX: -1.4, uArmLZ: -0.12, uArmRZ: 0.12 }, {}], 1.6),
    shrug: seq([{}, { uArmLZ: 0.35, uArmRZ: -0.35, fArmLX: -1.5, fArmRX: -1.5, headPitch: 0.1, spineTiltZ: 0.08, hipsY: 0.02 }, { uArmLZ: 0.35, uArmRZ: -0.35, fArmLX: -1.5, fArmRX: -1.5, headPitch: 0.1, spineTiltZ: 0.08 }, {}], 1.4),
    laugh: seq([{}, { spineX: -0.15, headPitch: -0.35, uArmLX: -0.4, uArmRX: -0.4, fArmLX: -1.6, fArmRX: -1.6 }, { spineX: 0.25, headPitch: 0.1, uArmLX: -0.5, uArmRX: -0.5, fArmLX: -1.7, fArmRX: -1.7 },
      { spineX: -0.15, headPitch: -0.35, uArmLX: -0.4, uArmRX: -0.4, fArmLX: -1.6, fArmRX: -1.6 }, {}], 2.0),
    cry: seq([{}, { spineX: 0.3, headPitch: 0.45, uArmLX: -1.0, uArmRX: -1.0, fArmLX: -2.5, fArmRX: -2.5 }, { spineX: 0.35, headPitch: 0.5, uArmLX: -1.05, uArmRX: -1.05, fArmLX: -2.5, fArmRX: -2.5, hipsY: -0.02 }, {}], 3.0),
    facepalm: seq([{}, { uArmRX: -1.2, fArmRX: -2.45, headPitch: 0.35, spineX: 0.1 }, { uArmRX: -1.2, fArmRX: -2.45, headPitch: 0.4, headY: 0.15, spineX: 0.12 }, {}], 2.0),
    cheer: seq([{}, { uArmLX: -2.9, uArmRX: -2.9, fArmLX: -0.3, fArmRX: -0.3, hipsY: 0.05, headPitch: -0.2, fingL: 1.4, fingR: 1.4 }, { uArmLX: -2.7, uArmRX: -2.7, fArmLX: -0.5, fArmRX: -0.5, hipsY: -0.03, fingL: 1.4, fingR: 1.4 },
      { uArmLX: -2.9, uArmRX: -2.9, fArmLX: -0.3, fArmRX: -0.3, hipsY: 0.05, headPitch: -0.2, fingL: 1.4, fingR: 1.4 }, {}], 1.8),
    dance: seq([{}, { uArmLX: -2.6, uArmRX: -2.6, fArmLX: -0.5, fArmRX: -0.5, thLX: -0.6, shLX: 0.9, hipsY: -0.03, spineY: 0.2 },
      { uArmLX: -2.2, uArmRX: -2.2, uArmLZ: 0.3, uArmRZ: -0.3, fArmLX: -0.9, fArmRX: -0.9, hipsY: 0.02 },
      { uArmLX: -2.6, uArmRX: -2.6, fArmLX: -0.5, fArmRX: -0.5, thRX: -0.6, shRX: 0.9, hipsY: -0.03, spineY: -0.2 },
      { uArmLX: -2.2, uArmRX: -2.2, uArmLZ: 0.3, uArmRZ: -0.3, fArmLX: -0.9, fArmRX: -0.9, hipsY: 0.02 }, {}], 2.4),
    bow: seq([{}, { spineX: 0.75, headPitch: 0.3, uArmLX: -0.2, uArmRX: -0.2 }, { spineX: 0.8, headPitch: 0.3, uArmLX: -0.2, uArmRX: -0.2 }, {}], 2.0),
    cross_arms: seq([{}, { uArmLX: -0.6, uArmRX: -0.6, uArmLZ: -0.35, uArmRZ: 0.35, fArmLX: -2.2, fArmRX: -2.2, headPitch: -0.05 }, { uArmLX: -0.6, uArmRX: -0.6, uArmLZ: -0.35, uArmRZ: 0.35, fArmLX: -2.2, fArmRX: -2.2, headY: 0.1 }, {}], 3.0),
    hands_on_hips: seq([{}, { uArmLZ: 0.45, uArmRZ: -0.45, uArmLX: 0.15, uArmRX: 0.15, fArmLX: -1.7, fArmRX: -1.7 }, { uArmLZ: 0.45, uArmRZ: -0.45, uArmLX: 0.15, uArmRX: 0.15, fArmLX: -1.7, fArmRX: -1.7, spineTiltZ: 0.06 }, {}], 2.6),
    beckon: seq([{}, { uArmRX: -1.3, fArmRX: -0.6, fingR: 0.2 }, { uArmRX: -1.3, fArmRX: -1.9, fingR: 1.2 }, { uArmRX: -1.3, fArmRX: -0.6, fingR: 0.2 }, { uArmRX: -1.3, fArmRX: -1.9, fingR: 1.2 }, {}], 1.8),
    thumbs_up: seq([{}, { uArmRX: -0.9, fArmRX: -1.5, fingR: 1.5, thumbR: 0 }, { uArmRX: -0.95, fArmRX: -1.5, fingR: 1.5, thumbR: 0, headPitch: -0.05 }, {}], 1.6),
    stretch: seq([{}, { uArmLX: -2.9, uArmRX: -2.9, fArmLX: -0.2, fArmRX: -0.2, spineX: -0.2, headPitch: -0.3, hipsY: 0.03 }, { uArmLX: -2.8, uArmRX: -2.8, fArmLX: -0.4, fArmRX: -0.4, spineTiltZ: 0.15, spineX: -0.1 }, {}], 2.6),
    think: seq([{}, { uArmRX: -0.9, fArmRX: -2.3, uArmLX: -0.5, fArmLX: -1.5, uArmLZ: -0.2, headPitch: 0.1, headY: 0.15, fingR: 1.0 }, { uArmRX: -0.9, fArmRX: -2.35, uArmLX: -0.5, fArmLX: -1.5, uArmLZ: -0.2, headPitch: 0.05, headY: 0.25, fingR: 1.0 }, {}], 2.8),
    nod: seq([{}, { headPitch: 0.3 }, { headPitch: -0.05 }, { headPitch: 0.3 }, {}], 1.2),
    shake_head: seq([{}, { headY: 0.45 }, { headY: -0.45 }, { headY: 0.45 }, { headY: -0.3 }, {}], 1.4),
    jump: seq([{}, { hipsY: -0.15, shLX: 0.8, shRX: 0.8, thLX: -0.5, thRX: -0.5, uArmLX: 0.4, uArmRX: 0.4 }, { hipsY: 0.3, uArmLX: -2.6, uArmRX: -2.6, fArmLX: -0.3, fArmRX: -0.3 }, { hipsY: -0.1, shLX: 0.6, shRX: 0.6, thLX: -0.4, thRX: -0.4 }, {}], 1.2),
    sit_ground: seq([{}, { hipsY: -0.62, thLX: -1.45, thRX: -1.45, shLX: 2.0, shRX: 2.0, uArmLX: -0.6, uArmRX: -0.6, fArmLX: -0.9, fArmRX: -0.9, spineX: 0.15 },
      { hipsY: -0.62, thLX: -1.45, thRX: -1.45, shLX: 2.0, shRX: 2.0, uArmLX: -0.6, uArmRX: -0.6, fArmLX: -0.9, fArmRX: -0.9, spineX: 0.1, headY: 0.2 },
      { hipsY: -0.62, thLX: -1.45, thRX: -1.45, shLX: 2.0, shRX: 2.0, uArmLX: -0.6, uArmRX: -0.6, fArmLX: -0.9, fArmRX: -0.9, spineX: 0.15, headY: -0.2 }, {}], 8.0),
    // halves of moves done with someone
    hug: seq([{}, { uArmLX: -1.35, uArmRX: -1.35, uArmLZ: -0.45, uArmRZ: 0.45, fArmLX: -1.1, fArmRX: -1.1, spineX: 0.12, headY: 0.3 },
      { uArmLX: -1.35, uArmRX: -1.35, uArmLZ: -0.55, uArmRZ: 0.55, fArmLX: -1.2, fArmRX: -1.2, spineX: 0.14, headY: 0.3 }, {}], 2.6),
    handshake: seq([{}, { uArmRX: -0.9, fArmRX: -0.6, fingR: 0.8 }, { uArmRX: -0.8, fArmRX: -0.8, fingR: 0.8 }, { uArmRX: -0.95, fArmRX: -0.55, fingR: 0.8 }, { uArmRX: -0.8, fArmRX: -0.8, fingR: 0.8 }, {}], 2.0),
    high_five: seq([{}, { uArmRX: -2.5, uArmRZ: -0.2, fArmRX: -0.35, fingR: 0 }, { uArmRX: -2.4, uArmRZ: -0.05, fArmRX: -0.2, fingR: 0, spineX: 0.05 }, {}], 1.2),
    pat_back: seq([{}, { uArmRX: -1.2, uArmRZ: 0.25, fArmRX: -0.8 }, { uArmRX: -1.25, uArmRZ: 0.25, fArmRX: -1.1 }, { uArmRX: -1.2, uArmRZ: 0.25, fArmRX: -0.8 }, { uArmRX: -1.25, uArmRZ: 0.25, fArmRX: -1.1 }, {}], 1.8),
    push: seq([{}, { uArmLX: -1.0, uArmRX: -1.0, fArmLX: -1.9, fArmRX: -1.9, spineX: 0.1 }, { uArmLX: -1.55, uArmRX: -1.55, fArmLX: -0.15, fArmRX: -0.15, spineX: 0.25, thLX: -0.4, shLX: 0.3 }, {}], 0.9),
    kiss: seq([{}, { spineX: 0.14, headPitch: 0.12, headY: 0.18, uArmLX: -1.0, uArmRX: -1.0, uArmLZ: -0.35, uArmRZ: 0.35, fArmLX: -1.3, fArmRX: -1.3 },
      { spineX: 0.16, headPitch: 0.15, headY: 0.2, uArmLX: -1.05, uArmRX: -1.05, uArmLZ: -0.4, uArmRZ: 0.4, fArmLX: -1.35, fArmRX: -1.35 }, {}], 2.4),
    stagger: seq([{}, { spineX: -0.35, headPitch: -0.4, uArmLX: -0.8, uArmRX: -0.6, uArmLZ: 0.5, uArmRZ: -0.5, fArmLX: -0.6, fArmRX: -0.6, thRX: 0.3 }, { spineX: -0.1, uArmLX: -0.3, uArmRX: -0.3 }, {}], 1.0)
  };
  var BUILTIN = Object.keys(LIB);
  // moves done with someone: what each does, and how close they come
  var PAIRS = {
    hug: { me: "hug", them: "hug", reach: 0.55 },
    handshake: { me: "handshake", them: "handshake", reach: 0.85 },
    high_five: { me: "high_five", them: "high_five", reach: 0.8 },
    pat_back: { me: "pat_back", them: "nod", reach: 0.75 },
    push: { me: "push", them: "stagger", reach: 0.75, shove: 0.9 },
    kiss: { me: "kiss", them: "kiss", reach: 0.42, adults: true }       // two consenting adults only (canKiss)
  };
  // the animator's channels, as the text model is told about them (radians; hipsY in metres)
  var CH = {
    hipsY: [-0.65, 0.35], hipsYaw: [-0.6, 0.6], hipsRoll: [-0.4, 0.4], spineX: [-0.5, 1.2], spineY: [-0.8, 0.8], spineTiltZ: [-0.5, 0.5],
    headPitch: [-0.7, 0.7], headY: [-1.2, 1.2], uArmLX: [-3.1, 0.8], uArmRX: [-3.1, 0.8], uArmLZ: [-0.8, 1.7], uArmRZ: [-1.7, 0.8],
    fArmLX: [-2.6, 0], fArmRX: [-2.6, 0], thLX: [-1.9, 0.7], thRX: [-1.9, 0.7], thLZ: [-0.3, 0.7], thRZ: [-0.7, 0.3], shLX: [0, 2.3], shRX: [0, 2.3],
    fingL: [0, 1.6], fingR: [0, 1.6], thumbL: [0, 1.2], thumbR: [0, 1.2]
  };

  /* ---------------- moves they've learned ---------------- */
  var learned = {}, learning = {};
  function loadLearned() {
    try { learned = JSON.parse(localStorage.getItem("lvs-gestures-learned") || "{}") || {}; } catch (e) { learned = {}; }
    for (var k in learned) if (!LIB[k] && learned[k] && learned[k].frames) LIB[k] = seq(learned[k].frames, learned[k].dur, false);
  }
  function saveLearned() { try { localStorage.setItem("lvs-gestures-learned", JSON.stringify(learned)); } catch (e) {} }
  function norm(name) { return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24); }
  function has(name) { return !!LIB[norm(name)] || !!PAIRS[norm(name)]; }
  function names() { return Object.keys(LIB).filter(function (k) { return k !== "stagger" && k !== "kiss" && !/^(r_|act_)/.test(k); }); }
  // reactions and your own actions (js/06n-actionstudio.js): r_* and act_* moves, not offered to the AI
  function define(name, frames, dur, raw) {
    var k = norm(name); if (!k || !frames || !frames.length) return;
    LIB[k] = raw ? { frames: frames, dur: Math.max(0.2, dur || 1), loop: false } : seq(frames, Math.max(0.2, dur || 1));
  }
  function clean(o) {
    var fr = (o && o.frames || []).slice(0, 8).map(function (f) {
      var g = {};
      for (var k in CH) if (f && isFinite(+f[k])) g[k] = Math.max(CH[k][0], Math.min(CH[k][1], +f[k]));
      return g;
    }).filter(function (g) { return Object.keys(g).length; });
    if (fr.length < 2) return null;
    if (Object.keys(fr[0]).length) fr.unshift({});
    if (Object.keys(fr[fr.length - 1]).length) fr.push({});
    return { frames: fr, dur: Math.max(0.6, Math.min(6, +o.duration || +o.dur || 2)) };
  }
  // ask the text model for a new move (once; everyone can use it after)
  function learn(name, about) {
    var key = norm(name), B = LVS.Brain;
    if (/kiss|smooch|snog|makeout|make_out|grope|fondle|undress|sex|lick|strip/.test(key)) return Promise.reject(new Error("not a learnable move"));
    if (!key) return Promise.reject(new Error("no name"));
    if (LIB[key]) return Promise.resolve(key);
    if (learning[key]) return learning[key];
    if (!B || !B.on || !B.on() || !B.ask) return Promise.reject(new Error("AI off"));
    var sys = "You animate a human character in a 3D game by writing pose keyframes. Each frame sets joint channels (radians; hipsY in metres) on a standing body " +
      "whose arms hang down at rest. Channels and limits: " + JSON.stringify(CH) + ". Meaning: spineX bends forward (+) or back (-); spineY twists; spineTiltZ leans sideways; " +
      "headPitch nods down (+) or looks up (-); headY turns the head; hipsY moves the body down (-, crouch) or up (+, jump); " +
      "uArmLX/uArmRX swing the upper arm forward and up (0 = hanging, -1.6 = pointing straight ahead, -3.0 = straight up); " +
      "uArmLZ raises the LEFT arm out to the side (+), uArmRZ raises the RIGHT arm out to the side (-); fArmLX/fArmRX bend the elbow (-0.15 straight, -1.6 = right angle, -2.5 fully bent); " +
      "thLX/thRX swing a leg forward (-) or back (+); shLX/shRX bend the knee (+); fingL/fingR curl the fingers (0 open, 1.5 fist). Unset channels stay at rest. " +
      "Example, a wave: " + JSON.stringify({ frames: LIB.wave.frames.slice(1, 4).map(function (f) { var g = {}; ["uArmRX", "uArmRZ", "fArmRX"].forEach(function (k) { g[k] = f[k]; }); return g; }), duration: 2.2 });
    var prompt = "Write the move \"" + key.replace(/_/g, " ") + "\"" + (about ? " (" + about + ")" : "") + " as 2 to 6 keyframes, played in order and back to rest. " +
      "Answer as JSON: {\"frames\": [{channel: value, ...}, ...], \"duration\": seconds}";
    learning[key] = B.ask(sys, prompt).then(function (o) {
      var c = clean(o); delete learning[key];
      if (!c) throw new Error("the move made no sense");
      learned[key] = c; saveLearned(); LIB[key] = seq(c.frames, c.dur, false);
      if (window.showToast) window.showToast("🎭 The neighbourhood learned a new move: " + key.replace(/_/g, " "), 2400);
      return key;
    }, function (e) { delete learning[key]; throw e; });
    return learning[key];
  }
  function forget(name) { var k = norm(name); if (BUILTIN.indexOf(k) >= 0) return false; delete learned[k]; delete LIB[k]; saveLearned(); return true; }

  /* ---------------- playing a move ---------------- */
  function now() { return st ? st.elapsed : 0; }
  function busy(R) { return !R || !R.root || R.played || R.ctl || R.bathing || (R.lie && R.state === "stay"); }
  function clipOf(name) { var g = LIB[name]; return g ? { pose: { frames: g.frames, duration: g.dur, loop: false } } : null; }
  // R does a move (alone); learns it first if it's new and the AI is on
  function play(R, name, opts) {
    opts = opts || {};
    var key = norm(name);
    if (!key || busy(R)) return Promise.resolve(false);
    if (PAIRS[key] && opts.with) return interact(R, opts.with, key);
    if (key === "kiss") return Promise.resolve(false);              // only ever with someone, through interact()
    if (!LIB[key]) return learn(key, opts.about).then(function () { return play(R, key, opts); }, function () { return false; });
    var g = LIB[key];
    R.gest = { name: key, clip: clipOf(key), t: 0, dur: g.dur * (opts.times || 1), face: opts.face || null, keepTalk: !!R.talk };
    if (R.state === "walk") { R.gestResume = true; R.vx = R.vz = 0; }
    return Promise.resolve(true);
  }
  function posOf(T) { return T === "player" ? { x: st.player.x, z: st.player.z } : { x: T.x, z: T.z }; }
  // R walks up to T (a resident, or "player") and they do it together
  function interact(R, T, kind) {
    var P = PAIRS[norm(kind)];
    if (!P || busy(R) || !T || (T !== "player" && busy(T))) return Promise.resolve(false);
    if (T !== "player" && T.role === "kid" && R.family !== T.family && kind !== "high_five" && kind !== "handshake") return Promise.resolve(false);
    if (P.adults && !(LVS.Brain && LVS.Brain.canKiss && LVS.Brain.canKiss(R, T))) return Promise.resolve(false);
    R.gest = { name: P.me, pair: P, target: T, approach: true, t: 0, dur: 9, clip: null };
    return Promise.resolve(true);
  }
  function startPair(R) {
    var G = R.gest, P = G.pair, T = G.target, me = posOf(T);
    G.approach = false; G.t = 0; G.clip = clipOf(P.me); G.dur = LIB[P.me].dur; G.face = me;
    if (T !== "player" && !busy(T)) {
      T.gest = { name: P.them, clip: clipOf(P.them), t: 0, dur: LIB[P.them].dur, face: { x: R.x, z: R.z }, keepTalk: !!T.talk };
      if (T.state === "walk") { T.gestResume = true; T.vx = T.vz = 0; }
    }
    if (P.shove) setTimeout(function () {
      var dx = me.x - R.x, dz = me.z - R.z, d = Math.hypot(dx, dz) || 1;
      if (T === "player") {
        if (!st.player.inVehicle) { st.player.x += dx / d * P.shove; st.player.z += dz / d * P.shove; }
      } else if (T.root) {
        T.x += dx / d * P.shove; T.z += dz / d * P.shove;
        if (LVS.Talk && LVS.Talk.shout && Math.random() < 0.8) LVS.Talk.shout(T, ["Hey! Don't push me!", "Arre! What's your problem?", "Oye! Watch it!"][Math.floor(Math.random() * 3)]);
      }
    }, LIB[P.me].dur * 450);
    if (LVS.Relations) LVS.Relations.after(R, T, P.me);             // 💞 a hug warms, a push angers
    if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("move", R.name + " " + ({ hug: "hugged", handshake: "shook hands with", high_five: "high-fived", pat_back: "patted the back of", push: "pushed", kiss: "kissed" })[norm(P.me)] + " " + (T === "player" ? "{you}" : T.name), R.x, R.z, { r: 14 });
  }
  // called by the population for a resident with R.gest: move them (approach) and keep time
  function step(R, dt) {
    var G = R.gest; if (!G) return;
    R.vx = R.vz = 0;
    if (G.approach) {
      var T = G.target, q = posOf(T), dx = q.x - R.x, dz = q.z - R.z, d = Math.hypot(dx, dz);
      G.t += dt;
      if ((T !== "player" && busy(T)) || G.t > 9 || d > 25) { end(R); return; }
      if (d <= G.pair.reach) { R.face = Math.atan2(dx, dz); startPair(R); return; }
      var sp = Math.min(d - G.pair.reach + 0.01, (R.speed || 1.2) * dt);
      R.vx = dx / d * R.speed; R.vz = dz / d * R.speed;
      R.x += dx / d * sp; R.z += dz / d * sp;
      R.face = Math.atan2(dx, dz);
      G.moving = true;
      return;
    }
    G.moving = false;
    G.t += dt;
    if (G.face) R.face = Math.atan2(G.face.x - R.x, G.face.z - R.z);
    else if (R.talk && st) R.face = Math.atan2(st.player.x - R.x, st.player.z - R.z);
    if (G.t >= G.dur) end(R);
  }
  function end(R) {
    var resume = R.gestResume; R.gest = null; R.gestResume = false;
    var P = LVS.Population;
    if (resume && P && !R.talk) { try { P.begin(R, R.act || P.wanted(R, P.hourNow()), false); } catch (e) {} }
  }
  // the pose for this frame (population → animator)
  function frame(R) {
    var G = R.gest; if (!G) return null;
    if (G.approach) return { moving: true, speed: R.speed || 1.2 };
    var lp = LIB[G.name], t = G.t;
    if (lp && G.dur > lp.dur) t = t % lp.dur;                       // played a few times
    return { clip: G.clip, t: t, moving: false };
  }

  /* ---------------- in chats, without AI ---------------- */
  function forLine(text) {
    var t = String(text || "");
    if (/namaste|namaskar|pranam/i.test(t)) return "namaste";
    if (/\b(hi|hello|bye|see you|take care)\b/i.test(t)) return "wave";
    if (/ha(ha)+|hehe|hee hee|lol|joke/i.test(t)) return "laugh";
    if (/hai ram|oh no|tch|what is this/i.test(t)) return "facepalm";
    if (/wah|shabash|well done|great|super|wonderful|congrat/i.test(t)) return "clap";
    if (/\?\s*$/.test(t)) return Math.random() < 0.4 ? "shrug" : null;
    if (/!$/.test(t) && Math.random() < 0.25) return "point";
    return Math.random() < 0.15 ? "nod" : null;
  }

  function init(state) { if (st) return; st = state; loadLearned(); }
  return { init: init, define: define, play: play, interact: interact, learn: learn, forget: forget, has: has, names: names, step: step, frame: frame, end: end,
    forLine: forLine, PAIRS: PAIRS, BUILTIN: BUILTIN, learned: function () { return Object.keys(learned); }, norm: norm, _LIB: LIB };
})();
