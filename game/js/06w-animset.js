/* MODULE 6w: 🎞 ANIMATIONS — choose the animation each grown-up resident,
   and each playable character, uses for each part of their day. It lives in
   👥 Cast (js/06c-cast.js): 🎞 Animations in a resident's profile, 🎞 on a 3D
   character's row, and 🎞 Everyone's animations above the residents.

   Who:   every grown-up resident (the defaults), one playable character,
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

  var st = null, D = null;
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

  /* ---------------- the 🎞 Animations section in 👥 Cast (js/06c-cast.js) ----------------
     w: "all" (every grown-up resident), "res:<id>" (one resident),
        "cast:<id>" (a 3D character you play), "play:<id>" (a resident you play) */
  var SEL = "width:100%;padding:5px 6px;border-radius:8px;background:#221d33;color:#fff;border:1px solid rgba(255,255,255,0.22);font:12px system-ui;";
  function people() { var P = LVS.Population; return P && P.all ? P.all().filter(function (R) { return !isChild(R) && !R.gone; }) : []; }
  function resById(id) { return people().filter(function (R) { return String(R.id) === String(id); })[0] || null; }
  function isPl(w) { return w.indexOf("cast:") === 0 || w.indexOf("play:") === 0; }
  function allowed(w) { return w === "all" || isPl(w) && !(w.indexOf("play:") === 0 && !resById(w.slice(5))) || w.indexOf("res:") === 0 && !!resById(w.slice(4)); }
  function table(w) {
    var d = data();
    if (w === "all") return d.all;
    if (w.indexOf("res:") === 0) { var id = w.slice(4); return d.res[id] || (d.res[id] = {}); }
    return d.pl[w] || (d.pl[w] = {});
  }
  function rigFor(w) {
    if (w.indexOf("res:") === 0 || w.indexOf("play:") === 0) { var R = resById(w.slice(w.indexOf(":") + 1)); return R && (R.played && st ? st.player.rig : R.rig); }
    if (w.indexOf("cast:") === 0) {
      if (playerKey() === w && st) return st.player.rig;
      return LVS.Cast && LVS.Cast.rigOf ? LVS.Cast.rigOf(w.slice(5)) : null;
    }
    return null;
  }
  // the clips the body has (all grown-ups: every own clip any of them has)
  function clipNames(w) {
    var seen = {}, out = [];
    function add(rig) { var na = rig && rig.native && rig.native.na; if (na) na.clips.forEach(function (c) { if (!seen[c.name]) { seen[c.name] = 1; out.push(c.name); } }); }
    if (w === "all") people().forEach(function (R) { add(R.rig); });
    else { add(rigFor(w)); if (w.indexOf("res:") === 0) { var R = resById(w.slice(4)); if (R) add(R.bare); } }
    return out.sort();
  }
  function options(w, val, clips) {
    var h = '<option value=""' + (val ? "" : " selected") + '>' + (w.indexOf("res:") === 0 ? "✨ As for everyone" : "✨ Default") + '</option>';
    h += '<option value="game"' + (val === "game" ? " selected" : "") + '>🎮 Game\'s shared pose</option>';
    if (clips.length) { h += '<optgroup label="🦴 Body\'s own clips">'; clips.forEach(function (n) { h += '<option value="own:' + esc(n) + '"' + (val === "own:" + n ? " selected" : "") + '>' + esc(n.replace(/_/g, " ")) + '</option>'; }); h += '</optgroup>'; }
    var acts = LVS.ActionStudio && LVS.ActionStudio.list ? LVS.ActionStudio.list() : [];
    if (acts.length) { h += '<optgroup label="🤝 Your actions">'; acts.forEach(function (a) { h += '<option value="act:' + esc(a.id) + '"' + (val === "act:" + a.id ? " selected" : "") + '>' + esc(a.name || a.id) + '</option>'; }); h += '</optgroup>'; }
    var G = LVS.Gestures && LVS.Gestures._LIB;
    if (G) { var gk = Object.keys(G).filter(function (k) { return G[k] && G[k].frames && k.indexOf("act_") !== 0; }).sort(); if (gk.length) { h += '<optgroup label="👋 Gestures">'; gk.forEach(function (k) { h += '<option value="gest:' + esc(k) + '"' + (val === "gest:" + k ? " selected" : "") + '>' + esc(k.replace(/_/g, " ")) + '</option>'; }); h += '</optgroup>'; } }
    if (val && !/^(game|own:|act:|gest:)/.test(val)) h += '<option value="' + esc(val) + '" selected>' + esc(val) + '</option>';
    return h;
  }
  /* the slots of w, as HTML: a select per slot (data-aslot), saved as soon as it changes */
  function view(w, BTN) {
    if (!allowed(w)) return '<div style="opacity:.75;font-size:12px">🛡 Children keep the game\'s own animations.</div>';
    var cur = table(w), clips = clipNames(w), slots = isPl(w) ? PLAYER : RES, own = clipNames(w).length;
    var h = '<div style="opacity:.7;font-size:11px;margin:2px 0 6px">' +
      (w === "all" ? "For every grown-up resident; a resident's own choices win. " : w.indexOf("res:") === 0 ? "Blank slots follow 🎞 everyone's. " : "When you play them. ") +
      (own ? own + " own clips. " : "") + "A body without the chosen clip keeps the default.</div>";
    slots.forEach(function (s) {
      h += '<label style="display:grid;grid-template-columns:110px 1fr;gap:6px;align-items:center;margin:3px 0;font-size:12px"><span>' + s[1] + (cur[s[0]] ? ' <b style="color:#5ce1ff">•</b>' : "") + '</span>' +
        '<select data-aslot="' + s[0] + '" data-aw="' + esc(w) + '" style="' + SEL + '">' + options(w, cur[s[0]] || "", clips) + '</select></label>';
    });
    h += '<button type="button" data-c="as-reset" data-aw="' + esc(w) + '" style="' + (BTN || "") + 'margin-top:5px">↺ Back to ' + (w.indexOf("res:") === 0 ? "everyone's" : "the game's") + '</button>';
    return h;
  }
  function count(w) { var d = data(), t = w === "all" ? d.all : w.indexOf("res:") === 0 ? d.res[w.slice(4)] : d.pl[w]; return t ? Object.keys(t).length : 0; }
  function onChange(sel) {
    var w = sel.getAttribute("data-aw"), slot = sel.getAttribute("data-aslot");
    if (!w || !slot || !allowed(w)) return false;
    var t = table(w);
    if (sel.value) t[slot] = sel.value; else delete t[slot];
    save(); return true;
  }
  function reset(w) {
    var d = data();
    if (w === "all") d.all = {}; else if (w.indexOf("res:") === 0) delete d.res[w.slice(4)]; else delete d.pl[w];
    save(); toast("🎞 Back to the " + (w.indexOf("res:") === 0 ? "everyone's" : "game's") + " animations");
  }
  function init(state) { st = state; }

  return {
    init: init, view: view, onChange: onChange, reset: reset, count: count, allowed: allowed,
    forResident: forResident, forPlayer: forPlayer, slotOf: slotOf, isChild: isChild, playerKey: playerKey,
    set: function (w, slot, val) { if (!allowed(w)) return false; var t = table(w); if (val) t[slot] = val; else delete t[slot]; save(); return true; },
    get: function (w, slot) { return allowed(w) ? table(w)[slot] || "" : ""; },
    RES: RES, PLAYER: PLAYER
  };
})();
