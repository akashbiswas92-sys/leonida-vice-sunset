/* MODULE 3a: LIGHTWEIGHT COLLISION PHYSICS
   Static AABB + circle colliders registered by the world builder; dynamic
   circles (player, cars, pedestrians) resolve against them each frame with
   sliding, so nothing phases through buildings, walls, stalls, trees or
   street furniture. Pure 2D (XZ plane) — cheap enough for mobile. */
LVS.Physics = (function () {
  /* Colliders live in a uniform 8 m grid, so a query only looks at the few
     boxes near it: the city district adds thousands of wall segments and
     furniture pieces, and every person and car resolves against them each
     frame. Floors (raised footpaths, building floors) use the same grid. */
  var CELL = 8;
  var boxes = [], circles = [], floors = [];
  var grid = new Map(), cgrid = new Map(), fgrid = new Map();
  var stamp = 0;
  // categories the collision setup (js/03j-collide.js) can make passable: "building" (walls, boxes),
  // "tree" (trunks), "prop" (lamps, benches, posts and the like)
  var OFF = {};

  function key(ix, iz) { return (ix + 4096) * 8192 + (iz + 4096); }
  function insert(g, item, minX, maxX, minZ, maxZ) {
    var x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL), z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (var ix = x0; ix <= x1; ix++) for (var iz = z0; iz <= z1; iz++) {
      var k = key(ix, iz), l = g.get(k);
      if (!l) { l = []; g.set(k, l); }
      l.push(item);
    }
  }
  function query(g, minX, maxX, minZ, maxZ, fn) {
    stamp++;
    var x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL), z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (var ix = x0; ix <= x1; ix++) for (var iz = z0; iz <= z1; iz++) {
      var l = g.get(key(ix, iz)); if (!l) continue;
      for (var i = 0; i < l.length; i++) { var it = l[i]; if (it._s === stamp) continue; it._s = stamp; fn(it); }
    }
  }

  function clear() { ramps.length = 0; boxes.length = 0; circles.length = 0; floors.length = 0; grid.clear(); cgrid.clear(); fgrid.clear(); }

  /* h (optional): how tall it is, in metres above the ground. Something low
     enough (a bench, a kerb box, a road divider) can be jumped over: while
     your feet are higher than h it doesn't stop you (resolveCircle's lift). */
  /* lv (optional): the storey it stands on (js/03m-storeys.js). Upstairs (lv > 0)
     only that storey's walls, floors and stairs count; downstairs everything
     without a storey does. */
  function addBox(cx, cz, w, d, cat, h, lv) {
    var b = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, _s: 0, cat: cat || "building", h: h || 0 };
    if (lv) b.lv = lv;
    boxes.push(b); insert(grid, b, b.minX, b.maxX, b.minZ, b.maxZ);
    return b;
  }
  function addRect(minX, maxX, minZ, maxZ, cat, h, lv) { return addBox((minX + maxX) / 2, (minZ + maxZ) / 2, maxX - minX, maxZ - minZ, cat, h, lv); }

  function addCircle(x, z, r, cat, h) { var c = { x: x, z: z, r: r, _s: 0, cat: cat || "prop", h: h || 0 }; circles.push(c); insert(cgrid, c, x - r, x + r, z - r, z + r); return c; }

  /* A walkable surface at height y over a rectangle (footpaths, plinths,
     building floors). The highest one under a point wins. */
  function addFloor(minX, maxX, minZ, maxZ, y, lv) {
    var f = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, y: y, _s: 0 };
    if (lv) f.lv = lv;
    floors.push(f); insert(fgrid, f, minX, maxX, minZ, maxZ);
    return f;
  }

  /* Height of what you stand on: the two raised seafront footpaths (6.5
     wide, top at y=0.17, centred at x=±12.3), any registered floor, else
     road level. */
  /* A flight of stairs: a slope over a rectangle along local "ax" ("x" or "z"),
     from y0 at the end where that axis is lowest (dir 1) or highest (dir -1),
     up to y1; it joins storey lo (bottom) to storey hi (top). */
  var ramps = [];
  /* steps (optional): how many steps the flight has; you then stand on each tread, not on the
     slope through them (feet stay on the steps) */
  function addRamp(minX, maxX, minZ, maxZ, ax, dir, y0, y1, lo, hi, steps) {
    var r = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, ax: ax, dir: dir, y0: y0, y1: y1, lo: lo, hi: hi, n: steps || 0 };
    ramps.push(r); return r;
  }
  function rampAt(x, z, lv) {
    for (var i = 0; i < ramps.length; i++) {
      var r = ramps[i];
      if ((r.lo === lv || r.hi === lv) && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
        var t = r.ax === "x" ? (x - r.minX) / (r.maxX - r.minX) : (z - r.minZ) / (r.maxZ - r.minZ);
        if (r.dir < 0) t = 1 - t;
        var ty = r.n ? Math.min(1, Math.ceil(t * r.n - 0.02) / r.n) : t;
        return { r: r, t: t, y: r.y0 + (r.y1 - r.y0) * Math.max(0, ty) };
      }
    }
    return null;
  }
  /* the floor of storey lv under a point, or null */
  function levelFloor(x, z, lv) {
    var rp = rampAt(x, z, lv); if (rp) return rp.y;
    var lf = fgrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))), hy = null;
    if (lf) for (var k = 0; k < lf.length; k++) { var q = lf[k]; if (q.lv === lv && x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ && (hy === null || q.y > hy)) hy = q.y; }
    return hy;
  }
  function groundY(x, z, lv, yh) {      // yh: the height you're at (over a road tunnel: the road, or the hill above it)
    lv = lv || 0;
    if (lv || ramps.length) { var rp = rampAt(x, z, lv); if (rp) return rp.y; }
    if (lv) {           // upstairs: that storey's floor, else (off the edge) the ground below
      var lf = fgrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))), hy = null;
      if (lf) for (var k = 0; k < lf.length; k++) { var q = lf[k]; if (q.lv === lv && x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ && (hy === null || q.y > hy)) hy = q.y; }
      if (hy !== null) return hy;
    }
    if (lv === 0 && x > 15.9 && LVS.World && LVS.World.onBeach && LVS.World.onBeach(x, z)) return LVS.World.beachY(x, z);   // the sand slopes to the sea (js/03-world.js)
    if ((z < -211 || x > 55) && LVS.Islands) { var gi = LVS.Islands.ground(x, z, yh); if (gi !== null) return gi; }   // the islands, the sea link, the outskirts (js/03d-islands.js)
    if (Math.abs(x - 12.3) <= 3.25 || Math.abs(x + 12.3) <= 3.25) return 0.17;
    var best = 0;
    var l = fgrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (l) for (var i = 0; i < l.length; i++) {
      var f = l[i];
      if (f.lv) continue;
      if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ && f.y > best) best = f.y;
    }
    return best;
  }

  /* Push a circle of radius r at (x, z) out of every static collider,
     sliding along surfaces. Returns the corrected position and whether
     anything was hit. */
  function resolveCircle(x, z, r, lift, lv) {
    lift = lift || 0; lv = lv || 0;
    var hit = false, near = [];
    query(grid, x - r - 0.5, x + r + 0.5, z - r - 0.5, z + r + 0.5, function (b) { near.push(b); });
    for (var i = 0; i < near.length; i++) {
      var b = near[i];
      if (OFF[b.cat] || (b.h && lift > b.h) || (b.lv || 0) !== lv) continue;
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
    var nc = [];
    query(cgrid, x - r - 2, x + r + 2, z - r - 2, z + r + 2, function (c) { nc.push(c); });
    for (var j = 0; j < nc.length; j++) {
      var c = nc[j];
      if (OFF[c.cat] || (c.h && lift > c.h) || (c.lv || 0) !== lv) continue;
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

  /* Take a collider or floor away again (the World Studio moves and deletes what it placed). */
  function unlink(g, it, minX, maxX, minZ, maxZ) {
    var x0 = Math.floor(minX / CELL), x1 = Math.floor(maxX / CELL), z0 = Math.floor(minZ / CELL), z1 = Math.floor(maxZ / CELL);
    for (var ix = x0; ix <= x1; ix++) for (var iz = z0; iz <= z1; iz++) { var l = g.get(key(ix, iz)); if (!l) continue; var i = l.indexOf(it); if (i >= 0) l.splice(i, 1); }
  }
  /* the circle collider nearest (x, z) within tol, of category cat if given (🛠 Edit moves a tree's trunk) */
  function circleNear(x, z, tol, cat) {
    var best = null, bd = tol * tol;
    query(cgrid, x - tol, x + tol, z - tol, z + tol, function (c) {
      if (cat && c.cat !== cat) return;
      var d = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z); if (d <= bd) { bd = d; best = c; }
    });
    return best;
  }
  function remove(it) {
    if (!it) return;
    if (it.ax !== undefined) { var ri = ramps.indexOf(it); if (ri >= 0) ramps.splice(ri, 1); return; }
    if (it.r !== undefined) { unlink(cgrid, it, it.x - it.r, it.x + it.r, it.z - it.r, it.z + it.r); var a = circles.indexOf(it); if (a >= 0) circles.splice(a, 1); return; }
    if (it.y !== undefined) { unlink(fgrid, it, it.minX, it.maxX, it.minZ, it.maxZ); var b = floors.indexOf(it); if (b >= 0) floors.splice(b, 1); return; }
    unlink(grid, it, it.minX, it.maxX, it.minZ, it.maxZ); var c = boxes.indexOf(it); if (c >= 0) boxes.splice(c, 1);
  }
  /* the solid boxes within r of (x, z) on storey lv, with the nearest point of each (🧗 js/11e-climb.js) */
  function boxesNear(x, z, r, lv) {
    var out = []; lv = lv || 0;
    query(grid, x - r, x + r, z - r, z + r, function (b) {
      if (OFF[b.cat] || (b.lv || 0) !== lv) return;
      var nx = Math.max(b.minX, Math.min(b.maxX, x)), nz = Math.max(b.minZ, Math.min(b.maxZ, z)), d = Math.hypot(x - nx, z - nz);
      if (d <= r) out.push({ b: b, nx: nx, nz: nz, d: d });
    });
    out.sort(function (a, c) { return a.d - c.d; });
    return out;
  }
  return { boxesNear: boxesNear, setOff: function (cat, off) { OFF[cat] = !!off; }, isOff: function (cat) { return !!OFF[cat]; }, clear: clear, remove: remove, addBox: addBox, addRect: addRect, addCircle: addCircle, circleNear: circleNear, addFloor: addFloor, addRamp: addRamp, rampAt: rampAt, levelFloor: levelFloor, resolveCircle: resolveCircle, separate: separate, groundY: groundY,
    _counts: function () { return { boxes: boxes.length, circles: circles.length, floors: floors.length }; } };
})();
