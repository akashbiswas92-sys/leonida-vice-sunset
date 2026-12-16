/* =====================================================================
   MODULE 11e: 🧗 CLIMBING — walls, trees, drainpipes, windows
   ---------------------------------------------------------------------
   Whatever a person could really climb gets the same ✋ button as
   sitting and eating (js/03p-civic.js):
   - 🧗 CLIMB OVER a low wall, fence, divider, sea wall, crate (up to
     2.6 m): you haul yourself up and drop down the far side.
   - 🌴 CLIMB TREE: up the trunk with the joystick (push forward to go
     up, back to come down), ⬇ CLIMB DOWN to slide back down.
   - 🧗 CLIMB THE PIPE up a building's wall where there's a floor
     inside above you: forward climbs, back lowers; level with a floor
     the button becomes 🪟 IN THROUGH THE WINDOW; ⬇ LET GO drops you.
   While you climb, the climbing pose (js/03n-ferry.js climbClip) plays.
   ===================================================================== */
window.LVS = window.LVS || {};

LVS.Climb = (function () {
  var st = null, C = null;          // C: the climb going on { kind, t, ... }
  var PH = function () { return LVS.Physics; };
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 2000); }

  // what's in front of you to climb
  function find(p) {
    var Ph = PH(), lv = p.lv || 0, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    // a tree trunk
    var tr = Ph.circleNear(p.x + fx * 0.4, p.z + fz * 0.4, 1.0, "tree");
    if (tr && !Ph.isOff("tree") && lv === 0) return { kind: "tree", c: tr, d: Math.max(0, Math.hypot(tr.x - p.x, tr.z - p.z) - tr.r) };
    var near = Ph.boxesNear(p.x, p.z, 0.75, lv);
    for (var i = 0; i < near.length; i++) {
      var n = near[i], b = n.b, nx = p.x - n.nx, nz = p.z - n.nz, nl = Math.hypot(nx, nz);
      if (nl < 1e-4) continue;
      nx /= nl; nz /= nl;                                   // out of the box, towards you
      if (fx * -nx + fz * -nz < 0.35) continue;             // you have to face it
      var gy = Ph.groundY(p.x, p.z, lv);
      if (b.h > 0.35 && b.h <= 2.6) {
        // over a low thing: the far side must be clear and walkable
        var span = Math.abs(nx) > Math.abs(nz) ? b.maxX - b.minX : b.maxZ - b.minZ;
        if (span > 3) continue;
        var ox = n.nx - nx * (span + 0.55), oz = n.nz - nz * (span + 0.55);
        var rc = Ph.resolveCircle(ox, oz, 0.3, 0, lv);
        if (rc.hit || (LVS.Islands && LVS.Islands.stand && !LVS.Islands.stand(ox, oz))) continue;
        return { kind: "over", d: nl, h: b.h, from: { x: p.x, z: p.z, y: p.y }, to: { x: ox, z: oz, y: Ph.groundY(ox, oz, lv) }, top: gy + b.h };
      }
      if (!b.h && b.cat === "building") {
        // a full-height wall: climbable if there's a floor just inside, above you (a window, a balcony)
        var ix = n.nx - nx * 0.9, iz = n.nz - nz * 0.9, floors = [];
        for (var k = lv + 1; k <= lv + 8; k++) { var fy = Ph.levelFloor(ix, iz, k); if (fy !== null && fy > gy + 1.5) floors.push({ lv: k, y: fy }); }
        if (!floors.length) continue;
        return { kind: "wall", d: nl, nx: nx, nz: nz, wx: n.nx + nx * 0.32, wz: n.nz + nz * 0.32, ix: ix, iz: iz, floors: floors, gy: gy };
      }
    }
    return null;
  }

  function start(f, p) {
    var Ph = PH();
    if (f.kind === "over") {
      C = { kind: "over", t: 0, f: f, yaw: p.yaw };
      toast("🧗 Up and over", 1000);
    } else if (f.kind === "tree") {
      var c = f.c, a = Math.atan2(p.x - c.x, p.z - c.z), r = c.r + 0.3;
      var top = (c.r < 0.32 ? 6.2 : 3.4);                       // a slim palm goes higher than a spreading rain tree
      C = { kind: "tree", c: c, a: a, r: r, h: 0, top: top, gy: Ph.groundY(p.x, p.z, 0) };
      toast("🌴 Push forward to climb, back to come down", 2200);
    } else if (f.kind === "wall") {
      C = { kind: "wall", f: f, h: 0, gy: f.gy, top: f.floors[f.floors.length - 1].y - f.gy + 0.2 };
      toast("🧗 Up the drainpipe — forward climbs, back lowers", 2200);
    }
    p.climbing = true; p.vy = 0;
  }
  function stop(p, msg) { C = null; p.climbing = false; p.onGround = false; p.vy = 0; if (msg) toast(msg, 1200); }

  // the ✋ button's label and action
  function provider(p, best) {
    if (!st || p.inVehicle || p.swim || p.ferry) return null;
    if (C) {
      if (C.kind === "over") return null;
      if (C.kind === "tree") return { d: 0, label: C.h > 0.3 ? "⬇ CLIMB DOWN" : "⬇ LET GO", act: function () { C.down = true; } };
      var at = windowAt();
      if (at) return { d: 0, label: "🪟 IN THROUGH THE WINDOW · floor " + at.lv, act: function () { enter(p, at); } };
      return { d: 0, label: "⬇ LET GO", act: function () { stop(p, "You drop down"); } };
    }
    if (!p.onGround || (LVS.Civic && LVS.Civic.seated && LVS.Civic.seated())) return null;
    var f = find(p); if (!f || f.d >= best) return null;
    var lab = f.kind === "tree" ? "🌴 CLIMB TREE" : f.kind === "wall" ? "🧗 CLIMB THE PIPE" : "🧗 CLIMB OVER";
    return { d: f.d, label: lab, act: function () { var g = find(p); if (g) start(g, p); } };
  }
  function windowAt() {
    if (!C || C.kind !== "wall") return null;
    var y = C.gy + C.h;
    for (var i = 0; i < C.f.floors.length; i++) { var F = C.f.floors[i]; if (Math.abs(y - (F.y - 1.0)) < 0.6 || Math.abs(y - F.y) < 0.6) return F; }
    return null;
  }
  function enter(p, F) {
    var f = C.f;
    p.x = f.ix; p.z = f.iz; p.y = F.y; p.lv = F.lv; p.yaw = Math.atan2(-f.nx, -f.nz);
    C = null; p.climbing = false; p.onGround = true; p.vy = 0;
    toast("🪟 You squeeze in through the window", 1600);
  }

  // each frame, from updatePlayer (js/12-main.js): true while a climb has you
  function player(st0, p, dt, ix, iz, mag) {
    if (!C) return false;
    if (p.inVehicle || p.swim) { C = null; p.climbing = false; return false; }
    var Ph = PH(), fwd = 0;
    if (mag > 0.1) {     // forward / back relative to the camera: up / down
      var my = Math.atan2(ix, iz) + st0.camYaw, face = C.kind === "tree" ? Math.atan2(C.c.x - p.x, C.c.z - p.z) : C.kind === "wall" ? Math.atan2(-C.f.nx, -C.f.nz) : p.yaw;
      fwd = Math.cos(my - face) * mag;
    }
    if (C.kind === "over") {
      C.t += dt / 1.3;
      var f = C.f, t = Math.min(1, C.t), lift = Math.sin(Math.min(1, t * 1.4) * Math.PI / 2);
      var mv = t < 0.55 ? 0.15 * (t / 0.55) : 0.15 + 0.85 * ((t - 0.55) / 0.45);
      p.x = f.from.x + (f.to.x - f.from.x) * mv; p.z = f.from.z + (f.to.z - f.from.z) * mv;
      var yTop = f.top + 0.02, yEnd = f.to.y;
      p.y = t < 0.55 ? f.from.y + (yTop - f.from.y) * lift : yTop + (yEnd - yTop) * Math.pow((t - 0.55) / 0.45, 2);
      p.yaw = C.yaw;
      if (t >= 1) { C = null; p.climbing = false; p.y = yEnd; p.onGround = true; p.vy = 0; }
    } else if (C.kind === "tree") {
      var sp = C.down ? -2.4 : fwd * 1.3;
      C.h = Math.max(0, Math.min(C.top, C.h + sp * dt));
      p.x = C.c.x + Math.sin(C.a) * C.r; p.z = C.c.z + Math.cos(C.a) * C.r; p.y = C.gy + C.h;
      p.yaw = C.a + Math.PI;
      if (C.h >= C.top && !C.said) { C.said = true; toast("🌴 You're up the tree — what a view", 1600); }
      if (C.h <= 0 && (C.down || fwd < -0.3)) { C = null; p.climbing = false; p.onGround = true; p.y = Ph.groundY(p.x, p.z, 0); }
    } else {
      C.h = Math.max(0, Math.min(C.top, C.h + fwd * 1.1 * dt));
      p.x = C.f.wx; p.z = C.f.wz; p.y = C.gy + C.h; p.yaw = Math.atan2(-C.f.nx, -C.f.nz);
      if (C.h <= 0 && fwd < -0.3) { C = null; p.climbing = false; p.onGround = true; }
    }
    if (p.root) { p.root.position.set(p.x, p.y, p.z); p.root.rotation.set(0, p.yaw, 0); }
    // the climbing pose; holding still on a tree or wall, it slows to a breath
    if (p.rig && !p.humanRig && LVS.Ferry && LVS.Ferry.climbClip) {
      var still = C && C.kind !== "over" && Math.abs(fwd) < 0.1 && !C.down;
      LVS.Animator.update(p.rig, "pose", still ? 0.2 : st0.elapsed, p.restPose, LVS.Ferry.climbClip());
    } else if (p.humanRig) p.humanRig.mixer.update(dt);
    return true;
  }

  var registered = false;
  function init(state) {
    st = state;
    if (!registered) { registered = true; LVS.Civic.provide(function (p, best) { return provider(p, best); }); }
  }
  // registers itself with the ✋ button as soon as the game state exists (no init call needed)
  (function boot() { if (LVS.State && LVS.State.state && LVS.Civic && LVS.Civic.provide) init(LVS.State.state); else setTimeout(boot, 500); })();
  return { init: init, player: player, active: function () { return !!C; }, find: find, _start: start };
})();
