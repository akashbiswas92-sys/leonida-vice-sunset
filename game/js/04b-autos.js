/* MODULE 4b: AUTO-RICKSHAWS — the user's auto model (assets/world/auto.glb)
   with real people in it.

   - The model is one mesh; its three wheels are cut out of it (by where
     they sit: the front wheel under the nose, the two rear wheels outside
     the body) so each turns on its own axle as the auto moves, and the
     front one steers.
   - Each auto has a driver: a resident whose job it is (js/06d-population
     .js). In the morning they walk to the auto stand on the seafront road,
     climb in and go on duty; at night they park and walk home. Off duty an
     auto stands empty at the stand, and you can take it and drive it.
   - People hire them. A resident going to the temple or out to the islands
     walks to the stand, waits, climbs in the back, is driven there along
     the roads (js/03d-islands.js: the seafront road, the temple road, the
     Sagar Setu and the island tracks), gets off and goes on, and rides
     back later. You see them sitting in the back, the driver at the
     handlebar.
   - You can too: 🛺 Auto calls the nearest one to where you stand and asks
     where to; you ride in the back (your character sits on the bench), pay
     the fare when you arrive, or get off on the way.
   - They drive on the left of the road like the rest of the traffic here,
     slow for bends, and brake for people, cars and you. */
