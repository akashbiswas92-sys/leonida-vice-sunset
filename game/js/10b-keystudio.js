/* =====================================================================
   MODULE 10b: 🎞 KEYFRAME STUDIO — animations made by hand
   (🎛 Studios → 🎞 Keyframe Studio)
   ---------------------------------------------------------------------
   Pose the character you play with sliders (hips, body, head, each arm
   and leg, wrists, fingers, ankles), set a ◆ key at a time on the
   timeline, move on, pose again, set another key… ▶ plays it, smoothly
   in between. 🫳 Stretch makes a limb elastic (an arm that shoots out to
   three times its length and springs back), the body taller, the head
   bigger (js/08-animator.js applyStretch).
   💾 Save as action: it joins 🤝 Your actions (js/06n-actionstudio.js),
   so it can go on A / B / X / Y, get events (pin, grab, hit…), and be
   played from 🎬 Actions. Saved key animations can be opened again and
   changed (lvs-keyanims).
   🔑 On a body with its own shape keys (Naina, Zara: js/06t-women.js) all of
   them are sliders as well: moods, brows, eyes, mouth, speech shapes, breath.
   ===================================================================== */
window.LVS = window.LVS || {};

LVS.KeyStudio = (function () {
  var st = null, panel = null, open = false, KEY = "lvs-keyanims";
  // [channel, label, min, max]
  var GROUPS = [
    ["🧍 Body", [["hipsY", "Hips up / down", -0.7, 0.5], ["hipsYaw", "Hips turn", -1.6, 1.6], ["hipsRoll", "Hips tilt", -0.8, 0.8], ["spineX", "Bend forward / back", -1.2, 1.2],
      ["spineY", "Twist", -1.2, 1.2], ["spineTiltZ", "Lean to the side", -0.8, 0.8], ["sSpine", "🫳 Stretch the body", -0.4, 1.5]]],
    ["🙂 Head", [["headPitch", "Nod", -0.9, 0.9], ["headY", "Turn", -1.4, 1.4], ["sHead", "🫳 Head size", -0.4, 1.0]]],
    ["💪 Left arm", [["uArmLX", "Swing forward / back", -3.1, 3.1], ["uArmLZ", "Raise out to the side", -1.6, 3.1], ["fArmLX", "Elbow", -2.6, 0.3], ["handL", "Wrist", -1.2, 1.2],
      ["fingL", "Fingers (fist)", -0.3, 1.6], ["sArmL", "🫳 Stretch (elastic)", -0.5, 3.0]]],
    ["💪 Right arm", [["uArmRX", "Swing forward / back", -3.1, 3.1], ["uArmRZ", "Raise out to the side", -3.1, 1.6], ["fArmRX", "Elbow", -2.6, 0.3], ["handR", "Wrist", -1.2, 1.2],
      ["fingR", "Fingers (fist)", -0.3, 1.6], ["sArmR", "🫳 Stretch (elastic)", -0.5, 3.0]]],
    ["🦵 Left leg", [["thLX", "Thigh forward / back", -2.2, 1.2], ["thLZ", "Thigh out", -1.0, 1.0], ["shLX", "Knee", 0, 2.6], ["footLX", "Ankle", -0.8, 0.8], ["sLegL", "🫳 Stretch", -0.4, 2.0]]],
    ["🦵 Right leg", [["thRX", "Thigh forward / back", -2.2, 1.2], ["thRZ", "Thigh out", -1.0, 1.0], ["shRX", "Knee", 0, 2.6], ["footRX", "Ankle", -0.8, 0.8], ["sLegR", "🫳 Stretch", -0.4, 2.0]]]
  ];
  var CHS = []; GROUPS.forEach(function (g) { g[1].forEach(function (c) { CHS.push(c[0]); }); });
  /* 🔑 a body with its own shape keys (the women's bodies, js/06t-women.js): every
     key is a slider too ("k:<key>", 0…1), keyed on the timeline with the bones */
  var KGROUPS = [
    ["🔑 Moods", /^(Happy|BigSmile|Sad|Angry|Surprise|Fear|Disgust|Contempt|Smirk|Kiss|Pout|Thinking|Tease|Blink|Wink_[LR])$/],
    ["🔑 Brows & eyes", /^(Brow|Eye)/],
    ["🔑 Mouth, jaw & cheeks", /^(Jaw|Mouth|UpperLip|LowerLip|Cheek|Nose|Tongue)/],
    ["🔑 Speech shapes", /^V_/],
    ["🔑 Body", /./]
  ];
  function keyGroups() {
    var p = st && st.player, root = p && p.rig && p.rig.root;
    var names = root && LVS.Women ? LVS.Women.names(root) : [];
    if (!names.length) return [];
    var left = names.slice();
    return KGROUPS.map(function (G) {
      var mine = left.filter(function (n) { return G[1].test(n); });
      left = left.filter(function (n) { return mine.indexOf(n) < 0; });
      return [G[0], mine.map(function (n) { return ["k:" + n, n.replace(/_/g, " "), 0, 1]; })];
    }).filter(function (g) { return g[1].length; });
  }
  function allGroups() { return GROUPS.concat(keyGroups()); }
  var REST = { fArmLX: -0.15, fArmRX: -0.15, fingL: 0.3, fingR: 0.3, handL: 0.12, handR: 0.12 };
  function rest() { var o = {}; CHS.forEach(function (k) { o[k] = REST[k] || 0; }); return o; }
  // the timeline
  var S = { keys: [], dur: 2, t: 0, play: false, loop: true, cur: rest(), editId: null, name: "", openG: { "💪 Right arm": true } };

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 1800); }
  function store() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
  function setStore(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { toast("Couldn't save: storage full"); } }

  /* ---------------- in between the keys ---------------- */
  function sorted() { return S.keys.slice().sort(function (a, b) { return a.t - b.t; }); }
  function at(t) {
    var K = sorted(); if (!K.length) return Object.assign({}, S.cur);
    if (t <= K[0].t) return Object.assign({}, K[0].v);
    if (t >= K[K.length - 1].t) return Object.assign({}, K[K.length - 1].v);
    for (var i = 0; i < K.length - 1; i++) if (t >= K[i].t && t <= K[i + 1].t) {
      var a = (t - K[i].t) / Math.max(1e-4, K[i + 1].t - K[i].t), e = a * a * (3 - 2 * a), o = {};      // ease in and out
      var ch = CHS.slice();
      [K[i].v, K[i + 1].v].forEach(function (v) { for (var kk in v) if (kk.charAt(1) === ":" && ch.indexOf(kk) < 0) ch.push(kk); });
      ch.forEach(function (k) { var v0 = K[i].v[k] || 0, v1 = K[i + 1].v[k] || 0; o[k] = v0 + (v1 - v0) * e; });
      return o;
    }
    return Object.assign({}, S.cur);
  }
  // the clip the game plays: frames at 24 a second
  function bake() {
    var n = Math.max(2, Math.round(S.dur * 24) + 1), frames = [];
    for (var i = 0; i < n; i++) frames.push(at(i / (n - 1) * S.dur));
    return { frames: frames, duration: S.dur, loop: false };
  }
  // what the player's body shows while the studio is open (js/12-main.js)
  function pose() {
    if (!open) return null;
    if (S.play && S.keys.length) return { clip: { frames: bakeCache(), duration: S.dur, loop: true }, t: S.t };
    return { clip: { frames: [S.cur, S.cur], duration: 1, loop: true }, t: 0 };
  }
  var baked = null, bakedSig = "";
  function bakeCache() { var sg = JSON.stringify([S.keys, S.dur]); if (sg !== bakedSig) { bakedSig = sg; baked = bake().frames; } return baked; }

  /* ---------------- the panel ---------------- */
  var BTN = "margin:2px;padding:5px 8px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:rgba(60,56,84,0.9);color:#fff;font:600 12px system-ui;cursor:pointer;";
  function css() {
    var narrow = window.innerWidth < 700;
    return (narrow ? "position:fixed;left:6px;right:6px;bottom:6px;max-height:46vh;" : "position:fixed;right:8px;top:8px;bottom:8px;width:340px;") +
      "z-index:4005;overflow:auto;padding:10px 12px 14px;border-radius:16px;background:rgba(18,16,28,0.95);border:1px solid rgba(255,255,255,0.18);color:#fff;font:13px system-ui;box-shadow:0 8px 24px rgba(0,0,0,0.5);";
  }
  function render() {
    if (!panel || !open) return;
    var K = sorted(), sc = panel.scrollTop;
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:15px">🎞 Keyframe Studio</b><button data-a="close" style="' + BTN + '">✕</button></div>' +
      '<div style="opacity:.7;font-size:11px;margin-bottom:6px">Pose with the sliders, ◆ set a key, move along the timeline, pose again, ◆ again. ▶ plays it. 🫳 Stretch makes a limb elastic.' +
      (keyGroups().length ? ' 🔑 Her shape keys (face, speech, breath) are sliders too, keyed with the pose.' : '') + '</div>';
    // timeline
    h += '<div style="padding:7px 8px;border-radius:12px;background:rgba(255,255,255,0.06)">' +
      '<div style="display:flex;align-items:center;gap:6px;font-size:12px">Length <input data-a2="dur" type="number" min="0.3" max="12" step="0.1" value="' + S.dur + '" style="width:60px;padding:3px;border-radius:6px"> s' +
      ' <label><input type="checkbox" data-a2="loop"' + (S.loop ? " checked" : "") + '> loop</label></div>' +
      '<div style="position:relative;height:16px;margin:6px 2px 0">' + K.map(function (k) {
        return '<span data-a="goto" data-t="' + k.t + '" title="' + k.t.toFixed(2) + ' s" style="position:absolute;left:calc(' + (k.t / S.dur * 100) + '% - 6px);top:0;cursor:pointer;color:' + (Math.abs(k.t - S.t) < 0.02 ? "#ffd24a" : "#ff4fa3") + '">◆</span>';
      }).join("") + '</div>' +
      '<input data-a2="time" type="range" min="0" max="' + S.dur + '" step="0.01" value="' + S.t + '" style="width:100%">' +
      '<div style="font-size:12px;display:flex;justify-content:space-between"><span>⏱ <b data-tnow>' + S.t.toFixed(2) + '</b> s · ' + K.length + ' key' + (K.length === 1 ? "" : "s") + '</span></div>' +
      '<div><button data-a="key" style="' + BTN + 'background:rgba(255,79,163,0.85)">◆ Set key here</button>' +
      '<button data-a="unkey" style="' + BTN + '">✖ Key</button>' +
      '<button data-a="play" style="' + BTN + (S.play ? "background:rgba(39,120,90,0.95);" : "") + '">' + (S.play ? "⏸ Pause" : "▶ Play") + '</button></div>' +
      '<div><button data-a="restpose" style="' + BTN + '">⟲ Stand</button><button data-a="mirror" style="' + BTN + '">🪞 Left → right</button><button data-a="new" style="' + BTN + '">🆕 New</button></div></div>';
    // sliders
    allGroups().forEach(function (g) {
      var on = !!S.openG[g[0]];
      h += '<div style="margin-top:6px;padding:6px 8px;border-radius:12px;background:rgba(255,255,255,0.05)"><div data-a="grp" data-g="' + esc(g[0]) + '" style="cursor:pointer;font-weight:700">' + (on ? "▾ " : "▸ ") + g[0] + '</div>';
      if (on) g[1].forEach(function (c) {
        var v = S.cur[c[0]] || 0;
        h += '<label style="display:block;font-size:12px;margin-top:3px">' + c[1] + ' <b>' + v.toFixed(2) + '</b><input type="range" data-ch="' + c[0] + '" min="' + c[2] + '" max="' + c[3] + '" step="0.01" value="' + v + '" style="width:100%"></label>';
      });
      h += '</div>';
    });
    // save / open
    var saved = store(), ids = Object.keys(saved);
    h += '<div style="margin-top:8px;padding:7px 8px;border-radius:12px;background:rgba(255,255,255,0.06)">' +
      '<input data-a2="name" placeholder="Name (e.g. Elastic punch)" value="' + esc(S.name) + '" maxlength="40" style="width:100%;box-sizing:border-box;padding:6px;border-radius:8px;border:1px solid rgba(255,255,255,0.2);background:#24202f;color:#fff">' +
      '<button data-a="save" style="' + BTN + 'width:100%;margin-top:6px;background:#5ce1ff;color:#111;border:none">💾 ' + (S.editId ? "Save changes to the action" : "Save as an action") + '</button>' +
      (ids.length ? '<div style="font-size:12px;margin-top:6px">📂 Open <select data-a2="openid" style="max-width:200px"><option value="">—</option>' + ids.map(function (id) {
        var A = LVS.ActionStudio && LVS.ActionStudio.get ? LVS.ActionStudio.get(id) : null;
        return '<option value="' + esc(id) + '">' + esc(A ? A.name : saved[id].name || id) + '</option>';
      }).join("") + '</select></div>' : '') +
      '<div style="font-size:11px;opacity:.65;margin-top:4px">Saved actions are in 🤝 Action Studio: put them on A / B / X / Y, add pins, grabs and hits.</div></div>';
    panel.innerHTML = h; panel.scrollTop = sc;
  }
  function setT(t) { S.t = Math.max(0, Math.min(S.dur, t)); if (!S.play) S.cur = at(S.t); }
  function onClick(e) {
    var b = e.target.closest("[data-a]"); if (!b) return;
    var a = b.dataset.a;
    if (a === "close") { toggle(false); return; }
    if (a === "grp") { S.openG[b.dataset.g] = !S.openG[b.dataset.g]; render(); return; }
    if (a === "goto") { S.play = false; setT(+b.dataset.t); render(); return; }
    if (a === "key") {
      S.keys = S.keys.filter(function (k) { return Math.abs(k.t - S.t) > 0.02; });
      S.keys.push({ t: +S.t.toFixed(3), v: Object.assign({}, S.cur) });
      toast("◆ Key at " + S.t.toFixed(2) + " s"); render(); return;
    }
    if (a === "unkey") { var n0 = S.keys.length; S.keys = S.keys.filter(function (k) { return Math.abs(k.t - S.t) > 0.02; }); if (S.keys.length === n0) toast("No key at this time"); render(); return; }
    if (a === "play") { S.play = !S.play; if (!S.play) setT(S.t); else if (!S.keys.length) { S.play = false; toast("Set a key or two first"); } render(); return; }
    if (a === "restpose") { S.cur = rest(); render(); return; }
    if (a === "mirror") {
      var c = S.cur;
      [["uArmLX", "uArmRX", 1], ["uArmLZ", "uArmRZ", -1], ["fArmLX", "fArmRX", 1], ["handL", "handR", 1], ["fingL", "fingR", 1], ["sArmL", "sArmR", 1],
        ["thLX", "thRX", 1], ["thLZ", "thRZ", -1], ["shLX", "shRX", 1], ["footLX", "footRX", 1], ["sLegL", "sLegR", 1]].forEach(function (m) { c[m[1]] = (c[m[0]] || 0) * m[2]; });
      Object.keys(c).forEach(function (k) { if (/^k:.*_L$/.test(k)) c[k.replace(/_L$/, "_R")] = c[k]; });
      render(); return;
    }
    if (a === "new") { if (S.keys.length && !confirm("Start a new animation? Keys you haven't saved are lost.")) return; S.keys = []; S.t = 0; S.play = false; S.cur = rest(); S.editId = null; S.name = ""; render(); return; }
    if (a === "save") { saveAction(); return; }
  }
  function onInput(e) {
    var t = e.target;
    if (t.dataset.ch) {
      S.cur[t.dataset.ch] = +t.value; S.play = false;
      var lb = t.parentNode.querySelector("b"); if (lb) lb.textContent = (+t.value).toFixed(2);
      return;
    }
    var a = t.dataset.a2; if (!a) return;
    if (a === "time") { S.play = false; setT(+t.value); var tn = panel.querySelector("[data-tnow]"); if (tn) tn.textContent = S.t.toFixed(2); if (e.type === "change") render(); else liveSliders(); return; }
    if (a === "dur") { var d = Math.max(0.3, Math.min(12, +t.value || 2)); var k = d / S.dur; S.keys.forEach(function (q) { q.t = +(q.t * k).toFixed(3); }); S.dur = d; S.t = Math.min(S.t * k, d); if (e.type === "change") render(); return; }
    if (a === "loop") { S.loop = t.checked; return; }
    if (a === "name") { S.name = t.value; return; }
    if (a === "openid" && t.value && e.type === "change") { openSaved(t.value); return; }
  }
  // scrubbing: the sliders follow the in-between pose without a full redraw
  function liveSliders() {
    panel.querySelectorAll("input[data-ch]").forEach(function (inp) { var v = S.cur[inp.dataset.ch] || 0; inp.value = v; var lb = inp.parentNode.querySelector("b"); if (lb) lb.textContent = v.toFixed(2); });
  }
  function saveAction() {
    var A = LVS.ActionStudio; if (!A || !A.create) { toast("The Action Studio isn't here"); return; }
    if (!S.keys.length) S.keys.push({ t: 0, v: Object.assign({}, S.cur) });
    var clip = bake(), name = (S.name || "").trim() || "Hand-made " + (Object.keys(store()).length + 1), act = S.editId && A.get(S.editId);
    if (!act) act = A.create(name); else A.rename(act.id, name);
    A.setClip(act.id, clip);
    var all = store(); all[act.id] = { name: name, keys: S.keys, dur: S.dur, loop: S.loop }; setStore(all);
    S.editId = act.id; S.name = name;
    if (LVS.FightPad && LVS.FightPad.sync) try { LVS.FightPad.sync(); } catch (e) {}
    toast("💾 “" + name + "” is in 🤝 Your actions — put it on A / B / X / Y there", 2600); render();
  }
  function openSaved(id) {
    var o = store()[id]; if (!o) return;
    S.keys = JSON.parse(JSON.stringify(o.keys || [])); S.dur = o.dur || 2; S.loop = o.loop !== false; S.editId = id; S.name = o.name || ""; S.t = 0; S.play = false; S.cur = at(0);
    render();
  }
  function tick() {
    var now = performance.now(), dt = Math.min(0.1, (now - (tick.last || now)) / 1000); tick.last = now;
    if (!open || !S.play) return;
    S.t += dt;
    if (S.t > S.dur) { if (S.loop) S.t = S.t % S.dur; else { S.t = S.dur; S.play = false; render(); } }
    var r = panel && panel.querySelector('input[data-a2="time"]'); if (r) r.value = S.t;
    var tn = panel && panel.querySelector("[data-tnow]"); if (tn) tn.textContent = S.t.toFixed(2);
  }
  function toggle(on) {
    open = on === undefined ? !open : !!on;
    if (open && !panel) {
      panel = document.createElement("div"); panel.id = "key-studio";
      panel.addEventListener("click", onClick); panel.addEventListener("input", onInput); panel.addEventListener("change", onInput);
      ["pointerdown", "touchstart", "keydown", "keyup", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      document.body.appendChild(panel);
    }
    if (panel) { panel.style.cssText = css(); panel.style.display = open ? "block" : "none"; }
    if (open) render();
  }
  function init(state) { st = state; (function loop() { tick(); requestAnimationFrame(loop); })(); }
  return { init: init, toggle: toggle, isOpen: function () { return open; }, pose: pose, bake: bake, state: function () { return S; }, _at: at, _save: saveAction };
})();
