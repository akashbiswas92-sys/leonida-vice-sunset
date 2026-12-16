/* =========================================================================
   LVS.Collide — what's solid, how hard things hit, and what you can see
   through (🎛 Studios → 🧱 Collisions)

   Categories, each with its own settings (saved in localStorage "lvs-collide"):
   - 🏢 Buildings & walls   solid or passable; see-through
   - 🌳 Trees               solid trunks or passable; see-through
   - 🪑 Props               lamps, posts, benches, fountains; solid or passable
   - 🚗 Vehicles            every car, auto, bus and police jeep: solid or
                            passable; strength = how hard a moving vehicle hits
                            people (pushes them, knocks them over, hurts); see-through
   - 🧍 People              you and everyone else bump into each other instead of
                            walking through; strength = how firmly they stand
                            their ground (low: they give way, high: like a wall);
                            see-through

   Static things (buildings, trunks, props) live in the physics grid
   (js/03-physics.js) with a category; moving things (people, vehicles) are
   separated here every frame, near you only.
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.Collide = (function () {
  var st = null, KEY = "lvs-collide";
  var CATS = {
    building: { label: "🏢 Buildings & walls", solid: true, opacity: 1, strength: null },
    tree: { label: "🌳 Trees", solid: true, opacity: 1, strength: null },
    prop: { label: "🪑 Props (lamps, posts, benches)", solid: true, opacity: 1, strength: null },
    vehicle: { label: "🚗 Vehicles", solid: true, opacity: 1, strength: 1, sLabel: "Impact on people" },
    people: { label: "🧍 People", solid: true, opacity: 1, strength: 0.7, sLabel: "Stand their ground" }
  };
  var cfg = null;
  function load() {
    var c = {}; try { c = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
    cfg = {};
    Object.keys(CATS).forEach(function (k) { var d = CATS[k]; cfg[k] = Object.assign({ solid: d.solid, opacity: d.opacity, strength: d.strength }, c[k] || {}); });
    applyStatic();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} }
  function applyStatic() { ["building", "tree", "prop"].forEach(function (k) { if (LVS.Physics.setOff) LVS.Physics.setOff(k, !cfg[k].solid); }); }

  /* ---------------- people and vehicles, every frame ---------------- */
  var hitT = new WeakMap();
  function people(R0) {
    var out = [], p = st.player;
    if (!p.inVehicle) out.push({ who: "player", x: p.x, z: p.z, r: 0.33, mover: true, set: function (x, z) { p.x = x; p.z = z; if (p.root) { p.root.position.x = x; p.root.position.z = z; } } });
    var P = LVS.Population && LVS.Population.ready && LVS.Population.ready() ? LVS.Population : null;
    if (P) P.residents().forEach(function (R) {
      if (!R.root || !R.root.visible || R.inCar || R.driving || R.ride || R.state === "ride" || R.grabbed) return;      // riding in an auto: part of it, never run over by it
      if (Math.abs(R.x - p.x) > R0 || Math.abs(R.z - p.z) > R0) return;
      var pair = R.gest && (R.gest.pair || R.gest.target);
      out.push({ who: R, x: R.x, z: R.z, r: 0.26, mover: R.state === "walk" && !pair, fixed: !!(R.lie || R.seat !== undefined && R.state === "stay" || R.bathing || pair),
        set: function (x, z) { R.x = x; R.z = z; } });
    });
    (st.peds || []).forEach(function (q) {
      if (q.off || !q.mesh || !q.mesh.visible) return;
      if (Math.abs(q.x - p.x) > R0 || Math.abs(q.z - p.z) > R0) return;
      out.push({ who: q, x: q.x, z: q.z, r: q.r || 0.28, mover: true, set: function (x, z) { q.x = x; q.z = z; } });
    });
    return out;
  }
  function update(dt) {
    if (!st || !cfg || st.appMode !== "game") return;
    var R0 = 32, L = people(R0), sP = cfg.people, sV = cfg.vehicle, i, j;
    // people bump into each other: a mover is pushed out; someone standing still gives way by (1 - strength)
    if (sP.solid) for (i = 0; i < L.length; i++) for (j = i + 1; j < L.length; j++) {
      var a = L[i], b = L[j], dx = a.x - b.x, dz = a.z - b.z, rr = a.r + b.r, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || (!a.mover && !b.mover)) continue;
      if (a.who !== "player" && b.who !== "player" && LVS.ActionStudio && LVS.ActionStudio.linked && LVS.ActionStudio.linked(a.who, b.who)) continue;
      if ((a.who === "player" || b.who === "player") && LVS.ActionStudio && LVS.ActionStudio.holding && LVS.ActionStudio.holding(a.who === "player" ? b.who : a.who)) continue;
      var d = Math.sqrt(d2) || 1e-3, ov = rr - d, nx = d2 > 1e-8 ? dx / d : 1, nz = d2 > 1e-8 ? dz / d : 0;
      var k = sP.strength, wa, wb;
      if (a.mover && b.mover) { wa = 0.5; wb = 0.5; }
      else if (a.mover) { wb = b.fixed ? 0 : (1 - k) * 0.6; wa = 1 - wb; }
      else { wa = a.fixed ? 0 : (1 - k) * 0.6; wb = 1 - wa; }
      a.x += nx * ov * wa; a.z += nz * ov * wa; b.x -= nx * ov * wb; b.z -= nz * ov * wb;
      a.set(a.x, a.z); b.set(b.x, b.z);
    }
    // vehicles: nobody walks through them; a moving one shoves and knocks people over
    // each vehicle's real footprint (a box the size of its body, js/04-vehicles.js), not a circle:
    // a 12 m bus is as solid at its ends as in its middle
    var VB = LVS.Vehicles && LVS.Vehicles.boxHit;
    if (sV.solid) (st.cars || []).concat(st.police || []).forEach(function (c) {
      if (!c.mesh || !c.mesh.visible) return;
      var cp = c.mesh.position, cr = (c.radius || 1.5), sp = Math.abs(c.speed || 0);
      if (Math.abs(cp.x - st.player.x) > R0 + 6 || Math.abs(cp.z - st.player.z) > R0 + 6) return;
      L.forEach(function (o) {
        var nx, nz, rr, d;
        if (VB) {
          var bh = VB(c, o.x, o.z, o.r); if (!bh) return;
          nx = bh.nx; nz = bh.nz; d = 0; rr = bh.pen;
        } else {
          var dx = o.x - cp.x, dz = o.z - cp.z, d2 = dx * dx + dz * dz; rr = cr * 0.92 + o.r;
          if (d2 >= rr * rr) return;
          d = Math.sqrt(d2) || 1e-3; nx = d2 > 1e-8 ? dx / d : Math.cos(c.yaw || 0); nz = d2 > 1e-8 ? dz / d : -Math.sin(c.yaw || 0);
        }
        // someone in front of a moving car is knocked to the side, never carried along ahead of it
        if (sp > 1) {
          var fx = Math.sin(c.yaw || 0), fz = Math.cos(c.yaw || 0), ahead = nx * fx + nz * fz;
          if (ahead > 0.35) {
            var side = (nx * fz - nz * fx) >= 0 ? 1 : -1, lx = fz * side, lz = -fx * side;
            nx = nx * 0.35 + lx; nz = nz * 0.35 + lz; var nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
          }
        }
        var push = rr - d, key = o.who === "player" ? st.player : o.who;
        // thrown clear ONCE per hit (not every frame you're still touching it: that used to carry
        // someone along in front of a car, metres a frame, into walls and out to sea)
        var fresh = sp > 4 && sV.strength > 0 && performance.now() - (hitT.get(key) || 0) >= 1500;
        if (fresh) push += Math.min(1.6, sp * 0.04 * sV.strength);
        var ox = o.x, oz = o.z, tx = o.x + nx * push, tz = o.z + nz * push;
        if (!isFinite(tx) || !isFinite(tz)) return;
        if (LVS.Islands && LVS.Islands.step) { var stp = LVS.Islands.step(ox, oz, tx, tz); tx = stp.x; tz = stp.z; }   // never into the sea
        var lv = o.who === "player" ? (st.player.lv || 0) : (o.who.lv || 0);
        var rc = LVS.Physics.resolveCircle(tx, tz, o.r, 0, lv); tx = rc.x; tz = rc.z;     // nor through a wall
        o.x = tx; o.z = tz; o.set(o.x, o.z);
        if (sp > 4 && sV.strength > 0) hitBy(o, c, sp);
      });
    });
    // opacity of things that come and go (vehicles, people), now and then
    opT -= dt; if (opT <= 0) { opT = 2; applyOpacity(false); }
  }
  function hitBy(o, c, sp) {
    var key = o.who === "player" ? st.player : o.who, last = hitT.get(key) || 0, now = performance.now();
    if (now - last < 1500) return; hitT.set(key, now);
    var dmg = Math.round(Math.min(60, sp * 2.2 * cfg.vehicle.strength));
    var F = LVS.Fight; if (!F) return;
    try {
      if (o.who === "player") { if (F._hurtPlayer && st.player.inVehicle !== c) F._hurtPlayer(dmg, { x: c.mesh.position.x, z: c.mesh.position.z }); }
      else if (o.who.name && o.who.root) {
        // run down by YOUR car: they're hurt and it's on you; by traffic: a fright
        if (st.player.inVehicle === c && F._hitResident && o.who.role !== "kid") F._hitResident(o.who, dmg, c.mesh.position.x, c.mesh.position.z);
        else if (LVS.Gestures) LVS.Gestures.play(o.who, o.who.role === "kid" ? "cry" : "shake_head");
      }
    } catch (e) {}
    if (LVS.SoftBody && o.who.rig) LVS.SoftBody.poke(o.who.rig, 1.5);
  }

  /* ---------------- see-through ---------------- */
  var opT = 0;
  function roots(cat) {
    var S = st.scene, out = [];
    if (cat === "vehicle") (st.cars || []).forEach(function (c) { if (c.mesh) out.push(c.mesh); });
    else if (cat === "tree") { var il = LVS.IslandLife && LVS.IslandLife.root && LVS.IslandLife.root(); if (il) out.push(il); }
    else if (cat === "building") { ["city", "settlements"].forEach(function (n) { var g = S.getObjectByName(n); if (g) out.push(g); }); }
    else if (cat === "people") {
      var P = LVS.Population && LVS.Population.ready && LVS.Population.ready() ? LVS.Population : null;
      if (P) P.residents().forEach(function (R) { if (R.root) out.push(R.root); });
      (st.peds || []).forEach(function (q) { if (q.mesh && !q.off) out.push(q.mesh); });
    }
    return out;
  }
  function setMat(m, op) {
    if (!m) return;
    if (!m.userData.op0) { if (op >= 0.999) return; m.userData.op0 = { t: m.transparent, o: m.opacity, d: m.depthWrite }; }
    var o = m.userData.op0, wantT = op < 0.999 ? true : o.t;
    if (m.transparent !== wantT) { m.transparent = wantT; m.needsUpdate = true; }
    m.opacity = o.o * op; m.depthWrite = op < 0.999 ? false : o.d;
  }
  function applyOpacity(all) {
    ["vehicle", "people", "tree", "building"].forEach(function (cat) {
      var op = cfg[cat].opacity;
      if (!all && (cat === "tree" || cat === "building")) return;                 // static: only when changed
      if (op >= 0.999 && !all) { if (!cfg[cat]._was) return; }
      roots(cat).forEach(function (r) { r.traverse(function (o) { if (o.isMesh && o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(function (m) { setMat(m, op); }); }); });
      cfg[cat]._was = op < 0.999;
    });
  }

  /* ---------------- the panel ---------------- */
  var panel = null, open = false;
  var BTN = "margin:2px;padding:5px 9px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:rgba(60,56,84,0.9);color:#fff;font:600 12px system-ui;cursor:pointer;";
  function css() {
    var narrow = window.innerWidth < 700;
    return (narrow ? "position:fixed;left:6px;right:6px;top:6px;max-height:42vh;" : "position:fixed;right:8px;top:8px;bottom:8px;width:330px;") +
      "z-index:4005;overflow:auto;padding:10px 12px 14px;border-radius:16px;background:rgba(18,16,28,0.95);border:1px solid rgba(255,255,255,0.18);color:#fff;font:13px system-ui;box-shadow:0 8px 24px rgba(0,0,0,0.5);-webkit-overflow-scrolling:touch;";
  }
  function render() {
    if (!panel || !open) return;
    var h = '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><b style="font-size:15px">🧱 Collisions</b><button data-a="close" style="' + BTN + '">✕</button></div>' +
      '<div style="opacity:.75;font-size:11px;margin-bottom:6px">What\'s solid, how hard it hits, and how much you can see through it.</div>';
    Object.keys(CATS).forEach(function (k) {
      var d = CATS[k], c = cfg[k];
      h += '<div style="margin-top:6px;padding:7px 8px;border-radius:12px;background:rgba(255,255,255,0.06)"><b>' + d.label + '</b><div>' +
        '<button data-k="' + k + '" data-a="solid" style="' + BTN + (c.solid ? "background:rgba(39,120,90,0.95);" : "") + '">' + (c.solid ? "✔ Solid" : "Passable") + "</button></div>";
      if (d.strength !== null) h += sl(k, "strength", d.sLabel, c.strength, 0, 2, 0.05);
      h += sl(k, "opacity", "Visible (see-through ←)", c.opacity, 0.1, 1, 0.05) + "</div>";
    });
    h += '<button data-a="reset" style="' + BTN + 'margin-top:8px">↺ Defaults</button>';
    panel.innerHTML = h;
  }
  function sl(k, f, label, v, a, b, s) {
    return '<label style="display:block;font-size:12px;margin-top:3px">' + label + ' <b>' + (+v).toFixed(2) + '</b><input type="range" data-k="' + k + '" data-f="' + f + '" min="' + a + '" max="' + b + '" step="' + s + '" value="' + v + '" style="width:100%"></label>';
  }
  function onClick(e) {
    var t = e.target.closest("button"); if (!t) return;
    var a = t.dataset.a, k = t.dataset.k;
    if (a === "close") { toggle(false); return; }
    if (a === "solid") { cfg[k].solid = !cfg[k].solid; applyStatic(); save(); render(); return; }
    if (a === "reset") { localStorage.removeItem(KEY); var old = cfg; load(); Object.keys(old).forEach(function (q) { cfg[q]._was = old[q]._was; }); applyOpacity(true); render(); return; }
  }
  function onInput(e) {
    var t = e.target, k = t.dataset.k, f = t.dataset.f; if (!k || !f) return;
    cfg[k][f] = +t.value; save();
    if (f === "opacity") applyOpacity(true);
    var b = t.parentNode.querySelector("b"); if (b) b.textContent = (+t.value).toFixed(2);
  }
  function toggle(on) {
    open = on === undefined ? !open : !!on;
    if (open && !panel) {
      panel = document.createElement("div"); panel.id = "collide-studio";
      panel.addEventListener("click", onClick); panel.addEventListener("input", onInput);
      ["pointerdown", "touchstart", "keydown", "wheel"].forEach(function (ev) { panel.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      document.body.appendChild(panel);
    }
    if (panel) { panel.style.cssText = css(); panel.style.display = open ? "block" : "none"; }
    if (open) render();
  }
  function init(state) { st = state; load(); setTimeout(function () { applyOpacity(true); }, 4000); }
  return { init: init, update: update, toggle: toggle, isOpen: function () { return open; }, cfg: function () { return cfg; }, CATS: CATS, refresh: function () { applyOpacity(true); } };
})();