LVS.Autos = (function () {
  var st = null, scene = null, autos = [], requests = [], proto = null;
  var K = 1.4;                                   // model units → metres
  var DRIVER = { x: 0, y: 0.70, z: 0.2 }, PAX = [{ x: 0, y: 0.77, z: -0.55 }, { x: -0.36, y: 0.77, z: -0.55 }, { x: 0.36, y: 0.77, z: -0.55 }];
  var STAND = [{ x: -8.3, z: -24 }, { x: -8.3, z: -29 }, { x: -8.3, z: -34 }, { x: -8.3, z: -39 }];
  var N = 4, FARE0 = 25, FARE_KM = 18;
  var ui = null, playerReq = null;

  /* ---------------- the model, cut into body and wheels ---------------- */
  function loadModel() {
    return LVS.ensureGLTFLoader().then(function () {
      return new Promise(function (res, rej) { new THREE.GLTFLoader().load("assets/world/auto.glb", res, null, rej); });
    }).then(function (gl) {
      var mesh = null; gl.scene.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
      if (!mesh) throw new Error("no mesh");
      var geo = mesh.geometry;
      // classify triangles by where they sit (model space: nose toward −x, ground at y = −0.64)
      var P = geo.attributes.position.array, I = geo.index.array;
      var W = [
        { c: [-0.78, -0.497], r: 0.15, zIn: function (z) { return Math.abs(z) < 0.075; }, front: true },
        { c: [0.66, -0.505], r: 0.15, zIn: function (z) { return z > 0.392; } },
        { c: [0.66, -0.505], r: 0.15, zIn: function (z) { return z < -0.392; } }
      ];
      var body = [], parts = W.map(function () { return []; });
      for (var t = 0; t < I.length; t += 3) {
        var hit = -1;
        for (var w = 0; w < W.length && hit < 0; w++) {
          var ok = true;
          for (var k = 0; k < 3; k++) {
            var v = I[t + k], x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
            if (!W[w].zIn(z) || Math.hypot(x - W[w].c[0], y - W[w].c[1]) > W[w].r) { ok = false; break; }
          }
          if (ok) hit = w;
        }
        (hit < 0 ? body : parts[hit]).push(I[t], I[t + 1], I[t + 2]);
      }
      // into vehicle space: nose toward +z, ground at y = 0, metres
      var m = new THREE.Matrix4().makeRotationY(Math.PI / 2).premultiply(new THREE.Matrix4().makeScale(K, K, K));
      m.premultiply(new THREE.Matrix4().makeTranslation(0, 0.64 * K, 0));
      geo.applyMatrix4(m);
      function sub(idx) { var g = new THREE.BufferGeometry(); for (var a in geo.attributes) g.setAttribute(a, geo.attributes[a]); g.setIndex(idx); g.computeBoundingSphere(); return g; }
      proto = { mat: mesh.material, body: sub(body), wheels: [] };
      W.forEach(function (w, i) {
        // the wheel centre in vehicle space
        var c = new THREE.Vector3(w.c[0], w.c[1], i === 0 ? 0 : (i === 1 ? 0.44 : -0.44)).applyMatrix4(m);
        proto.wheels.push({ geo: sub(parts[i]), c: c, r: (w.c[1] + 0.64) * K, front: !!w.front, n: parts[i].length / 3 });
      });
      proto.mat.side = THREE.FrontSide;
    });
  }
  function makeMesh() {
    var g = new THREE.Group(), wheels = [], steer = null;
    if (proto) {
      var b = new THREE.Mesh(proto.body, proto.mat); b.castShadow = true; b.receiveShadow = true; g.add(b);
      proto.wheels.forEach(function (w) {
        var pivot = new THREE.Group(); pivot.position.copy(w.c);
        var holder = pivot;
        if (w.front) { steer = new THREE.Group(); steer.position.copy(w.c); pivot.position.set(0, 0, 0); steer.add(pivot); g.add(steer); }
        else g.add(pivot);
        var wm = new THREE.Mesh(w.geo, proto.mat); wm.position.copy(w.c).negate(); wm.castShadow = true;
        holder.add(wm);
        wheels.push({ p: pivot, r: w.r });
      });
      if (LVS.Vehicles.groundShadow) LVS.Vehicles.groundShadow(g, 1.6, 2.9);
    } else {
      // the model didn't load: the drawn auto stands in
      var fb = LVS.Vehicles.makeAuto(); g.add(fb);
      (fb.userData.wheels || []).forEach(function (wh) { wheels.push({ p: wh, r: 0.22 }); });
    }
    return { g: g, wheels: wheels, steer: steer };
  }

  /* ---------------- the fleet ---------------- */
  function plate(i) { return "MH 01 A" + "RTU"[i % 3] + " " + (4127 + i * 1733) % 9000; }
  function createFleet() {
    for (var i = 0; i < N; i++) {
      var mk = makeMesh(), s = STAND[i];
      mk.g.position.set(s.x, LVS.Physics.groundY(s.x, s.z), s.z); mk.g.rotation.order = "YXZ";
      scene.add(mk.g);
      var car = { mesh: mk.g, lane: -2.2, isPlayer: false, isPolice: false, auto: true, desc: "auto-rickshaw " + plate(i), enterable: true, radius: 1.1, speed: 0, cruise: 8, yaw: 0 };
      st.cars.push(car);
      autos.push({ i: i, car: car, wheels: mk.wheels, steer: mk.steer, plate: plate(i), driver: null, pax: [null, null, null], state: "parked",
        path: [], pi: 0, job: null, offDuty: false, idleT: 10 + i * 25, stand: s, wait: 0, horn: 0, steerA: 0 });
    }
    if (LVS.WorldMap && LVS.WorldMap.worldChanged) LVS.WorldMap.worldChanged();
  }

  /* ---------------- planning a drive ---------------- */
  var I = function () { return LVS.Islands; };
  function laneOff(kind) { return kind === "track" ? 1.3 : 2.2; }
  // node ids → points to drive through, kept to the left of the way (as the traffic here does: the lane
  // on the driver's right going north… the city's own convention: x < 0 drives +z)
  function lanePoints(ids) {
    var N0 = I().nodes(), out = [];
    for (var k = 0; k < ids.length; k++) {
      var a = N0[ids[Math.max(0, k - 1)]], b = N0[ids[k]], c = N0[ids[Math.min(ids.length - 1, k + 1)]];
      var dx = c.x - a.x, dz = c.z - a.z, l = Math.hypot(dx, dz) || 1;
      // the right of the direction of travel is (−dz, dx) rotated… the city's lanes: heading +z keeps to x < 0
      var rx = -dz / l, rz = dx / l, off = laneOff(b.kind);
      out.push({ x: b.x + rx * off, z: b.z + rz * off, node: ids[k], kind: b.kind });
    }
    return out;
  }
  function startNodeFor(a) {
    var p = a.car.mesh.position, N0 = I().nodes(), best = -1, bd = 1e18;
    for (var i = 0; i < N0.length; i++) { var d = Math.hypot(N0[i].x - p.x, N0[i].z - p.z); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function driveTo(a, node, then) {
    var from = startNodeFor(a), ids = I().route(from, node);
    if (!ids.length) ids = [node];
    a.path = lanePoints(ids); a.pi = 0; a.then = then || null;
    // skip a first point that is behind us (we may already be past it)
    if (a.path.length > 1) {
      var p = a.car.mesh.position, q = a.path[0], r = a.path[1];
      if ((q.x - p.x) * (r.x - q.x) + (q.z - p.z) * (r.z - q.z) < 0 && Math.hypot(q.x - p.x, q.z - p.z) < 25) a.pi = 1;
    }
  }
  function routeMetres(fromNode, toNode) { var ids = I().route(fromNode, toNode); return ids.length ? I().routeLength(ids) : 1e9; }
  function fareFor(m) { return Math.round((FARE0 + FARE_KM * m / 1000) / 5) * 5; }

  /* ---------------- requests ---------------- */
  // who: a resident or "player"; from, to: place keys or node ids
  function nodeOf(where) {
    if (typeof where === "number") return where;
    var s = I().stops(); return s[where] !== undefined ? s[where] : -1;
  }
  function request(who, from, to, cb) {
    var r = { who: who, from: nodeOf(from), to: nodeOf(to), toKey: typeof to === "string" ? to : null, status: "wait", t0: st.elapsed, cb: cb || {}, auto: null, seat: -1 };
    requests.push(r);
    return r;
  }
  function cancel(r) {
    if (!r || r.status === "done") return;
    r.status = "done";
    var a = r.auto;
    if (a && a.job === r) {
      a.job = null;
      if (r.seat >= 0 && a.pax[r.seat] === r.who) a.pax[r.seat] = null;
      a.state = "idle"; a.path = []; a.idleT = 3;
    }
    requests = requests.filter(function (q) { return q !== r; });
  }
  function onDuty(a) { return a.driver && !a.offDuty; }
  function dispatch() {
    requests.forEach(function (r) {
      if (r.status !== "wait" || r.claimed) return;          // (claimed: you're coming for them in your auto)
      var best = null, bd = 1e18;
      autos.forEach(function (a) {
        if (!onDuty(a) || a.job || a.car.isPlayer || (a.state !== "idle" && a.state !== "cruise")) return;
        var d = routeMetres(startNodeFor(a), r.from);
        if (d < bd) { bd = d; best = a; }
      });
      if (!best) return;
      r.status = "coming"; r.auto = best; best.job = r; best.state = "pickup";
      driveTo(best, r.from);
      if (r.cb.assigned) r.cb.assigned(best);
    });
  }

  /* ---------------- people getting in and out ---------------- */
  function seatWorld(a, s) {
    var m = a.car.mesh; m.updateMatrixWorld();
    return new THREE.Vector3(s.x, s.y, s.z).applyMatrix4(m.matrixWorld);
  }
  function freeSeat(a) { for (var k = 0; k < a.pax.length; k++) if (!a.pax[k]) return k; return -1; }
  function board(a, who, seat) {
    a.pax[seat] = who;
    if (who === "player") {
      var p = st.player;
      p.inVehicle = a.car; a.car.isPlayer = false; p.riding = { auto: a, seat: seat };
      var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚪 GET OFF";
      setTimeout(renderUI, 0);                                  // the panel: ✖ Cancel → 🚪 Get off here
      if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("car", "{you} got into " + (a.driver ? a.driver.first + "'s" : "an") + " auto-rickshaw", a.car.mesh.position.x, a.car.mesh.position.z, { r: 14 });
    } else {
      who.ride = { auto: a, seat: seat, driver: false }; who.state = "ride"; who.path = []; who.vx = who.vz = 0;
    }
  }
  function alight(a, seat) {
    var who = a.pax[seat]; if (!who) return;
    a.pax[seat] = null;
    var m = a.car.mesh.position, side = seat === 2 ? 1 : -1, yaw = a.car.yaw;
    // out on the kerb side (the left, going forward), onto ground you can stand on
    var ox = Math.cos(yaw) * side * 1.3, oz = -Math.sin(yaw) * side * 1.3, x = m.x - ox, z = m.z - oz;
    if (LVS.Islands && !LVS.Islands.stand(x, z)) { x = m.x + ox; z = m.z + oz; }
    if (LVS.Islands && !LVS.Islands.stand(x, z)) { x = m.x; z = m.z; }
    if (who === "player") {
      var p = st.player;
      p.inVehicle = null; p.riding = null; p.x = x; p.z = z; p.y = LVS.Physics.groundY(x, z); p.vy = 0; p.onGround = true;
      if (p.root) { p.root.visible = true; p.root.rotation.x = 0; }
      var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚗 ENTER VEHICLE";
    } else {
      who.ride = null; who.x = x; who.z = z; who.state = "stay"; who.pose = null; who.seatH = 0;
    }
  }

  /* 🚗 you take an auto someone is driving (js/04-vehicles.js → js/04d-traffic.js): the fare is off,
     the passengers get out and go home put out, the driver is pulled out beside it. Returns the driver. */
  function jack(c) {
    var a = autos.filter(function (q) { return q.car === c; })[0];
    if (!a || !a.driver) return null;
    a.pax.forEach(function (who, k) {
      if (!who || who === "player") return;
      alight(a, k);
      var PP = LVS.Population; if (!PP) return;
      if (who.trip && PP.tripHome) PP.tripHome(who); else if (PP.resume) PP.resume(who);
    });
    if (a.job) cancel(a.job);
    var R = a.driver, m = c.mesh.position, yaw = c.yaw;
    a.driver = null; a.state = "parked"; a.path = []; a.offDuty = false; a.job = null;
    c.enterable = true; c.speed = 0; a.jackedBy = R;
    var x = m.x + Math.cos(yaw) * 1.4, z = m.z - Math.sin(yaw) * 1.4;           // out on the driver's side
    if (LVS.Islands && !LVS.Islands.stand(x, z)) { x = m.x - Math.cos(yaw) * 1.4; z = m.z + Math.sin(yaw) * 1.4; }
    R.ride = null; R.x = x; R.z = z; R.state = "stay"; R.pose = null; R.seatH = 0; R.path = [];
    return R;
  }

  /* ---------------- drivers (js/06d-population.js) ---------------- */
  function autoOf(R) { return autos[R.job && R.job.auto !== undefined ? R.job.auto : -1] || null; }
  // where a driver walks to start the shift: beside their auto at the stand
  function driverSpot(R) {
    var a = autoOf(R); if (!a) return null;
    var p = a.car.mesh.position;
    return { x: p.x - 1.2, z: p.z };
  }
  function boardDriver(R) {
    var a = autoOf(R); if (!a) return false;
    if (a.car.isPlayer) return false;                       // you have it out
    var p = a.car.mesh.position;
    if (a.jackedBy === R && Math.hypot(R.x - p.x, R.z - p.z) > 4) return false;   // taken from them: they walk back to it first
    a.jackedBy = null;
    if (Math.hypot(p.x - a.stand.x, p.z - a.stand.z) > 30 && (!st.player || Math.hypot(st.player.x - a.stand.x, st.player.z - a.stand.z) > 60)) {
      // you left it somewhere: it was brought back while nobody looked
      p.set(a.stand.x, LVS.Physics.groundY(a.stand.x, a.stand.z), a.stand.z); a.car.yaw = 0; a.car.mesh.rotation.y = 0;
    }
    a.driver = R; a.offDuty = false; a.state = "idle"; a.idleT = 5 + a.i * 8; a.car.enterable = false;
    R.ride = { auto: a, seat: -1, driver: true }; R.state = "ride"; R.path = []; R.vx = R.vz = 0;
    return true;
  }
  function endShift(R) {
    var a = autoOf(R); if (!a || a.driver !== R) return false;
    a.offDuty = true;
    if (!a.job && a.state !== "home") { a.state = "home"; driveTo(a, I().stops().stand); }
    return true;
  }
  function parkAndLeave(a) {
    var R = a.driver; if (!R) return;
    a.driver = null; a.state = "parked"; a.offDuty = false; a.car.speed = 0; a.car.enterable = true;
    R.ride = null; R.x = a.car.mesh.position.x - 1.3; R.z = a.car.mesh.position.z; R.state = "stay";
    if (LVS.Population && LVS.Population.resume) LVS.Population.resume(R);
  }

  /* ---------------- each frame ---------------- */
  function blockedAhead(a, look) {
    var m = a.car.mesh.position, fx = Math.sin(a.car.yaw), fz = Math.cos(a.car.yaw);
    function test(x, z, r) {
      var dx = x - m.x, dz = z - m.z, f = dx * fx + dz * fz;
      if (f < 0.5 || f > look) return false;
      return Math.abs(dx * fz - dz * fx) < 1.0 + r;
    }
    var p = st.player;
    if (!p.inVehicle && test(p.x, p.z, 0.35)) return "player";
    if (p.inVehicle && p.inVehicle !== a.car && test(p.inVehicle.mesh.position.x, p.inVehicle.mesh.position.z, 1)) return "car";
    for (var i = 0; i < st.cars.length; i++) { var c = st.cars[i]; if (c !== a.car && test(c.mesh.position.x, c.mesh.position.z, 0.9)) return "car"; }
    if (st.peds) for (var j = 0; j < st.peds.length; j++) { var q = st.peds[j]; if (!q.off && test(q.x, q.z, 0.3)) return "ped"; }
    var R = st.residents || [];
    for (var k = 0; k < R.length; k++) { var r = R[k]; if (!r.ride && !r.inside && test(r.x, r.z, 0.3)) return "ped"; }
    return false;
  }
  function drive(a, dt) {
    var c = a.car, m = c.mesh.position;
    var tgt = a.path[a.pi], v = 0, err = 0;
    if (tgt) {
      var dx = tgt.x - m.x, dz = tgt.z - m.z, d = Math.hypot(dx, dz);
      var last = a.pi >= a.path.length - 1;
      if (d < (last ? 1.2 : 3.2)) {
        a.pi++;
        if (a.pi >= a.path.length) { a.path = []; var th = a.then; a.then = null; c.speed *= 0.3; if (th) th(); return; }
        tgt = a.path[a.pi]; dx = tgt.x - m.x; dz = tgt.z - m.z; d = Math.hypot(dx, dz);
      }
      var want = Math.atan2(dx, dz); err = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw));
      var cruise = tgt.kind === "track" ? 7 : 9.5;
      // slow for the bend ahead and the stop at the end
      var rem = d; for (var k = a.pi + 1; k < a.path.length && rem < 40; k++) rem += Math.hypot(a.path[k].x - a.path[k - 1].x, a.path[k].z - a.path[k - 1].z);
      v = Math.min(cruise, 1.5 + rem * 0.5) * Math.max(0.25, 1 - Math.abs(err) / 1.6);
      if (Math.abs(err) > 2.3) v = 1.6;                              // turning round
      var look = 3.5 + Math.abs(c.speed) * 0.9, bl = blockedAhead(a, look);
      // something that won't move (a parked car, a crowd, an auto waiting at the same stop): after a while, edge past it
      if (bl && bl !== "player") { a.blockT = (a.blockT || 0) + dt; if (a.blockT > 4) { a.nudgeT = 2.5; a.blockT = 0; } }
      else if (!bl) a.blockT = 0;
      if (a.nudgeT > 0) { a.nudgeT -= dt; if (bl !== "player") { v = Math.min(v, 1.4); bl = false; } }
      a.why = bl;
      // nearly there and the stop is taken (another auto waiting at it): this will do
      if (bl === "car" && last && d < 14 && Math.abs(c.speed) < 0.5) { a.path = []; var th2 = a.then; a.then = null; c.speed = 0; if (th2) th2(); return; }
      if (bl) {
        v = 0; a.horn += dt;
        if (bl === "player" && a.horn > 1.6) { a.horn = 0; if (Math.hypot(st.player.x - m.x, st.player.z - m.z) < 30) LVS.Audio.horn ? LVS.Audio.horn() : LVS.Audio.ring(); }
      } else a.horn = 0;
      var rate = 1.7 * Math.min(1, 0.35 + Math.abs(c.speed) / 5);
      c.yaw += Math.max(-rate * dt, Math.min(rate * dt, err * Math.min(1, dt * 4) * 3));
    }
    c.speed += (v - c.speed) * Math.min(1, dt * (v < c.speed ? 3.2 : 1.4));
    m.x += Math.sin(c.yaw) * c.speed * dt; m.z += Math.cos(c.yaw) * c.speed * dt;
    c.mesh.rotation.y = c.yaw;
    a.steerA += (Math.max(-0.5, Math.min(0.5, err)) - a.steerA) * Math.min(1, dt * 6);
    LVS.Vehicles.settle(c, dt);
  }
  function think(a) {
    // what to do next, when the drive so far is done
    if (!a.driver) { a.state = "parked"; return; }
    if (a.state === "home") { if (!a.path.length) { var s = a.stand; driveToPoint(a, s.x, s.z, function () { parkAndLeave(a); }); } return; }
    if (a.job) return;
    if (a.offDuty) { a.state = "home"; driveTo(a, I().stops().stand); return; }
    if (a.state === "cruise" && !a.path.length) { a.state = "idle"; a.idleT = 20 + Math.random() * 40; }
  }
  // the last few metres to a kerbside spot (off the lane)
  function driveToPoint(a, x, z, then) { a.path = [{ x: x, z: z + 4, kind: "road" }, { x: x, z: z, kind: "road" }]; a.pi = 0; a.then = then; }

  function update(dt) {
    if (!st || !autos.length) return;
    dt = Math.min(dt, 0.05);
    claimFare();                                     // you first, when you're driving one and they're near
    dispatch();
    var p = st.player;
    autos.forEach(function (a) {
      var c = a.car, m = c.mesh.position, ox = m.x, oz = m.z;
      if (c.sunk && !c.isPlayer) { LVS.Vehicles.settle(c, dt); return; }   // gone down in the water (js/04-vehicles.js)
      if (c.isPlayer) { a.state = "parked"; if (p.inVehicle === c) placeDriverPlayer(a); }   // you're driving it (js/04-vehicles.js does the driving)
      else if (a.driver) {
        if (a.state === "idle") {
          c.speed *= Math.pow(0.05, dt); LVS.Vehicles.settle(c, dt);
          a.idleT -= dt;
          if (a.idleT < 0 && !a.job && !a.offDuty) {
            // a slow turn round the seafront looking for fares, now and then
            var S0 = I().stops(), picks = [S0.stand, S0.temple, I().nearestNode(0, 150), I().nearestNode(0, 60)];
            a.state = "cruise"; driveTo(a, picks[Math.floor(Math.random() * picks.length)]);
          }
        } else if (a.state === "pickup" && a.job) {
          if (a.path.length) drive(a, dt);
          else {                                             // waiting at the pickup
            c.speed *= Math.pow(0.02, dt); LVS.Vehicles.settle(c, dt);
            var r = a.job, seat = freeSeat(a);
            var ready = r.who === "player" ? Math.hypot(p.x - m.x, p.z - m.z) < 9 && !p.inVehicle : (r.who.tripReady !== false && Math.hypot(r.who.x - m.x, r.who.z - m.z) < 12);
            if (ready && seat >= 0) {
              r.seat = seat; board(a, r.who, seat); r.status = "riding"; a.state = "carry";
              if (r.cb.boarded) r.cb.boarded(a);
              driveTo(a, r.to, function () { arrive(a, r); });
            } else {
              a.wait += dt;
              if (a.wait > 90) { a.wait = 0; if (r.cb.gaveUp) r.cb.gaveUp(); cancel(r); }
            }
          }
        } else if (a.path.length) drive(a, dt);
        else think(a);
        if (a.state === "pickup" && a.path.length) a.wait = 0;
      } else { c.speed = 0; LVS.Vehicles.settle(c, dt); }
      // wheels: turn by the distance actually covered; the front one steers
      var dist = (m.x - ox) * Math.sin(c.yaw) + (m.z - oz) * Math.cos(c.yaw);
      if (c.isPlayer) dist = c.speed * dt;
      a.wheels.forEach(function (w) { w.p.rotation.x += dist / w.r; });
      if (a.steer) a.steer.rotation.y = c.isPlayer ? 0 : a.steerA;
      seatPeople(a);
    });
    if (playerReq) playerStatus();
    dutyTick(dt);
  }

  /* ---------------- 🛺 you, the auto driver ----------------
     Take an auto off the stand and you drive it from the handlebar, in plain sight. While you
     drive one you're on duty: someone waiting for an auto (a resident off to the temple or the
     islands) is your fare. The map tracks them; pull up next to them and stop, they climb in the
     back; take them where they're going and stop there, and the fare is yours. When nobody's
     waiting, now and then somebody decides to go out. Get out on the way and they're left looking
     for another auto: no fare. */
  var duty = null, dutyIdle = 0;
  function playerAuto() { var c = st.player.inVehicle; if (!c || !c.auto || !c.isPlayer) return null; return autos.filter(function (a) { return a.car === c; })[0] || null; }
  function placeDriverPlayer(a) {
    var p = st.player, w = seatWorld(a, DRIVER);
    p.x = w.x; p.z = w.z; p.y = w.y - DRIVER.y; p.yaw = a.car.yaw;
    if (!p.root || p.humanRig) return;
    p.root.visible = !st.instructor;
    p.root.position.set(w.x, p.y, w.z); p.root.rotation.set(0, a.car.yaw, 0);
    if (p.rig && LVS.Population && LVS.Population.rideClip) {
      var clips = LVS.Population.rideClip(p.rig, p.root.scale.y, "drive", DRIVER.y);
      if (clips) LVS.Animator.update(p.rig, "pose", st.elapsed, p.restPose, clips);
    }
  }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 2600); }
  function wp(x, z, name) { if (LVS.WorldMap && LVS.WorldMap.setWaypoint) try { LVS.WorldMap.setWaypoint(x, z, name); } catch (e) {} }
  function placeName(node) {
    var key = null, S = I().stops(); for (var k in S) if (S[k] === node) key = k;
    var nm = { temple: "the temple", stand: "the auto stand" }[key];
    if (nm) return nm;
    var pl = key && I().place ? I().place(key) : null;
    if (pl && pl.name) return pl.name;
    var n = I().nodes()[node];
    return key ? key : (I().areaAt ? I().areaAt(n.x, n.z) : "the stop");
  }
  function dropDuty(why) {
    var d = duty; duty = null; if (!d) return;
    var r = d.r, a = d.a;
    wp(null);
    if (LVS.WorldMap && LVS.WorldMap.track) try { LVS.WorldMap.track(null); } catch (e) {}
    if (r.status === "done") return;
    if (d.stage === "pickup") {                       // they go back to waiting for any auto
      r.claimed = null; r.status = "wait"; r.auto = null; if (a.job === r) a.job = null;
      if (why === "left") toast("🛺 You left the auto: " + r.who.first + " will wait for another");
      return;
    }
    // they were in the back: out they get, and ask for another auto
    alight(a, r.seat); cancel(r);
    if (r.cb.gaveUp) r.cb.gaveUp();
    toast("🛺 " + r.who.first + " got out, grumbling. No fare.");
  }
  function dutyTick(dt) {
    var a = playerAuto(), p = st.player;
    if (!a) { if (duty) dropDuty("left"); return; }
    if (duty && duty.r.status === "done") { duty = null; wp(null); }
    var c = a.car, m = c.mesh.position, slow = Math.abs(c.speed) < 1.2;
    if (!duty) { if ((dutyIdle += dt) > 35) { dutyIdle = 0; someoneGoesOut(m); } return; }
    var r = duty.r, R = r.who;
    if (duty.stage === "pickup") {
      var dR = Math.hypot(R.x - m.x, R.z - m.z);
      if (dR < 25 && slow && r.status === "wait") { r.status = "coming"; r.auto = a; a.job = r; }      // they walk over (js/06d-population.js)
      var seat = freeSeat(a);
      if (dR < 3.4 && slow && seat >= 0) {
        r.seat = seat; board(a, R, seat); r.status = "riding";
        if (r.cb.boarded) r.cb.boarded(a);
        duty.stage = "carry";
        var n = I().nodes()[r.to];
        if (LVS.WorldMap && LVS.WorldMap.track) try { LVS.WorldMap.track(null); } catch (e) {}
        wp(n.x, n.z, R.first + " → " + placeName(r.to));
        toast("🛺 " + R.first + " is in. To " + placeName(r.to) + ", please: follow the map pin.", 3400);
        if (LVS.Talk && LVS.Talk.shout) try { LVS.Talk.shout(R, ["Chalo bhaiya, " + placeName(r.to) + ".", "To " + placeName(r.to) + ", and not too fast!", "Thank you! " + placeName(r.to) + ", please."][Math.floor(Math.random() * 3)]); } catch (e) {}
      }
      return;
    }
    // carrying them: stop at the place and they pay
    var to = I().nodes()[r.to];
    if (Math.hypot(to.x - m.x, to.z - m.z) < 14 && slow) {
      var fare = duty.fare;
      st.cash = (st.cash || 0) + fare;
      var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + st.cash.toLocaleString();
      alight(a, r.seat);
      r.status = "done"; requests = requests.filter(function (q) { return q !== r; }); a.job = null;
      if (r.cb.arrived) r.cb.arrived(a);
      if (LVS.Society && LVS.Society.earn && p.resident) try { LVS.Society.earn(p.resident, fare); } catch (e) {}
      if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("car", "{you} drove " + R.name + " to " + placeName(r.to) + " in an auto, and was paid ₹" + fare, m.x, m.z, { r: 14 });
      if (LVS.Talk && LVS.Talk.shout) try { LVS.Talk.shout(R, ["Shukriya! Here's ₹" + fare + ".", "₹" + fare + ", keep the change.", "Good driving! ₹" + fare + "."][Math.floor(Math.random() * 3)]); } catch (e) {}
      toast("💰 +₹" + fare + " fare from " + R.first, 2600);
      duty = null; wp(null);
    }
  }
  // the nearest person waiting for an auto (within 400 m) who nobody's coming for yet
  function claimFare() {
    if (duty) return;
    var a = playerAuto(); if (!a) return;
    var m = a.car.mesh.position, best = null, bd = 400;
    requests.forEach(function (r) {
      if (r.who === "player" || r.status !== "wait" || r.claimed || !r.who.root) return;
      var d = Math.hypot(r.who.x - m.x, r.who.z - m.z); if (d < bd) { bd = d; best = r; }
    });
    if (!best) return;
    best.claimed = a;
    duty = { a: a, r: best, stage: "pickup", fare: fareFor(routeMetres(best.from, best.to)) };
    toast("🛺 Fare! " + best.who.first + " wants to go to " + placeName(best.to) + " (₹" + duty.fare + "). Pick them up: they're on the map.", 4200);
    if (LVS.WorldMap && LVS.WorldMap.track) try { LVS.WorldMap.track(best.who, best.who.first + " (your fare)"); } catch (e) {}
    dutyIdle = 0;
  }
  // quiet roads: an adult with nothing much on decides on an outing (they walk to the stand and wait)
  function someoneGoesOut(m) {
    var P = LVS.Population; if (!P || !P.residents) return;
    var h = P.hourNow ? P.hourNow() : 12; if (h < 7 || h > 20) return;
    var pick = null, bd = 1e9;
    P.residents().forEach(function (R) {
      if (R.role !== "adult" || R.played || R.ride || R.trip || R.ctl || R.talk || R.bathing || !R.root) return;
      if (!/^(tv|idle|visit|park)$/.test(R.act || "")) return;
      var d = Math.hypot(R.x - m.x, R.z - m.z); if (d < bd) { bd = d; pick = R; }
    });
    if (pick) try { P.begin(pick, "outing", false); } catch (e) {}
  }
  function arrive(a, r) {
    a.car.speed = 0;
    var seat = r.seat;
    if (r.who === "player") {
      var fare = r.fare || 30;
      st.cash = Math.max(0, (st.cash || 0) - fare);
      if (LVS.Society && a.driver) LVS.Society.earn(a.driver, fare);          // the driver's takings (js/06p-society.js)
      var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + st.cash.toLocaleString();
      window.showToast && window.showToast("🛺 " + (r.toName || "Arrived") + " — paid ₹" + fare + " to " + (a.driver ? a.driver.first : "the driver"));
      if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("car", "{you} got off an auto-rickshaw at " + (r.toName || "the stop") + " and paid the fare", a.car.mesh.position.x, a.car.mesh.position.z, { r: 14 });
      playerReq = null; renderUI();
    }
    alight(a, seat);
    r.status = "done"; requests = requests.filter(function (q) { return q !== r; });
    a.job = null; a.state = a.offDuty ? "home" : "idle"; a.idleT = 8 + Math.random() * 20;
    if (a.offDuty) driveTo(a, I().stops().stand);
    if (r.cb.arrived) r.cb.arrived(a);
  }
  // keep the people in their seats (the resident drawing in js/06d-population.js poses them)
  function seatPeople(a) {
    var c = a.car;
    if (a.driver) { var w = seatWorld(a, DRIVER); var R = a.driver; R.x = w.x; R.z = w.z; R.yaw = c.yaw; R.face = c.yaw; R.rideY = w.y - DRIVER.y; R.seatH = DRIVER.y; R.pose = "drive"; }
    a.pax.forEach(function (who, k) {
      if (!who) return;
      var w2 = seatWorld(a, PAX[k]);
      if (who === "player") placePlayer(a, w2, k);
      else { who.x = w2.x; who.z = w2.z; who.yaw = c.yaw; who.face = c.yaw; who.rideY = w2.y - PAX[k].y; who.seatH = PAX[k].y; who.pose = "ride"; }
    });
  }
  function placePlayer(a, w, k) {
    var p = st.player;
    if (p.inVehicle !== a.car) {                    // you got out on your own (🚪)
      a.pax[k] = null; p.riding = null;
      if (playerReq) { var r = playerReq; playerReq = null; r.status = "done"; requests = requests.filter(function (q) { return q !== r; }); a.job = null; a.state = "idle"; a.idleT = 6; a.path = []; renderUI(); }
      return;
    }
    p.x = w.x; p.z = w.z; p.y = w.y - PAX[k].y; p.yaw = a.car.yaw;
    if (!p.root) return;
    p.root.visible = true;
    p.root.position.set(w.x, p.y, w.z); p.root.rotation.set(0, a.car.yaw, 0);
    if (p.rig && !p.humanRig && LVS.Population && LVS.Population.rideClip) {
      var clips = LVS.Population.rideClip(p.rig, p.root.scale.y, "ride", PAX[k].y);
      if (clips) LVS.Animator.update(p.rig, "pose", st.elapsed, p.restPose, clips);
    } else if (p.humanRig) p.root.visible = false;
  }

  /* ---------------- 🛺 Auto: calling one and riding ---------------- */
  function destinations() {
    var out = [];
    (LVS.Islands ? LVS.Islands.places() : []).forEach(function (q) { if (q.kind === "stop") out.push({ key: q.key, name: q.name, icon: q.icon, node: q.stop }); });
    var W = LVS.WorldMap && LVS.WorldMap.waypoint && LVS.WorldMap.waypoint();
    if (W) out.unshift({ key: "map", name: "📍 " + (W.name || "Map pin"), icon: "", node: I().nearestNode(W.x, W.z) });
    out.push({ key: "south", name: "Seafront Road (south end)", icon: "🌴", node: I().nearestNode(0, 180) });
    return out;
  }
  function callAuto(dest) {
    if (playerReq) return;
    if (st.player.inVehicle) { window.showToast && window.showToast("Get out of the car first"); return; }
    var p = st.player, from = I().nearestNode(p.x, p.z), d = Math.hypot(I().nodes()[from].x - p.x, I().nodes()[from].z - p.z);
    if (d > 80) { window.showToast && window.showToast("🛺 Walk to a road first — no auto can reach you here"); return; }
    var metres = routeMetres(from, dest.node);
    if (metres > 1e8) { window.showToast && window.showToast("🛺 No road goes there from here"); return; }
    var fare = fareFor(metres);
    if ((st.cash || 0) < fare) { window.showToast && window.showToast("🛺 Not enough cash for ₹" + fare); return; }
    if (!autos.some(onDuty)) { window.showToast && window.showToast("🛺 No auto on duty now (drivers work 7 am to 9:30 pm) — an empty one at the stand you can drive yourself"); return; }
    playerReq = request("player", from, dest.node, {});
    playerReq.fare = fare; playerReq.toName = dest.name.replace(/^📍 /, ""); playerReq.metres = metres;
    window.showToast && window.showToast("🛺 Calling an auto to take you to " + playerReq.toName + " (₹" + fare + ")");
    renderUI();
  }
  function playerStatus() {
    if (!ui || !playerReq) return;
    var r = playerReq, el = ui.querySelector(".auto-status"); if (!el) return;
    var t = "";
    if (r.status === "wait") t = "Waiting for a free auto…";
    else if (r.status === "coming") { var a = r.auto, mp = a.car.mesh.position, n = I().nodes()[r.from]; t = "🛺 " + a.plate + (a.driver ? " (" + a.driver.first + ")" : "") + " is coming — " + Math.round(Math.hypot(mp.x - n.x, mp.z - n.z)) + " m" + (a.path.length ? "" : " · it's here, walk up to it"); }
    else if (r.status === "riding") { var a2 = r.auto, n2 = I().nodes()[r.to], mp2 = a2.car.mesh.position; t = "Riding to " + r.toName + " — " + Math.round(Math.hypot(mp2.x - n2.x, mp2.z - n2.z)) + " m to go · ₹" + r.fare; }
    if (el.textContent !== t) el.textContent = t;
  }
  function renderUI() {
    if (!ui) return;
    if (ui.style.display === "none") return;
    var html = "<div style='font-weight:700;margin-bottom:6px'>🛺 Auto-rickshaw</div>";
    if (playerReq) {
      html += "<div class='auto-status' style='margin:6px 0;color:#ffe9a8'></div>";
      html += "<button data-a='cancel' style='" + BTN + "'>" + (playerReq.status === "riding" ? "🚪 Get off here" : "✖ Cancel") + "</button>";
    } else {
      var p = st.player, from = I().nearestNode(p.x, p.z);
      html += "<div style='opacity:.8;margin-bottom:6px'>Where to? An auto comes to the nearest road.</div>";
      destinations().forEach(function (d, k) {
        var m = routeMetres(from, d.node); if (m > 1e8) return;
        html += "<button data-k='" + k + "' style='" + BTN + "'>" + (d.icon ? d.icon + " " : "") + d.name + " <span style='opacity:.7'>· " + (m / 1000).toFixed(1) + " km · ₹" + fareFor(m) + "</span></button>";
      });
    }
    html += "<button data-a='close' style='" + BTN + ";opacity:.8'>Close</button>";
    ui.innerHTML = html;
    playerStatus();
  }
  var BTN = "display:block;width:100%;text-align:left;margin:3px 0;padding:7px 9px;border-radius:9px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#fff;font:13px system-ui;cursor:pointer";
  function toggleUI(show) {
    if (!ui) {
      ui = document.createElement("div"); ui.id = "auto-panel";
      ui.style.cssText = "position:fixed;left:12px;bottom:150px;z-index:2100;width:290px;max-height:60vh;overflow:auto;background:rgba(14,12,26,.92);color:#fff;border:1px solid #f2c230;border-radius:14px;padding:10px;font:13px system-ui;display:none";
      ui.addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        if (b.dataset.a === "close") { toggleUI(false); return; }
        if (b.dataset.a === "cancel") {
          var r = playerReq;
          if (r && r.status === "riding") { var a = r.auto; alight(a, r.seat); playerReq = null; r.status = "done"; requests = requests.filter(function (q) { return q !== r; }); a.job = null; a.state = "idle"; a.idleT = 5; a.path = []; window.showToast && window.showToast("🚪 You got off — no fare for a short hop"); }
          else { cancel(r); playerReq = null; }
          renderUI(); return;
        }
        if (b.dataset.k !== undefined) { callAuto(destinations()[+b.dataset.k]); }
      });
      document.body.appendChild(ui);
    }
    ui.style.display = (show === undefined ? ui.style.display === "none" : show) ? "block" : "none";
    renderUI();
  }
  function goTo(key) {        // from the world map: "🛺 Take an auto there"
    var d = destinations().filter(function (q) { return q.key === key; })[0];
    toggleUI(true);
    if (d) callAuto(d);
  }

  function build(sc, state) {
    scene = sc; st = state;
    var btn = document.createElement("button"); btn.id = "btn-auto"; btn.className = "pill-btn"; btn.textContent = "🛺 Auto";
    btn.style.cssText = "padding:7px 12px;border-radius:999px;border:1px solid #f2c230;background:rgba(20,16,30,.85);color:#ffe9a8;font:600 13px system-ui;cursor:pointer";
    btn.addEventListener("click", function () { toggleUI(); });
    LVS.State.sideButton(btn, 6);
    loadModel().catch(function (e) { if (window.console) console.warn("Autos:", e && e.message ? e.message : e); }).then(createFleet);
  }

  return {
    build: build, update: update, request: request, cancel: cancel, jack: jack, boardDriver: boardDriver, endShift: endShift, driverSpot: driverSpot,
    autos: function () { return autos; }, list: function () { return autos; }, count: N, callAuto: callAuto, goTo: goTo, toggleUI: toggleUI,
    fareFor: fareFor, routeMetres: routeMetres, playerRequest: function () { return playerReq; }
  };
})();
