/* MODULE 3o: WATER — swimming, floating, falling in, and drowning.

   - Walk into the sea off a beach, step off a pier, jump over the ferry's
     rail or off the sea link and you're in the water (LVS.Islands.sea says
     where open water is). A fall ends in a splash; you go under, then
     float back up (a spring-and-damper buoyancy, bobbing on the swell).
   - In the water you tread water (upright, head above it) or swim a front
     crawl lying in it (sprint swims faster). Swimmers can't go through the
     ferry's hull, and climb out where the shore is low enough, or up a
     pier's ladder.
   - 🫁 Breath runs down as you swim: faster when sprinting, slowly while you
     tread water. When it's gone you start to drown: you thrash, sink, and
     tap Jump to kick back up (each kick gives some breath back). Go under
     too long and you black out; a fishing boat pulls you out onto the shore
     and the hospital bill is ₹150. A child you're playing never drowns:
     tired out, a lifeguard brings them back to the shore.
   - Residents who end up in the sea (a shove, a fight at the water's edge)
     swim to the nearest shore. Some can't swim well: they thrash and shout
     for help. Swim up to them and they hold on and calm down; if nobody
     comes, a fishing boat fishes them out. Children are put back on land.
   - Ripple rings spread round anyone in the water; a fall makes a splash. */
window.LVS = window.LVS || {};

