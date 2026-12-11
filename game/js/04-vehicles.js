/* MODULE 4: INDIAN CITY TRAFFIC — modern sedans/hatchbacks/SUVs, a
   kaali-peeli taxi, auto-rickshaws, a red city bus, Mumbai-police-style
   white SUVs with blue stripe and lightbar, and a police helicopter.
   All vehicles collide with the world (no phasing); NPC traffic brakes
   behind obstacles and the player. */
LVS.Vehicles = (function () {
  var sg = null, sm = null;

  function makeCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  function policeStripeTexture() {
    var c = makeCanvas(512, 96), ctx = c.getContext("2d");
    ctx.fillStyle = "#1a3f8f"; ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = "#d42b1e"; ctx.fillRect(0, 70, 512, 12);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "800 34px 'Nirmala UI','Noto Sans Devanagari',sans-serif";
    ctx.fillText("पुलिस", 150, 36);
    ctx.font = "800 30px 'Segoe UI',sans-serif";
    ctx.fillText("POLICE", 370, 36);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function plateTexture() {
    var c = makeCanvas(128, 32), ctx = c.getContext("2d");
    ctx.fillStyle = "#f4f4ee"; ctx.fillRect(0, 0, 128, 32);
    ctx.strokeStyle = "#222"; ctx.strokeRect(1, 1, 126, 30);
    ctx.fillStyle = "#111";
    ctx.font = "700 20px 'Segoe UI',monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("MH 01 AB " + (1000 + Math.floor(Math.random() * 9000)), 64, 17);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function ensureShared() {
    if (sg) return;
    sg = {
      tire: new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14),
      rim: new THREE.CylinderGeometry(0.19, 0.19, 0.27, 10),
      unit: new THREE.BoxGeometry(1, 1, 1),
      lightF: new THREE.BoxGeometry(0.42, 0.14, 0.06),
      lightR: new THREE.BoxGeometry(0.46, 0.12, 0.06),
      lb: new THREE.BoxGeometry(0.5, 0.16, 0.26),
      plate: new THREE.PlaneGeometry(0.52, 0.14)
    };
    sm = {
      glass: new THREE.MeshStandardMaterial({ color: 0x18222e, roughness: 0.08, metalness: 0.9 }),
      tire: new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.95 }),
      rim: new THREE.MeshStandardMaterial({ color: 0xc9ccd6, roughness: 0.25, metalness: 1.0 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xd8dde8, roughness: 0.15, metalness: 1.0 }),
      black: new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.6 }),
      headlight: new THREE.MeshStandardMaterial({ color: 0xf8f8f2, emissive: 0xcfd4d8, emissiveIntensity: 0.35 }),
      taillight: new THREE.MeshStandardMaterial({ color: 0x8a1420, emissive: 0xc0252f, emissiveIntensity: 0.7 }),
      red: new THREE.MeshStandardMaterial({ color: 0xff2244, emissive: 0xff2244, emissiveIntensity: 2.4 }),
      blue: new THREE.MeshStandardMaterial({ color: 0x2299ff, emissive: 0x2299ff, emissiveIntensity: 2.4 }),
      stripe: new THREE.MeshStandardMaterial({ map: policeStripeTexture(), roughness: 0.55 }),
      plate: new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.7 }),
      busRed: new THREE.MeshStandardMaterial({ color: 0xb02a20, roughness: 0.45, metalness: 0.3 }),
      autoYellow: new THREE.MeshStandardMaterial({ color: 0xe8b40f, roughness: 0.5, metalness: 0.2 }),
      autoBlack: new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.8 }),
      taxiBlack: new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.35, metalness: 0.5 }),
      taxiYellow: new THREE.MeshStandardMaterial({ color: 0xe8c020, roughness: 0.4, metalness: 0.3 })
    };
  }

  function paint(color) {
    return new THREE.MeshStandardMaterial({ color: color, roughness: 0.28, metalness: 0.5 });
  }

  function addWheels(g, positions, scale) {
    var wheels = [];
    positions.forEach(function (p) {
      var w = new THREE.Mesh(sg.tire, sm.tire);
      w.rotation.z = Math.PI / 2;
      w.scale.setScalar(scale || 1);
      w.position.set(p[0], p[1], p[2]);
      w.castShadow = true; g.add(w);
      var r = new THREE.Mesh(sg.rim, sm.rim);
      r.rotation.z = Math.PI / 2;
      r.scale.setScalar(scale || 1);
      r.position.set(p[0], p[1], p[2]);
      g.add(r);
      wheels.push(w, r);
    });
    g.userData.wheels = wheels;
  }

  function addLightsAndPlates(g, w2, yF, zF, zR) {
    [[-w2 + 0.32, yF, zF], [w2 - 0.32, yF, zF]].forEach(function (p) {
      var hl = new THREE.Mesh(sg.lightF, sm.headlight);
      hl.position.set(p[0], p[1], p[2]); g.add(hl);
    });
    [[-w2 + 0.34, yF + 0.02, zR], [w2 - 0.34, yF + 0.02, zR]].forEach(function (p) {
      var tl = new THREE.Mesh(sg.lightR, sm.taillight);
      tl.position.set(p[0], p[1], p[2]); g.add(tl);
    });
    [[0, 0.42, zF + 0.01], [0, 0.42, zR - 0.01]].forEach(function (p, i) {
      var pl = new THREE.Mesh(sg.plate, sm.plate);
      pl.position.set(p[0], p[1], p[2]);
      if (i === 1) pl.rotation.y = Math.PI;
      g.add(pl);
    });
  }

  /* Modern car: low body, raked cabin with pillars, bumpers, mirrors. */
  function makeCar(bodyMat, kind) {
    ensureShared();
    var g = new THREE.Group();
    var suv = kind === "suv";
    var L = suv ? 4.4 : 4.3, W = 1.9, bodyH = suv ? 0.78 : 0.6, bodyY = suv ? 0.72 : 0.6;

    var body = new THREE.Mesh(sg.unit, bodyMat);
    body.scale.set(W, bodyH, L);
    body.position.y = bodyY;
    body.castShadow = true; g.add(body);

    var hood = new THREE.Mesh(sg.unit, bodyMat);
    hood.scale.set(W - 0.1, 0.22, 1.2);
    hood.position.set(0, bodyY + bodyH / 2 - 0.02, L / 2 - 0.85);
    hood.rotation.x = 0.06;
    hood.castShadow = true; g.add(hood);

    var cabin = new THREE.Mesh(sg.unit, sm.glass);
    cabin.scale.set(W - 0.28, suv ? 0.62 : 0.5, suv ? 2.4 : 2.1);
    cabin.position.set(0, bodyY + bodyH / 2 + (suv ? 0.3 : 0.24), -0.25);
    cabin.castShadow = true; g.add(cabin);
    var roof = new THREE.Mesh(sg.unit, bodyMat);
    roof.scale.set(W - 0.34, 0.09, suv ? 2.3 : 1.9);
    roof.position.set(0, cabin.position.y + (suv ? 0.33 : 0.27), -0.25);
    g.add(roof);

    [[-W / 2 - 0.08, 1.1], [W / 2 + 0.08, 1.1]].forEach(function (mp) {
      var mir = new THREE.Mesh(sg.unit, sm.black);
      mir.scale.set(0.16, 0.1, 0.22);
      mir.position.set(mp[0], mp[1], 0.9);
      g.add(mir);
    });
    [L / 2 + 0.03, -L / 2 - 0.03].forEach(function (bz) {
      var bp = new THREE.Mesh(sg.unit, sm.black);
      bp.scale.set(W + 0.06, 0.22, 0.14);
      bp.position.set(0, 0.36, bz); g.add(bp);
    });

    addWheels(g, [[-0.95, 0.34, 1.35], [0.95, 0.34, 1.35], [-0.95, 0.34, -1.35], [0.95, 0.34, -1.35]], suv ? 1.1 : 1);
    addLightsAndPlates(g, W / 2 + 0.25, bodyY + bodyH / 2 - 0.08, L / 2 + 0.02, -L / 2 - 0.02);
    g.userData.radius = 1.5;
    return g;
  }

  /* Mumbai police SUV: white Bolero-style body, blue POLICE stripe, lightbar, bullbar. */
  function makePoliceSUV() {
    ensureShared();
    var g = makeCar(paint(0xf2f3f0), "suv");
    var stripe = new THREE.Mesh(sg.unit, sm.stripe);
    stripe.scale.set(1.94, 0.34, 3.6);
    stripe.position.y = 0.95;
    g.add(stripe);
    var bar = new THREE.Mesh(sg.unit, sm.black);
    bar.scale.set(1.0, 0.07, 0.3); bar.position.set(0, 1.78, -0.25); g.add(bar);
    var lb1 = new THREE.Mesh(sg.lb, sm.red); lb1.position.set(-0.3, 1.86, -0.25); g.add(lb1);
    var lb2 = new THREE.Mesh(sg.lb, sm.blue); lb2.position.set(0.3, 1.86, -0.25); g.add(lb2);
    g.userData.lb1 = lb1; g.userData.lb2 = lb2;
    var bull = new THREE.Mesh(sg.unit, sm.chrome);
    bull.scale.set(1.6, 0.5, 0.1); bull.position.set(0, 0.62, 2.35); g.add(bull);
    return g;
  }

  /* Kaali-peeli: black body, yellow roof. */
  function makeTaxi() {
    ensureShared();
    var g = makeCar(sm.taxiBlack, "sedan");
    g.traverse(function (o) {
      if (o.isMesh && o.material === sm.taxiBlack && o.scale.y < 0.12) o.material = sm.taxiYellow;
    });
    var sign = new THREE.Mesh(sg.unit, sm.taxiYellow);
    sign.scale.set(0.5, 0.18, 0.3); sign.position.set(0, 1.62, -0.25); g.add(sign);
    return g;
  }

  /* Auto-rickshaw: yellow lower, black canopy, 3 wheels. */
  function makeAuto() {
    ensureShared();
    var g = new THREE.Group();
    var base = new THREE.Mesh(sg.unit, sm.autoYellow);
    base.scale.set(1.3, 0.5, 2.3); base.position.y = 0.55; base.castShadow = true; g.add(base);
    var nose = new THREE.Mesh(sg.unit, sm.autoYellow);
    nose.scale.set(0.9, 0.5, 0.5); nose.position.set(0, 0.62, 1.35); nose.castShadow = true; g.add(nose);
    var canopy = new THREE.Mesh(sg.unit, sm.autoBlack);
    canopy.scale.set(1.34, 0.84, 1.9); canopy.position.set(0, 1.25, -0.25); canopy.castShadow = true; g.add(canopy);
    var shield = new THREE.Mesh(sg.unit, sm.glass);
    shield.scale.set(1.0, 0.6, 0.06); shield.position.set(0, 1.15, 0.85); shield.rotation.x = -0.18; g.add(shield);
    addWheels(g, [[0, 0.26, 1.35], [-0.6, 0.26, -0.8], [0.6, 0.26, -0.8]], 0.75);
    var hl = new THREE.Mesh(sg.lightF, sm.headlight);
    hl.position.set(0, 0.75, 1.62); g.add(hl);
    g.userData.radius = 1.1;
    return g;
  }

  /* Red city bus (BEST-style). */
  function makeBus() {
    ensureShared();
    var g = new THREE.Group();
    var body = new THREE.Mesh(sg.unit, sm.busRed);
    body.scale.set(2.3, 2.1, 9.0); body.position.y = 1.45; body.castShadow = true; g.add(body);
    var win = new THREE.Mesh(sg.unit, sm.glass);
    win.scale.set(2.34, 0.6, 8.0); win.position.y = 2.0; g.add(win);
    var shield2 = new THREE.Mesh(sg.unit, sm.glass);
    shield2.scale.set(2.0, 0.8, 0.08); shield2.position.set(0, 1.9, 4.52); g.add(shield2);
    addWheels(g, [[-1.0, 0.4, 3.0], [1.0, 0.4, 3.0], [-1.0, 0.4, -3.0], [1.0, 0.4, -3.0]], 1.2);
    addLightsAndPlates(g, 1.0, 0.9, 4.52, -4.52);
    g.userData.radius = 2.6;
    return g;
  }

  function build(scene, st) {
    ensureShared();
    st.cars = []; st.police = [];
    // common Indian road mix: lots of white & silver, one red hatch, grey SUV
    var fleet = [
      { mk: function () { return makeCar(paint(0xeceff1), "sedan"); }, enter: true },
      { mk: function () { return makeCar(paint(0xb8bcc2), "suv"); }, enter: true },
      { mk: makeTaxi, enter: true },
      { mk: function () { return makeCar(paint(0xb3261e), "sedan"); }, enter: true },
      { mk: makeAuto, enter: false, slow: true },
      { mk: function () { return makeCar(paint(0x3a4a5c), "suv"); }, enter: true },
      { mk: makeAuto, enter: false, slow: true },
      { mk: makeBus, enter: false, bus: true }
    ];
    for (var i = 0; i < fleet.length; i++) {
      var lane = i % 2 === 0 ? (i % 4 === 0 ? -6.3 : -2.2) : (i % 4 === 1 ? 6.3 : 2.2);
      var m = fleet[i].mk();
      m.position.set(lane, 0, -100 + i * 28);
      m.rotation.y = lane < 0 ? 0 : Math.PI;
      scene.add(m);
      st.cars.push({
        mesh: m, lane: lane, isPlayer: false, isPolice: false,
        enterable: fleet[i].enter, radius: m.userData.radius || 1.5,
        speed: (lane < 0 ? 1 : -1) * (fleet[i].bus ? 7 : fleet[i].slow ? 6.5 : 9.5),
        cruise: (fleet[i].bus ? 7 : fleet[i].slow ? 6.5 : 9.5),
        yaw: lane < 0 ? 0 : Math.PI
      });
    }
    for (var p = 0; p < 2; p++) {
      var pm = makePoliceSUV();
      pm.position.set(p === 0 ? -6.3 : 6.3, 0, -140 + p * 260);
      scene.add(pm);
      st.police.push({ mesh: pm, speed: 0, yaw: 0, isPolice: true, radius: 1.5 });
    }
    // police helicopter
    var hg = new THREE.Group();
    var hBody = new THREE.Mesh(sg.unit, paint(0xf0f2f4));
    hBody.scale.set(1.6, 1.2, 3.8); hBody.castShadow = true; hg.add(hBody);
    var hStripe = new THREE.Mesh(sg.unit, sm.stripe);
    hStripe.scale.set(1.64, 0.4, 3.0); hg.add(hStripe);
    var hTail = new THREE.Mesh(sg.unit, paint(0xf0f2f4));
    hTail.scale.set(0.3, 0.5, 2.4); hTail.position.set(0, 0.2, -2.8); hg.add(hTail);
    var rotor = new THREE.Mesh(sg.unit, sm.black);
    rotor.scale.set(5.6, 0.07, 0.24); rotor.position.y = 0.85; hg.add(rotor);
    hg.position.set(0, 24, -60); hg.visible = false;
    scene.add(hg);
    st.heli = { mesh: hg, rotor: rotor };
  }

  function toggleEnterExit(st) {
    if (st.player.inVehicle) {
      var v = st.player.inVehicle;
      v.isPlayer = false; st.player.inVehicle = null;
      var ex = LVS.Physics.resolveCircle(
        Math.max(-16, Math.min(54, v.mesh.position.x - 2.4)),
        Math.max(-195, Math.min(195, v.mesh.position.z)), 0.4);
      st.player.x = ex.x; st.player.z = ex.z; st.player.y = 0;
      if (st.player.root) st.player.root.visible = true;
      var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚗 ENTER CAR";
      var sp = LVS.State.$("speed-pill"); if (sp) sp.style.display = "none";
      return;
    }
    var best = null, bestD = 36;
    st.cars.forEach(function (c) {
      if (!c.enterable) return;
      var dx = c.mesh.position.x - st.player.x, dz = c.mesh.position.z - st.player.z;
      var d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = c; }
    });
    if (!best) { window.showToast("Walk closer to a car!"); return; }
    best.isPlayer = true; best.speed = 0;
    st.player.inVehicle = best;
    if (st.player.root) st.player.root.visible = false;
    var bc2 = LVS.State.$("btn-car"); if (bc2) bc2.textContent = "🚪 EXIT CAR";
    var sp2 = LVS.State.$("speed-pill"); if (sp2) sp2.style.display = "block";
    LVS.Audio.click();
  }

  /* Move a vehicle with world collision: front+rear probe circles slide
     along buildings/walls; heavy correction scrubs speed. */
  function moveWithCollision(c, dt) {
    var m = c.mesh;
    var nx = m.position.x + Math.sin(c.yaw) * c.speed * dt;
    var nz = m.position.z + Math.cos(c.yaw) * c.speed * dt;
    var fx = nx + Math.sin(c.yaw) * 1.2, fz = nz + Math.cos(c.yaw) * 1.2;
    var rf = LVS.Physics.resolveCircle(fx, fz, c.radius * 0.62);
    nx += rf.x - fx; nz += rf.z - fz;
    var rc = LVS.Physics.resolveCircle(nx, nz, c.radius * 0.8);
    if (rc.hit || rf.hit) c.speed *= Math.pow(0.02, dt); // scrub speed on contact
    m.position.x = rc.x;
    m.position.z = rc.z;
  }

  function update(dt, st) {
    var px = st.player.inVehicle ? st.player.inVehicle.mesh.position.x : st.player.x;
    var pz = st.player.inVehicle ? st.player.inVehicle.mesh.position.z : st.player.z;
    var playerSpeeding = false;

    st.cars.forEach(function (c) {
      if (c.isPlayer) {
        var fwd = (st.keys["KeyW"] || st.keys["ArrowUp"] ? 1 : 0) - (st.keys["KeyS"] || st.keys["ArrowDown"] ? 1 : 0) - st.joyY;
        var turn = (st.keys["KeyA"] || st.keys["ArrowLeft"] ? 1 : 0) - (st.keys["KeyD"] || st.keys["ArrowRight"] ? 1 : 0) - st.joyX;
        c.speed += fwd * 22 * dt;
        c.speed *= Math.pow(0.25, dt);
        c.speed = Math.max(-14, Math.min(34, c.speed));
        if (Math.abs(c.speed) > 0.3) c.yaw += turn * 2.0 * dt * (c.speed >= 0 ? 1 : -1);
        c.mesh.rotation.y = c.yaw;
        moveWithCollision(c, dt);
        c.mesh.position.x = Math.max(-15, Math.min(15, c.mesh.position.x));
        c.mesh.position.z = Math.max(-195, Math.min(195, c.mesh.position.z));
        st.player.x = c.mesh.position.x; st.player.z = c.mesh.position.z; st.player.yaw = c.yaw;
        var sp = LVS.State.$("speed-pill"); if (sp) sp.textContent = Math.round(Math.abs(c.speed) * 2.5) + " KMPH";
        if (Math.abs(c.speed) > 22) {
          playerSpeeding = true;
          if (st.wanted < 3) {
            st.wantedTimer += dt;
            if (st.wantedTimer > 3.5) { st.wanted = Math.min(3, st.wanted + 1); st.wantedTimer = 0; }
          }
        }
      } else {
        // NPC traffic: cruise in lane, brake behind anything ahead
        var ahead = c.speed >= 0 ? 1 : -1;
        var lookZ = c.mesh.position.z + ahead * (c.radius + 5.5);
        var blocked = false;
        // player (on foot or driving) ahead in my lane?
        if (Math.abs(px - c.lane) < 1.6 && (lookZ - pz) * ahead > -6 && Math.abs(lookZ - pz) < 7) blocked = true;
        // another vehicle ahead in my lane?
        if (!blocked) {
          for (var o = 0; o < st.cars.length; o++) {
            var oc = st.cars[o];
            if (oc === c || Math.abs(oc.mesh.position.x - c.lane) > 1.6) continue;
            var gap = (oc.mesh.position.z - c.mesh.position.z) * ahead;
            if (gap > 0 && gap < c.radius + oc.radius + 5) { blocked = true; break; }
          }
        }
        var target = blocked ? 0 : c.cruise * (c.lane < 0 ? 1 : -1);
        c.speed += (target - c.speed) * Math.min(1, dt * 2.4);
        c.mesh.position.z += c.speed * dt;
        if (c.mesh.position.z > 198) c.mesh.position.z = -198;
        if (c.mesh.position.z < -198) c.mesh.position.z = 198;
      }
      // wheel spin
      var ws = c.mesh.userData.wheels;
      if (ws) for (var wi = 0; wi < ws.length; wi++) ws[wi].rotation.x += c.speed * dt * 1.6;
    });

    // wanted level cools down when behaving
    if (st.wanted > 0 && !playerSpeeding) {
      st.wantedTimer -= dt;
      if (st.wantedTimer < -12) { st.wanted--; st.wantedTimer = 0; }
    }

    var starsEl = LVS.State.$("stars-pill");
    if (starsEl) starsEl.textContent = "★★★★★".slice(0, st.wanted) + "☆☆☆☆☆".slice(st.wanted);
    st.police.forEach(function (p) {
      var flash = Math.floor(st.elapsed * 8) % 2 === 0;
      if (p.mesh.userData.lb1) p.mesh.userData.lb1.visible = st.wanted > 0 && flash;
      if (p.mesh.userData.lb2) p.mesh.userData.lb2.visible = st.wanted > 0 && !flash;
      if (st.wanted > 0) {
        var dx = px - p.mesh.position.x, dz = pz - p.mesh.position.z;
        var dist = Math.hypot(dx, dz) || 1;
        if (dist > 6) {
          p.yaw = Math.atan2(dx, dz); p.mesh.rotation.y = p.yaw;
          p.speed = 12 + st.wanted * 3;
          moveWithCollision(p, dt);
        }
      }
      var pws = p.mesh.userData.wheels;
      if (pws && st.wanted > 0) for (var wj = 0; wj < pws.length; wj++) pws[wj].rotation.x += (p.speed || 0) * dt * 1.6;
    });
    if (st.heli) {
      st.heli.mesh.visible = st.wanted >= 3;
      if (st.heli.mesh.visible) {
        st.heli.rotor.rotation.y += dt * 22;
        st.heli.mesh.position.x += (px + Math.sin(st.elapsed) * 10 - st.heli.mesh.position.x) * dt * 1.4;
        st.heli.mesh.position.z += (pz + Math.cos(st.elapsed) * 10 - st.heli.mesh.position.z) * dt * 1.4;
      }
    }
  }

  return { build: build, update: update, toggleEnterExit: toggleEnterExit };
})();
