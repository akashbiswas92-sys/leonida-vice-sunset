/* MODULE 4d: TRAFFIC — every car, bus and police jeep has an owner and a driver.

   - Each private car belongs to a resident of the district, each city bus
     to a bus driver, each police jeep to a constable on patrol (js/06d-
     population.js gives them the job). In the morning the owner walks to
     where the car is parked on the seafront kerb, gets in and drives; in
     the evening they park it and walk home. While they drive, they sit at
     the wheel (on the right, as here), seen through the glass.
   - They drive the whole road network (js/03d-islands.js: the seafront
     road, the temple road, the ferry ghat, the Sagar Setu and the island
     tracks), on the left of the way, slowing for bends and braking for
     people, cars and you; nobody vanishes at the end of the seafront any
     more. A car goes from place to place and stops a while; a patrol jeep
     the same (a chase is js/04-vehicles.js's).
   - 🚌 Buses run three lines, stop to stop, and back. At a stop people get
     off and on: residents waiting at the auto stand or an island stop for an
     auto take the bus instead when it goes their way, and sit in the seats.
     You too: 🚗 by a bus at a stop buys a ticket (₹15) and you sit inside;
     🚗 again gets you off (at the next stop, if it's moving).
   - 🚗 by a car, bus or jeep with someone at the wheel, away from a stop,
     and you pull them out and take it. What they do depends on who they are:
     the brave run after you, haul you out when you stop and drive off in
     it, or fight you if you get out; the rest run away shouting for the
     police (one wanted star). Once you leave it, the owner comes back for
     it, or it's brought back to its place while nobody's looking. */
window.LVS = window.LVS || {};

