/* =====================================================================
   Doors and windows that open, shut and lock.
   Every doorway in the city's buildings has a real leaf on a hinge, and
   the ground-storey windows of homes and shops have panes that swing out.
   All leaves are one instanced mesh and all panes another, so a whole
   city of them costs two draw calls.
   - Doors swing open as someone walks up to them (you or a resident) and
     fall shut a few seconds after they pass.
   - 🔒 A locked door stays shut and solid for you: O opens or shuts the
     nearest door or window, L locks or unlocks it (or the buttons that
     show up next to one). Residents carry their own keys.
   The openings come from the building walls (js/03b-city.js, Bld.wall).
   ===================================================================== */
LVS.Doors = (function () {
  var st = null, list = [], doorMesh = null, winMesh = null, cells = {}, hud = null, near = null, ready = false;
  var OPEN = 1.45, WOPEN = 1.1, CELL = 4;
  var m4, q, v, sc, Y;     // made once three.js is there

  function cellKey(x, z) { return Math.floor(x / CELL) + "," + Math.floor(z / CELL); }
  function mid(o) { var c = Math.cos(o.yaw), s = -Math.sin(o.yaw); return { x: o.x + c * o.w / 2, z: o.z + s * o.w / 2 }; }

  function place(o) {
    var mesh = o.kind === "door" ? doorMesh : winMesh;
    q.setFromAxisAngle(Y, o.yaw + o.swing * o.ang);
    v.set(o.x, o.y0, o.z); sc.set(o.w, o.h, 1);
    m4.compose(v, q, sc);
    mesh.setMatrixAt(o.i, m4);
    mesh.instanceMatrix.needsUpdate = true;
  }
  // a shut, locked door is solid; an open one isn't
  function solid(o) {
    var want = o.kind === "door" && o.locked && o.ang < 0.2;
    if (want && !o.col) {
      var c = mid(o), ca = Math.abs(Math.cos(o.yaw)), sa = Math.abs(Math.sin(o.yaw)), hx = (o.w * ca + 0.16 * sa) / 2, hz = (o.w * sa + 0.16 * ca) / 2;
      o.col = LVS.Physics.addRect(c.x - hx, c.x + hx, c.z - hz, c.z + hz, "door", 0, o.lv || 0);
    } else if (!want && o.col) { LVS.Physics.remove(o.col); o.col = null; }
  }

  // doors of buildings made later (js/03t-blocks.js): added to the list, the meshes made again
  var extra = [], dirty = false;
  function add(arr) { if (!arr || !arr.length) return; extra.push.apply(extra, arr); if (ready) dirty = true; }
  function removeBlock(id) { var n0 = extra.length; extra = extra.filter(function (o) { return o.block !== id; }); if (extra.length !== n0 && ready) dirty = true; }
  function rebuild() {
    dirty = false;
    [doorMesh, winMesh].forEach(function (m) { if (m && m.parent) { m.parent.remove(m); m.geometry.dispose(); } });
    list.forEach(function (o) { if (o.col && typeof o.col !== "string") { LVS.Physics.remove(o.col); o.col = null; } });
    list = []; cells = {}; near = null; ready = false;
    build(); syncHud();
  }
  function build() {
    var all = LVS.City && LVS.City.openings ? LVS.City.openings().concat(extra) : extra.slice();
    if (!all.length) return false;
    m4 = new THREE.Matrix4(); q = new THREE.Quaternion(); v = new THREE.Vector3(); sc = new THREE.Vector3(); Y = new THREE.Vector3(0, 1, 0);
    var nd = 0, nw = 0;
    all.forEach(function (o) { o.i = o.kind === "door" ? nd++ : nw++; });
    var dg = new THREE.BoxGeometry(1, 1, 0.045); dg.translate(0.5, 0.5, 0);
    var wg = new THREE.BoxGeometry(1, 1, 0.025); wg.translate(0.5, 0.5, 0);
    doorMesh = new THREE.InstancedMesh(dg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }), Math.max(1, nd));
    winMesh = new THREE.InstancedMesh(wg, new THREE.MeshStandardMaterial({ color: 0x9fb9c8, roughness: 0.06, metalness: 0.55, transparent: true, opacity: 0.42, envMapIntensity: 1.4, depthWrite: false }), Math.max(1, nw));
    winMesh.userData.glass = true;            // 🪞 reflections (js/11d-worldstudio.js)
    [doorMesh, winMesh].forEach(function (m) { m.frustumCulled = false; m.userData.noEdit = true; m.castShadow = m === doorMesh; m.receiveShadow = true; st.scene.add(m); });
    var col = new THREE.Color();
    all.forEach(function (o) {
      if (typeof o.col === "string") { o.colr = o.col; o.col = null; }       // its colour (o.col is its collider when it's locked)
      o.ang = o.kind === "door" ? (o.front ? 0 : OPEN) : 0;     // front doors start shut, inner doors stand open
      o.want = o.ang; o.locked = false; o.shutAt = 0;
      if (o.kind === "door") { col.set(o.colr || "#7a4f2e"); doorMesh.setColorAt(o.i, col); }
      place(o);
      var c = mid(o), k = cellKey(c.x, c.z);
      (cells[k] = cells[k] || []).push(o);
      list.push(o);
    });
    if (doorMesh.instanceColor) doorMesh.instanceColor.needsUpdate = true;
    try { var saved = JSON.parse(localStorage.getItem("lvs-doors") || "{}"); Object.keys(saved).forEach(function (k) { var o = list[+k]; if (o) { o.locked = !!saved[k].l; o.want = o.ang = saved[k].a || 0; place(o); solid(o); } }); } catch (e) {}
    ready = true;
    return true;
  }
  function keep() {
    var out = {};
    list.forEach(function (o, i) { if (o.busy) { if (o.busy.locked) out[i] = { l: 1, a: 0 }; return; }      // a bath's lock isn't kept
      if (o.locked || (o.kind === "window" && o.want > 0)) out[i] = { l: o.locked ? 1 : 0, a: o.want }; });
    try { localStorage.setItem("lvs-doors", JSON.stringify(out)); } catch (e) {}
  }
  function around(x, z, r) {
    var out = [], c0 = Math.floor((x - r) / CELL), c1 = Math.floor((x + r) / CELL), d0 = Math.floor((z - r) / CELL), d1 = Math.floor((z + r) / CELL);
    for (var a = c0; a <= c1; a++) for (var b = d0; b <= d1; b++) { var L = cells[a + "," + b]; if (L) out.push.apply(out, L); }
    return out;
  }
  function nearest(x, z, r, y) {
    var best = null, bd = r;
    around(x, z, r).forEach(function (o) { if (y !== undefined && o.y0 !== undefined && (o.y0 > y + 1.8 || o.y0 < y - 1.2)) return;   // only on your own storey
      var c = mid(o), d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = o; } });
    return best;
  }

  /* someone walks up to a door: it swings open for them unless it's locked
     (for you, that is: residents have their keys) */
  function bump(x, z, isPlayer, t, y) {
    around(x, z, 1.3).forEach(function (o) {
      if (o.kind !== "door" || o.busy) return;          // someone's in there (a bath): it stays shut for everyone
      if (y !== undefined && o.y0 !== undefined && (o.y0 > y + 1.8 || o.y0 < y - 1.2)) return;     // a door on another storey
      var c = mid(o); if (Math.hypot(c.x - x, c.z - z) > 1.15) return;
      if (o.locked && isPlayer) { if (o.want < 0.2 && t - (o.toldT || -9) > 4) { o.toldT = t; if (window.showToast) window.showToast("🔒 Locked — L to unlock", 1500); } return; }
      if (o.want < OPEN) { o.want = OPEN; o.auto = true; }
      if (o.auto) o.shutAt = t + 3.5;
    });
  }

  function toggle(o) {
    o = o || near; if (!o) return;
    if (o.locked && o.want < 0.2) { if (window.showToast) window.showToast("🔒 It's locked (L to unlock)", 1400); return; }
    o.want = o.want > 0.2 ? 0 : (o.kind === "door" ? OPEN : WOPEN); o.auto = false;
    if (LVS.Audio && LVS.Audio.step) LVS.Audio.step();
    keep(); syncHud();
  }
  /* 🛁 someone going in for a bath: the bathroom door (the one nearest x,z) shuts and locks behind
     them, and stays shut for everyone until they're done. Returns the door, or null if there's none. */
  function occupy(x, z, who) {
    var o = null, bd = 1.4;
    around(x, z, 1.6).forEach(function (d) { if (d.kind !== "door" || d.front) return; var c = mid(d), dd = Math.hypot(c.x - x, c.z - z); if (dd < bd) { bd = dd; o = d; } });
    if (!o) return null;
    if (!o.busy) o.busy = { who: who, locked: o.locked };
    else o.busy.who = who;
    o.locked = true; o.want = 0; o.auto = false; o.shutAt = 0;
    if (st && Math.hypot(o.x - st.player.x, o.z - st.player.z) > 45) { o.ang = 0; place(o); solid(o); }   // nobody near to watch it swing
    if (near === o) syncHud();
    return o;
  }
  function vacate(o, who) {
    if (!o || !o.busy || (who && o.busy.who !== who)) return;
    o.locked = o.busy.locked; o.busy = null;
    solid(o); if (near === o) syncHud();
  }
  function lock(o) {
    o = o || near; if (!o) return;
    if (o.busy) { if (window.showToast) window.showToast("🚿 Someone's in there", 1300); return; }
    o.locked = !o.locked;
    if (o.locked) { o.want = 0; o.auto = false; }
    if (window.showToast) window.showToast(o.locked ? "🔒 Locked" : "🔓 Unlocked", 1100);
    keep(); syncHud();
  }

  function syncHud() {
    if (!hud) return;
    if (!near || st.appMode !== "game") { hud.style.display = "none"; return; }
    hud.style.display = "flex";
    var name = near.kind === "door" ? "🚪 Door" : "🪟 Window", open = near.want > 0.2;
    var keys = !!(window.matchMedia && window.matchMedia("(pointer:fine)").matches);   // key hints only with a keyboard: short on a phone
    hud.querySelector("[data-d=open]").textContent = (near.kind === "door" ? "🚪 " : "🪟 ") + (open ? "Close" : "Open") + (keys ? " (O)" : "");
    hud.querySelector("[data-d=lock]").textContent = (near.locked ? "🔓 Unlock" : "🔒 Lock") + (keys ? " (L)" : "");
    hud.querySelector("[data-d=name]").textContent = name;
  }
  function makeHud() {
    hud = document.createElement("div");
    hud.id = "door-hud";
    hud.innerHTML = '<span data-d="name"></span><button data-d="open"></button><button data-d="lock"></button>';
    document.body.appendChild(hud);
    hud.addEventListener("pointerdown", function (e) {
      var b = e.target.closest("button"); if (!b) return; e.preventDefault(); e.stopPropagation();
      if (b.dataset.d === "open") toggle(); else lock();
    });
  }

  var tick = 0;
  function update(dt) {
    if (!st) return;
    if (!ready) { tick += dt; if (tick > 0.5) { tick = 0; build(); } return; }
    var p = st.player, t = st.elapsed, px = p.inVehicle ? 1e6 : p.x, pz = p.inVehicle ? 1e6 : p.z;
    // who's walking up to a door (you every frame, residents near you a few times a second)
    if (dirty) rebuild();
    if (!p.inVehicle && !st.instructor) bump(px, pz, true, t, p.y);      // 🎓 unseen, you don't push doors
    tick += dt;
    if (tick > 0.2) {
      tick = 0;
      var P = LVS.Population;
      if (P && P.residents) P.residents().forEach(function (R) { if (R.root && R.root.visible && Math.abs(R.x - px) < 40 && Math.abs(R.z - pz) < 40) bump(R.x, R.z, false, t, R.y); });
      var nb = p.inVehicle ? null : nearest(px, pz, 1.8, p.y);
      if (nb !== near) { near = nb; syncHud(); }
    }
    // swing what's moving, shut the ones nobody's using
    around(px, pz, 45).forEach(function (o) {
      if (o.auto && o.shutAt && t > o.shutAt) { o.want = 0; o.auto = false; o.shutAt = 0; }
      if (Math.abs(o.ang - o.want) > 0.001) {
        var sp = dt * (o.auto ? 4.2 : 2.6);
        o.ang += Math.max(-sp, Math.min(sp, o.want - o.ang));
        place(o);
        solid(o);
      }
    });
  }

  function init(state) {
    st = state;
    makeHud();
    window.addEventListener("keydown", function (e) {
      if (!st || st.appMode !== "game" || e.repeat || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return;
      if (e.code === "KeyO") toggle();
      if (e.code === "KeyL") lock();
    });
  }
  return { add: add, remove: removeBlock, init: init, update: update, toggle: toggle, lock: lock, occupy: occupy, vacate: vacate, shut: function (o) { return !!o && o.ang < 0.15; }, list: function () { return list; }, near: function () { return near; }, meshes: function () { return [doorMesh, winMesh]; } };
})();
