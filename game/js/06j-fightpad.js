/* MODULE 6j: 🎮 FIGHT PAD — four round buttons, A X B Y, laid out like a
   game controller (Y on top, X left, B right, A at the bottom). Each one
   does whatever fight action you give it, per character:

   - the game's own moves: 👊 Punch combo (jab, cross, hook, kick on
     repeated presses), Jab, Cross, Hook, Kick, 🛡 Block (hold);
   - any of the character's own animations (a Mixamo "Punching", "Kick",
     "Block" ...): it plays and lands a hit part-way through; one whose
     name says block / guard is held like Block.

   🔥 Combos: a run of presses (say A A Y, or X B) made quickly, each
   within 0.7 s of the last, ends in a finishing move that hits harder
   (×1.6) instead of what the last button does. Set them in ⚙.

   The ⚙ corner button (or the load window and 🎞 in the Cast panel) sets
   them. Saved per character (lvs-fightpad-<id>; residents: res-<id>).
   Keyboard: Q = A, R = B, C = X, V = Y. A real gamepad works too (its
   A B X Y buttons). */
LVS.FightPad = (function () {
  var st = null, padEl = null, setupEl = null, lastSig = "", held = {}, gpPrev = [];
  var SLOTS = ["A", "B", "X", "Y"];
  var COLOR = { A: "#5fd068", B: "#ff5a5a", X: "#4aa8ff", Y: "#ffd23f" };
  var KEYS = { KeyQ: "A", KeyR: "B", KeyC: "X", KeyV: "Y" };
  var GAME = [["combo", "👊 Punch combo"], ["jab", "Jab"], ["cross", "Cross"], ["hook", "Hook"], ["kick", "🦵 Kick"], ["block", "🛡 Block (hold)"], ["", "— nothing —"]];
  var SHORT = { combo: "PUNCH", jab: "JAB", cross: "CROSS", hook: "HOOK", kick: "KICK", block: "BLOCK", "": "—" };
  var DEFAULT = { A: "combo", B: "kick", X: "block", Y: "hook" };
  var DEFAULT_COMBOS = [{ seq: ["A", "A", "Y"], act: "hook" }, { seq: ["X", "B"], act: "kick" }, { seq: ["B", "B", "A"], act: "cross" }];
  var POWER = 1.6, GAP = 700, presses = [];

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function pretty(n) { return String(n).replace(/^.*\|/, "").replace(/^mixamo\.com$/i, "clip").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim(); }

  /* ---------- whose buttons ---------- */
  function keyOf() {
    var p = st && st.player; if (!p) return "hero";
    if (p.customSrc && p.customSrc.userData.charId) return p.customSrc.userData.charId;
    if (p.resident) return "res-" + p.resident.id;
    return "hero";
  }
  function clipsOf(rig) {
    var nv = rig && rig.native;
    return nv && nv.na && nv.na.clips ? nv.na.clips.map(function (c) { return { name: c.name, duration: c.duration }; }) : [];
  }
  function playerClips() { var p = st && st.player; return clipsOf(p && p.rig); }
  // a first guess from the clips' names
  function guess(clips) {
    var m = Object.assign({}, DEFAULT), names = (clips || []).map(function (c) { return c.name || c; });
    function find(re, not) { for (var i = 0; i < names.length; i++) if (re.test(names[i]) && not.indexOf(names[i]) < 0) return names[i]; return null; }
    var used = [];
    var pu = find(/punch|jab|cross|strike|boxing|hit(?!_?react)|attack/i, used); if (pu) { m.A = "clip:" + pu; used.push(pu); }
    var kk = find(/kick/i, used); if (kk) { m.B = "clip:" + kk; used.push(kk); }
    var bl = find(/block|guard|defen/i, used); if (bl) { m.X = "clip:" + bl; used.push(bl); }
    var hv = find(/uppercut|hook|elbow|heavy|punch|knee|combo/i, used); if (hv) { m.Y = "clip:" + hv; used.push(hv); }
    m.combos = DEFAULT_COMBOS.map(function (c) { return { seq: c.seq.slice(), act: c.act }; });
    // a special move of its own (a spin kick, a flip …) finishes the first combo
    var sp = find(/spin|flying|special|super|finish|flip|jump.?kick|roundhouse|uppercut/i, used);
    if (sp) m.combos[0].act = "clip:" + sp;
    return m;
  }
  function stored(k) { try { return JSON.parse(localStorage.getItem("lvs-fightpad-" + k) || "null"); } catch (e) { return null; } }
  function save(k, map) { try { localStorage.setItem("lvs-fightpad-" + k, JSON.stringify(map)); } catch (e) {} }
  function mapFor(k, clips) {
    var m = stored(k) || guess(clips), names = (clips || []).map(function (c) { return c.name; }), out = {};
    // a clip that isn't on this body (a swap, a reload of another model) falls back
    SLOTS.forEach(function (s) { var a = m[s] === undefined ? DEFAULT[s] : m[s]; out[s] = /^clip:/.test(a) && names.indexOf(a.slice(5)) < 0 || /^act:/.test(a) && !actOf(a) ? DEFAULT[s] : a; });
    out.combos = (m.combos || DEFAULT_COMBOS).filter(function (c) { return c && c.seq && c.seq.length >= 2 && c.act && !(/^clip:/.test(c.act) && names.indexOf(c.act.slice(5)) < 0); })
      .map(function (c) { return { seq: c.seq.filter(function (x) { return SLOTS.indexOf(x) >= 0; }).slice(0, 4), act: c.act }; })
      .filter(function (c) { return c.seq.length >= 2; });
    return out;
  }
  function current() { return mapFor(keyOf(), playerClips()); }
  function label(a) {
    if (/^clip:/.test(a)) return pretty(a.slice(5)).toUpperCase().slice(0, 9);
    if (/^act:/.test(a)) { var q = actOf(a); return q ? q.name.toUpperCase().slice(0, 9) : "—"; }
    return SHORT[a] !== undefined ? SHORT[a] : a;
  }
  function actName(a) {
    if (/^clip:/.test(a)) return pretty(a.slice(5));
    if (/^act:/.test(a)) { var q = actOf(a); return q ? q.name : "an action"; }
    for (var i = 0; i < GAME.length; i++) if (GAME[i][0] === a) return GAME[i][1].replace(/^\S+\s(?=[A-Z])/, "");
    return a;
  }
  // 🤝 your own actions (js/06n-actionstudio.js) on a button: "act:<id>"
  function acts() { return LVS.ActionStudio ? LVS.ActionStudio.list().filter(function (a) { return a.clip && a.clip.frames; }) : []; }
  function actOf(v) { if (!/^act:/.test(v) || !LVS.ActionStudio) return null; return LVS.ActionStudio.get(v.slice(4)); }
  function actGroup(sel) { var L = acts(); return L.length ? '<optgroup label="🤝 Your actions">' + L.map(function (a) { var v = "act:" + a.id; return '<option value="' + esc(v) + '"' + (sel === v ? " selected" : "") + '>' + esc(a.name) + '</option>'; }).join("") + '</optgroup>' : ''; }
  function isBlock(a) { return a === "block" || (/^clip:/.test(a) && /block|guard|defen/i.test(a)); }

  /* ---------- pressing ---------- */
  function press(s) {
    if (!st || st.appMode !== "game" || held[s]) return;
    held[s] = true;
    var m = current(), a = m[s];
    if (padEl) { var b = padEl.querySelector('[data-pad="' + s + '"]'); if (b) b.classList.add("on"); }
    // 🔥 a combo: this press ends a run of quick presses
    var tnow = performance.now();
    if (presses.length && tnow - presses[presses.length - 1].t > GAP) presses = [];
    presses.push({ s: s, t: tnow }); if (presses.length > 6) presses.shift();
    var hit = (m.combos || []).slice().sort(function (x, y) { return y.seq.length - x.seq.length; }).filter(function (c) {
      if (c.seq.length > presses.length) return false;
      for (var i = 0; i < c.seq.length; i++) if (presses[presses.length - c.seq.length + i].s !== c.seq[i]) return false;
      return true;
    })[0];
    if (hit && /^act:/.test(hit.act)) { presses = []; LVS.ActionStudio.start(hit.act.slice(4)); return; }
    if (hit && !isBlock(hit.act) && LVS.Fight && LVS.Fight.act) {
      presses = [];
      LVS.Fight.act(hit.act, { power: POWER, label: "Combo " + hit.seq.join(" ") + ": " + actName(hit.act) });
      return;
    }
    if (!a) return;
    if (/^act:/.test(a)) { if (LVS.ActionStudio) LVS.ActionStudio.start(a.slice(4)); return; }
    if (isBlock(a)) { st.blocking = true; st.blockClip = /^clip:/.test(a) ? a.slice(5) : null; st.blockT0 = st.elapsed; return; }
    if (LVS.Fight && LVS.Fight.act) LVS.Fight.act(a);
  }
  function release(s) {
    if (!held[s]) return;
    held[s] = false;
    if (padEl) { var b = padEl.querySelector('[data-pad="' + s + '"]'); if (b) b.classList.remove("on"); }
    // block ends when no button holding it is down
    var m = current();
    if (!SLOTS.some(function (q) { return held[q] && isBlock(m[q]); })) { st.blocking = false; st.blockClip = null; }
  }

  /* ---------- the pad on screen ---------- */
  function build() {
    if (padEl) return true;
    var host = document.querySelector("#touch-controls .pad-right");
    if (!host) return false;
    padEl = document.createElement("div");
    padEl.id = "fight-pad";
    var pos = { Y: "left:51px;top:0", X: "left:0;top:51px", B: "left:102px;top:51px", A: "left:51px;top:102px" };
    padEl.innerHTML = SLOTS.map(function (s) {
      return '<button type="button" class="act-btn pad-btn" data-pad="' + s + '" style="' + pos[s] + '">' +
        '<b style="color:' + COLOR[s] + '">' + s + '</b><span data-l></span></button>';
    }).join("") +
      '<button type="button" class="act-btn pad-mini" id="btn-padsetup" title="Set the fight buttons" style="right:2px;top:4px">⚙</button>';
    host.insertBefore(padEl, host.firstChild);
    SLOTS.forEach(function (s) {
      var b = padEl.querySelector('[data-pad="' + s + '"]');
      b.addEventListener("pointerdown", function (e) { e.preventDefault(); press(s); });
      ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { b.addEventListener(ev, function () { release(s); }); });
    });
    padEl.querySelector("#btn-padsetup").addEventListener("click", function (e) { e.preventDefault(); toggleSetup(); });
    sync();
    return true;
  }
  function sync() {
    if (!padEl || !st) return;
    var m = current(), sig = keyOf() + JSON.stringify(m);
    if (sig === lastSig) return;
    lastSig = sig;
    SLOTS.forEach(function (s) {
      var b = padEl.querySelector('[data-pad="' + s + '"]');
      b.querySelector("[data-l]").textContent = label(m[s]);
      b.title = s + ": " + (m[s] ? (/^clip:/.test(m[s]) ? pretty(m[s].slice(5)) : label(m[s])) : "nothing");
    });
    if (setupEl && setupEl.style.display !== "none") renderSetup();
  }

  /* ---------- choosing what each button does ---------- */
  // the four selectors (also used by the Cast's load window)
  function table(clips, map, noHead) {
    var h = (noHead ? '' : '<div style="margin:8px 0 2px;font-weight:700">🎮 Fight buttons</div>') +
      '<div style="opacity:.7;font-size:11px;margin:4px 0">What A, B, X and Y do: the game\'s own moves, this character\'s animations, or 🤝 your own actions (a hold: press again to let go).</div>';
    ["Y", "X", "B", "A"].forEach(function (s) {
      h += '<label style="display:flex;align-items:center;gap:6px;margin:3px 0"><b style="width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:#1c1830;border:1px solid ' + COLOR[s] + ';color:' + COLOR[s] + '">' + s + '</b>' +
        '<select data-pad-slot="' + s + '" style="flex:1;min-width:0;padding:5px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:12px system-ui">' +
        '<optgroup label="The game\'s moves">' + GAME.map(function (g) { return '<option value="' + g[0] + '"' + (map[s] === g[0] ? " selected" : "") + '>' + g[1] + '</option>'; }).join("") + '</optgroup>' +
        (clips.length ? '<optgroup label="Its own animations">' + clips.map(function (c) {
          var v = "clip:" + c.name;
          return '<option value="' + esc(v) + '"' + (map[s] === v ? " selected" : "") + '>' + esc(pretty(c.name)) + ' (' + c.duration.toFixed(1) + 's)</option>';
        }).join("") + '</optgroup>' : '') + actGroup(map[s]) +
        '</select></label>';
    });
    return h;
  }
  function actOptions(clips, sel, noBlock) {
    return '<optgroup label="The game\'s moves">' + GAME.filter(function (g) { return g[0] && !(noBlock && g[0] === "block"); }).map(function (g) { return '<option value="' + g[0] + '"' + (sel === g[0] ? " selected" : "") + '>' + g[1] + '</option>'; }).join("") + '</optgroup>' +
      (clips.length ? '<optgroup label="Its own animations">' + clips.map(function (c) { var v = "clip:" + c.name; return '<option value="' + esc(v) + '"' + (sel === v ? " selected" : "") + '>' + esc(pretty(c.name)) + '</option>'; }).join("") + '</optgroup>' : '') + actGroup(sel);
  }
  function comboTable(clips, map) {
    var sm = "padding:4px 2px;border-radius:7px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:12px system-ui";
    var h = '<div style="margin:10px 0 2px;font-weight:700">🔥 Combos</div><div style="opacity:.7;font-size:11px;margin-bottom:4px">Press the buttons in this order, quickly (within 0.7 s each): the last press becomes a finishing move that hits ' + POWER + '× harder.</div>';
    (map.combos || []).forEach(function (c, i) {
      h += '<div data-combo="' + i + '" style="display:flex;align-items:center;gap:3px;margin:3px 0">';
      for (var k = 0; k < 4; k++) {
        h += '<select data-cs="' + k + '" style="' + sm + ';width:36px;flex:none"><option value="">' + (k < 2 ? "?" : "—") + '</option>' +
          SLOTS.map(function (s) { return '<option' + (c.seq[k] === s ? " selected" : "") + '>' + s + '</option>'; }).join("") + '</select>';
      }
      h += '<span style="opacity:.6">→</span><select data-ca style="' + sm + ';flex:1;min-width:0">' + actOptions(clips, c.act, true) + '</select>' +
        '<button type="button" data-ps="cdel" data-i="' + i + '" style="background:none;border:none;color:#ff9a9a;font-size:15px;cursor:pointer">✕</button></div>';
    });
    return h + '<button type="button" data-ps="cadd" style="margin-top:3px;padding:5px 10px;border-radius:10px;border:1px dashed rgba(255,255,255,.35);background:none;color:#fff;font:600 12px system-ui;cursor:pointer">＋ Add combo</button>';
  }
  function read(root, map) {
    Array.prototype.forEach.call(root.querySelectorAll("select[data-pad-slot]"), function (sel) { map[sel.dataset.padSlot] = sel.value; });
    var rows = root.querySelectorAll("[data-combo]");
    if (rows.length || root.querySelector("[data-ps=cadd]")) {
      map.combos = Array.prototype.map.call(rows, function (r) {
        var seq = Array.prototype.map.call(r.querySelectorAll("select[data-cs]"), function (x) { return x.value; }).filter(Boolean);
        return { seq: seq, act: r.querySelector("select[data-ca]").value };
      });
    }
    return map;
  }
  var draft = null;
  function toggleSetup(force) {
    if (!setupEl) {
      setupEl = document.createElement("div"); setupEl.id = "pad-setup";
      setupEl.style.cssText = "position:fixed;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 110px);z-index:2004;width:min(300px,88vw);max-height:70vh;overflow:auto;" +
        "background:rgba(18,16,28,0.96);color:#fff;border:1px solid rgba(255,255,255,0.2);border-radius:16px;padding:10px 12px;font:13px system-ui;display:none;box-sizing:border-box;";
      document.body.appendChild(setupEl);
      setupEl.addEventListener("change", function () { read(setupEl, draft); });
      setupEl.addEventListener("click", function (e) {
        var b = e.target.closest("[data-ps]"); if (!b) return;
        var c = b.dataset.ps;
        if (c === "close") setupEl.style.display = "none";
        if (c === "reset") { draft = guess(playerClips()); renderSetup(true); }
        if (c === "cadd") { read(setupEl, draft); draft.combos = (draft.combos || []).concat([{ seq: ["A", "B"], act: "kick" }]); renderSetup(true); }
        if (c === "cdel") { read(setupEl, draft); draft.combos.splice(+b.dataset.i, 1); renderSetup(true); }
        if (c === "save") {
          read(setupEl, draft);
          draft.combos = (draft.combos || []).filter(function (x) { return x.seq.length >= 2; });
          save(keyOf(), draft); lastSig = ""; sync();
          setupEl.style.display = "none";
          if (window.showToast) window.showToast("🎮 Fight buttons saved", 1500);
        }
      });
    }
    var show = force !== undefined ? force : setupEl.style.display === "none";
    if (show) { draft = current(); renderSetup(true); }
    setupEl.style.display = show ? "block" : "none";
  }
  function renderSetup(fresh) {
    if (!setupEl) return;
    if (!fresh && draft) read(setupEl, draft);
    var p = st.player, who = p.resident ? p.resident.first : (LVS.Cast && LVS.Cast.recs[LVS.Cast.active()] ? LVS.Cast.recs[LVS.Cast.active()].name : "you");
    setupEl.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:14px">🎮 ' + esc(who) + '\'s fight buttons</b>' +
      '<button type="button" data-ps="close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>' +
      table(playerClips(), draft || current(), true) + comboTable(playerClips(), draft || current()) +
      '<div style="opacity:.6;font-size:11px;margin:4px 0">Keys: Q = A · R = B · C = X · V = Y · or a gamepad</div>' +
      '<div style="display:flex;gap:6px;margin-top:8px">' +
      '<button type="button" data-ps="reset" style="flex:1;padding:8px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:none;color:#fff;font:600 12px system-ui;cursor:pointer">↺ Guess again</button>' +
      '<button type="button" data-ps="save" style="flex:1;padding:8px;border-radius:12px;border:none;background:#5ce1ff;color:#111;font:700 12px system-ui;cursor:pointer">Save</button></div>';
  }

  /* ---------- a real gamepad ---------- */
  function poll() {
    if (!navigator.getGamepads) return;
    var gps = navigator.getGamepads(), g = null;
    for (var i = 0; gps && i < gps.length; i++) if (gps[i] && gps[i].connected) { g = gps[i]; break; }
    if (!g) return;
    // standard mapping: 0 A, 1 B, 2 X, 3 Y
    for (var k = 0; k < 4; k++) {
      var down = !!(g.buttons[k] && g.buttons[k].pressed), s = SLOTS[k];
      if (down && !gpPrev[k]) press(s);
      if (!down && gpPrev[k]) release(s);
      gpPrev[k] = down;
    }
  }

  function init(state) {
    if (st) return;
    st = state;
    var tries = 0, t = setInterval(function () { if (build() || ++tries > 600) clearInterval(t); }, 300);
    setInterval(sync, 700);
    window.addEventListener("keydown", function (e) {
      if (!st || st.appMode !== "game" || e.repeat || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return;
      if (KEYS[e.code]) press(KEYS[e.code]);
    });
    window.addEventListener("keyup", function (e) { if (KEYS[e.code]) release(KEYS[e.code]); });
    window.addEventListener("blur", function () { SLOTS.forEach(release); });
  }
  return { init: init, poll: poll, press: press, release: release, sync: sync, current: current, guess: guess, table: table, read: read,
    save: save, mapFor: mapFor, clipsOf: clipsOf, open: function () { toggleSetup(true); }, SLOTS: SLOTS };
})();
