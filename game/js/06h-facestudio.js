/* MODULE 6h: FACE STUDIO — try every facial action on your character and,
   for scanned characters with painted eyes and lips, place the real eye and
   mouth openings by hand (js/06g-face.js builds them).

   - Expressions: a slider for every face shape (jaw, smile, frown, angry,
     raised brows, pain, pout, sneer, puffed cheeks, squint), each eye's lid
     on its own (wink), both eyes shut, talking, and where the eyes look.
   - Eyes: move the openings apart or together and up or down, make them
     wider or taller, tilt them, change the iris colour and size, and set
     the eyeballs deeper or further out. Both eyes together (mirrored) or
     one at a time.
   - Tongue: out, tip up/down and side to side, and moving actions
     (teasing, licking the lips).
   - Mouth: move the lip opening left, right, up or down, and widen it.
   - Save keeps the settings for that model on this device; Automatic goes
     back to what the game worked out by itself.
   The camera holds on your face while the studio is open. */
LVS.FaceStudio = (function () {
  var panel = null, btn = null, open = false, tab = "expr", T = null, saved = null, P = null, timer = 0, eyeSel = "L", mirror = true;
  var CH_LBL = { jaw: "Jaw open", smile: "Smile", frown: "Frown", angry: "Angry brows", browUp: "Brows up", pain: "Pain",
    pout: "Pout", sneer: "Sneer", puff: "Cheeks puffed", squint: "Squint",
    browInL: "Left brow, inner: down ↔ up", browInR: "Right brow, inner: down ↔ up", browOutL: "Left brow, outer: down ↔ up", browOutR: "Right brow, outer: down ↔ up",
    furrow: "Brows furrowed (knit)", cheekL: "Left cheek raised (squint)", cheekR: "Right cheek raised (squint)", puffL: "Left cheek: sucked in ↔ puffed", puffR: "Right cheek: sucked in ↔ puffed",
    sneerL: "Nose sneer, left", sneerR: "Nose sneer, right", flare: "Nostrils flare", jawSide: "Jaw: right ↔ left", jawFwd: "Jaw: clenched back ↔ forward",
    smileL: "Smile, left side", smileR: "Smile, right side", lipsIn: "Lips pressed in" };
  // the fine controls that go both ways
  var BOTH = { browInL: 1, browInR: 1, browOutL: 1, browOutR: 1, puffL: 1, puffR: 1, jawSide: 1, jawFwd: 1 };
  var GROUPS = [["Whole face", ["jaw", "smile", "frown", "angry", "browUp", "pain", "pout", "sneer", "puff", "squint"]],
    ["Brows", ["browInL", "browInR", "browOutL", "browOutR", "furrow"]], ["Cheeks", ["cheekL", "cheekR", "puffL", "puffR"]],
    ["Nose", ["sneerL", "sneerR", "flare"]], ["Jaw", ["jawSide", "jawFwd"]], ["Lips", ["smileL", "smileR", "lipsIn"]]];

  function st() { return LVS.State.state; }
  function rig() { var p = st().player; return p && p.rig && !p.humanRig ? p.rig : null; }
  function face() { var r = rig(); return r && LVS.Face.ensure(r); }
  function clone(o) { return JSON.parse(JSON.stringify(o || {})); }
  function blankPreview() { var w = { eyeYaw: 0, eyePitch: 0, winkL: 0, winkR: 0, shut: 0, talk: false, tongue: 0, tUp: 0, tSide: 0, tAnim: null }; LVS.Face.CH.forEach(function (c) { w[c] = 0; }); return w; }

  var CSS = "position:fixed;left:50%;bottom:8px;transform:translateX(-50%);width:min(440px,96vw);max-height:46vh;overflow:auto;z-index:2200;" +
    "background:rgba(18,16,28,0.94);color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:14px;padding:10px 12px;font:12px/1.35 system-ui;";
  function el(tag, css, html) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (html !== undefined) e.innerHTML = html; return e; }
  function button(txt, on, fn) {
    var b = el("button", "background:" + (on ? "#e0457b" : "rgba(255,255,255,.1)") + ";color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:10px;padding:5px 9px;font:600 12px system-ui;cursor:pointer;margin:2px;", txt);
    b.type = "button"; b.onclick = fn; return b;
  }
  function slider(label, val, min, max, step, fn, fmt) {
    var row = el("div", "display:flex;align-items:center;gap:8px;margin:3px 0;");
    var l = el("span", "flex:0 0 118px;opacity:.85", label), v = el("span", "flex:0 0 42px;text-align:right;opacity:.7");
    var r = el("input"); r.type = "range"; r.min = min; r.max = max; r.step = step; r.value = val; r.style.cssText = "flex:1;min-width:0;";
    var show = function () { v.textContent = fmt ? fmt(+r.value) : (+r.value).toFixed(2); };
    r.oninput = function () { show(); fn(+r.value); };
    show(); row.appendChild(l); row.appendChild(r); row.appendChild(v);
    return row;
  }
  function check(label, on, fn) {
    var row = el("label", "display:flex;align-items:center;gap:7px;margin:4px 0;cursor:pointer;");
    var c = el("input"); c.type = "checkbox"; c.checked = on; c.onchange = function () { fn(c.checked); };
    row.appendChild(c); row.appendChild(el("span", "", label)); return row;
  }

  // rebuild the face from the tune a moment after the last change (sliders fire often)
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(function () { var r = rig(); if (r) LVS.Face.rebuild(r, T); }, 90);
  }
  function eyeOf(k) { T.eyes = T.eyes || {}; T.eyes[k] = T.eyes[k] || {}; return T.eyes[k]; }
  function setEye(key, v) {
    // mirrored: both eyes get the same value (moving apart is outward on both sides)
    (mirror ? ["L", "R"] : [eyeSel]).forEach(function (k) { eyeOf(k)[key] = v; });
    changed();
  }

  function render() {
    if (!panel) return;
    panel.innerHTML = "";
    var F = face();
    var head = el("div", "display:flex;align-items:center;gap:6px;margin-bottom:6px;");
    head.appendChild(el("b", "font-size:13px;flex:1", "🎭 Face Studio"));
    head.appendChild(button("✕", false, function () { toggle(false); }));
    panel.appendChild(head);
    if (!F) { panel.appendChild(el("div", "opacity:.8", "This character has no face the studio can work with (it needs a head bone and a skin mesh).")); return; }
    var tabs = el("div", "margin-bottom:6px;");
    [["expr", "Expressions"], ["eyes", "Eyes"], ["mouth", "Mouth"]].forEach(function (t) { tabs.appendChild(button(t[1], tab === t[0], function () { tab = t[0]; render(); })); });
    panel.appendChild(tabs);
    var body = el("div"); panel.appendChild(body);

    if (tab === "expr") {
      // 😶 your own expressions
      var C = LVS.Face.customs ? LVS.Face.customs() : {}, cr = el("div", "margin-bottom:4px;");
      cr.appendChild(button("💾 Save as expression", false, function () {
        var n = (prompt("Name this expression (it joins 🙂 Face's list):", "") || "").trim().slice(0, 24); if (!n) return;
        var key = LVS.Face.saveCustom(n, P); toast("Saved “" + n + "” — pick it with 🙂 Face"); if (confirm("Wear it now?")) LVS.Face.setMood(key); render();
      }));
      Object.keys(C).forEach(function (n) {
        cr.appendChild(button("😶 " + n, false, function () { P = Object.assign(blankPreview(), C[n]); LVS.Face.preview(P); render(); }));
        cr.appendChild(button("✕", false, function () { if (confirm("Delete the expression “" + n + "”?")) { LVS.Face.deleteCustom(n); render(); } }));
      });
      body.appendChild(cr);
      GROUPS.forEach(function (g) {
        body.appendChild(el("div", "font-weight:600;margin:6px 0 1px;opacity:.85", g[0]));
        g[1].forEach(function (c) { if (LVS.Face.CH.indexOf(c) >= 0) body.appendChild(slider(CH_LBL[c] || c, P[c] || 0, BOTH[c] ? -1 : 0, 1, 0.01, function (v) { P[c] = v; LVS.Face.preview(P); })); });
      });
      body.appendChild(slider("Left eye shut", P.winkL, 0, 1, 0.01, function (v) { P.winkL = v; LVS.Face.preview(P); }));
      body.appendChild(slider("Right eye shut", P.winkR, 0, 1, 0.01, function (v) { P.winkR = v; LVS.Face.preview(P); }));
      body.appendChild(slider("Both eyes shut", P.shut, 0, 1, 0.01, function (v) { P.shut = v; LVS.Face.preview(P); }));
      if (F.eyes && F.eyes.length) {
        body.appendChild(slider("Look left / right", P.eyeYaw, -0.4, 0.4, 0.01, function (v) { P.eyeYaw = v; LVS.Face.preview(P); }));
        body.appendChild(slider("Look down / up", P.eyePitch, -0.3, 0.3, 0.01, function (v) { P.eyePitch = v; LVS.Face.preview(P); }));
      }
      body.appendChild(check("Talking (lips move)", P.talk, function (on) { P.talk = on; LVS.Face.preview(P); }));
      var row = el("div", "margin-top:4px;");
      row.appendChild(button("Wink", false, function () { P = blankPreview(); P.winkL = 1; P.smile = 0.6; LVS.Face.preview(P); render(); }));
      row.appendChild(button("Pout", false, function () { P = blankPreview(); P.pout = 1; LVS.Face.preview(P); render(); }));
      row.appendChild(button("Kiss", false, function () { P = blankPreview(); P.pout = 1; P.shut = 0.7; LVS.Face.preview(P); render(); }));
      row.appendChild(button("Clear", false, function () { P = blankPreview(); LVS.Face.preview(P); render(); }));
      body.appendChild(row);
      // the tongue
      body.appendChild(el("div", "font-weight:600;margin:8px 0 2px", "👅 Tongue"));
      var tg = function (lbl, key, lo, fn) {
        return slider(lbl, P[key], lo, 1, 0.01, function (v) { P[key] = v; P.tAnim = null; LVS.Face.preview(P); });
      };
      body.appendChild(tg("Tongue out", "tongue", 0));
      body.appendChild(tg("Tip down ↔ up", "tUp", -1));
      body.appendChild(tg("Tip left ↔ right", "tSide", -1));
      var tr = el("div", "margin-top:2px;");
      [["Tongue out", { tAnim: "out" }], ["Tip out", { tAnim: "blep" }], ["Teasing", { tAnim: "tease", winkL: 1, smile: 0.4 }],
       ["Lick lips", { tAnim: "lick", smile: 0.3 }], ["Lick lower lip", { tAnim: "lickLow" }]].forEach(function (b) {
        tr.appendChild(button(b[0], P.tAnim === b[1].tAnim, function () { P = Object.assign(blankPreview(), b[1]); LVS.Face.preview(P); render(); }));
      });
      body.appendChild(tr);
      // where the tongue sits and its size: it is its own object, so it can
      // be placed to cover the lip properly on this character
      var TT = T.tongue = T.tongue || {};
      var tset = function (k) { return function (v) { TT[k] = v; if (!P.tAnim && !(P.tongue > 0.05)) { P.tAnim = "out"; LVS.Face.preview(P); } LVS.Face.tongueTune(rig(), TT); }; };
      var mmf = function (v) { return v.toFixed(1) + "mm"; };
      var tbox = el("details", "margin-top:4px;"); tbox.open = !!T._tOpen; tbox.ontoggle = function () { T._tOpen = tbox.open; };
      tbox.appendChild(el("summary", "cursor:pointer;opacity:.9", "Place the tongue (left/right, up/down, width, tilt…)"));
      tbox.appendChild(slider("Left ↔ right", TT.dx || 0, -10, 10, 0.1, tset("dx"), mmf));
      tbox.appendChild(slider("Down ↕ up", TT.dy || 0, -10, 10, 0.1, tset("dy"), mmf));
      tbox.appendChild(slider("In ↔ out", TT.dz || 0, -8, 8, 0.1, tset("dz"), mmf));
      tbox.appendChild(slider("Width", TT.w || 1, 0.5, 1.6, 0.01, tset("w")));
      tbox.appendChild(slider("Length", TT.len || 1, 0.5, 1.6, 0.01, tset("len")));
      tbox.appendChild(slider("Tilt", TT.tilt || 0, -40, 40, 1, tset("tilt"), function (v) { return v.toFixed(0) + "°"; }));
      var tf = el("div", "margin-top:2px;");
      tf.appendChild(button("💾 Save tongue", false, function () { var r = rig(); var Tsv = clone(T); delete Tsv._tOpen; LVS.Face.saveTune(r, Tsv); saved = clone(T); toast("Tongue saved for this character"); }));
      tf.appendChild(button("Reset tongue", false, function () { T.tongue = {}; LVS.Face.tongueTune(rig(), null); render(); }));
      tbox.appendChild(tf);
      body.appendChild(tbox);
      body.appendChild(el("div", "opacity:.6;margin-top:4px", "These are for trying out. In play the face follows the 🙂 Face mood (X key)."));
      return;
    }
    if (!F.holesPossible) {
      body.appendChild(el("div", "opacity:.85", F.surfLids ? "No skin texture could be read on this model, so its painted eyes and mouth can't be opened." :
        "This character has real eyes of its own (an eye mesh), so there is nothing to cut open. Use Expressions to try its face."));
      return;
    }
    // placing the face by tapping: each eye, then where the lips meet
    var pr = el("div", "margin:2px 0 6px;padding:6px;border-radius:10px;background:rgba(255,255,255,.06);");
    if (pick) {
      pr.appendChild(el("div", "font-weight:600;color:#ffb3cf;margin-bottom:4px", "📍 " + PICK_STEPS[pick.step]));
      pr.appendChild(button("Cancel", false, function () { stopPick(); render(); }));
    } else {
      pr.appendChild(el("div", "opacity:.8;margin-bottom:4px", T.pts ? "Placed by hand from your taps." : "Eyes or mouth in the wrong place? Point to them on the face."));
      pr.appendChild(button("📍 Point to eyes & mouth", false, startPick));
      if (T.pts) pr.appendChild(button("Forget points", false, function () { delete T.pts; changed(); setTimeout(render, 150); }));
    }
    body.appendChild(pr);
    body.appendChild(check("Real eyes and mouth (openings in the painted face)", F.holes, function (on) { T.holes = on; changed(); setTimeout(render, 150); }));
    if (tab === "eyes") {
      body.appendChild(check("Both eyes together (mirrored)", mirror, function (on) { mirror = on; render(); }));
      if (!mirror) {
        var sel = el("div");
        sel.appendChild(button("Left eye (screen right)", eyeSel === "L", function () { eyeSel = "L"; render(); }));
        sel.appendChild(button("Right eye (screen left)", eyeSel === "R", function () { eyeSel = "R"; render(); }));
        body.appendChild(sel);
      }
      var E = eyeOf(mirror ? "L" : eyeSel);
      body.appendChild(slider("Apart ↔ together", E.dx || 0, -8, 8, 0.1, function (v) { setEye("dx", v); }, function (v) { return v.toFixed(1) + "mm"; }));
      body.appendChild(slider("Down ↕ up", E.dy || 0, -8, 8, 0.1, function (v) { setEye("dy", v); }, function (v) { return v.toFixed(1) + "mm"; }));
      body.appendChild(slider("Width", E.w || 1, 0.6, 1.5, 0.01, function (v) { setEye("w", v); }));
      body.appendChild(slider("Height", E.h || 1, 0.5, 1.8, 0.01, function (v) { setEye("h", v); }));
      body.appendChild(slider("Tilt", E.tilt || 0, -20, 20, 0.5, function (v) { setEye("tilt", v); }, function (v) { return v.toFixed(1) + "°"; }));
      body.appendChild(slider("Iris size", T.irisK || 1, 0.6, 1.5, 0.01, function (v) { T.irisK = v; changed(); }));
      body.appendChild(slider("Eyeballs in ↔ out", T.depth || 0, -6, 4, 0.1, function (v) { T.depth = v; changed(); }, function (v) { return v.toFixed(1) + "mm"; }));
      var cr = el("div", "display:flex;align-items:center;gap:8px;margin:4px 0;");
      cr.appendChild(el("span", "flex:0 0 118px;opacity:.85", "Iris colour"));
      var ci = el("input"); ci.type = "color";
      var c0 = F.icol || [90, 60, 40];
      ci.value = T.iris || "#" + c0.map(function (v) { return ("0" + Math.round(v).toString(16)).slice(-2); }).join("");
      ci.oninput = function () { T.iris = ci.value; changed(); };
      cr.appendChild(ci); cr.appendChild(button("Auto", false, function () { delete T.iris; changed(); setTimeout(render, 150); }));
      body.appendChild(cr);
      var lr = el("div", "display:flex;align-items:center;gap:8px;margin:4px 0;");
      lr.appendChild(el("span", "flex:0 0 118px;opacity:.85", "Eyelid colour"));
      var li = el("input"); li.type = "color";
      var L0 = F.lid.clone(); if (L0.convertLinearToSRGB) L0.convertLinearToSRGB();
      li.value = T.lid || "#" + L0.getHexString();
      li.oninput = function () { T.lid = li.value; changed(); };
      lr.appendChild(li); lr.appendChild(button("Auto", false, function () { delete T.lid; changed(); setTimeout(render, 150); }));
      lr.appendChild(button("Try", false, function () { P.shut = P.shut > 0.5 ? 0 : 1; LVS.Face.preview(P); }));
      body.appendChild(lr);
      body.appendChild(el("div", "opacity:.6", "Tip: look left and right in Expressions to check the eyeballs fill the openings."));
    } else {
      var M = T.mouth = T.mouth || {};
      body.appendChild(slider("Left ↔ right", M.dx || 0, -10, 10, 0.1, function (v) { M.dx = v; changed(); }, function (v) { return v.toFixed(1) + "mm"; }));
      body.appendChild(slider("Down ↕ up", M.dy || 0, -6, 6, 0.1, function (v) { M.dy = v; changed(); }, function (v) { return v.toFixed(1) + "mm"; }));
      body.appendChild(slider("Width", M.w || 1, 0.5, 1.6, 0.01, function (v) { M.w = v; changed(); }));
      body.appendChild(slider("Teeth in ↔ out", M.depth || 0, -4, 3, 0.1, function (v) { M.depth = v; changed(); }, function (v) { return v.toFixed(1) + "mm"; }));
      body.appendChild(check("Show teeth", M.teeth !== false, function (on) { M.teeth = on; changed(); }));
      body.appendChild(slider("Open to check", P.jaw, 0, 1, 0.01, function (v) { P.jaw = v; LVS.Face.preview(P); }));
      body.appendChild(el("div", "opacity:.6", "Line the opening up with the lips' meeting line, with the mouth a little open. If a line of teeth shows when it should be closed, move the teeth in."));
    }
    var foot = el("div", "margin-top:8px;border-top:1px solid rgba(255,255,255,.15);padding-top:6px;");
    foot.appendChild(button("💾 Save", false, function () { var r = rig(); LVS.Face.saveTune(r, T); saved = clone(T); toast("Face saved for this character"); }));
    foot.appendChild(button("Undo changes", false, function () { T = clone(saved); var r = rig(); if (r) LVS.Face.rebuild(r, T); render(); }));
    foot.appendChild(button("Automatic", false, function () { T = {}; var r = rig(); if (r) { LVS.Face.saveTune(r, null); LVS.Face.rebuild(r, T); } saved = {}; render(); toast("Back to the automatic face"); }));
    panel.appendChild(foot);
  }
  var pick = null, PICK_STEPS = ["Tap the middle of the character's RIGHT eye (on the screen's left)", "Now tap the middle of the LEFT eye (on the screen's right)",
    "Now tap the middle of the mouth, where the lips meet"];
  function startPick() {
    pick = { step: 0, pts: [] };
    LVS.Face.setPicker(function (x, y) {
      var r = rig(), p = r && LVS.Face.pick(r, x, y);
      if (!p) { toast("That missed the face. Tap on the face itself"); return; }
      pick.pts.push(p); pick.step++;
      if (pick.step < 3) { render(); return; }
      T.pts = { R: pick.pts[0], L: pick.pts[1], M: pick.pts[2] };
      // the sliders now start from the tapped places
      if (T.eyes) Object.keys(T.eyes).forEach(function (k) { delete T.eyes[k].dx; delete T.eyes[k].dy; });
      if (T.mouth) { delete T.mouth.dx; delete T.mouth.dy; }
      stopPick(); if (r) LVS.Face.rebuild(r, T); render();
      toast("Eyes and mouth placed. Fine-tune with the sliders, then Save");
    });
    render();
  }
  function stopPick() { pick = null; LVS.Face.setPicker(null); }
  function toast(t) { if (window.showToast) window.showToast(t, 1500); }

  function toggle(on) {
    open = on === undefined ? !open : on;
    if (open) {
      var F = face();
      T = clone(F && F.tune); saved = clone(T); P = blankPreview();
      if (!panel) { panel = el("div", CSS); panel.id = "face-studio"; document.body.appendChild(panel); }
      panel.style.display = "block";
      LVS.Face.preview(P);
      LVS.Face.closeUpMe(true);
      render();
    } else {
      stopPick();
      if (panel) panel.style.display = "none";
      LVS.Face.preview(null);
      LVS.Face.closeUpMe(false);
    }
    if (btn) btn.style.background = open ? "rgba(224,69,123,0.9)" : "rgba(27,30,39,0.85)";
  }
  function init() {
    // opened from the "🎛 Studios" menu (js/12-main.js), no button of its own
  }
  // a new character: start the studio over on its face
  var lastRig = null;
  function refresh() { if (open) { var F = face(); T = clone(F && F.tune); saved = clone(T); P = blankPreview(); LVS.Face.preview(P); LVS.Face.closeUpMe(true); render(); } }
  setInterval(function () { if (open && LVS.State.state && rig() !== lastRig) { lastRig = rig(); refresh(); } }, 600);
  return { init: init, toggle: toggle, refresh: refresh, isOpen: function () { return open; } };
})();
