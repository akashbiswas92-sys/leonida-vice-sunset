/* MODULE 6t: THE WOMEN'S BODIES' OWN FACES (Naina, 40s, and Zara, 20s:
   assets/people/women, made by tools/prepare-women.mjs).

   These two bodies come with their own shape keys: 59 on the face (jaw,
   blinks, brows, smiles, moods like Happy, Sad, Angry, Fear, Surprise,
   kisses and pouts, and the 15 mouth shapes of speech, V_aa ... V_U), the
   same on the teeth and tongue, 4 on the eyes (looking left, right, up,
   down) and Breath on the body. This module drives them:
   - for residents wearing one of these bodies: blinking, a smile now and
     then, the lips moving through the speech shapes while they talk, eyes
     glancing about, breathing; eyes shut while they sleep;
   - for the player or a cast member in one: the 🙂 Face moods and the Face
     Studio's sliders (js/06g-face.js) are turned into these keys;
   - every key can be set by hand in the 🎞 Keyframe Studio (js/10b-keystudio.js,
     "🔑" groups), keyed on its timeline with the bones and saved as an action;
   - the body's own clips carry face tracks (Expressions_Showcase,
     Talk_Visemes_Showcase ...): they play with the clip (js/08c-nativeanim.js).
   Each person also has a resting face of their own: a few keys (cheeks,
   mouth corners, brows, nose, upper lip, eyes) set a little, from their
   seed, so no two look the same; the features, rig, weights and the way
   they move stay the body's own. Only grown women wear these bodies
   (js/06d-population.js, KINDS.naina / zara). */
