/* Camera navigation shared by the Rig Studio (both tabs) and the MoCap
   pose studio.

   Touch:  1 finger  = orbit (left/right turns, up/down tilts)
                       or move the view when "✋ Move" is on
           2 fingers = pinch to zoom (around the fingers) + drag to move
   Mouse:  left drag = orbit, right/middle drag or Shift+drag = move,
           wheel = zoom around the cursor
   The studio can claim a pointer first (dragging a joint pin, painting
   weights); claimed pointers never move the camera. */
LVS.StudioNav = (function () {
  function create(stage, opts) {
    var nav = {
      yaw: opts.yaw || 0, pitch: 0, zoom: 1, panX: 0, panY: 0, move: false,
      zoomMin: opts.zoomMin || 0.5, zoomMax: opts.zoomMax || 6
    };
    var pts = {};          // active pointers: id -> {x, y, claimed}
    var startX = 0, startY = 0, moved = 0, lastMid = null, lastDist = 0, gesture = null;

    function active() { return !opts.isActive || opts.isActive(); }
    function count() { return Object.keys(pts).length; }
    function changed() { if (opts.onChange) opts.onChange(); }

    nav.setView = function (yaw, pitch) {
      nav.yaw = yaw; nav.pitch = pitch || 0; changed();
    };
    nav.fit = function () { nav.zoom = 1; nav.panX = 0; nav.panY = 0; changed(); };
    nav.zoomBy = function (f, clientX, clientY) {
      var z0 = nav.zoom, z1 = Math.max(nav.zoomMin, Math.min(nav.zoomMax, z0 * f));
      if (z1 === z0) return;
      // keep the point under the cursor fixed
      if (clientX !== undefined && opts.halfExtents) {
        var rc = stage.getBoundingClientRect();
        var nx = ((clientX - rc.left) / rc.width) * 2 - 1, ny = -(((clientY - rc.top) / rc.height) * 2 - 1);
        var e0 = opts.halfExtents(z0), e1 = opts.halfExtents(z1);
        nav.panX += nx * (e0.w - e1.w);
        nav.panY += ny * (e0.h - e1.h);
      }
      nav.zoom = z1; changed();
    };
    function panBy(dxPx, dyPx) {
      var rc = stage.getBoundingClientRect();
      var e = opts.halfExtents ? opts.halfExtents(nav.zoom) : { w: 1, h: 1 };
      nav.panX -= dxPx * (2 * e.w / Math.max(1, rc.width));
      nav.panY += dyPx * (2 * e.h / Math.max(1, rc.height));
      changed();
    }
    function orbitBy(dx, dy) {
      nav.yaw -= dx * 0.55;
      nav.pitch = Math.max(-89.5, Math.min(89.5, nav.pitch + dy * 0.45));
      changed();
    }
    function mid() {
      var ids = Object.keys(pts), a = pts[ids[0]], b = pts[ids[1]];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
    }

    stage.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    stage.addEventListener("pointerdown", function (e) {
      if (!active()) return;
      if (opts.ignore && e.target.closest(opts.ignore)) return;
      var claimed = false;
      if (count() === 0 && e.button === 0 && !e.shiftKey && !nav.move && opts.claim) claimed = !!opts.claim(e);
      pts[e.pointerId] = { x: e.clientX, y: e.clientY, claimed: claimed };
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      if (count() === 2) {
        // a second finger always means camera: cancel the studio's stroke
        Object.keys(pts).forEach(function (id) { pts[id].claimed = false; });
        if (opts.onClaimCancel) opts.onClaimCancel();
        var m = mid(); lastMid = m; lastDist = m.d; gesture = "pinch";
      } else if (count() === 1) {
        startX = e.clientX; startY = e.clientY; moved = 0;
        gesture = claimed ? "claimed" : ((nav.move || e.button === 1 || e.button === 2 || e.shiftKey) ? "pan" : "orbit");
      }
    });
    stage.addEventListener("pointermove", function (e) {
      var p = pts[e.pointerId];
      if (opts.onHover && count() === 0) opts.onHover(e);
      if (!p || !active()) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (gesture === "pinch" && count() >= 2) {
        var m = mid();
        if (lastDist > 0 && m.d > 0) nav.zoomBy(m.d / lastDist, m.x, m.y);
        panBy(m.x - lastMid.x, m.y - lastMid.y);
        lastMid = m; lastDist = m.d;
      } else if (gesture === "orbit") orbitBy(dx, dy);
      else if (gesture === "pan") panBy(dx, dy);
    });
    function up(e) {
      var p = pts[e.pointerId];
      if (!p) return;
      var wasTap = gesture !== "pinch" && gesture !== "claimed" && moved < 8 && count() === 1;
      delete pts[e.pointerId];
      if (count() === 1 && gesture === "pinch") {
        // lifting one finger of a pinch: carry on with the other, no jump
        gesture = nav.move ? "pan" : "orbit"; moved = 99;
      }
      if (count() === 0) {
        if (wasTap && opts.onTap) opts.onTap(e);
        gesture = null;
      }
    }
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener("wheel", function (e) {
      if (!active()) return;
      e.preventDefault();
      nav.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    }, { passive: false });
    return nav;
  }
  /* Point a camera at (0, targetY, 0) from the nav's yaw/pitch, `dist`
     away, then slide camera and target together by the pan offset along
     the screen's right/up directions. */
  var _r = null, _u = null;
  function aim(camera, nav, targetY, dist) {
    if (!_r) { _r = new THREE.Vector3(); _u = new THREE.Vector3(); }
    var y = nav.yaw * Math.PI / 180, p = nav.pitch * Math.PI / 180;
    camera.up.set(0, 1, 0);
    camera.position.set(Math.sin(y) * Math.cos(p) * dist, targetY + Math.sin(p) * dist, Math.cos(y) * Math.cos(p) * dist);
    camera.lookAt(0, targetY, 0);
    camera.updateMatrixWorld(true);
    _r.setFromMatrixColumn(camera.matrixWorld, 0);
    _u.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(_r, nav.panX).addScaledVector(_u, nav.panY);
    camera.updateMatrixWorld(true);
  }
  return { create: create, aim: aim };
})();
