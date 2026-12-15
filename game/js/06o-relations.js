/* =========================================================================
   💞 Relations — how two residents feel about each other.
   Each person holds their own feelings towards each other person, out of 100:
     happy  · how much they enjoy the other's company
     anger  · how cross they are with them
     trust  · how much they rely on them
     love   · warmth and care (family love counts)
     lust   · physical attraction — ONLY ever between two adults who aren't
              family (a married couple can). For any pair with a child, or
              family, it is always 0: code enforces it on every read and write.
     fear   · how much they want to keep away
   The stats move by themselves (time together, hugs, pushes, fights) and
   predict what the two will do next. Rules turn a stat into an animated
   action when the two are near each other, and the Soft Parts studio can use
   a stat as a shape-change event (grown-up bodies only: children never have
   soft parts).
   ========================================================================= */
LVS.Relations = (function () {
  var st = null, data = null, rules = null, saveT = 0, tickT = 0, ruleCd = {}, pairCd = {};
  var STATS = [
    { k: "happy", label: "Happy", icon: "😊", col: "#ffd166" },
    { k: "anger", label: "Anger", icon: "😠", col: "#ef476f" },
    { k: "trust", label: "Trust", icon: "🤝", col: "#06d6a0" },
    { k: "love", label: "Love", icon: "❤️", col: "#ff6fa8" },
    { k: "lust", label: "Attraction", icon: "🔥", col: "#ff8a3d", adults: true },
    { k: "fear", label: "Fear", icon: "😨", col: "#9b8cff" }
  ];
  var SK = STATS.map(function (s) { return s.k; });
  function P() { return LVS.Population && LVS.Population.ready && LVS.Population.ready() ? LVS.Population : null; }
  function B() { return LVS.Brain; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function clamp(v) { return Math.max(0, Math.min(100, +v || 0)); }
  function toast(t) { if (window.showToast) window.showToast(t, 2200); }

  /* ---------------- who may feel attraction: grown-ups, not family ---------------- */
  function adult(X) { return !!X && (X.role === "adult" || X.role === "elder"); }
  function kid(X) { return !X || X.role === "kid" || X.kind === "girl" || X.kind === "boy"; }
  function famRel(A, O) { return B() && B().relation && A.family === O.family ? B().relation(A, O) : null; }
  function spouse(A, O) { var r = famRel(A, O); return r === "husband" || r === "wife"; }
  function mayLust(A, O) {
    if (!A || !O || A === O || kid(A) || kid(O) || !adult(A) || !adult(O)) return false;
    if (A.family === O.family && !spouse(A, O)) return false;
    return B() && B().mayLove ? !!B().mayLove(A, O) : true;
  }
  function pairOk(A, O) { return mayLust(A, O) && mayLust(O, A); }

  /* ---------------- storage ---------------- */
  function load() {
    if (data) return;
    try { data = JSON.parse(localStorage.getItem("lvs-relations") || "{}") || {}; } catch (e) { data = {}; }
    try { rules = JSON.parse(localStorage.getItem("lvs-rel-rules") || "[]") || []; } catch (e) { rules = []; }
  }
  function save() { saveT = 2; }
  function flush() {
    try { localStorage.setItem("lvs-relations", JSON.stringify(data)); } catch (e) {}
    try { localStorage.setItem("lvs-rel-rules", JSON.stringify(rules)); } catch (e) {}
  }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10007) / 10007; }
  function key(A, O) { return A.id + ">" + O.id; }
  // first impressions: family, or neighbours with a little personality
  function seed(A, O) {
    var h1 = hash(key(A, O)), h2 = hash(O.id + "~" + A.id), h3 = hash("l" + key(A, O)), s;
    var r = famRel(A, O);
    if (r === "husband" || r === "wife") s = { happy: 70, anger: 6, trust: 80, love: 82, lust: 70, fear: 0 };
    else if (r) s = { happy: 66, anger: 8, trust: 78, love: 72, lust: 0, fear: kid(A) ? 2 : 0 };
    else s = { happy: 30 + h1 * 25, anger: h2 * h2 * 18, trust: 28 + h2 * 28, love: h1 * 10, lust: mayLust(A, O) ? h3 * h3 * 35 : 0, fear: kid(A) && !kid(O) ? 12 : h3 * 6 };
    // what they already told the AI they feel (affection −1..1, attraction 0..1)
    var f = B() && B().feelOf && A.brain ? B().feelOf(A, "res:" + O.id, O) : null;
    if (f) {
      if (isFinite(f.a)) { s.love = clamp(Math.max(s.love, f.a * 100)); s.anger = clamp(Math.max(s.anger, -f.a * 100)); s.happy = clamp(s.happy + f.a * 20); }
      if (isFinite(f.l)) s.lust = clamp(f.l * 100);
    }
    SK.forEach(function (k) { s[k] = Math.round(clamp(s[k])); });
    return s;
  }
  // A's feelings towards O (always safe: attraction is 0 unless allowed)
  function get(A, O) {
    load();
    if (!A || !O || A === O) return null;
    var k = key(A, O), s = data[k];
    if (!s) s = data[k] = seed(A, O);
    if (!mayLust(A, O)) s.lust = 0;
    return s;
  }
  function set(A, O, stat, v) {
    var s = get(A, O); if (!s || SK.indexOf(stat) < 0) return;
    s[stat] = stat === "lust" && !mayLust(A, O) ? 0 : Math.round(clamp(v) * 10) / 10;
    save(); syncBrain(A, O, s);
  }
  function bump(A, O, d) {
    var s = get(A, O); if (!s) return;
    Object.keys(d).forEach(function (k) { if (SK.indexOf(k) >= 0) s[k] = Math.round(clamp(s[k] + d[k]) * 10) / 10; });
    if (!mayLust(A, O)) s.lust = 0;
    save(); syncBrain(A, O, s);
  }
  // keep the AI's own feelings (what they say in a talk) in step
  function syncBrain(A, O, s) {
    if (!A.brain || !B() || !B().feelOf) return;
    var kk = "res:" + O.id, f = B().feelOf(A, kk, O);
    if (!f) { A.brain.feel = A.brain.feel || {}; f = A.brain.feel[kk] = { n: O.name, a: 0, l: 0 }; }
    f.a = Math.max(-1, Math.min(1, (s.love * 0.7 + s.happy * 0.3 - s.anger) / 100));
    f.l = mayLust(A, O) ? s.lust / 100 : 0;
    try { localStorage.setItem("lvs-brain-" + A.id, JSON.stringify(A.brain)); } catch (e) {}
  }
  // the strongest feeling R holds right now towards anyone within reach (0..1)
  function felt(R, stat, reach) {
    var pp = P(); if (!R || !pp || SK.indexOf(stat) < 0) return 0;
    if (stat === "lust" && !adult(R)) return 0;
    var best = 0, rr = reach || 8;
    pp.all().forEach(function (O) {
      if (O === R || !O.root || Math.abs(O.x - R.x) > rr || Math.abs(O.z - R.z) > rr || Math.hypot(O.x - R.x, O.z - R.z) > rr) return;
      var s = data && data[key(R, O)]; if (!s) return;
      var v = stat === "lust" && !mayLust(R, O) ? 0 : s[stat] / 100;
      if (v > best) best = v;
    });
    return best;
  }

  /* ---------------- what they're likely to do next ---------------- */
  // each with a chance out of 100, who starts it, and the move that plays it out
  function predict(A, O) {
    var a = get(A, O), b = get(O, A); if (!a || !b) return [];
    var fam = A.family === O.family, kids = kid(A) || kid(O), out = [];
    function add(label, ch, by, move, note) { ch = Math.round(Math.max(0, Math.min(99, ch))); if (ch >= 5) out.push({ label: label, chance: ch, by: by, move: move, note: note || "" }); }
    var angry = a.anger >= b.anger ? A : O, angerHi = Math.max(a.anger, b.anger);
    var mixed = kids && !(kid(A) && kid(O));                       // a grown-up never pushes a child
    add(mixed ? "Argue" : "Argue and push", angerHi * 0.9 - Math.min(a.love, b.love) * 0.3 - (kids ? 15 : 0), angry, mixed ? "shake_head" : "push");
    add("Keep away from each other", Math.max(a.fear, b.fear) * 0.9 + (100 - Math.min(a.trust, b.trust)) * 0.25 - 20, a.fear >= b.fear ? A : O, null);
    add(fam ? "Hug — family time" : "Hug", (a.love + b.love) * 0.35 + (a.happy + b.happy) * 0.2 - angerHi * 0.6 - (fam ? 0 : 20), a.love >= b.love ? A : O, "hug");
    add("Chat and laugh together", (a.happy + b.happy) * 0.45 - angerHi * 0.5, a.happy >= b.happy ? A : O, "laugh");
    if (kids) add(kid(A) && kid(O) ? "Play together" : "High five", (a.happy + b.happy) * 0.4 - angerHi * 0.4, kid(A) ? A : O, "high_five");
    else add(fam ? "Pat on the back" : "Shake hands", (a.trust + b.trust) * 0.35 - angerHi * 0.4 + (fam ? 0 : 5), a.trust >= b.trust ? A : O, fam ? "pat_back" : "handshake");
    if (fam && !kids && !spouse(A, O)) add("Look after each other", (a.love + b.love) * 0.4 + (a.trust + b.trust) * 0.1 - angerHi * 0.5, A, "pat_back");
    if (fam && kids) add(kid(A) ? O.first + " looks after " + A.first : A.first + " looks after " + O.first, Math.max(a.love, b.love) * 0.8 - angerHi * 0.4, kid(A) ? O : A, "hug");
    // romance: two grown-ups who aren't family (or a married couple), both ways
    if (pairOk(A, O)) {
      var spark = Math.min(a.lust, b.lust), warm = Math.min(a.love, b.love);
      add(spouse(A, O) ? "A kiss" : "A first kiss", spark * 0.65 + warm * 0.35 - angerHi * 0.6 - (spouse(A, O) ? 0 : 15), a.lust >= b.lust ? A : O, "kiss");
      add(spouse(A, O) ? "An evening out together" : "Go on a date", (spark + warm) * 0.45 + Math.min(a.trust, b.trust) * 0.15 - angerHi * 0.5 - 15, A, null);
      add("Flirt", Math.max(a.lust, b.lust) * 0.6 + Math.min(a.happy, b.happy) * 0.2 - angerHi * 0.4 - 10, a.lust >= b.lust ? A : O, "laugh", "one-sided if only one of them feels it");
    }
    return out.sort(function (x, y) { return y.chance - x.chance; });
  }

  /* ---------------- playing a move between them ---------------- */
  function busy(R) { return !R || !R.root || R.gest || R.ctl || R.bathing || R.lie || R.state === "ride" || R.inVehicle || R.grabbed; }
  function doMove(by, other, move) {
    var G = LVS.Gestures; if (!G || !move) return false;
    if (/^act:/.test(move)) {                                    // an Action Studio action: only you can perform those
      if (!by.played || !LVS.ActionStudio) return false;
      return LVS.ActionStudio.start(move.slice(4));
    }
    if (by.played) return false;                                  // you decide what you do yourself
    if (busy(by)) return false;
    if (move === "kiss" && !pairOk(by, other)) return false;      // never with a child or family
    if (move === "push" && (kid(by) || kid(other)) && !(kid(by) && kid(other))) return false;   // no grown-up pushes a child
    var pairMove = ["hug", "handshake", "high_five", "pat_back", "push", "kiss"].indexOf(move) >= 0;
    if (pairMove) G.interact(by, other.played ? "player" : other, move);
    else G.play(by, move, { face: { x: other.x, z: other.z } });
    return true;
  }
  // a move between two people changes how they feel
  var AFTER = {
    hug: [{ happy: 6, love: 3, trust: 3, anger: -6 }, { happy: 6, love: 3, trust: 3, anger: -6 }],
    handshake: [{ trust: 4, happy: 2 }, { trust: 4, happy: 2 }],
    high_five: [{ happy: 6 }, { happy: 6 }],
    pat_back: [{ trust: 3, love: 2 }, { trust: 3, happy: 3 }],
    push: [{ anger: -10 }, { anger: 18, fear: 8, trust: -10, happy: -8 }],
    kiss: [{ happy: 8, love: 4, lust: 3 }, { happy: 8, love: 4, lust: 3 }]
  };
  function after(R, T, move) {
    if (!R || !T || T === "player" && !(st.player.resident)) return;
    var O = T === "player" ? st.player.resident : T, m = String(move || "").replace(/^.*?(hug|handshake|high_five|pat_back|push|kiss).*$/, "$1"), d = AFTER[m];
    if (!d || !O || O === R) return;
    bump(R, O, d[0]); bump(O, R, d[1]);
  }
  // someone was hit by someone else
  function hurt(victim, by) { if (victim && by && victim !== by) { bump(victim, by, { anger: 25, fear: 15, trust: -20, happy: -15 }); bump(by, victim, { anger: 5 }); } }

  /* ---------------- life: time together, and the rules ---------------- */
  function nearPairs(maxD) {
    var pp = P(); if (!pp) return [];
    var p = st.player, list = pp.all().filter(function (R) { return R.root && Math.hypot(R.x - p.x, R.z - p.z) < 70; }), out = [];
    for (var i = 0; i < list.length; i++) for (var j = i + 1; j < list.length; j++) {
      var A = list[i], O = list[j], d = Math.hypot(A.x - O.x, A.z - O.z);
      if (d < maxD) out.push([A, O, d]);
    }
    return out;
  }
  function tick() {
    var now = st.elapsed;
    nearPairs(6).forEach(function (q) {
      var A = q[0], O = q[1];
      [[A, O], [O, A]].forEach(function (x) {
        var s = get(x[0], x[1]); if (!s) return;
        // company slowly settles feelings: anger and fear fade, friends get happier
        s.anger = clamp(s.anger - 0.15); s.fear = clamp(s.fear - 0.1);
        if (s.anger < 40) { s.happy = clamp(s.happy + (s.love > 40 ? 0.12 : 0.05)); s.trust = clamp(s.trust + 0.04); }
        if (!mayLust(x[0], x[1])) s.lust = 0;
      });
      // what they do, by themselves (not you): now and then the likeliest thing
      var pk = key(A, O);
      if (q[2] < 4 && (!pairCd[pk] || now - pairCd[pk] > 75) && Math.random() < 0.05) {
        var top = predict(A, O).filter(function (x) { return x.move && x.chance >= 55; })[0];
        if (top && Math.random() * 100 < top.chance) { pairCd[pk] = now; var oth = top.by === A ? O : A; doMove(top.by, oth, top.move); }
      }
    });
    // your rules
    var pp = P(); if (!pp || !rules.length) return;
    var byId = {}; pp.all().forEach(function (R) { byId[R.id] = R; });
    rules.forEach(function (r, i) {
      if (r.off) return;
      var A = byId[r.a], O = byId[r.b]; if (!A || !O || !A.root || !O.root) return;
      if (Math.hypot(A.x - O.x, A.z - O.z) > (r.near || 3)) return;
      var rk = "r" + i + (r.made || ""); if (ruleCd[rk] && now - ruleCd[rk] < (r.cd || 45)) return;
      if (r.stat === "lust" && !pairOk(A, O)) return;               // never: a child, or family
      var from = r.dir === "ba" ? [O, A] : [A, O];
      function hits(X, Y) { var v = get(X, Y)[r.stat]; return r.op === "<" ? v < r.val : v > r.val; }
      var ok = r.dir === "either" ? hits(A, O) || hits(O, A) : r.dir === "both" ? hits(A, O) && hits(O, A) : hits(from[0], from[1]);
      if (!ok) return;
      var by = r.dir === "ba" ? O : A, other = by === A ? O : A;
      if (r.dir === "either" && !hits(A, O)) { by = O; other = A; }
      ruleCd[rk] = now;
      if (doMove(by, other, r.move)) { if (r.say && LVS.Talk && LVS.Talk.shout && !by.played) LVS.Talk.shout(by, r.say); }
    });
  }
  function update(dt) {
    if (!st) return;
    load();
    if (saveT > 0 && (saveT -= dt) <= 0) flush();
    tickT -= dt; if (tickT > 0) return; tickT = 1;
    try { tick(); } catch (e) { if (window.console) console.warn("Relations:", e); }
    if (open) refresh();
  }

  /* ---------------- the view inside 👥 Cast ---------------- */
  var open = false, host = null, selA = null, selB = null, ruleForm = null;
  var ICON = { man: "👨", woman: "👩", boy: "👦", girl: "👧" };
  function face(R) { return R.role === "elder" ? (R.kind === "man" ? "👴" : "👵") : ICON[R.kind] || "🙂"; }
  function byId(id) { var pp = P(); return pp ? pp.all().filter(function (R) { return R.id === id; })[0] || null : null; }
  var BTN = "padding:4px 9px;border-radius:12px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.07);color:#fff;font:600 11px system-ui;cursor:pointer;";
  function picker(side, cur, other) {
    var pp = P(); if (!pp) return "";
    var h = '<select data-rel="pick' + side + '" style="width:100%;padding:4px;border-radius:8px;font:12px system-ui;background:#2a2438;color:#fff;border:1px solid rgba(255,255,255,.25)">';
    h += '<option value="">— pick someone —</option>';
    pp.families().forEach(function (f) {
      h += '<optgroup label="The ' + esc(f.surname) + ' family">';
      f.members.forEach(function (R) {
        h += '<option value="' + R.id + '"' + (cur === R ? " selected" : "") + (other === R ? " disabled" : "") + '>' + face(R) + " " + esc(R.first) + (R.played ? " (you)" : "") + (R.role === "kid" ? " · child" : R.role === "elder" ? " · elder" : "") + "</option>";
      });
      h += "</optgroup>";
    });
    return h + "</select>";
  }
  var editing = false;
  function bars(A, O, side) {
    if (!A || !O) return '<div style="opacity:.6;font-size:11px;margin-top:8px">Pick two different people to see how they feel.</div>';
    var s = get(A, O), ok = mayLust(A, O), h = '<div style="font-size:10px;opacity:.7;margin:4px 0 2px">' + esc(A.first) + " towards " + esc(O.first) + "</div>";
    STATS.forEach(function (S) {
      var locked = S.adults && !ok, v = locked ? 0 : s[S.k];
      if (editing) {                       // ✏️ plain sliders with − and +
        h += '<div style="font-size:11px;margin:3px 0" title="' + S.label + '"><div style="display:flex;justify-content:space-between"><span>' + S.icon + " " + S.label + '</span><b>' + (locked ? "🔒 0" : Math.round(v) + "%") + "</b></div>" +
          (locked ? '<div style="font-size:10px;opacity:.6">Always 0 for this pair</div>' :
          '<div style="display:flex;align-items:center;gap:3px"><button type="button" data-rel="nudge" data-side="' + side + '" data-k="' + S.k + '" data-d="-10" style="' + BTN + 'padding:1px 7px">−</button>' +
          '<input type="range" data-rel="stat" data-side="' + side + '" data-k="' + S.k + '" min="0" max="100" step="1" value="' + Math.round(v) + '" style="flex:1;min-width:0;accent-color:' + S.col + '">' +
          '<button type="button" data-rel="nudge" data-side="' + side + '" data-k="' + S.k + '" data-d="10" style="' + BTN + 'padding:1px 7px">+</button></div>') + "</div>";
        return;
      }
      h += '<div style="display:flex;align-items:center;gap:4px;font-size:11px;margin:2px 0" title="' + (locked ? "Always 0: " + (kid(A) || kid(O) ? "a child is involved" : "they're family") : S.label) + '">' +
        '<span style="width:16px;text-align:center">' + S.icon + '</span>' +
        '<span style="flex:1;position:relative;height:9px;border-radius:5px;background:rgba(255,255,255,.12);overflow:hidden"><span style="position:absolute;left:0;top:0;bottom:0;width:' + v + '%;background:' + (locked ? "#555" : S.col) + '"></span>' +
        (locked ? "" : '<input type="range" data-rel="stat" data-side="' + side + '" data-k="' + S.k + '" min="0" max="100" step="1" value="' + Math.round(v) + '" style="position:absolute;inset:0;width:100%;margin:0;opacity:0;cursor:pointer">') + '</span>' +
        '<b style="width:30px;text-align:right">' + (locked ? "🔒" : Math.round(v) + "%") + "</b></div>";
    });
    return h;
  }
  function relWord(A, O) {
    var r = famRel(A, O);
    if (r) return esc(O.first) + " is " + esc(A.first) + "'s " + r;
    return kid(A) || kid(O) ? "Neighbours" + (kid(A) && kid(O) ? " — two children" : " — one is a child") : "Neighbours — two grown-ups";
  }
  function moveOptions(cur, A, O) {
    var G = LVS.Gestures, h = "", pairs = ["hug", "handshake", "high_five", "pat_back", "push"].concat(A && O && pairOk(A, O) ? ["kiss"] : []);
    h += '<optgroup label="Together">' + pairs.map(function (m) { return '<option value="' + m + '"' + (cur === m ? " selected" : "") + ">" + m.replace("_", " ") + "</option>"; }).join("") + "</optgroup>";
    if (G && G.names) h += '<optgroup label="A move">' + G.names().map(function (m) { return '<option value="' + m + '"' + (cur === m ? " selected" : "") + ">" + m.replace(/_/g, " ") + "</option>"; }).join("") + "</optgroup>";
    var acts = LVS.ActionStudio && LVS.ActionStudio.list ? LVS.ActionStudio.list() : [];
    if (acts.length) h += '<optgroup label="🎬 Your actions (when you play them)">' + acts.map(function (a) { return '<option value="act:' + a.id + '"' + (cur === "act:" + a.id ? " selected" : "") + ">" + esc(a.name) + "</option>"; }).join("") + "</optgroup>";
    return h;
  }
  function html() {
    var A = selA && byId(selA), O = selB && byId(selB);
    if (A && O && A === O) O = null;
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:15px">💞 Relations</b>' +
      '<button type="button" data-rel="back" style="' + BTN + '">← Cast</button></div>';
    if (!P()) return h + '<div style="opacity:.7">⏳ The families are on their way…</div>';
    h += '<div style="opacity:.65;font-size:11px;margin-bottom:6px">Pick two people. Each square shows how that person feels about the other. Attraction exists only between two grown-ups who aren\'t family; with a child it is always 0 🔒.</div>';
    h += '<div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:6px"><button type="button" data-rel="edit" style="' + BTN + (editing ? 'background:#ff6fa8;border:none;' : '') + '">' + (editing ? "✔ Done editing" : "✏️ Edit feelings") + '</button></div>';
    h += '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">';
    [[A, O, "A"], [O, A, "B"]].forEach(function (x) {
      h += '<div style="aspect-ratio:1/1;min-height:150px;box-sizing:border-box;border-radius:12px;padding:6px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);overflow:auto">' +
        picker(x[2], x[0], x[1]) + (x[0] ? '<div style="font-size:22px;text-align:center;margin:3px 0 0">' + face(x[0]) + '</div>' : '') + bars(x[0], x[1], x[2]) + "</div>";
    });
    h += "</div>";
    if (!A || !O) return h;
    // ✏️ moments that change how both feel, as if they had happened
    if (editing) h += '<div style="font-size:11px;opacity:.75;margin:6px 0 2px">Or make something happen between them:</div><div style="display:flex;gap:4px;flex-wrap:wrap">' +
      MOMENTS.map(function (m, i) { return '<button type="button" data-rel="moment" data-i="' + i + '" style="' + BTN + '" title="' + esc(m.tip(A, O)) + '">' + m.label + "</button>"; }).join("") + "</div>";
    h += '<div style="font-size:11px;opacity:.75;margin:6px 0 2px">' + relWord(A, O) + " · " + Math.round(Math.hypot(A.x - O.x, A.z - O.z)) + " m apart</div>";
    // predictions
    var pr = predict(A, O).slice(0, 5);
    h += '<div style="font-weight:700;margin:8px 0 3px">🔮 What they\'ll likely do</div>';
    h += pr.length ? pr.map(function (x) {
      return '<div style="display:flex;align-items:center;gap:6px;font-size:12px;margin:2px 0"><span style="flex:1">' + esc(x.label) + ' <span style="opacity:.55;font-size:10px">' + (x.move ? "· " + esc(x.by.first) + " starts" : "") + (x.note ? " · " + esc(x.note) : "") + '</span></span>' +
        '<span style="width:56px;height:7px;border-radius:4px;background:rgba(255,255,255,.12);overflow:hidden;display:inline-block"><span style="display:block;height:100%;width:' + x.chance + '%;background:#5ce1ff"></span></span><b style="width:30px;text-align:right">' + x.chance + '%</b>' +
        (x.move ? '<button type="button" data-rel="do" data-by="' + x.by.id + '" data-move="' + x.move + '" style="' + BTN + 'padding:2px 6px" title="Make it happen now">▶</button>' : '') + "</div>";
    }).join("") : '<div style="opacity:.6;font-size:12px">Nothing much — they hardly notice each other.</div>';
    h += '<div style="opacity:.55;font-size:10px;margin-top:2px">When they\'re close, the likeliest thing sometimes happens by itself.</div>';
    // rules for this pair
    var mine = rules.map(function (r, i) { return [r, i]; }).filter(function (x) { return x[0].a === A.id && x[0].b === O.id || x[0].a === O.id && x[0].b === A.id; });
    h += '<div style="font-weight:700;margin:10px 0 3px">⚡ When a feeling passes a line</div>';
    mine.forEach(function (x) {
      var r = x[0], S = STATS.filter(function (s) { return s.k === r.stat; })[0], a = byId(r.a), b = byId(r.b);
      var whoTxt = r.dir === "both" ? "both feel" : r.dir === "either" ? "either feels" : (r.dir === "ba" ? esc(b.first) + " feels" : esc(a.first) + " feels");
      h += '<div style="font-size:12px;padding:4px 6px;margin:2px 0;border-radius:8px;background:rgba(255,255,255,.05);opacity:' + (r.off ? 0.5 : 1) + '">When ' + whoTxt + " " + (S ? S.icon + " " + S.label.toLowerCase() : r.stat) + " " + (r.op === "<" ? "below" : "above") + " " + r.val + "% within " + r.near + " m → <b>" + esc(String(r.move).replace(/^act:/, "🎬 ").replace(/_/g, " ")) + "</b>" +
        ' <button type="button" data-rel="roff" data-i="' + x[1] + '" style="' + BTN + 'padding:1px 6px">' + (r.off ? "Off" : "On") + '</button><button type="button" data-rel="rdel" data-i="' + x[1] + '" style="' + BTN + 'padding:1px 6px">🗑</button></div>';
    });
    var f = ruleForm || {};
    var stats = STATS.filter(function (s) { return !s.adults || pairOk(A, O); });
    h += '<div style="font-size:12px;display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:4px">When ' +
      '<select data-rel="f-dir"><option value="ab"' + (f.dir === "ab" ? " selected" : "") + ">" + esc(A.first) + '</option><option value="ba"' + (f.dir === "ba" ? " selected" : "") + ">" + esc(O.first) + '</option><option value="either"' + (f.dir === "either" ? " selected" : "") + '>either</option><option value="both"' + (f.dir === "both" ? " selected" : "") + '>both</option></select> feels ' +
      '<select data-rel="f-stat">' + stats.map(function (s) { return '<option value="' + s.k + '"' + (f.stat === s.k ? " selected" : "") + ">" + s.icon + " " + s.label + "</option>"; }).join("") + "</select>" +
      '<select data-rel="f-op"><option value=">">above</option><option value="<"' + (f.op === "<" ? " selected" : "") + '>below</option></select>' +
      '<input data-rel="f-val" type="number" min="0" max="100" value="' + (f.val != null ? f.val : 60) + '" style="width:44px">% within ' +
      '<input data-rel="f-near" type="number" min="1" max="15" value="' + (f.near || 3) + '" style="width:36px"> m → ' +
      '<select data-rel="f-move" style="max-width:150px">' + moveOptions(f.move || "hug", A, O) + "</select>" +
      '<input data-rel="f-say" placeholder="they say… (optional)" value="' + esc(f.say || "") + '" style="flex:1;min-width:110px">' +
      '<button type="button" data-rel="radd" style="' + BTN + 'background:#5ce1ff;color:#111;border:none">＋ Add</button></div>';
    h += '<div style="opacity:.55;font-size:10px;margin-top:6px">🫧 In Rig Studio → Soft Parts, a part can change shape on a feeling ("Feels happy", "Feels angry"…): it reacts to the strongest feeling that person holds towards anyone nearby. Grown-up bodies only.</div>';
    return h;
  }
  // a moment's effect on A (towards O) and on O (towards A)
  var MOMENTS = [
    { label: "😊 A good time", tip: function () { return "Both: happier, more trust, less anger"; }, a: { happy: 12, trust: 6, anger: -10 }, b: { happy: 12, trust: 6, anger: -10 } },
    { label: "🎁 A gift", tip: function (A, O) { return A.first + " gives " + O.first + " a gift"; }, a: { happy: 4 }, b: { happy: 12, love: 6, trust: 5 } },
    { label: "🤝 Help", tip: function (A, O) { return A.first + " helps " + O.first; }, a: { happy: 4, trust: 3 }, b: { trust: 14, love: 5, happy: 6 } },
    { label: "💢 An argument", tip: function () { return "Both: angrier, less happy"; }, a: { anger: 22, happy: -12, trust: -5 }, b: { anger: 22, happy: -12, trust: -5 } },
    { label: "💔 A betrayal", tip: function (A, O) { return A.first + " lets " + O.first + " down badly"; }, a: { fear: 5 }, b: { trust: -35, anger: 25, love: -12, happy: -15 } },
    { label: "😨 A threat", tip: function (A, O) { return A.first + " threatens " + O.first; }, a: { anger: 8 }, b: { fear: 30, trust: -20, anger: 10 } },
    { label: "🕊 Make up", tip: function () { return "Both: anger and fear fade"; }, a: { anger: -30, fear: -20, trust: 8, happy: 6 }, b: { anger: -30, fear: -20, trust: 8, happy: 6 } }
  ];
  var last = "";
  function refresh(force) {
    if (!open || !host || host.style.display === "none") return;
    var ae = document.activeElement;
    if (!force && ae && host.contains(ae) && /INPUT|SELECT|TEXTAREA/.test(ae.tagName)) return;      // don't redraw under a finger
    if (!force && Date.now() - touched < 2500) return;
    var h = html(); if (h === last && !force) return;
    last = h; var sc = host.scrollTop; host.innerHTML = h; host.scrollTop = sc;
  }
  var touched = 0;
  function readForm() {
    if (!host) return;
    var q = function (k) { var el = host.querySelector('[data-rel="' + k + '"]'); return el ? el.value : null; };
    ruleForm = { dir: q("f-dir") || "ab", stat: q("f-stat") || "happy", op: q("f-op") || ">", val: clamp(q("f-val")), near: Math.max(1, Math.min(15, +q("f-near") || 3)), move: q("f-move") || "hug", say: (q("f-say") || "").slice(0, 80) };
  }
  function onClick(e) {
    var b = e.target.closest("[data-rel]"); if (!b || b.tagName === "SELECT" || b.tagName === "INPUT") return;
    var c = b.dataset.rel, A = byId(selA), O = byId(selB);
    e.stopPropagation();
    if (c === "back") { close(); return; }
    if (c === "edit") { editing = !editing; refresh(true); return; }
    if (c === "nudge" && A && O) { var fr = b.dataset.side === "A" ? A : O, to = fr === A ? O : A; set(fr, to, b.dataset.k, get(fr, to)[b.dataset.k] + (+b.dataset.d)); refresh(true); return; }
    if (c === "moment" && A && O) { var m = MOMENTS[+b.dataset.i]; if (m) { bump(A, O, m.a); bump(O, A, m.b); toast(m.label.replace(/^\S+\s/, "") + " between " + A.first + " and " + O.first); refresh(true); } return; }
    if (c === "do" && A && O) {
      var by = byId(b.dataset.by), other = by === A ? O : A;
      if (!doMove(by, other, b.dataset.move)) toast(by && by.played ? "That's you — you choose what you do" : "They're busy right now — try when they're both free");
      return;
    }
    if (c === "radd" && A && O) {
      readForm(); var f = ruleForm;
      if (f.stat === "lust" && !pairOk(A, O)) return;
      rules.push({ a: A.id, b: O.id, dir: f.dir, stat: f.stat, op: f.op, val: f.val, near: f.near, move: f.move, say: f.say, cd: 45, made: Date.now().toString(36) });
      flush(); toast("Rule added"); refresh(true); return;
    }
    if (c === "rdel") { rules.splice(+b.dataset.i, 1); flush(); refresh(true); return; }
    if (c === "roff") { var r = rules[+b.dataset.i]; if (r) r.off = !r.off; flush(); refresh(true); return; }
  }
  function onInput(e) {
    var t = e.target, c = t.dataset && t.dataset.rel; if (!c) return;
    touched = Date.now();
    if (c === "pickA" || c === "pickB") { if (c === "pickA") selA = t.value || null; else selB = t.value || null; if (selA === selB) selB = null; ruleForm = null; if (e.type === "change") refresh(true); return; }
    if (c === "stat") {
      var A = byId(selA), O = byId(selB); if (!A || !O) return;
      var from = t.dataset.side === "A" ? A : O, to = from === A ? O : A;
      set(from, to, t.dataset.k, +t.value);
      if (editing) { var lb2 = t.parentNode.parentNode.querySelector("b"); if (lb2) lb2.textContent = Math.round(t.value) + "%"; }
      else { var bar = t.parentNode.firstChild, lab = t.parentNode.nextSibling; if (bar) bar.style.width = t.value + "%"; if (lab) lab.textContent = Math.round(t.value) + "%"; }
      if (e.type === "change") { t.blur(); refresh(true); }
      return;
    }
    if (/^f-/.test(c)) { readForm(); if (c === "f-dir" || c === "f-stat") {} }
  }
  // shown inside the Cast panel, in place of its list
  function openIn(panel) {
    host = panel; open = true; last = "";
    if (!panel._relWired) {
      panel._relWired = true;
      panel.addEventListener("click", function (e) { if (open) onClick(e); }, true);
      panel.addEventListener("input", function (e) { if (open) onInput(e); });
      panel.addEventListener("change", function (e) { if (open) onInput(e); });
      ["pointerdown", "touchstart", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function () { if (open) touched = Date.now(); }, { passive: true }); });
    }
    if (!selA || !selB) {      // start with someone near you and someone near them
      var pp = P(); if (pp) {
        var p = st.player, near = pp.all().filter(function (R) { return R.root; }).sort(function (x, y) { return Math.hypot(x.x - p.x, x.z - p.z) - Math.hypot(y.x - p.x, y.z - p.z); });
        if (!selA && near[0]) selA = near[0].id; if (!selB && near[1]) selB = near[1].id;
      }
    }
    refresh(true);
  }
  function close() { open = false; last = ""; if (LVS.Cast && LVS.Cast.closeRelations) LVS.Cast.closeRelations(); }
  function init(state) { st = state; load(); }
  return { init: init, update: update, get: get, set: set, bump: bump, after: after, hurt: hurt, felt: felt, predict: predict, mayLust: mayLust, pairOk: pairOk,
    openIn: openIn, close: close, isOpen: function () { return open; }, STATS: STATS, rules: function () { load(); return rules; }, pick: function (a, b) { selA = a; selB = b; refresh(true); } };
})();