LVS.Swim = (function () {
  var st = null, scene = null, hud = null, rings = [], ringGeo = null, ringMat = null, drops = null, dropV = [];
  var swimmers = [];    // residents in the water
  var CLIPS = {};

  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 3200); }
  function I() { return LVS.Islands; }
  function isSea(x, z) { return !!(I() && I().sea && I().sea(x, z)) && Math.abs(x) < 1600 && Math.abs(z) < 1600; }
  function wave(x, z, t) { return Math.sin(x * 0.21 + t * 1.3) * 0.05 + Math.sin(z * 0.17 - t * 1.1) * 0.04; }
  function child() { var R = st.player.resident; return !!(R && R.role === "kid"); }

  /* ---------------- poses (clip frames for js/08-animator.js) ---------------- */
  function frames(n, fn) { var out = []; for (var k = 0; k <= n; k++) out.push(fn(k / n * Math.PI * 2)); return out; }
  function clip(name) {
    if (CLIPS[name]) return CLIPS[name];
    var fr, dur;
    if (name === "swim") {           // front crawl: arms over in turn, legs fluttering; the body lies in the water
      fr = frames(12, function (a) {
        return { uArmLX: -1.5 + 1.5 * Math.cos(a), uArmRX: -1.5 - 1.5 * Math.cos(a), uArmLZ: 0.15 + 0.35 * Math.max(0, Math.sin(a)), uArmRZ: -0.15 - 0.35 * Math.max(0, -Math.sin(a)),
          fArmLX: -0.25 - 0.55 * Math.max(0, Math.sin(a)), fArmRX: -0.25 - 0.55 * Math.max(0, -Math.sin(a)),
          thLX: 0.22 * Math.sin(a * 3), thRX: -0.22 * Math.sin(a * 3), shLX: 0.2 + 0.2 * Math.max(0, Math.sin(a * 3)), shRX: 0.2 + 0.2 * Math.max(0, -Math.sin(a * 3)),
          headPitch: -0.55, headY: 0.45 * Math.pow(Math.max(0, Math.sin(a)), 3), spineY: 0.12 * Math.sin(a) };
      }); dur = 1.3;
    } else if (name === "tread") {   // treading water: arms sculling out to the sides, legs cycling
      fr = frames(8, function (a) {
        return { uArmLX: -0.35, uArmRX: -0.35, uArmLZ: 0.85 + 0.25 * Math.sin(a), uArmRZ: -0.85 - 0.25 * Math.sin(a), fArmLX: -0.6, fArmRX: -0.6,
          thLX: -0.5 + 0.35 * Math.sin(a), thRX: -0.5 - 0.35 * Math.sin(a), shLX: 0.8 + 0.35 * Math.cos(a), shRX: 0.8 - 0.35 * Math.cos(a), spineX: 0.05 };
      }); dur = 1.6;
    } else if (name === "flail") {   // drowning: thrashing arms above the head, face up, legs kicking
      fr = frames(8, function (a) {
        return { uArmLX: -2.5 + 0.6 * Math.sin(a), uArmRX: -2.5 + 0.6 * Math.sin(a + Math.PI), uArmLZ: 0.55, uArmRZ: -0.55, fArmLX: -0.5 - 0.3 * Math.sin(a), fArmRX: -0.5 + 0.3 * Math.sin(a),
          thLX: -0.7 + 0.5 * Math.sin(a * 2), thRX: -0.7 - 0.5 * Math.sin(a * 2), shLX: 1.0, shRX: 1.0, headPitch: -0.5, spineX: -0.15, headY: 0.3 * Math.sin(a) };
      }); dur = 0.7;
    } else return null;
    CLIPS[name] = { pose: { frames: fr, duration: dur, loop: true } };
    return CLIPS[name];
  }
  // the root of a body in the water: where its feet go, its pitch (0 upright, ~1.25 lying face down)
  function bodyAt(x, z, yaw, pose, surf) {
    if (pose === "swim") return { x: x - Math.sin(yaw) * 0.9, y: surf - 0.62, z: z - Math.cos(yaw) * 0.9, pitch: 1.25 };
    return { x: x, y: surf - 1.3, z: z, pitch: 0 };
  }

  /* ---------------- ripples and splashes ---------------- */
  function ring(x, z, size) {
    if (!scene) return;
    if (!ringGeo) { ringGeo = new THREE.RingGeometry(0.85, 1, 32); ringGeo.rotateX(-Math.PI / 2); ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }); }
    var m = rings.length > 24 ? rings.shift().m : new THREE.Mesh(ringGeo, ringMat.clone());
    if (!m.parent) scene.add(m);
    m.position.set(x, 0.05, z); m.scale.setScalar(0.3); m.visible = true;
    rings.push({ m: m, t: 0, size: size || 1 });
  }
  function splash(x, z, k) {
    if (!scene) return;
    for (var i = 0; i < 3; i++) ring(x, z, 1 + k * 2 + i * 0.6);
    if (!drops) {
      drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 6, 4), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.85 }), 40);
      drops.frustumCulled = false; scene.add(drops); for (var j = 0; j < 40; j++) dropV.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0 });
    }
    dropV.forEach(function (d) {
      var a = Math.random() * 6.283, s = (0.6 + Math.random() * 2.2) * (0.5 + k);
      d.x = x; d.y = 0.1; d.z = z; d.vx = Math.cos(a) * s; d.vz = Math.sin(a) * s; d.vy = (3 + Math.random() * 4) * (0.5 + k);
    });
    if (LVS.Audio && LVS.Audio.thud) LVS.Audio.thud();
  }
  var _m4 = null;
  function stepFx(dt) {
    rings = rings.filter(function (r) {
      r.t += dt; var k = r.t / 1.6;
      r.m.scale.setScalar(0.3 + k * 2.2 * r.size); r.m.material.opacity = 0.5 * (1 - k);
      if (k >= 1) { r.m.visible = false; scene.remove(r.m); return false; }
      return true;
    });
    if (drops) {
      if (!_m4) _m4 = new THREE.Matrix4();
      dropV.forEach(function (d, i) {
        if (d.y > -50) { d.vy -= 14 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; if (d.y < 0) d.y = -99; }
        _m4.makeTranslation(d.x, d.y, d.z); drops.setMatrixAt(i, _m4);
      });
      drops.instanceMatrix.needsUpdate = true;
    }
  }

  /* ---------------- 🫁 breath ---------------- */
  function showHud(S) {
    if (!hud) {
      hud = document.createElement("div");
      hud.style.cssText = "position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:30;background:rgba(6,24,40,.72);color:#fff;font:600 12px system-ui,sans-serif;padding:6px 10px;border-radius:10px;pointer-events:none;min-width:150px;text-align:center";
      hud.innerHTML = '<div id="swim-lbl">🫁 Breath</div><div style="height:7px;background:rgba(255,255,255,.2);border-radius:4px;margin-top:4px;overflow:hidden"><div id="swim-bar" style="height:100%;width:100%;background:#5ce1ff"></div></div>';
      document.body.appendChild(hud);
    }
    if (!S) { hud.style.display = "none"; return; }
    hud.style.display = "block";
    var bar = hud.querySelector("#swim-bar"), lbl = hud.querySelector("#swim-lbl");
    bar.style.width = Math.max(0, S.air) + "%";
    bar.style.background = S.drown >= 0 ? "#ff4d4d" : (S.air < 30 ? "#ffb347" : "#5ce1ff");
    lbl.textContent = S.drown >= 0 ? "🆘 Drowning! Tap JUMP to kick up" : (S.fall ? "🌊 Splash!" : "🫁 Breath — " + (S.pose === "swim" ? (S.fast ? "swimming hard" : "swimming") : "treading water"));
  }

  /* ---------------- you ---------------- */
  function begin(st0, p) {
    if (p.swim || p.ferry || p.inVehicle) return !!p.swim;
    p.swim = { air: p._air !== undefined ? p._air : 100, drown: -1, pose: "tread", fall: p.y > 0.5, t: 0, ringT: 0, vx: 0, vz: 0 };
    if (!p.swim.fall) { splash(p.x, p.z, 0.15); p.y = -1.0; p.vy = 0; }
    p.onGround = true;
    if (st.player.root) st.player.root.visible = !st.instructor;
    if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("water", p.swim.fall ? "{you} fell into the sea with a splash" : "{you} went swimming in the sea", p.x, p.z, { r: 30 });
    return true;
  }
  // walked off the land into the water (js/12-main.js): you're in
  function wade(st0, p, tx, tz) {
    if (!isSea(tx, tz) || p.inVehicle) return false;
    p.x = tx; p.z = tz;
    return begin(st0, p);
  }
  function leave(p, x, z, y) {
    p.swim = null; p.x = x; p.z = z; p.y = y; p.vy = 0; p.onGround = true; showHud(null);
    if (p.root) { p.root.rotation.x = 0; }
  }
  // nearest dry land (js/12-main.js has the same search for the player; residents use this)
  function nearestLand(x, z) {
    for (var r = 4; r <= 260; r += 4) {
      var n = Math.max(8, Math.round(r * 1.2));
      for (var k = 0; k < n; k++) {
        var a = k / n * Math.PI * 2, tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r;
        if (I().stand(tx, tz) && !isSea(tx, tz) && LVS.Physics.groundY(tx, tz) < 3 && !LVS.Physics.resolveCircle(tx, tz, 0.4, 0, 0).hit) return { x: tx, z: tz };
      }
    }
    return { x: 0, z: -200 };
  }
  function rescue(p, kid) {
    var L = nearestLand(p.x, p.z);
    leave(p, L.x, L.z, LVS.Physics.groundY(L.x, L.z));
    p._air = 100;
    if (kid) { toast("🛟 Too tired to swim on — a lifeguard brought you back to the shore"); return; }
    var bill = Math.min(st.cash, 150); st.cash -= bill;
    var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + st.cash.toLocaleString();
    toast("🛟 You went under… a fishing boat pulled you out and brought you ashore. Hospital: ₹" + bill, 4500);
    if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("water", "{you} nearly drowned and was pulled out of the sea by fishermen", L.x, L.z, { r: 40 });
  }
  // can you climb out here? low shore, or a pier's ladder
  function climb(nx, nz, surf) {
    if (!I().stand(nx, nz) || isSea(nx, nz)) return null;
    var gy = LVS.Physics.groundY(nx, nz), pier = LVS.Ferry && LVS.Ferry.pierY && LVS.Ferry.pierY(nx, nz) !== null;
    if (gy - surf > (pier ? 2.8 : 1.1)) return null;
    return gy;
  }
  // js/12-main.js updatePlayer, while you're in the water: moves and poses you; true = done for this frame
  function player(st0, p, dt, ix, iz, mag, sprint) {
    var S = p.swim, t = st.elapsed, surf = wave(p.x, p.z, t);
    S.t += dt;
    // still in the air: falling in
    if (S.fall) {
      p.vy -= 18 * dt; p.y += p.vy * dt;
      if (p.y <= surf) { var k = Math.min(1, -p.vy / 14); splash(p.x, p.z, k); S.fall = false; p.y = surf - 1.0 - k * 1.8; p.vy = p.vy * 0.15; }
      pose(p, "jump", null, 0);
      showHud(S);
      return true;
    }
    if (S.ctl) return true;
    var kid = child();
    // moving
    var moving = mag > 0.08 && S.drown < 0, fast = moving && sprint && S.air > 8;
    S.fast = fast;
    var spd = moving ? (fast ? 3.1 : 1.7) * mag : 0;
    if (moving) {
      var yaw = Math.atan2(ix, iz) + st.camYaw; p.yaw = yaw;
      var nx = p.x + Math.sin(yaw) * spd * dt, nz = p.z + Math.cos(yaw) * spd * dt;
      var gy = climb(nx, nz, surf);
      if (gy !== null) { leave(p, nx, nz, gy); return false; }
      if (isSea(nx, nz) && !(LVS.Ferry && LVS.Ferry.hull(nx, nz))) { p.x = nx; p.z = nz; }
      else if (isSea(nx, p.z) && !(LVS.Ferry && LVS.Ferry.hull(nx, p.z))) p.x = nx;
      else if (isSea(p.x, nz) && !(LVS.Ferry && LVS.Ferry.hull(p.x, nz))) p.z = nz;
    }
    // the ferry pushes you aside as she comes by
    if (LVS.Ferry && LVS.Ferry.hull(p.x, p.z)) { var fs = LVS.Ferry.state(); p.z += (p.z > fs.z ? 1 : -1) * 4 * dt; }
    S.pose = S.drown >= 0 ? "flail" : (spd > 0.3 ? "swim" : "tread");
    // breath
    if (S.drown < 0) {
      S.air -= dt * (fast ? 7 : (spd > 0.3 ? 1.6 : 0.8));
      if (S.air <= 0) {
        S.air = 0;
        if (kid) { rescue(p, true); return false; }
        S.drown = 0; toast("🆘 You're out of breath and going under — tap JUMP to kick up!", 3500);
        if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("water", "{you} was drowning in the sea, thrashing and shouting for help", p.x, p.z, { r: 40 });
      }
    } else {
      S.drown += dt;
      // a kick (Jump): back up for a breath
      if (!p.onGround && p.vy > 3) { S.air += 9; p.vy = 0; p.onGround = true; ring(p.x, p.z, 1.2); if (S.air >= 30) { S.drown = -1; toast("😮‍💨 You got your head up and your breath back — swim for the shore"); } }
      if (S.drown > 9) { rescue(p, false); return false; }
    }
    p.onGround = true; p.vy = 0;
    // buoyancy: a spring to the floating height, damped; under while drowning
    var B = bodyAt(p.x, p.z, p.yaw, S.pose, surf), target = B.y - (S.drown >= 0 ? Math.min(1.4, S.drown * 0.18) : 0);
    S.vy = (S.vy || 0) + ((target - p.y) * 14 - (S.vy || 0) * 4.5) * dt;
    p.y += S.vy * dt;
    // ripples
    S.ringT -= dt; if (S.ringT <= 0) { S.ringT = spd > 0.3 ? 0.45 : 1.1; ring(p.x, p.z, spd > 0.3 ? 0.9 : 0.6); }
    pose(p, S.pose, B, S.t);
    showHud(S);
    return true;
  }
  function pose(p, name, B, t) {
    if (!p.root) return;
    var r = p.root;
    r.rotation.order = "YXZ";
    if (B) { r.position.set(B.x, p.y, B.z); r.rotation.set(B.pitch, p.yaw, 0); }
    else { r.position.set(p.x, p.y, p.z); r.rotation.set(0, p.yaw, 0); }
    if (p.humanRig) { p.humanRig.mixer.update(1 / 60); return; }
    if (!p.rig) return;
    var c = name === "jump" ? null : clip(name);
    if (c) LVS.Animator.update(p.rig, "pose", t, p.restPose, c);
    else LVS.Animator.update(p.rig, "jump", p.airT || 0, p.restPose, st.mocapClips);
  }

  /* ---------------- residents in the water ---------------- */
  function resident(R) {
    if (R.swim || R.played) return false;
    if (R.role === "kid") return false;              // children are put back on land (js/06d-population.js)
    var L = nearestLand(R.x, R.z);
    var weak = (R.seed || 0) % 10 < 3;                // three in ten can't swim well
    R.swim = { to: L, weak: weak, help: weak ? 0 : -1, t: 0, pose: "tread", ringT: 0 };
    R.ride = { swim: true, where: weak ? "in the sea, struggling to stay afloat and shouting for help" : "swimming back to the shore" };
    R.state = "ride"; R.path = []; R.vx = R.vz = 0; R.pose = null; R.seatH = 0;
    swimmers.push(R);
    splash(R.x, R.z, 0.2);
    if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("water", R.first + " fell into the sea" + (weak ? " and can't swim well" : ""), R.x, R.z, { r: 40 });
    return true;
  }
  function endResident(R, x, z, note) {
    R.swim = null; R.ride = null; R.swimPitch = undefined; R.x = x; R.z = z; R.state = "stay";
    swimmers = swimmers.filter(function (q) { return q !== R; });
    if (note && LVS.Brain && LVS.Brain.note) LVS.Brain.note("water", note, x, z, { r: 30 });
    if (LVS.Population) try { LVS.Population.resume(R); } catch (e) {}
  }
  function stepResidents(dt) {
    var p = st.player, t = st.elapsed;
    swimmers.slice().forEach(function (R) {
      var W = R.swim; if (!W) return;
      W.t += dt;
      var surf = wave(R.x, R.z, t), helped = false;
      if (W.weak && W.help >= 0) {
        // someone swimming up to them calms them: they hold on and make it back
        if (p.swim && Math.hypot(p.x - R.x, p.z - R.z) < 2.6) {
          W.help = -1; W.weak = false; helped = true;
          R.ride.where = "being helped back to the shore";
          toast("🤝 " + R.first + " grabs hold of you and calms down — they'll make it back now");
          if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("water", "{you} swam out and saved " + R.first + " from drowning", R.x, R.z, { r: 40, who: R });
        } else {
          W.help += dt; W.pose = "flail";
          if (W.help > 30) { var L0 = nearestLand(R.x, R.z); endResident(R, L0.x, L0.z, R.first + " nearly drowned; a fishing boat pulled them out"); return; }
        }
      }
      if (!W.weak || helped) {
        var dx = W.to.x - R.x, dz = W.to.z - R.z, d = Math.hypot(dx, dz);
        if (d < 1.2 || climb(R.x + dx / (d || 1) * 0.8, R.z + dz / (d || 1) * 0.8, surf) !== null) { endResident(R, W.to.x, W.to.z, R.first + " swam back to the shore, soaked"); return; }
        var nx = R.x + dx / d * 1.4 * dt, nz = R.z + dz / d * 1.4 * dt;
        if (LVS.Ferry && LVS.Ferry.hull(nx, nz)) { nx = R.x + dz / d * 1.4 * dt; nz = R.z - dx / d * 1.4 * dt; }
        R.x = nx; R.z = nz; R.face = Math.atan2(dx, dz); W.pose = "swim";
      }
      var B = bodyAt(R.x, R.z, R.yaw, W.pose, surf);
      R.rideY = B.y - (W.pose === "flail" ? 0.15 + Math.sin(t * 5) * 0.1 : 0); R.swimPitch = B.pitch;
      W.ringT -= dt; if (W.ringT <= 0) { W.ringT = 0.6; ring(R.x, R.z, W.pose === "flail" ? 1.3 : 0.8); }
      if (W.pose === "flail" && LVS.Talk && LVS.Talk.shout && !(W.sayT > t)) { W.sayT = t + 7; try { LVS.Talk.shout(R, "Help! Help me!"); } catch (e) {} }
    });
  }

  function update(dt) {
    if (!st) return;
    var p = st.player;
    if (!p.swim) { if (p._air !== undefined && p._air < 100) p._air = Math.min(100, p._air + dt * 15); if (hud && hud.style.display !== "none") showHud(null); }
    else p._air = p.swim.air;
    stepResidents(dt);
    stepFx(dt);
  }
  function init(st0) { st = st0; scene = st.scene; }

  return { init: init, update: update, begin: begin, wade: wade, player: player, resident: resident, clip: clip, isSea: isSea, splash: splash, nearestLand: nearestLand,
    swimmers: function () { return swimmers; } };
})();
