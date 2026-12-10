/* MODULE 4: DRIVABLE CARS, TRAFFIC, LEONIDA PD & HELICOPTER — realism pass:
   metallic clear-coat paint, tinted glass, rims, emissive head/tail lights, shadows.
   Fixes: wanted level now decays when behaving; exit-car position clamped to world bounds. */
LVS.Vehicles = (function () {
  var sg = null, sm = null;

  function ensureShared() {
    if (sg) return;
    sg = {
      body: new THREE.BoxGeometry(2.1, 0.52, 4.4),
      hood: new THREE.BoxGeometry(2.0, 0.3, 1.3),
      trunk: new THREE.BoxGeometry(2.0, 0.34, 0.9),
      cabin: new THREE.BoxGeometry(1.75, 0.52, 2.1),
      tire: new THREE.CylinderGeometry(0.36, 0.36, 0.26, 14),
      rim: new THREE.CylinderGeometry(0.2, 0.2, 0.27, 10),
      lightF: new THREE.BoxGeometry(0.4, 0.12, 0.06),
      lightR: new THREE.BoxGeometry(0.5, 0.1, 0.06),
      bumper: new THREE.BoxGeometry(2.12, 0.18, 0.12),
      lb: new THREE.BoxGeometry(0.55, 0.16, 0.25),
      hBody: new THREE.BoxGeometry(1.6, 1.2, 3.8),
      hTail: new THREE.BoxGeometry(0.3, 0.5, 2.2),
      rotor: new THREE.BoxGeometry(5.6, 0.08, 0.22)
    };
    sm = {
      glass: new THREE.MeshStandardMaterial({ color: 0x0c1322, roughness: 0.08, metalness: 0.9 }),
      glassP: new THREE.MeshStandardMaterial({ color: 0xdde6f2, roughness: 0.2, metalness: 0.3 }),
      tire: new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.95 }),
      rim: new THREE.MeshStandardMaterial({ color: 0xc9ccd6, roughness: 0.25, metalness: 1.0 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xd8dde8, roughness: 0.15, metalness: 1.0 }),
      headlight: new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffeab0, emissiveIntensity: 1.8 }),
      taillight: new THREE.MeshStandardMaterial({ color: 0x7a0f1d, emissive: 0xff2238, emissiveIntensity: 1.4 }),
      red: new THREE.MeshStandardMaterial({ color: 0xff2244, emissive: 0xff2244, emissiveIntensity: 2.4 }),
      blue: new THREE.MeshStandardMaterial({ color: 0x2299ff, emissive: 0x2299ff, emissiveIntensity: 2.4 }),
      heli: new THREE.MeshStandardMaterial({ color: 0x1b243b, roughness: 0.4, metalness: 0.7 }),
      rotor: new THREE.MeshBasicMaterial({ color: 0x5ce1ff })
    };
  }

  function paintMaterial(color) {
    // metalness kept moderate so the sunset env-map glints without
    // overpowering the base paint colour on upward-facing panels
    return new THREE.MeshStandardMaterial({ color: color, roughness: 0.3, metalness: 0.45 });
  }

  function makeCar(bodyMat, isPolice) {
    ensureShared();
    var g = new THREE.Group();

    var body = new THREE.Mesh(sg.body, bodyMat);
    body.position.y = 0.62; body.castShadow = true; g.add(body);
    var hood = new THREE.Mesh(sg.hood, bodyMat);
    hood.position.set(0, 0.92, 1.45); hood.castShadow = true; g.add(hood);
    var trunk = new THREE.Mesh(sg.trunk, bodyMat);
    trunk.position.set(0, 0.95, -1.6); trunk.castShadow = true; g.add(trunk);
    var cabin = new THREE.Mesh(sg.cabin, isPolice ? sm.glassP : sm.glass);
    cabin.position.set(0, 1.2, -0.2); cabin.castShadow = true; g.add(cabin);

    [[-1.05, 0.36, 1.35], [1.05, 0.36, 1.35], [-1.05, 0.36, -1.35], [1.05, 0.36, -1.35]].forEach(function (p) {
      var w = new THREE.Mesh(sg.tire, sm.tire);
      w.rotation.z = Math.PI / 2; w.position.set(p[0], p[1], p[2]); w.castShadow = true; g.add(w);
      var r = new THREE.Mesh(sg.rim, sm.rim);
      r.rotation.z = Math.PI / 2; r.position.set(p[0], p[1], p[2]); g.add(r);
    });

    [[-0.62, 0.72, 2.21], [0.62, 0.72, 2.21]].forEach(function (p) {
      var hl = new THREE.Mesh(sg.lightF, sm.headlight);
      hl.position.set(p[0], p[1], p[2]); g.add(hl);
    });
    [[-0.6, 0.74, -2.21], [0.6, 0.74, -2.21]].forEach(function (p) {
      var tl = new THREE.Mesh(sg.lightR, sm.taillight);
      tl.position.set(p[0], p[1], p[2]); g.add(tl);
    });
    [2.18, -2.18].forEach(function (bz) {
      var bp = new THREE.Mesh(sg.bumper, sm.chrome);
      bp.position.set(0, 0.38, bz); g.add(bp);
    });

    if (isPolice) {
      var lb1 = new THREE.Mesh(sg.lb, sm.red); lb1.position.set(-0.35, 1.56, -0.2); g.add(lb1);
      var lb2 = new THREE.Mesh(sg.lb, sm.blue); lb2.position.set(0.35, 1.56, -0.2); g.add(lb2);
      g.userData.lb1 = lb1; g.userData.lb2 = lb2;
    }
    return g;
  }

  function build(scene, st) {
    ensureShared();
    st.cars = []; st.police = [];
    var carMats = [0x15c4de, 0xe03a86, 0xe8b429, 0x7b45c9, 0x0fd3b4].map(paintMaterial);
    var pdMat = paintMaterial(0x11182e);
    for (var i = 0; i < 7; i++) {
      var lane = i % 2 === 0 ? -4.5 : 4.5;
      var m = makeCar(carMats[i % carMats.length], false);
      m.position.set(lane, 0, -90 + i * 32);
      m.rotation.y = lane < 0 ? 0 : Math.PI;
      scene.add(m);
      st.cars.push({ mesh: m, speed: lane < 0 ? 9 : -9, yaw: m.rotation.y, isPlayer: false, isPolice: false });
    }
    for (var p = 0; p < 2; p++) {
      var pm = makeCar(pdMat, true);
      pm.position.set(p === 0 ? -4.5 : 4.5, 0, -140 + p * 260);
      scene.add(pm);
      st.police.push({ mesh: pm, speed: 0, yaw: 0, isPolice: true });
    }
    var hg = new THREE.Group();
    var hb = new THREE.Mesh(sg.hBody, sm.heli); hb.castShadow = true; hg.add(hb);
    var ht = new THREE.Mesh(sg.hTail, sm.heli); ht.position.set(0, 0.2, -2.6); hg.add(ht);
    var rotor = new THREE.Mesh(sg.rotor, sm.rotor);
    rotor.position.y = 0.85; hg.add(rotor);
    hg.position.set(0, 22, -60); hg.visible = false;
    scene.add(hg);
    st.heli = { mesh: hg, rotor: rotor };
  }

  function toggleEnterExit(st) {
    if (st.player.inVehicle) {
      var v = st.player.inVehicle;
      v.isPlayer = false; st.player.inVehicle = null;
      // clamp exit position to the same bounds the on-foot player uses
      st.player.x = Math.max(-16, Math.min(28, v.mesh.position.x - 2.2));
      st.player.z = Math.max(-195, Math.min(195, v.mesh.position.z));
      st.player.y = 0;
      if (st.player.root) st.player.root.visible = true;
      var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚗 ENTER CAR";
      var sp = LVS.State.$("speed-pill"); if (sp) sp.style.display = "none";
      return;
    }
    var best = null, bestD = 36;
    st.cars.forEach(function (c) {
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
        c.mesh.position.x += Math.sin(c.yaw) * c.speed * dt;
        c.mesh.position.z += Math.cos(c.yaw) * c.speed * dt;
        c.mesh.position.x = Math.max(-14, Math.min(14, c.mesh.position.x));
        c.mesh.position.z = Math.max(-195, Math.min(195, c.mesh.position.z));
        st.player.x = c.mesh.position.x; st.player.z = c.mesh.position.z; st.player.yaw = c.yaw;
        var sp = LVS.State.$("speed-pill"); if (sp) sp.textContent = Math.round(Math.abs(c.speed) * 2.5) + " MPH";
        if (Math.abs(c.speed) > 22) {
          playerSpeeding = true;
          if (st.wanted < 3) {
            st.wantedTimer += dt;
            if (st.wantedTimer > 3.5) { st.wanted = Math.min(3, st.wanted + 1); st.wantedTimer = 0; }
          }
        }
      } else {
        c.mesh.position.z += c.speed * dt;
        if (c.mesh.position.z > 195) c.mesh.position.z = -195;
        if (c.mesh.position.z < -195) c.mesh.position.z = 195;
      }
    });

    // Wanted level cools down when the player behaves (was: stars could never decrease)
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
          var spd = 12 + st.wanted * 3;
          p.mesh.position.x += (dx / dist) * spd * dt;
          p.mesh.position.z += (dz / dist) * spd * dt;
        }
      }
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