LVS.Women = (function () {
  // a person's own resting face: [keys, how far each way]
  var LOOK = [
    [["CheekSquint_L", "CheekSquint_R"], 0.16],
    [["MouthStretch_L", "MouthStretch_R"], 0.12],
    [["BrowOuterUp_L", "BrowOuterUp_R"], 0.14, ["BrowDown_L", "BrowDown_R"]],
    [["NoseSneer_L", "NoseSneer_R"], 0.08],
    [["UpperLipUp"], 0.1],
    [["EyeWide_L", "EyeWide_R"], 0.14, ["EyeSquint_L", "EyeSquint_R"]],
    [["MouthPucker"], 0.08],
    [["MouthSmile_L", "MouthSmile_R"], 0.1, ["MouthFrown_L", "MouthFrown_R"]],
    [["BrowInnerUp"], 0.08]
  ];
  var VIS = ["V_aa", "V_E", "V_O", "V_U", "V_I", "V_PP", "V_FF", "V_SS", "V_nn", "V_DD", "V_kk", "V_CH", "V_RR", "V_TH"];
  function rf(s) { var x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  /* the meshes with keys, found once per body */
  function keysOf(root) {
    if (!root) return null;
    var u = root.userData;
    if (u._wk !== undefined) return u._wk;
    var list = [], body = null;
    root.traverse(function (o) {
      var d = o.morphTargetDictionary;
      if (!d || !o.morphTargetInfluences || !o.morphTargetInfluences.length) return;
      list.push(o);
      if (d.Breath !== undefined && d.Blink === undefined) body = o;
    });
    var face = list.some(function (o) { return o.morphTargetDictionary.Blink !== undefined && o.morphTargetDictionary.Happy !== undefined; });
    u._wk = face ? { list: list, body: body, base: baseOf(u.keySeed || 0), t: rf((u.keySeed || 1) * 1.7) * 9 } : null;
    return u._wk;
  }
  function keyed(root) { return !!keysOf(root); }
  function baseOf(seed) {
    var b = {};
    if (!seed) return b;
    LOOK.forEach(function (L, i) {
      var v = (rf(seed * 3.1 + i * 7.7) * 2 - 1) * L[1];
      var ks = v < 0 && L[2] ? L[2] : L[0];
      if (v < 0 && !L[2]) v = -v * 0.5;
      ks.forEach(function (k) { b[k] = Math.abs(v); });
    });
    return b;
  }
  // every key there is on this body, in order (for the Key Studio)
  function names(root) {
    var K = keysOf(root), seen = {}, out = [];
    if (!K) return out;
    K.list.forEach(function (m) { Object.keys(m.morphTargetDictionary).forEach(function (n) { if (!seen[n]) { seen[n] = 1; out.push(n); } }); });
    return out;
  }
  /* set the keys: w = {name: 0..1}; the person's resting face underneath */
  function apply(root, w, noBase) {
    var K = keysOf(root);
    if (!K) return false;
    var base = noBase ? {} : K.base;
    for (var i = 0; i < K.list.length; i++) {
      var m = K.list[i], d = m.morphTargetDictionary, inf = m.morphTargetInfluences;
      for (var n in d) {
        var v = (w[n] || 0) + (base[n] || 0);
        inf[d[n]] = v > 1 ? 1 : v < 0 ? 0 : v;
      }
    }
    return true;
  }

  /* ---- a living face: blinking, glances, talking, breathing ---- */
  function life(K, dt, o) {
    K.t += dt;
    var w = o.w || {};
    // blinking
    K.blinkT = (K.blinkT === undefined ? 1 + rf(K.t) * 3 : K.blinkT) - dt;
    var shut = o.shut || 0;
    if (K.blinkT < 0) { var ph = -K.blinkT; shut = Math.max(shut, ph < 0.06 ? ph / 0.06 : Math.max(0, 1 - (ph - 0.06) / 0.1)); if (ph > 0.16) K.blinkT = 2 + Math.random() * 4.5; }
    K.shut = (K.shut || 0) + (shut - (K.shut || 0)) * Math.min(1, dt * 30);
    w.Blink = Math.max(w.Blink || 0, K.shut);
    // speech: the lips go through the mouth shapes of speech
    if (o.talk) {
      K.visT = (K.visT || 0) - dt;
      if (K.visT < 0) { K.vis = VIS[Math.floor(Math.random() * VIS.length)]; K.visT = 0.07 + Math.random() * 0.09; if (Math.random() < 0.12) K.vis = "V_sil"; }
    } else K.vis = null;
    K.vw = K.vw || {};
    VIS.concat(["V_sil"]).forEach(function (v) {
      var tv = K.vis === v ? 0.85 : 0;
      K.vw[v] = (K.vw[v] || 0) + (tv - (K.vw[v] || 0)) * Math.min(1, dt * 22);
      if (K.vw[v] > 0.003) w[v] = Math.max(w[v] || 0, K.vw[v]);
    });
    // the eyes glance about now and then
    if (!o.noGlance) {
      K.gT = (K.gT === undefined ? 1 : K.gT) - dt;
      if (K.gT < 0) { K.gx = Math.random() < 0.5 ? 0 : (Math.random() * 2 - 1) * 0.5; K.gy = (Math.random() * 2 - 1) * 0.2; K.gT = 1.2 + Math.random() * 3; }
      K.ex = (K.ex || 0) + ((K.gx || 0) - (K.ex || 0)) * Math.min(1, dt * 12);
      K.ey = (K.ey || 0) + ((K.gy || 0) - (K.ey || 0)) * Math.min(1, dt * 12);
      if (K.ex > 0) w.EyeLook_Left = K.ex; else w.EyeLook_Right = -K.ex;
      if (K.ey > 0) w.EyeLook_Up = K.ey; else w.EyeLook_Down = -K.ey;
    }
    // breathing (faster when out of breath)
    var rate = o.puffed ? 0.75 : 0.25;
    K.br = (K.br || 0) + dt * rate * Math.PI * 2;
    w.Breath = Math.max(w.Breath || 0, (0.5 - 0.5 * Math.cos(K.br)) * (o.puffed ? 0.9 : 0.55));
    return w;
  }

  /* shape keys a clip is showing right now (a native clip's own face
     track, or keys set in the 🎞 Keyframe Studio): they win */
  function clipKeys(rig, w) {
    var f = rig && rig._fkeys;
    if (!f || performance.now() - (rig._fkeysT || 0) > 250) return false;
    var face = false;
    for (var k in f) if (k.charCodeAt(0) === 107 && k.charAt(1) === ":") { w[k.slice(2)] = f[k]; if (k !== "k:Breath" && f[k] > 0.05) face = true; }
    return face;          // only breathing: the living face (talk, glances) goes on
  }

  /* residents in these bodies (from js/06e-talk.js, for people up close) */
  function resident(R, draw, dt, o) {
    var K = keysOf(draw.root);
    if (!K) return false;
    R._wSmT = (R._wSmT === undefined ? 3 + rf(R.seed) * 8 : R._wSmT) - dt;
    if (R._wSmT < 0) { R._wSmOn = !R._wSmOn; R._wSmT = R._wSmOn ? 1.5 + Math.random() * 2.5 : 5 + Math.random() * 10; }
    K.sm = (K.sm || 0) + ((R._wSmOn && !o.lying ? 0.55 : 0) - (K.sm || 0)) * Math.min(1, dt * 4);
    var w = { Happy: K.sm * 0.7, MouthSmile_L: K.sm * 0.4, MouthSmile_R: K.sm * 0.4 };
    if (R.ctl && R.ctl.mode === "fight") { w = { Angry: 0.8 }; }
    var held = clipKeys(draw, w);
    life(K, dt, { w: w, shut: o.lying ? 1 : 0, talk: o.talk && !held, noGlance: o.lying || held, puffed: R.mode === "sprint" });
    apply(draw.root, w);
    return true;
  }

  /* the 🙂 Face channels (js/06g-face.js) into this body's keys */
  function fromChannels(rig, F, want, dt) {
    var K = keysOf(rig.root);
    if (!K) return;
    var c = F.w, w = {};
    var add = function (k, v) { if (v > 0) w[k] = Math.min(1, (w[k] || 0) + v); };
    add("JawOpen", c.jaw);
    add("Happy", c.smile * 0.7); add("MouthSmile_L", c.smile * 0.45 + c.smileL); add("MouthSmile_R", c.smile * 0.45 + c.smileR);
    add("Sad", c.frown); add("Angry", c.angry);
    add("BrowInnerUp", c.browUp * 0.6 + Math.max(0, c.browInL) * 0.5 + Math.max(0, c.browInR) * 0.5);
    add("BrowOuterUp_L", c.browUp * 0.5 + Math.max(0, c.browOutL)); add("BrowOuterUp_R", c.browUp * 0.5 + Math.max(0, c.browOutR));
    add("Surprise", c.browUp * 0.35);
    add("BrowDown_L", Math.max(0, -c.browInL) + Math.max(0, -c.browOutL) + c.furrow * 0.7);
    add("BrowDown_R", Math.max(0, -c.browInR) + Math.max(0, -c.browOutR) + c.furrow * 0.7);
    add("Fear", c.pain * 0.6); add("EyeSquint_L", c.pain * 0.4 + c.squint); add("EyeSquint_R", c.pain * 0.4 + c.squint);
    add("Pout", c.pout + c.puff * 0.3); add("Disgust", c.sneer);
    add("NoseSneer_L", c.sneerL + c.flare * 0.3); add("NoseSneer_R", c.sneerR + c.flare * 0.3);
    add("CheekSquint_L", Math.max(0, c.cheekL)); add("CheekSquint_R", Math.max(0, c.cheekR));
    add("LowerLipTuck", c.lipsIn);
    add("Wink_L", F.shutS ? F.shutS[1] : 0); add("Wink_R", F.shutS ? F.shutS[-1] : 0);
    var ta = want.tAnim || F.tAnimHold;
    if (ta) add("TongueOut", ta === "out" ? 1 : 0.5 + 0.4 * Math.sin(K.t * 6));
    var talking = want.talk || (F.talkUntil && performance.now() < F.talkUntil);
    var k = Math.min(1, dt * 18);
    F.shutS = F.shutS || { 1: 0, "-1": 0 };
    F.shutS[1] += ((want.winkL || 0) - F.shutS[1]) * k; F.shutS[-1] += ((want.winkR || 0) - F.shutS[-1]) * k;
    // keys set by hand (Key Studio) and saved expressions with keys go on top
    if (want.keys) Object.keys(want.keys).forEach(function (n) { w[n] = want.keys[n]; });
    var held = clipKeys(rig, w);
    life(K, dt, { w: w, shut: want.shut || 0, talk: talking && !held, noGlance: held });
    apply(rig.root, w);
  }

  // a face record for js/06g-face.js (the moods, the Face Studio)
  function faceFor(rig) {
    if (!keysOf(rig.root)) return null;
    return { keyed: true, rig: rig, s: 1 };
  }

  return { keyed: keyed, keysOf: keysOf, names: names, apply: apply, resident: resident, fromChannels: fromChannels, faceFor: faceFor, baseOf: baseOf };
})();
