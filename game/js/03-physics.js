/* MODULE 3a: LIGHTWEIGHT COLLISION PHYSICS
   Static AABB + circle colliders registered by the world builder; dynamic
   circles (player, cars, pedestrians) resolve against them each frame with
   sliding, so nothing phases through buildings, walls, stalls, trees or
   street furniture. Pure 2D (XZ plane) — cheap enough for mobile. */
LVS.Physics = (function () {
  var boxes = [];
  var circles = [];

  function clear() { boxes.length = 0; circles.length = 0; }

  function addBox(cx, cz, w, d) {
    boxes.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
  }

  function addCircle(x, z, r) { circles.push({ x: x, z: z, r: r }); }

  /* Height of what you stand on: the two raised footpaths (6.5 wide,
     top at y=0.17, centred at x=±12.3) — everything else is road level. */
  function groundY(x, z) {
    return (Math.abs(x - 12.3) <= 3.25 || Math.abs(x + 12.3) <= 3.25) ? 0.17 : 0;
  }

  /* Push a circle of radius r at (x, z) out of every static collider,
     sliding along surfaces. Returns the corrected position and whether
     anything was hit. */
  function resolveCircle(x, z, r) {
    var hit = false;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      var nx = Math.max(b.minX, Math.min(b.maxX, x));
      var nz = Math.max(b.minZ, Math.min(b.maxZ, z));
      var dx = x - nx, dz = z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        hit = true;
        if (d2 > 1e-9) {
          var d = Math.sqrt(d2);
          x = nx + (dx / d) * r;
          z = nz + (dz / d) * r;
        } else {
          // centre inside the box: exit along the shallowest axis
          var pL = x - b.minX, pR = b.maxX - x, pB = z - b.minZ, pT = b.maxZ - z;
          var m = Math.min(pL, pR, pB, pT);
          if (m === pL) x = b.minX - r;
          else if (m === pR) x = b.maxX + r;
          else if (m === pB) z = b.minZ - r;
          else z = b.maxZ + r;
        }
      }
    }
    for (var j = 0; j < circles.length; j++) {
      var c = circles[j];
      var ddx = x - c.x, ddz = z - c.z, rr = r + c.r;
      var dd2 = ddx * ddx + ddz * ddz;
      if (dd2 < rr * rr) {
        hit = true;
        if (dd2 > 1e-9) {
          var dd = Math.sqrt(dd2);
          x = c.x + (ddx / dd) * rr;
          z = c.z + (ddz / dd) * rr;
        } else {
          x = c.x + rr;
        }
      }
    }
    return { x: x, z: z, hit: hit };
  }

  /* Dynamic-vs-dynamic circle separation: where should A stand so it no
     longer overlaps B? Returns null when not overlapping. */
  function separate(ax, az, ar, bx, bz, br) {
    var dx = ax - bx, dz = az - bz, rr = ar + br;
    var d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return null;
    if (d2 < 1e-9) return { x: bx + rr, z: bz, depth: rr };
    var d = Math.sqrt(d2);
    return { x: bx + (dx / d) * rr, z: bz + (dz / d) * rr, depth: rr - d };
  }

  return { clear: clear, addBox: addBox, addCircle: addCircle, resolveCircle: resolveCircle, separate: separate, groundY: groundY };
})();
