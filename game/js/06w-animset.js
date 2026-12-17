/* MODULE 6w: 🎞 ANIMATIONS — choose the animation each grown-up resident,
   and each playable character, uses for each part of their day.

   Who:   ⭐ every grown-up resident (the defaults), one playable character,
          or one grown-up resident (a choice for them wins over the defaults).
   Slots: residents — standing, walking, running, talking, sitting, eating,
          asleep, cooking, washing, showering, praying, at work, driving,
          on guard, punching, kicking, hit, swimming, treading water, drowning;
          players — standing, walking, running, jumping.
   Each slot plays one of:
     • the game's default (the body's own clip if it has one, js/06v-ownmoves.js)
     • 🎮 the game's shared pose (the body's own clip switched off)
     • one of the body's own clips (Naina, Zara, loaded Mixamo/Meshy models)
     • one of your 🤝 Action Studio actions (js/06n-actionstudio.js)
     • one of the 👋 gestures (js/06m-gestures.js)
   A body without the chosen own clip keeps the default.

   🛡 Children, toddlers and babies are not in the list and always keep the
   game's own animations: no choice made here ever reaches a child (forResident
   and forPlayer both refuse a child). See CHILD-SAFETY-RULES.md. */
LVS.AnimSet = (function () {
  var KEY = "lvs-anims";
  var RES = [
    ["idle", "🧍 Standing"], ["walk", "🚶 Walking"], ["run", "🏃 Running"], ["talk", "💬 Talking"],
    ["sit", "🪑 Sitting"], ["eat", "🍛 Eating"], ["sleep", "😴 Asleep"], ["cook", "🍳 Cooking"],
    ["wash", "🧼 Washing"], ["shower", "🚿 Showering"], ["pray", "🙏 Praying"], ["work", "🧾 At work"],
    ["drive", "🛺 Driving"], ["guard", "🥊 On guard"], ["punch", "👊 Punching"], ["kick", "🦵 Kicking"],
    ["hit", "💥 Getting hit"], ["swim", "🏊 Swimming"], ["tread", "🌊 Treading water"], ["drown", "🆘 Drowning"]];
  var PLAYER = [["idle", "🧍 Standing"], ["walk", "🚶 Walking"], ["run", "🏃 Running"], ["jump", "🤸 Jumping"]];
  var ONCE = { punch: 1, kick: 1, hit: 1 };                // played once through, not looped
  var POSE = { tv: "sit", study: "sit", ride: "sit", eat: "eat", cook: "cook", wash: "wash", shower: "shower", pray: "pray", counter: "work", teach: "talk", drive: "drive" };

  var st = null, panel = null, open = false, who = "all", D = null;
  function data() {
    if (D) return D;
    try { D = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { D = null; }
    if (!D || typeof D !== "object") D = {};
    D.all = D.all || {}; D.res = D.res || {}; D.pl = D.pl || {};
    return D;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data())); } catch (e) { toast("Couldn't save: storage full"); } }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 1800); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* 🛡 a child (any age under 18, any "kid", any baby or toddler) is never set */
  function isChild(R) { return !R || R.role === "kid" || R.baby || R.toddler || (R.age !== undefined && R.age < 18); }

  /* ---------------- what a choice plays ---------------- */
  function clipOf(rig, name) { return LVS.OwnMoves ? LVS.OwnMoves.clipOf(rig, name) : null; }
  function loopFrames(frames, dur) { return { frames: frames, duration: Math.max(0.2, dur || 1), loop: true, speed: 1 }; }
  // a choice ("own:Name", "act:id", "gest:name") made playable on this rig
  function resolve(v, rig) {
    if (!v) return null;
    if (v === "game") return { game: true };
    var i = v.indexOf(":"), k = v.slice(0, i), n = v.slice(i + 1);
    if (k === "own") { var c = clipOf(rig, n); return c ? { native: n, dur: c.duration || 1 } : null; }
    if (k === "act") {
      var a = LVS.ActionStudio && LVS.ActionStudio.get(n), cl = a && a.clip; if (!cl) return null;
      if (cl.native) { var nc = clipOf(rig, cl.native); return nc ? { native: cl.native, dur: nc.duration || 1 } : null; }
      return cl.frames && cl.frames.length ? { frames: loopFrames(cl.frames, cl.duration), dur: cl.duration || 1 } : null;
    }
    if (k === "gest") { var g = LVS.Gestures && LVS.Gestures._LIB && LVS.Gestures._LIB[n]; return g && g.frames ? { frames: loopFrames(g.frames, g.dur), dur: g.dur || 1 } : null; }
    return null;
  }
  function choice(R, slot) {
    var d = data(), mine = d.res[R.id];
    return (mine && mine[slot]) || d.all[slot] || "";
  }

  /* which part of their day R is in now (same reading as js/06v-ownmoves.js) */
  function slotOf(R, o) {
    var c = R.ctl;
    if (c) {
      if (c.mode === "down") return null;
      if (c.hitT > 0) return { slot: "hit", frac: (0.42 - c.hitT) / 0.42 };
      if (o.moving) return { slot: o.spd > 2 ? "run" : "walk" };
      if (c.move) return { slot: c.move.name === "kick" ? "kick" : "punch", frac: c.move.t / Math.max(0.1, c.move.dur) };
      if (R.ctlClip && c.mode !== "flee") return { slot: "guard" };
      return null;
    }
    if (o.GF && o.GF.clip) return null;             // a gesture keeps its own moves
    if (R.swim) { var p = R.swim.pose; return { slot: p === "flail" ? "drown" : (p === "swim" || p === "dive") ? "swim" : "tread", dive: p === "dive" }; }
    if (o.moving) return { slot: o.spd > 2 ? "run" : "walk" };
    if (o.lying) return { slot: "sleep" };
    if (R.state !== "stay" && R.state !== "ride") return { slot: "idle" };
    if (R.pose) {
      var ps = R.pose.indexOf("car") === 0 ? "drive" : POSE[R.pose];
      if (ps === "sit" || ps === "eat") return R.seatH && !(R.talk && !R.seatH) ? { slot: ps } : { slot: R.talk ? "talk" : "idle" };
      if (ps) return { slot: ps };
    }
    return { slot: R.talk ? "talk" : "idle" };
  }

  /* a resident: null (no choice: the game's way), {game:true}, or a clip
     {native, t, hipsY, flat} / {frames, t} */
  function forResident(R, draw, o) {
    if (isChild(R) || !draw) return null;
    var s = slotOf(R, o); if (!s) return null;
    var v = choice(R, s.slot); if (!v) return null;
    var r = resolve(v, draw); if (!r) return null;
    if (r.game) return r;
    var t = ONCE[s.slot] ? Math.max(0, Math.min(0.999, s.frac || 0)) * r.dur : (R.animT || 0);
    if (r.frames) return { frames: r.frames, t: t, slot: s.slot };
    var out = { native: r.native, name: r.native, t: t, slot: s.slot, user: true };
    if (s.slot === "sleep") out.flat = "back";
    else if (s.slot === "swim") out.flat = "front";
    else if (s.slot === "tread" || s.slot === "drown") out.hipsY = 0;
    else if ((s.slot === "sit" || s.slot === "eat") && R.seatH && draw.native) {
      var sc = draw.root.scale.y, hr = draw.hipsRestY || draw.native.hips0.y;
      out.hipsY = (R.seatH + 0.08 * sc / 0.97 - hr * sc) / sc;
    }
    return out;
  }

  /* the player: who they are (a cast character or a resident they play) */
  function playerKey() {
    var p = st && st.player; if (!p) return null;
    if (p.resident) return "play:" + p.resident.id;
    return "cast:" + (LVS.Cast && LVS.Cast.active ? LVS.Cast.active() : "hero");
  }
  function forPlayer(mode, t) {
    var p = st && st.player; if (!p || !p.rig) return null;
    if (p.resident && isChild(p.resident)) return null;                 // 🛡 a played child keeps the game's moves
    var slot = mode === "sprint" ? "run" : mode === "walk" ? "walk" : mode === "jump" ? "jump" : mode === "idle" ? "idle" : null;
    if (!slot) return null;
    var m = data().pl[playerKey()], v = m && m[slot]; if (!v || v === "game") return null;
    var r = resolve(v, p.rig); if (!r || r.game) return null;
    r.t = t; return r;
  }

  /* ---------------- the panel ---------------- */
  function css() {
    var narrow = window.innerWidth < 700;
    return (narrow ? "position:fixed;left:6px;right:6px;top:6px;max-height:46vh;" : "position:fixed;right:8px;top:8px;bottom:8px;width:340px;") +
      "z-index:4005;overflow:auto;padding:10px 12px 14px;border-radius:16px;background:rgba(18,16,28,0.95);border:1px solid rgba(255,255,255,0.18);color:#fff;font:13px system-ui;box-shadow:0 8px 24px rgba(0,0,0,0.5);";
  }
  var SEL = "width:100%;padding:5px 6px;border-radius:8px;background:#221d33;color:#fff;border:1px solid rgba(255,255,255,0.22);font:12px system-ui;";
  var BTN = "padding:5px 10px;border-radius:9px;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.08);color:#fff;font:12px system-ui;cursor:pointer;";
  function people() { var P = LVS.Population; return P && P.all ? P.all().filter(function (R) { return !isChild(R) && !R.gone; }) : []; }
  function resById(id) { return people().filter(function (R) { return String(R.id) === id; })[0] || null; }
  function castList() {
    var C = LVS.Cast, r = C && C.recs, o = [];
    if (r) Object.keys(r).forEach(function (id) { o.push({ id: id, name: r[id].name || id }); });
    if (!o.some(function (c) { return c.id === "hero"; })) o.unshift({ id: "hero", name: "Hero" });
    return o;
  }
  // the clips the chosen one's body has (all residents: every own clip any of them has)
  function clipNames() {
    var seen = {}, out = [];
    function add(rig) { var na = rig && rig.native && rig.native.na; if (na) na.clips.forEach(function (c) { if (!seen[c.name]) { seen[c.name] = 1; out.push(c.name); } }); }
    if (who.indexOf("res:") === 0) { var R = resById(who.slice(4)); if (R) { add(R.rig); add(R.bare); } }
    else if (who.indexOf("cast:") === 0 || who.indexOf("play:") === 0) { if (playerKey() === who && st.player) add(st.player.rig); else people().forEach(function (R) { add(R.rig); }); }
    else people().forEach(function (R) { add(R.rig); });
    if (who.indexOf("res:") !== 0 && st && st.player) add(st.player.rig);
    return out.sort();
  }
  function current() {
    var d = data();
    if (who === "all") return d.all;
    if (who.indexOf("res:") === 0) { var id = who.slice(4); return d.res[id] || (d.res[id] = {}); }
    return d.pl[who] || (d.pl[who] = {});
  }
  function options(val, clips, isAll) {
    var h = '<option value=""' + (val ? "" : " selected") + '>' + (isAll ? "✨ Game default (own clip if the body has one)" : who === "all" ? "" : "✨ Default") + '</option>';
    h += '<option value="game"' + (val === "game" ? " selected" : "") + '>🎮 Game\'s shared pose</option>';
    if (clips.length) { h += '<optgroup label="🦴 Body\'s own clips">'; clips.forEach(function (n) { h += '<option value="own:' + esc(n) + '"' + (val === "own:" + n ? " selected" : "") + '>' + esc(n.replace(/_/g, " ")) + '</option>'; }); h += '</optgroup>'; }
    var acts = LVS.ActionStudio && LVS.ActionStudio.list ? LVS.ActionStudio.list() : [];
    if (acts.length) { h += '<optgroup label="🤝 Your actions">'; acts.forEach(function (a) { h += '<option value="act:' + esc(a.id) + '"' + (val === "act:" + a.id ? " selected" : "") + '>' + esc(a.name || a.id) + '</option>'; }); h += '</optgroup>'; }
    var G = LVS.Gestures && LVS.Gestures._LIB;
    if (G) { var gk = Object.keys(G).filter(function (k) { return G[k] && G[k].frames; }).sort(); if (gk.length) { h += '<optgroup label="👋 Gestures">'; gk.forEach(function (k) { h += '<option value="gest:' + esc(k) + '"' + (val === "gest:" + k ? " selected" : "") + '>' + esc(k.replace(/_/g, " ")) + '</option>'; }); h += '</optgroup>'; } }
    return h;
  }
  function render() {
    if (!panel) return;
    var d = data(), isPl = who.indexOf("cast:") === 0 || who.indexOf("play:") === 0, slots = isPl ? PLAYER : RES, cur = current(), clips = clipNames();
    var h = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><b style="flex:1;font-size:15px">🎞 Animations</b><button type="button" data-a="close" style="' + BTN + '">✕</button></div>';
    h += '<div style="font-size:11.5px;opacity:0.75;margin-bottom:8px">Pick the animation for each part of the day. A body that lacks the chosen clip keeps the default. 🛡 Children keep the game\'s own animations.</div>';
    h += '<select data-a="who" style="' + SEL + 'margin-bottom:10px">';
    h += '<option value="all"' + (who === "all" ? " selected" : "") + '>⭐ All grown-up residents (defaults)</option>';
    h += '<optgroup label="🎮 Playable characters">';
    castList().forEach(function (c) { var k = "cast:" + c.id; h += '<option value="' + esc(k) + '"' + (who === k ? " selected" : "") + '>' + esc(c.name) + (playerKey() === k ? " (you)" : "") + (d.pl[k] && Object.keys(d.pl[k]).length ? " •" : "") + '</option>'; });
    h += '</optgroup>';
    var P = LVS.Population, fams = P && P.families ? P.families() : [];
    fams.forEach(function (f) {
      var M = (f.members || []).filter(function (R) { return !isChild(R) && !R.gone; }); if (!M.length) return;
      h += '<optgroup label="🏠 ' + esc(f.surname) + ' family">';
      M.forEach(function (R) { var k = "res:" + R.id; h += '<option value="' + esc(k) + '"' + (who === k ? " selected" : "") + '>' + esc(R.name || R.first || R.id) + (R.age ? ", " + Math.floor(R.age) : "") + (d.res[R.id] && Object.keys(d.res[R.id]).length ? " •" : "") + '</option>'; });
      h += '</optgroup>';
    });
    // the player's own resident when they play one: their player slots
    if (st && st.player && st.player.resident && !isChild(st.player.resident)) { var pk = playerKey(); h += '<optgroup label="🎮 You, playing"><option value="' + esc(pk) + '"' + (who === pk ? " selected" : "") + '>' + esc(st.player.resident.name || "You") + ' (as player)</option></optgroup>'; }
    h += '</select>';
    if (who.indexOf("res:") === 0) h += '<div style="font-size:11.5px;opacity:0.7;margin:-4px 0 8px">Blank slots follow ⭐ All grown-up residents.</div>';
    slots.forEach(function (s) {
      h += '<label style="display:grid;grid-template-columns:112px 1fr;gap:6px;align-items:center;margin:4px 0"><span>' + s[1] + (cur[s[0]] ? " •" : "") + '</span>' +
        '<select data-slot="' + s[0] + '" style="' + SEL + '">' + options(cur[s[0]] || "", clips, who === "all") + '</select></label>';
    });
    h += '<div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap"><button type="button" data-a="reset" style="' + BTN + '">↺ Reset ' + (who === "all" ? "defaults" : "this one") + '</button>' +
      (who.indexOf("res:") === 0 ? '<button type="button" data-a="watch" style="' + BTN + '">👁 Watch</button>' : '') + '</div>';
    panel.innerHTML = h;
  }
  function onClick(e) {
    var b = e.target.closest("[data-a]"); if (!b || b.tagName === "SELECT") return;
    var a = b.getAttribute("data-a");
    if (a === "close") toggle(false);
    else if (a === "reset") {
      var d = data();
      if (who === "all") d.all = {}; else if (who.indexOf("res:") === 0) delete d.res[who.slice(4)]; else delete d.pl[who];
      save(); render(); toast("🎞 Back to the game's animations");
    } else if (a === "watch") {
      var R = resById(who.slice(4)); if (R && LVS.Cast && LVS.Cast.watch) LVS.Cast.watch(R);
      else if (R && st) { st.focus.x = R.x; st.focus.z = R.z; }
    }
  }
  function onInput(e) {
    var t = e.target;
    if (t.getAttribute("data-a") === "who") {
      var v = t.value;
      if (v.indexOf("res:") === 0 && isChild(resById(v.slice(4)))) v = "all";      // 🛡 never a child
      who = v; render(); return;
    }
    var slot = t.getAttribute("data-slot"); if (!slot || e.type !== "change") return;
    var cur = current();
    if (t.value) cur[slot] = t.value; else delete cur[slot];
    save(); render();
  }
  function toggle(on) {
    open = on === undefined ? !open : !!on;
    if (open && !panel) {
      panel = document.createElement("div"); panel.id = "anim-set";
      panel.addEventListener("click", onClick); panel.addEventListener("change", onInput);
      ["pointerdown", "touchstart", "keydown", "keyup", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      document.body.appendChild(panel);
    }
    if (panel) { panel.style.cssText = css(); panel.style.display = open ? "block" : "none"; }
    if (open) render();
  }
  function init(state) { st = state; }

  return {
    init: init, toggle: toggle, isOpen: function () { return open; },
    forResident: forResident, forPlayer: forPlayer, slotOf: slotOf, isChild: isChild,
    set: function (w, slot, val) { who = w; var c = current(); if (val) c[slot] = val; else delete c[slot]; save(); if (open) render(); },
    get: function (w, slot) { var keep = who; who = w; var c = current()[slot] || ""; who = keep; return c; },
    who: function (w) { if (w !== undefined) { who = w; if (open) render(); } return who; },
    RES: RES, PLAYER: PLAYER
  };
})();