LVS.Traffic = (function () {
  var st = null, scene = null, V = [], BUS_FARE = 15, thinkT = 0;
  var LINES = [
    { name: "1 · Navapur", stops: ["south", "stand", "temple", "ferryC", "harbour", "town"] },
    { name: "2 · Sona Ret", stops: ["south", "stand", "harbour", "desert"] },
    { name: "3 · Talav Lake", stops: ["stand", "harbour", "town", "lake", "jetty"] }
  ];
  function I() { return LVS.Islands; }
  function P() { return LVS.Population; }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 3000); }
  function note(what, x, z, extra) { if (LVS.Brain && LVS.Brain.note) try { LVS.Brain.note("car", what, x, z, extra || { r: 30 }); } catch (e) {} }
  function stopNode(key) { return key === "south" ? I().nearestNode(0, 170) : I().stops()[key]; }
  function stopName(key) { if (key === "south") return "Seafront Road (south end)"; var q = I().place(key); return q ? q.name : key; }

  /* ---------------- the fleet ---------------- */
  function seatOf(v) {
    var u = v.c.mesh.userData;
    return u.driverSeat || (v.kind === "bus" ? { x: -0.65, y: 1.0, z: 3.8 } : { x: -0.38, y: 0.5, z: -0.1 });
  }
  function seatsOf(v) { return v.c.mesh.userData.seats || []; }
  function world(v, s) {
    var c = v.c, m = c.mesh.position, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    return { x: m.x + s.x * cy + s.z * sy, y: m.y, z: m.z - s.x * sy + s.z * cy };
  }
  function init(st0) {
    st = st0; scene = st.scene; V = [];
    var k = 0, b = 0, q = 0;
    st.cars.forEach(function (c) {
      if (c.auto || c.isPolice) return;
      var bus = c.desc === "city bus";
      add(c, bus ? "bus" : "car", bus ? { x: -8.6, z: -122 - (b++) * 13 } : { x: -8.3, z: -46 - (k++) * 7.5 });
    });
    (st.police || []).forEach(function (c) { add(c, "police", { x: 8.6, z: 30 + (q++) * 8 }); });
    // bus stop signs at every stop a line calls at
    var done = {};
    LINES.forEach(function (L) { L.stops.forEach(function (key) { if (!done[key]) { done[key] = 1; stopSign(key); } }); });
  }
  function add(c, kind, park) {
    var v = { i: V.length, c: c, kind: kind, owner: null, driver: null, path: [], pi: 0, state: "parked", park: park, pax: [], wait: 0,
      steerA: 0, horn: 0, blockT: 0, nudgeT: 0, lane: kind === "car" && V.length % 2 ? 5.6 : 2.2, fresh: true, jacked: null,
      line: kind === "bus" ? LINES[V.filter(function (o) { return o.kind === "bus"; }).length % LINES.length] : null, stop: 0, dir: 1 };
    c.traffic = v; c.enterable = true; c.speed = 0;
    c.yaw = Math.PI; placeAt(v, park.x, park.z, Math.PI);
    V.push(v);
  }
  function placeAt(v, x, z, yaw) {
    var c = v.c; c.yaw = yaw; c.speed = 0;
    c.mesh.position.set(x, LVS.Physics.groundY(x, z), z); c.mesh.rotation.set(0, yaw, 0); c.mesh.rotation.order = "YXZ";
  }
  // somewhere along the roads for the first morning (the city, the outskirts, the bridge, the islands)
  function spread(v) {
    var N0 = I().nodes(), n = N0[(v.i * 37 + 11) % N0.length], nb = N0[n.nb[0]] || n;
    var dx = nb.x - n.x, dz = nb.z - n.z, l = Math.hypot(dx, dz) || 1, yaw = Math.atan2(dx, dz);
    placeAt(v, n.x - dz / l * v.lane, n.z + dx / l * v.lane, yaw);
  }
  function stopSign(key) {
    var id = stopNode(key); if (id === undefined || id < 0) return;
    var n = I().nodes()[id], x = n.x + (n.z > -212 && n.x < 30 ? -9.6 : 4.5), z = n.z + 2;
    var g = new THREE.Group();
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0x444444 }));
    pole.position.y = 1.3; g.add(pole);
    var cv = document.createElement("canvas"); cv.width = 128; cv.height = 128;
    var gx = cv.getContext("2d"); gx.fillStyle = "#c0392b"; gx.beginPath(); gx.arc(64, 64, 60, 0, 7); gx.fill(); gx.fillStyle = "#fff"; gx.font = "bold 44px sans-serif"; gx.textAlign = "center"; gx.fillText("BUS", 64, 60); gx.font = "22px sans-serif"; gx.fillText("STOP", 64, 92);
    var tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
    // two faces back to back, so it reads the right way round from either side
    var sgeo = new THREE.CircleGeometry(0.42, 24), smat = new THREE.MeshBasicMaterial({ map: tx });
    [0, Math.PI].forEach(function (ry) { var sign = new THREE.Mesh(sgeo, smat); sign.position.set(0, 2.75, ry ? -0.006 : 0.006); sign.rotation.y = ry; g.add(sign); });
    g.position.set(x, LVS.Physics.groundY(x, z), z); g.rotation.y = Math.PI / 2;
    scene.add(g);
  }

  /* ---------------- owners (js/06d-population.js hires them) ---------------- */
  function slots() {
    return V.map(function (v) {
      return { i: v.i, job: v.kind === "bus" ? "busdriver" : v.kind === "police" ? "police" : "motorist", man: v.kind !== "car", label: v.kind === "bus" ? "bus " + v.line.name : v.kind === "police" ? "the police jeep" : "the " + v.c.desc };
    });
  }
  function own(i, R) { var v = V[i]; if (v) { v.owner = R; } }
  function vehOf(R) { return R && R.job && R.job.veh !== undefined ? V[R.job.veh] || null : null; }
  function mine(R) { return !!vehOf(R); }
  // where the owner walks to start: beside it (on the first morning, it's already out on the roads)
  function driverSpot(R) {
    var v = vehOf(R); if (!v) return null;
    if (v.fresh && P() && !P().ready()) { v.fresh = false; if (v.kind !== "police") spread(v); }
    v.fresh = false;
    var w = world(v, { x: seatOf(v).x - 1.4, z: seatOf(v).z }); return { x: w.x, z: w.z };
  }
  function boardDriver(R) {
    var v = vehOf(R); if (!v || v.driver === R) return !!v;
    var c = v.c, m = c.mesh.position, p = st.player;
    if (c.isPlayer || (p.bus && p.bus.v === v)) return false;
    var d = Math.hypot(m.x - R.x, m.z - R.z);
    if (v.jacked && d > 4) return false;                       // they have to walk over to it first
    if (d > 30) {
      // left somewhere: fetched while nobody looked, or they go to it
      var far = Math.hypot(p.x - m.x, p.z - m.z) > 120 && Math.hypot(p.x - v.park.x, p.z - v.park.z) > 120;
      if (!far) return false;
      placeAt(v, v.park.x, v.park.z, Math.PI);
      if (Math.hypot(R.x - v.park.x, R.z - v.park.z) > 30) return false;
    }
    run(R, false);
    v.jacked = null; v.driver = R; v.offDuty = false; v.state = "go"; v.path = []; v.wait = 2 + v.i;
    R.ride = { traffic: v, driver: true, seat: -1, where: whereText(v, R) }; R.state = "ride"; R.path = []; R.vx = R.vz = 0;
    return true;
  }
  function endShift(R) { var v = vehOf(R); if (!v || v.driver !== R) return false; v.offDuty = true; return true; }
  function parkAndLeave(v) {
    var R = v.driver; if (!R) return;
    unloadAll(v, true);
    v.driver = null; v.state = "parked"; v.offDuty = false; v.c.speed = 0;
    var w = world(v, { x: seatOf(v).x - 1.5, z: seatOf(v).z });
    R.ride = null; R.x = w.x; R.z = w.z; R.state = "stay"; R.pose = null; R.seatH = 0;
    if (P()) P().resume(R);
  }
  function whereText(v, R) {
    var at = I() ? I().areaAt(v.c.mesh.position.x, v.c.mesh.position.z) : "the road";
    if (v.kind === "bus") return "driving the number " + v.line.name + " bus, now at " + at;
    if (v.kind === "police") return "on patrol in the police jeep, now at " + at;
    return "driving " + (R && R.kind === "woman" ? "her" : "his") + " " + v.c.desc + ", now at " + at;
  }
  function jobText(R) { var v = vehOf(R); if (!v) return null; return R.ride && R.ride.traffic === v ? whereText(v, R) : "walking to " + (v.kind === "bus" ? "the bus" : v.kind === "police" ? "the police jeep" : "the " + v.c.desc); }

  /* ---------------- driving (as the autos do, js/04b-autos.js) ---------------- */
  function lanePoints(v, ids) {
    var N0 = I().nodes(), out = [];
    for (var k = 0; k < ids.length; k++) {
      var a = N0[ids[Math.max(0, k - 1)]], b = N0[ids[k]], c = N0[ids[Math.min(ids.length - 1, k + 1)]];
      var dx = c.x - a.x, dz = c.z - a.z, l = Math.hypot(dx, dz) || 1, off = b.kind === "track" ? 1.3 : b.kind === "bridge" ? 2.6 : v.lane;
      out.push({ x: b.x - dz / l * off, z: b.z + dx / l * off, node: ids[k], kind: b.kind });
    }
    return out;
  }
  function driveTo(v, node, then) {
    var p = v.c.mesh.position, from = I().nearestNode(p.x, p.z), ids = I().route(from, node);
    if (!ids.length) ids = [node];
    v.path = lanePoints(v, ids); v.pi = 0; v.then = then || null;
    if (v.path.length > 1) {
      var q = v.path[0], r = v.path[1];
      if ((q.x - p.x) * (r.x - q.x) + (q.z - p.z) * (r.z - q.z) < 0 && Math.hypot(q.x - p.x, q.z - p.z) < 25) v.pi = 1;
    }
  }
  function blockedAhead(v, look) {
    var c = v.c, m = c.mesh.position, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), half = v.kind === "bus" ? 1.3 : 1.0;
    function test(x, z, r) { var dx = x - m.x, dz = z - m.z, f = dx * fx + dz * fz; if (f < 0.5 || f > look) return false; return Math.abs(dx * fz - dz * fx) < half + r; }
    var p = st.player;
    if (!st.instructor && !p.inVehicle && !p.swim && !p.ferry && test(p.x, p.z, 0.35)) return "player";
    for (var i = 0; i < st.cars.length; i++) { var o = st.cars[i]; if (o !== c && !o.onFerry && test(o.mesh.position.x, o.mesh.position.z, 0.9)) return "car"; }
    if (st.peds) for (var j = 0; j < st.peds.length; j++) { var q = st.peds[j]; if (!q.off && test(q.x, q.z, 0.3)) return "ped"; }
    var R = st.residents || [];
    for (var k = 0; k < R.length; k++) { var r = R[k]; if (!r.ride && !r.inside && test(r.x, r.z, 0.3)) return "ped"; }
    return false;
  }
  function drive(v, dt) {
    var c = v.c, m = c.mesh.position, tgt = v.path[v.pi], spd = 0, err = 0;
    if (tgt) {
      var dx = tgt.x - m.x, dz = tgt.z - m.z, d = Math.hypot(dx, dz), last = v.pi >= v.path.length - 1;
      if (d < (last ? 1.5 : v.kind === "bus" ? 4.5 : 3.2)) {
        v.pi++;
        if (v.pi >= v.path.length) { v.path = []; var th = v.then; v.then = null; c.speed *= 0.3; if (th) th(); return; }
        tgt = v.path[v.pi]; dx = tgt.x - m.x; dz = tgt.z - m.z; d = Math.hypot(dx, dz);
      }
      var want = Math.atan2(dx, dz); err = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw));
      var cruise = (tgt.kind === "track" ? 7 : 10) * (v.kind === "bus" ? 0.75 : v.kind === "police" ? 1.1 : 1);
      var rem = d; for (var k = v.pi + 1; k < v.path.length && rem < 40; k++) rem += Math.hypot(v.path[k].x - v.path[k - 1].x, v.path[k].z - v.path[k - 1].z);
      spd = Math.min(cruise, 1.5 + rem * 0.5) * Math.max(0.25, 1 - Math.abs(err) / 1.6);
      if (Math.abs(err) > 2.3) spd = 1.6;
      var look = (v.kind === "bus" ? 7.5 : 3.5) + Math.abs(c.speed) * 0.9, bl = blockedAhead(v, look);
      if (bl && bl !== "player") { v.blockT += dt; if (v.blockT > 4) { v.nudgeT = 2.5; v.blockT = 0; } } else if (!bl) v.blockT = 0;
      if (v.nudgeT > 0) { v.nudgeT -= dt; if (bl !== "player") { spd = Math.min(spd, 1.4); bl = false; } }
      if (bl === "car" && last && d < 14 && Math.abs(c.speed) < 0.5) { v.path = []; var th2 = v.then; v.then = null; c.speed = 0; if (th2) th2(); return; }
      if (bl) {
        spd = 0; v.horn += dt;
        if (bl === "player" && v.horn > 1.6) { v.horn = 0; if (Math.hypot(st.player.x - m.x, st.player.z - m.z) < 30 && LVS.Audio.horn) LVS.Audio.horn(); }
      } else v.horn = 0;
      var rate = (v.kind === "bus" ? 1.1 : 1.7) * Math.min(1, 0.35 + Math.abs(c.speed) / 5);
      c.yaw += Math.max(-rate * dt, Math.min(rate * dt, err * Math.min(1, dt * 4) * 3));
    }
    c.speed += (spd - c.speed) * Math.min(1, dt * (spd < c.speed ? 3.2 : 1.4));
    m.x += Math.sin(c.yaw) * c.speed * dt; m.z += Math.cos(c.yaw) * c.speed * dt;
    c.mesh.rotation.y = c.yaw;
    LVS.Vehicles.settle(c, dt);
  }
  var PLACES = ["stand", "temple", "ferryC", "harbour", "town", "desert", "forest", "lake", "peaks", "jetty", "ferryI"];
  function next(v) {
    if (v.offDuty) {
      v.state = "home";
      driveTo(v, I().nearestNode(v.park.x, v.park.z), function () {
        v.path = [{ x: v.park.x, z: v.park.z + 6, kind: "road" }, { x: v.park.x, z: v.park.z, kind: "road" }]; v.pi = 0;
        v.then = function () { parkAndLeave(v); };
      });
      return;
    }
    if (v.kind === "bus") {
      var S = v.line.stops;
      if (v.stop + v.dir >= S.length || v.stop + v.dir < 0) v.dir = -v.dir;
      v.stop += v.dir; v.state = "go";
      driveTo(v, stopNode(S[v.stop]), function () { v.state = "stop"; v.wait = 9; atStop(v); });
      return;
    }
    // a car: off somewhere — another part of the seafront, a place across the bay — and a while there
    var r = Math.random(), node;
    if (v.kind === "police") node = r < 0.75 ? I().nearestNode(0, 190 - Math.random() * 440) : stopNode(PLACES[(Math.random() * 4) | 0]);
    else node = r < 0.45 ? I().nearestNode(0, 190 - Math.random() * 440) : stopNode(PLACES[(Math.random() * PLACES.length) | 0]);
    v.state = "go";
    driveTo(v, node, function () { v.state = "pause"; v.wait = 3 + Math.random() * 10; });
  }

  /* ---------------- 🚌 at a stop ---------------- */
  function aheadOf(v) { var S = v.line.stops, out = []; for (var k = v.stop + v.dir; k >= 0 && k < S.length; k += v.dir) out.push(S[k]); return out; }
  function doorWorld(v) { var w = v.kind === "bus" ? { x: -1.9, z: 3.4 } : { x: -1.6, z: 0 }; return world(v, w); }
  function freeSeat(v) {
    var S = seatsOf(v);
    for (var k = 0; k < S.length; k++) if (!v.pax[k] && !(st.player.bus && st.player.bus.v === v && st.player.bus.k === k)) return k;
    return -1;
  }
  function atStop(v) {
    var key = v.line.stops[v.stop], ahead = aheadOf(v), p = st.player;
    // off
    v.pax.forEach(function (q, k) { if (q && q.dest === key) alight(v, k, true); });
    if (p.bus && p.bus.v === v && (p.bus.off || p.bus.dest === key)) playerOff(v);
    else if (p.bus && p.bus.v === v) toast("🚌 " + stopName(key) + (ahead.length ? " — next: " + stopName(ahead[0]) : ""));
    // on: residents waiting here for an auto that's going where this bus goes
    var m = v.c.mesh.position;
    (P() ? P().residents() : []).forEach(function (R) {
      var T = R.trip; if (!T || R.ride || R.ctl || R.talk) return;
      var dest = null;
      if (T.stage === "wait" && key === "stand" && ahead.indexOf(T.key) >= 0) dest = T.key;
      else if (T.stage === "wait" && key === "south" && false) dest = null;
      else if (T.stage === "backWait" && key === T.key && ahead.indexOf("stand") >= 0) dest = "stand";
      if (!dest || Math.hypot(R.x - m.x, R.z - m.z) > 22) return;
      if (T.req && T.req.status !== "wait") return;           // an auto is already on its way for them
      var k = freeSeat(v); if (k < 0) return;
      if (T.req && LVS.Autos) LVS.Autos.cancel(T.req);
      T.req = null; T.bus = true; T.stage = T.stage === "backWait" ? "backRide" : "ride";
      v.pax[k] = { R: R, dest: dest, back: dest === "stand", boarding: true };
      var dw = doorWorld(v);
      R.ride = { traffic: v, seat: k, where: "getting on the number " + v.line.name + " bus" };
      R.path = [{ x: dw.x, z: dw.z }]; R.state = "walk"; R.then = { act: R.act }; R.stuck = 0;
      R.doing = "getting on the bus to " + stopName(dest);
      v.wait = Math.max(v.wait, 6);
    });
  }
  function alight(v, k, arrived) {
    var q = v.pax[k]; if (!q) return;
    v.pax[k] = null;
    var R = q.R, dw = doorWorld(v);
    R.ride = null; R.x = dw.x; R.z = dw.z; R.state = "stay"; R.pose = null; R.seatH = 0; R.path = [];
    if (!P()) return;
    if (!R.trip) { P().resume(R); return; }
    if (arrived && q.back) P().tripHome(R);
    else if (arrived) { R.trip.stage = "there"; P().tripThere(R); }
    else P().tripHome(R);                                    // put off on the way: they give up and go home
  }
  function unloadAll(v, arrived) { v.pax.forEach(function (q, k) { if (q) alight(v, k, arrived && q.dest === v.line.stops[v.stop]); }); }
  function seatPeople(v, dt) {
    var c = v.c;
    if (v.driver) {
      var s = seatOf(v), w = world(v, s), R = v.driver;
      R.x = w.x; R.z = w.z; R.yaw = R.face = c.yaw; R.rideY = w.y + (s.f || 0); R.seatH = s.y - (s.f || 0); R.pose = s.f !== undefined ? "cardrive" : "drive"; R.state = "ride";
    }
    var S = seatsOf(v);
    v.pax.forEach(function (q, k) {
      if (!q) return;
      var R = q.R;
      if (q.boarding) {                                       // walking up to the door
        R.rideY = LVS.Physics.groundY(R.x, R.z);
        var dw = doorWorld(v);
        if (R.state === "walk" && Math.hypot(R.x - dw.x, R.z - dw.z) > 1.0) return;
        q.boarding = false; R.state = "ride"; R.path = [];
        if (!R.ride) { v.pax[k] = null; return; }               // got off some other way
        R.ride.where = "on the number " + v.line.name + " bus to " + stopName(q.dest);
        R.doing = "on the bus to " + stopName(q.dest);
      }
      var s2 = S[k] || { x: 0, y: 1.0, z: 0 }, w2 = world(v, s2);
      R.x = w2.x; R.z = w2.z; R.yaw = R.face = c.yaw; R.rideY = w2.y + (s2.f || 0); R.seatH = s2.y - (s2.f || 0); R.pose = s2.f !== undefined ? "carride" : "ride"; R.state = "ride";
    });
  }

  /* ---------------- you on a bus ---------------- */
  // a bus with its driver, at a stop, its door within 8 m of you
  function busNear() {
    var p = st.player; if (p.inVehicle || p.swim || p.ferry) return null;
    var best = null, bd = 64;
    V.forEach(function (v) {
      if (v.kind !== "bus" || !v.driver || v.state !== "stop") return;
      var dw = doorWorld(v), d = (dw.x - p.x) * (dw.x - p.x) + (dw.z - p.z) * (dw.z - p.z);
      if (d < bd) { bd = d; best = v; }
    });
    return best;
  }
  function tryBus(st0) {
    var p = st.player, best = busNear();
    if (!best) return false;
    if (st.cash < BUS_FARE) { toast("🚌 A ticket is ₹" + BUS_FARE + " — you haven't enough money"); return true; }
    var k = freeSeat(best); if (k < 0) { toast("🚌 The bus is full — wait for the next one"); return true; }
    st.cash -= BUS_FARE; var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + st.cash.toLocaleString();
    p.inVehicle = best.c; p.bus = { v: best, k: k, off: false };
    best.wait = Math.max(best.wait, 3);
    var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🔔 GET OFF";
    var ahead = aheadOf(best);
    toast("🚌 Bus " + best.line.name + " — ticket ₹" + BUS_FARE + ". Next stop: " + (ahead.length ? stopName(ahead[0]) : "the end of the line") + ". 🔔 to get off", 4200);
    note("{you} got on the number " + best.line.name + " bus", p.x, p.z, { r: 20 });
    return true;
  }
  function leaving(st0) {
    var p = st.player; if (!p.bus) return false;
    var v = p.bus.v;
    if (v.state === "stop" || !v.driver || Math.abs(v.c.speed) < 0.3) { playerOff(v); return true; }
    p.bus.off = true; toast("🔔 Stop requested — you'll get off at the next stop");
    return true;
  }
  function playerOff(v) {
    var p = st.player, dw = doorWorld(v);
    p.inVehicle = null; p.bus = null;
    var spot = LVS.Islands && !LVS.Islands.stand(dw.x, dw.z) ? world(v, { x: 1.9, z: 3.4 }) : dw;
    p.x = spot.x; p.z = spot.z; p.y = LVS.Physics.groundY(p.x, p.z); p.vy = 0; p.onGround = true;
    if (p.root) { p.root.visible = !st.instructor; p.root.rotation.set(0, p.yaw, 0); }
    var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚗 ENTER VEHICLE";
    toast("🚌 Off at " + stopName(v.line.stops[v.stop]));
  }
  function placePlayer(v, s, pose) {
    var p = st.player, w = world(v, s);
    p.x = w.x; p.z = w.z; p.y = w.y; p.yaw = v.c.yaw;
    if (!p.root) return;
    if (p.humanRig) { p.root.visible = false; return; }
    p.root.visible = !st.instructor;
    p.root.position.set(w.x, w.y + (s.f || 0), w.z); p.root.rotation.set(0, v.c.yaw, 0);
    if (p.rig && P() && P().rideClip) {
      var clips = P().rideClip(p.rig, p.root.scale.y, (s.f !== undefined ? "car" : "") + pose, s.y - (s.f || 0));
      if (clips) LVS.Animator.update(p.rig, "pose", st.elapsed, p.restPose, clips);
    }
  }

  /* ---------------- 🚗 taking one ---------------- */
  function braveOf(R) {
    var ai = LVS.Brain && R.brain && LVS.Brain.bravery ? LVS.Brain.bravery(R) : null;
    var b = ai !== null && ai !== undefined ? ai : (Math.abs(Math.sin((R.seed || 1) * 7.31) * 43758.5453) % 1) + (R.kind === "man" ? 0.3 : 0);
    if (R.job && R.job.kind === "police") b += 1;
    if (R.role === "elder") b -= 0.4;
    return b;
  }
  function shout(R, t) { if (LVS.Talk && LVS.Talk.shout) try { LVS.Talk.shout(R, t); } catch (e) {} }
  function pick(a) { return a[(Math.random() * a.length) | 0]; }
  var XJ = [];                                              // autos taken from their drivers (js/04b-autos.js)
  function jack(c) {
    var v = c.traffic, R, w;
    if (!v) {
      if (!c.auto || !LVS.Autos || !LVS.Autos.jack) return;
      R = LVS.Autos.jack(c); if (!R) return;
      v = { c: c, kind: "auto", board: function (Q) { return LVS.Autos.boardDriver(Q); } };
      XJ.push(v); w = { x: R.x, z: R.z };
    } else {
      // passengers get off (a bus's riders scatter)
      unloadAll(v, false);
      R = v.driver; v.state = "jacked"; v.path = [];
      if (!R) return;
      v.driver = null;
      w = world(v, { x: seatOf(v).x - (v.kind === "bus" ? 1.9 : 1.5), z: seatOf(v).z });
      if (LVS.Islands && !LVS.Islands.stand(w.x, w.z)) w = world(v, { x: -seatOf(v).x + 1.5, z: seatOf(v).z });
      R.ride = null; R.x = w.x; R.z = w.z; R.state = "stay"; R.pose = null; R.seatH = 0; R.path = [];
    }
    var brave = braveOf(R) > 0.75, what = v.kind === "auto" ? "auto" : v.kind === "bus" ? "bus" : v.kind === "police" ? "jeep" : "car";
    v.jacked = { R: R, mode: brave ? "chase" : "flee", t: 0 };
    if (v.kind === "police") st.wanted = Math.max(st.wanted || 0, 2);      // a stolen police jeep: they all come for you
    note("{you} pulled " + R.name + " out of " + (R.kind === "woman" ? "her" : "his") + " " + c.desc + " and took it", w.x, w.z, { r: 35, who: R });
    if (LVS.Relations && st.player.resident) try { LVS.Relations.hurt(R, st.player.resident); } catch (e) {}
    if (brave) {
      shout(R, v.kind === "police" ? pick(["Stop! That's a police vehicle!", "Out of the jeep, now!"]) : pick(["Hey! That's my " + what + "! Get out!", "Thief! Give it back!", "Get out of my seat!"]));
      toast("😠 " + R.first + " won't let it go — they're coming after you");
    } else {
      shout(R, pick(["Help! Police! They took my " + what + "!", "Bachao! Thief!", "Don't hurt me! Take it!"]));
      if (LVS.Fight && LVS.Fight.flee) LVS.Fight.flee(R);
      st.wanted = Math.max(st.wanted || 0, 1);
      toast("😱 " + R.first + " runs off shouting for the police");
    }
  }
  function run(R, on) {
    if (on && !R.runFast) { R.runFast = R.speed; R.speed = R.speed * 2.6; }
    else if (!on && R.runFast) { R.speed = R.runFast; R.runFast = 0; }
  }
  // the owner, after it's taken
  function stepJacked(v, dt) {
    var J = v.jacked, R = J.R, c = v.c, p = st.player, m = c.mesh.position;
    J.t += dt;
    if (!R || R.ride || R.played) { v.jacked = null; return; }
    var d = Math.hypot(R.x - m.x, R.z - m.z);
    if (J.mode === "chase") {
      if (R.ctl) return;                                    // fighting you (you got out)
      if (J.t < 2.4) { R.path = []; R.state = "stay"; return; }   // thrown out on the road: a moment to pick themselves up
      J.still = Math.abs(c.speed) < 1.2 ? (J.still || 0) + dt : 0;
      if (!c.isPlayer && p.inVehicle !== c) {
        // you got out: if you're near, they go for you; else they get back in
        if (Math.hypot(p.x - R.x, p.z - R.z) < 9 && !st.instructor && LVS.Fight && LVS.Fight.provoke && !J.fought) { J.fought = true; run(R, false); LVS.Fight.provoke(R); shout(R, "You think you can steal from me?!"); return; }
        if (d < 2.5) { (v.board || boardDriver)(R); shout(R, "Mine! Don't you dare."); return; }
        R.path = [world(v, { x: seatOf(v).x - 1.5, z: seatOf(v).z })]; R.state = "walk"; R.then = { act: R.act };
        return;
      }
      // you're in it: run after it; if you sit there going nowhere and they reach the door, they haul you out and drive off
      if (d < 2.6 && J.still > 2.5) {
        LVS.Vehicles.toggleEnterExit(st);                     // you're out on the road
        p.vy = 3; p.onGround = false;
        (v.board || boardDriver)(R);
        shout(R, pick(["Out! This is my car!", "Get lost, thief!", "Nobody takes my car!"]));
        toast("💢 " + R.first + " hauled you out and took " + (R.kind === "woman" ? "her" : "his") + " " + (v.kind === "auto" ? "auto" : v.kind === "bus" ? "bus" : v.kind === "police" ? "jeep" : "car") + " back");
        note(R.name + " dragged {you} out of the stolen car and took it back", m.x, m.z, { r: 35, who: R });
        return;
      }
      if ((J.t > 25 && d > 50) || (J.t > 10 && d > 90)) {   // you got away: they give up the chase, but they won't forget you
        J.mode = "gone"; st.wanted = Math.max(st.wanted || 0, 1); run(R, false);
        R.grudge = { t: st.elapsed, who: whoYou(), what: v.kind === "auto" ? "auto" : v.kind === "bus" ? "bus" : "car" };
        shout(R, pick(["Thief! I'll remember your face!", "You'll pay for this — I'll find you!", "Thief! Somebody call the police!"]));
        if (P()) P().resume(R);
        return;
      }
      R.path = [{ x: m.x, z: m.z }]; R.state = "walk"; R.then = { act: R.act }; R.stuck = 0;
      run(R, true);                                          // running after it
      return;
    }
    // ran away (or gave up): once you've left it, they come back for it later (boardDriver fetches it)
    if (!c.isPlayer && p.inVehicle !== c && J.t > 30 && !R.ctl && R.act === "work" && R.state === "stay" && d < 60) {
      R.path = [world(v, { x: seatOf(v).x - 1.5, z: seatOf(v).z })]; R.state = "walk"; R.then = { act: R.act, drive: true };
      J.mode = "back";
    }
    if (J.mode === "back" && d < 2.5 && !c.isPlayer) (v.board || boardDriver)(R);
  }

  /* 😡 an owner who lost their car to you remembers you: when they next see you on foot
     (and you still look like you), they come for you. Not you as someone else, not as a child. */
  function whoYou() {
    var p = st.player;
    if (p.resident) return "r" + p.resident.id;
    return "c" + ((p.customSrc && p.customSrc.userData && p.customSrc.userData.charId) || "hero");
  }
  function grudges() {
    var p = st.player, pp = P(); if (!pp || !pp.residents || st.instructor || p.inVehicle || !LVS.Fight || !LVS.Fight.provoke) return;
    if (p.resident && p.resident.role === "kid") return;
    var me = whoYou();
    pp.residents().forEach(function (R) {
      var G = R.grudge; if (!G) return;
      if (st.elapsed - G.t > 1500) { R.grudge = null; return; }          // they let it go in the end
      if (G.who !== me || R.ctl || R.ride || R.played || R.role === "kid" || R.bathing || (R.lie && R.state === "stay")) return;
      var dd = Math.hypot(p.x - R.x, p.z - R.z); if (dd > 16) return;
      R.grudge = null;
      shout(R, pick(["You! You're the one who took my " + G.what + "!", "Remember me, thief? Now you pay!", "I told you I'd find you!"]));
      toast("😡 " + R.first + " remembers you took their " + G.what + " — here they come");
      note(R.name + " recognised {you} as the thief who took their " + G.what + " and went for them", R.x, R.z, { r: 25, who: R });
      try { LVS.Fight.provoke(R); } catch (e) {}
    });
  }

  /* ---------------- each frame ---------------- */
  function update(dt) {
    if (!st || !V.length || !I() || !I().nodes().length) return;
    dt = Math.min(dt, 0.05);
    var p = st.player;
    thinkT += dt; var think = thinkT > 1; if (think) thinkT = 0;
    if (think) grudges();
    XJ = XJ.filter(function (v) { if (v.jacked) stepJacked(v, dt); return !!v.jacked; });
    V.forEach(function (v) {
      var c = v.c;
      if (c.onFerry) { seatPeople(v, dt); return; }       // carried across (js/03n-ferry.js)
      if (c.sunk && !c.isPlayer) { if (!v.sunkOut) { v.sunkOut = true; if (v.driver) parkAndLeave(v); else unloadAll(v, true); v.state = "parked"; } LVS.Vehicles.settle(c, dt); return; }   // gone down in the water (js/04-vehicles.js)
      if (c.isPlayer) {
        if (v.jacked) stepJacked(v, dt);
        if (p.inVehicle === c) placePlayer(v, seatOf(v), "drive");   // you, at the wheel, seen through the glass
        return;
      }
      if (v.jacked) stepJacked(v, dt);
      // the driver was called out of the seat by something else (a fight, a scare, going home…):
      // the vehicle is left parked where it stands, and nobody reads a seat they no longer have
      if (v.driver && (!v.driver.ride || v.driver.ride.traffic !== v)) { v.driver = null; v.state = "parked"; v.offDuty = false; c.speed = 0; }
      if (v.driver) {
        if (v.kind === "police" && st.wanted > 0) { seatPeople(v, dt); return; }   // the chase (js/04-vehicles.js)
        if (v.state === "stop" || v.state === "pause") {
          c.speed *= Math.pow(0.02, dt); LVS.Vehicles.settle(c, dt);
          var boarding = v.pax.some(function (q) { return q && q.boarding; });
          v.wait -= dt;
          if (v.wait <= 0 && (!boarding || v.wait < -10)) {
            v.pax.forEach(function (q, k) { if (q && q.boarding) { v.pax[k] = null; q.R.ride = null; q.R.state = "stay"; if (P()) P().tripHome(q.R); } });
            next(v);
          }
        } else if (v.path.length) drive(v, dt);
        else if (v.state === "go" && v.wait > 0) { v.wait -= dt; c.speed *= Math.pow(0.05, dt); LVS.Vehicles.settle(c, dt); }
        else next(v);
        if (think && v.driver && v.driver.ride) v.driver.ride.where = whereText(v, v.driver);
      } else if (!v.jacked || v.jacked.mode !== "chase") { c.speed *= Math.pow(0.02, dt); }
      seatPeople(v, dt);
      if (p.bus && p.bus.v === v) placePlayer(v, seatsOf(v)[p.bus.k] || seatOf(v), "ride");
    });
  }

  return { init: init, update: update, slots: slots, own: own, mine: mine, vehOf: vehOf, driverSpot: driverSpot, boardDriver: boardDriver,
    endShift: endShift, jobText: jobText, tryBus: tryBus, busNear: busNear, leaving: leaving, jack: jack, lines: function () { return LINES; },
    list: function () { return V; }, BUS_FARE: BUS_FARE, _next: next, _atStop: atStop };
})();
