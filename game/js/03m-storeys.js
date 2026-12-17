/* =====================================================================
   MODULE 3m: 🏢 UPSTAIRS — storeys, stairs and lifts in the blocks of flats
   ---------------------------------------------------------------------
   The blocks of flats (js/03b-city.js, buildStoreys) have 1–3 storeys
   over the ground floor, each a home you can walk into, with outside
   stairs up the side (one flight per storey, turning at each landing)
   and a lift at the front corner that opens onto each storey's walkway.

   This keeps track of the storey you're on (st.player.lv): climbing a
   flight past half way puts you on the next storey, and upstairs only
   that storey's walls, floor and furniture count (js/03-physics.js).
   Stand in the lift and pick a floor: G, 1, 2, 3.
   ===================================================================== */
window.LVS = window.LVS || {};

LVS.Storeys = (function () {
  var st = null, hud = null, ride = null, cabins = [], shown = null, ready = false;
  var FLOOR_NAMES = ["G", "1", "2", "3", "4", "5"];

  // the blocks of flats' lifts, and others added later (the town's big buildings, js/03p-civic.js)
  var extra = [];
  function list() { var a = LVS.City && LVS.City.storeys ? LVS.City.storeys() : []; return extra.length ? a.concat(extra) : a; }
  function addLift(s) { s.at = 0; extra.push(s); if (ready) cabin(s); return s; }
  function removeLift(s) { var i = extra.indexOf(s); if (i >= 0) extra.splice(i, 1); if (s.cab && s.cab.parent) s.cab.parent.remove(s.cab); if (ride && ride.s === s) ride = null; if (shown && shown.s === s) hideHud(); }

  var mat = null, floorM = null, lampM = null;
  function makeCabins() { list().forEach(function (s) { if (!s.cab) cabin(s); }); }
  function cabin(s) {
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.6, roughness: 0.35 });
      floorM = new THREE.MeshStandardMaterial({ color: 0x3b3f45, roughness: 0.8 });
      lampM = new THREE.MeshBasicMaterial({ color: 0xfff3d6 });
    }
    {
      var L = s.lift, w = L.maxX - L.minX - 0.06, d = L.maxZ - L.minZ - 0.06, g = new THREE.Group();
      var fl = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), floorM); fl.position.y = -0.04; g.add(fl);
      var ce = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), mat); ce.position.y = 2.45; g.add(ce);
      var lamp = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.02, d * 0.5), lampM); lamp.position.y = 2.41; g.add(lamp);
      g.position.set(L.x, s.ys[0], L.z); g.userData.noEdit = true;
      st.scene.add(g); cabins.push(g); s.cab = g; s.at = 0;
    }
  }

  /* ---------------- the lift's buttons ---------------- */
  function showHud(s, L) {
    if (!hud) {
      hud = document.createElement("div"); hud.id = "lift-hud";
      hud.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:150px;max-width:92vw;z-index:3900;padding:8px 12px;border-radius:14px;background:rgba(20,22,30,0.9);border:1px solid rgba(255,255,255,0.2);color:#fff;font:600 13px system-ui;display:none;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,0.4)";
      ["pointerdown", "touchstart", "mousedown"].forEach(function (ev) { hud.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      hud.addEventListener("click", function (e) {
        var b = e.target.closest("[data-f]"); if (!b || !shown) return;
        go(shown.s, +b.dataset.f);
      });
      document.body.appendChild(hud);
    }
    var key = s.b.idx + ":" + L + ":" + (ride ? 1 : 0);
    if (shown && shown.key === key) return;
    shown = { s: s, key: key };
    var h = '🛗 Lift <span style="opacity:.7">' + (ride ? "going…" : "— pick a floor") + '</span><div style="margin-top:6px">';
    for (var f = 0; f <= s.up; f++) {
      h += '<button data-f="' + f + '" style="margin:3px;width:42px;height:42px;border-radius:50%;border:2px solid ' + (f === L ? "#ffd24a" : "rgba(255,255,255,0.35)") +
        ';background:' + (f === L ? "rgba(255,210,74,0.25)" : "rgba(70,74,90,0.95)") + ';color:#fff;font:700 15px system-ui;cursor:pointer">' + (FLOOR_NAMES[f] || String(f)) + '</button>';
    }
    hud.innerHTML = h + '</div>'; hud.style.display = "block";
  }
  function hideHud() { if (hud) hud.style.display = "none"; shown = null; }

  function go(s, f) {
    var p = st.player, L = p.lv || 0;
    if (ride || f === L) return;
    var from = p.y, to = s.ys[f];
    ride = { s: s, f: f, from: from, to: to, t: 0, dur: 1.0 + Math.abs(to - from) * 0.28 };
    if (LVS.Audio && LVS.Audio.click) try { LVS.Audio.click(); } catch (e) {}
    if (window.showToast) window.showToast("🛗 " + (f ? "Floor " + f : "Ground floor"), 1200);
  }

  function inLift(s, x, z) { var L = s.lift; return x > L.minX + 0.05 && x < L.maxX - 0.05 && z > L.minZ + 0.05 && z < L.maxZ - 0.05; }

  function update(dt) {
    if (!st) return;
    if (!ready) { if (!list().length || !st.scene) return; makeCabins(); ready = true; }
    else if (extra.length && extra[extra.length - 1].cab === undefined) makeCabins();
    var p = st.player, PH = LVS.Physics;
    if (p.inVehicle || p.riding) { p.lv = 0; ride = null; hideHud(); return; }
    // 🛗 riding the lift: you and the cabin go up together
    if (ride) {
      ride.t += dt;
      var k = Math.min(1, ride.t / ride.dur), e = k * k * (3 - 2 * k), y = ride.from + (ride.to - ride.from) * e, Lf = ride.s.lift;
      p.x += (Lf.x - p.x) * Math.min(1, dt * 6); p.z += (Lf.z - p.z) * Math.min(1, dt * 6);
      p.y = y; p.vy = 0; p.onGround = true;
      if (p.root) p.root.position.set(p.x, p.y, p.z);
      ride.s.cab.position.y = y;
      if (k >= 1) { p.lv = ride.f; ride.s.at = ride.f; ride = null; shown = null; }
      else { showHud(ride.s, p.lv || 0); return; }
    }
    var lv = p.lv || 0;
    // a flight of stairs: past half way you're on the next storey
    var rp = PH.rampAt(p.x, p.z, lv);
    if (rp) lv = rp.t > 0.5 ? rp.r.hi : rp.r.lo;
    else if (lv) {
      var fy = PH.levelFloor(p.x, p.z, lv);
      // off the edge, or put somewhere else (a swap, a teleport): back on the ground
      if (fy === null || (p.onGround && p.y < fy - 1.5)) lv = 0;
    }
    p.lv = lv;
    // standing in a lift?
    var here = null;
    list().forEach(function (s) { if (!here && inLift(s, p.x, p.z) && Math.abs(p.y - s.ys[lv]) < 1.2) here = s; });
    if (here) {
      if (here.at !== lv) { here.at = lv; here.cab.position.y = here.ys[lv]; }     // the cabin is waiting for you
      showHud(here, lv);
    } else hideHud();
  }

  function init(state) { st = state; }
  return { init: init, update: update, go: go, list: list, addLift: addLift, removeLift: removeLift, riding: function () { return !!ride; } };
})();
