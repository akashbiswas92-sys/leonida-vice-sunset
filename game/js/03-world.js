/* MODULE 3: MUMBAI BAYFRONT OPEN WORLD
   A realistic Indian seaside city in bright daylight: weathered pastel
   low-rises with shop signboards in Devanagari, glass towers behind, a
   promenade with tetrapods, turquoise sea with boats and a hazy skyline
   across the bay, street market stalls, leafy trees and palms, birds,
   crisp sun shadows, PMREM sky reflections — and every solid object
   registered as a collider with LVS.Physics. */
LVS.World = (function () {
  var sun = null, sunTarget = null;
  var sunOff = [55, 85, -35];
  function setSunOffset(x, y, z) { sunOff = [x, y, z]; }
  var ocean = null, oceanBase = null;
  var palms = [], birds = [], boats = [];

  /* ---------------- canvas texture helpers ---------------- */

  function makeCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  function grain(ctx, w, h, amt) {
    var img = ctx.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (Math.random() - 0.5) * amt;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
  }

  function canvasTex(c, repX, repY, srgb) {
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repX) t.repeat.set(repX, repY || repX);
    if (srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  function asphaltTexture() {
    var c = makeCanvas(256, 256), ctx = c.getContext("2d");
    ctx.fillStyle = "#3b3d42"; ctx.fillRect(0, 0, 256, 256);
    grain(ctx, 256, 256, 30);
    // tar repair squiggles & patches — Indian roads have character
    ctx.strokeStyle = "rgba(20,20,24,0.65)"; ctx.lineWidth = 3;
    for (var k = 0; k < 7; k++) {
      ctx.beginPath();
      var x = Math.random() * 256, y = Math.random() * 256;
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + 30, y + 22, x + 10, y + 60, x + 44, y + 80);
      ctx.stroke();
    }
    for (var p = 0; p < 4; p++) {
      ctx.fillStyle = "rgba(24,24,28,0.5)";
      ctx.beginPath();
      ctx.ellipse(Math.random() * 256, Math.random() * 256, 16 + Math.random() * 18, 10 + Math.random() * 12, Math.random(), 0, Math.PI * 2);
      ctx.fill();
    }
    return canvasTex(c, 3, 46);
  }

  function paverTexture() {
    var c = makeCanvas(128, 128), ctx = c.getContext("2d");
    ctx.fillStyle = "#9b958f"; ctx.fillRect(0, 0, 128, 128);
    grain(ctx, 128, 128, 20);
    ctx.strokeStyle = "rgba(60,56,52,0.6)"; ctx.lineWidth = 2;
    for (var y = 0; y <= 128; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(128, y); ctx.stroke();
      var off = (y / 32) % 2 === 0 ? 0 : 32;
      for (var x = off; x <= 128; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke();
      }
    }
    return canvasTex(c, 3, 110);
  }

  function sandTexture() {
    var c = makeCanvas(128, 128), ctx = c.getContext("2d");
    ctx.fillStyle = "#dcc49a"; ctx.fillRect(0, 0, 128, 128);
    grain(ctx, 128, 128, 24);
    ctx.strokeStyle = "rgba(170,130,90,0.3)";
    for (var r = 0; r < 8; r++) {
      ctx.beginPath();
      var y = 10 + r * 15;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(40, y + 5, 90, y - 5, 128, y + 3);
      ctx.stroke();
    }
    return canvasTex(c, 4, 44);
  }

  /* Weathered Indian facade: pastel plaster, window grid with shutters,
     monsoon water stains, exposed patches. */
  function facadeTexture(baseCss, floors, plasterImg) {
    var w = 256, h = 64 + floors * 72;
    var c = makeCanvas(w * 2, h * 2), ctx = c.getContext("2d");
    ctx.scale(2, 2); // 2x resolution, layout in the original 256-wide units
    ctx.fillStyle = baseCss; ctx.fillRect(0, 0, w, h);
    if (plasterImg) {
      // scanned, weathered plaster multiplied under the paint colour
      // (light touch: the scan's exposed brick reads as derelict at full strength)
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.55;
      for (var py = 0; py < h; py += 128) for (var px = 0; px < w; px += 128) ctx.drawImage(plasterImg, px, py, 128, 128);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    } else {
      grain(ctx, w, h, 16);
    }
    // monsoon stains dripping from parapet and sills
    for (var s = 0; s < 10; s++) {
      var sx = Math.random() * w, sy = Math.random() * h * 0.4;
      var g = ctx.createLinearGradient(0, sy, 0, sy + 50 + Math.random() * 60);
      g.addColorStop(0, "rgba(70,60,50,0.28)");
      g.addColorStop(1, "rgba(70,60,50,0)");
      ctx.fillStyle = g;
      ctx.fillRect(sx, sy, 5 + Math.random() * 10, 60 + Math.random() * 70);
    }
    var cols = 4;
    var ww = (w - 40) / cols;
    for (var f = 0; f < floors; f++) {
      var y = 40 + f * 72;
      // floor slab line
      ctx.fillStyle = "rgba(90,80,70,0.5)";
      ctx.fillRect(0, y + 56, w, 5);
      for (var ci = 0; ci < cols; ci++) {
        var x = 26 + ci * ww;
        // window: dark interior, frame, half-open shutter
        ctx.fillStyle = "#2c3038";
        ctx.fillRect(x, y, ww - 22, 46);
        ctx.fillStyle = "rgba(240,240,235,0.85)";
        ctx.fillRect(x - 3, y - 3, ww - 16, 4); // lintel
        ctx.fillStyle = "rgba(120,90,60,0.9)";
        ctx.fillRect(x, y, 8, 46); // shutter
        ctx.fillStyle = "rgba(255,255,255,0.2)";
        ctx.fillRect(x + 10, y + 2, ww - 34, 10); // glass glint
        // sill stain
        ctx.fillStyle = "rgba(70,60,50,0.3)";
        ctx.fillRect(x - 2, y + 46, ww - 18, 8);
      }
    }
    if (plasterImg) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      grain(ctx, w * 2, h * 2, 8);
    }
    return canvasTex(c, 1, 1);
  }

  /* Ground-floor shop board: colourful Indian signage with Devanagari. */
  function signTexture(hindi, english, bg, fg) {
    var c = makeCanvas(512, 96), ctx = c.getContext("2d");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 506, 90);
    ctx.fillStyle = fg;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "700 40px 'Nirmala UI','Noto Sans Devanagari',sans-serif";
    ctx.fillText(hindi, 256, 30);
    ctx.font = "800 26px 'Segoe UI',sans-serif";
    ctx.fillText(english, 256, 68);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  function glassTowerTexture() {
    var c = makeCanvas(128, 256), ctx = c.getContext("2d");
    var g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#9fc3dd"); g.addColorStop(1, "#5d7f9c");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = "rgba(30,45,60,0.55)";
    for (var y = 4; y < 256; y += 12) ctx.fillRect(0, y, 128, 5);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    for (var x = 6; x < 128; x += 22) ctx.fillRect(x, 0, 3, 256);
    return canvasTex(c, 1, 1);
  }

  function tarpTexture(c1, c2) {
    // sun-faded canvas: woven threads, dust, uneven fading and a dirty hem
    var c = makeCanvas(256, 256), ctx = c.getContext("2d");
    for (var i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.fillRect(i * 32, 0, 32, 256);
    }
    ctx.globalAlpha = 0.07;
    for (var y = 0; y < 256; y += 2) { ctx.fillStyle = y % 4 ? "#000" : "#fff"; ctx.fillRect(0, y, 256, 1); }
    for (var x = 0; x < 256; x += 2) { ctx.fillStyle = x % 4 ? "#000" : "#fff"; ctx.fillRect(x, 0, 1, 256); }
    ctx.globalAlpha = 1;
    var fade = ctx.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, "rgba(235,228,212,0.38)");
    fade.addColorStop(0.7, "rgba(235,228,212,0.12)");
    fade.addColorStop(1, "rgba(60,48,36,0.35)");
    ctx.fillStyle = fade; ctx.fillRect(0, 0, 256, 256);
    for (var s = 0; s < 14; s++) {
      ctx.fillStyle = "rgba(70,58,44," + (0.05 + Math.random() * 0.08) + ")";
      ctx.beginPath(); ctx.ellipse(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 30, 6 + Math.random() * 18, Math.random() * 3, 0, 7); ctx.fill();
    }
    grain(ctx, 256, 256, 14);
    return canvasTex(c, 1, 1);
  }


  /* ---------------- tropical day sky ---------------- */

  function buildSkyTexture() {
    // horizon sits at v = 0.5 on the sky sphere: keep everything visible
    // in the top half. Deep blue zenith -> pale hazy horizon, cumulus
    // clouds with shaded bellies, white sun glare.
    var c = makeCanvas(1024, 512), ctx = c.getContext("2d");
    var gr = ctx.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0.00, "#1f5fb8");
    gr.addColorStop(0.20, "#3f80cf");
    gr.addColorStop(0.36, "#7fb0e2");
    gr.addColorStop(0.47, "#c8ddec");
    gr.addColorStop(0.50, "#e8eef0");
    gr.addColorStop(0.60, "#b8cedd");
    gr.addColorStop(1.00, "#7694ac");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 1024, 512);

    // sun glare, azimuth matching the directional light (over the bay)
    var sx = 600, sy = 150;
    var glow = ctx.createRadialGradient(sx, sy, 5, sx, sy, 200);
    glow.addColorStop(0, "rgba(255,255,248,0.98)");
    glow.addColorStop(0.12, "rgba(255,250,230,0.7)");
    glow.addColorStop(0.4, "rgba(255,245,220,0.22)");
    glow.addColorStop(1, "rgba(255,245,220,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 210, sy - 210, 420, 420);

    // cumulus: stacked puffs, flat shaded bottoms (like the reference bay photo)
    function cloud(cx, cy, scale) {
      var puffs = 6 + Math.floor(Math.random() * 5);
      for (var p = 0; p < puffs; p++) {
        var px = cx + (Math.random() - 0.5) * 120 * scale;
        var py = cy - Math.random() * 30 * scale;
        var pr = (16 + Math.random() * 26) * scale;
        var g2 = ctx.createRadialGradient(px, py - pr * 0.3, pr * 0.1, px, py, pr);
        g2.addColorStop(0, "rgba(255,255,255,0.95)");
        g2.addColorStop(0.7, "rgba(245,248,250,0.8)");
        g2.addColorStop(1, "rgba(235,240,245,0)");
        ctx.fillStyle = g2;
        ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
      }
      // shaded underside
      ctx.fillStyle = "rgba(150,165,185,0.4)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 14 * scale, 70 * scale, 10 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (var cl = 0; cl < 11; cl++) {
      cloud(Math.random() * 1024, 120 + Math.random() * 115, 0.6 + Math.random() * 1.0);
    }
    // thin haze band at the horizon
    ctx.fillStyle = "rgba(235,240,242,0.5)";
    ctx.fillRect(0, 240, 1024, 18);

    var tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ---------------- build ---------------- */

  function build(scene, st) {
    var PH = LVS.Physics;
    PH.clear();
    // handles for LVS.WorldAssets, which swaps in scanned assets as they load
    var refs = st.worldRefs = { facades: [], acUnits: [], cityTrees: [], shopFronts: [] };
    scene.fog = new THREE.FogExp2(0xccdce8, 0.0012);   // thin enough to see the islands across the bay (js/03d-islands.js)

    var skyTex = buildSkyTexture();
    var skyGeo = new THREE.SphereGeometry(2900, 24, 16);
    var skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    refs.sky = new THREE.Mesh(skyGeo, skyMat);
    scene.add(refs.sky);

    // PMREM environment for real sky reflections on glass and car paint
    if (st.renderer) {
      try {
        var pmrem = new THREE.PMREMGenerator(st.renderer);
        var envScene = new THREE.Scene();
        envScene.add(new THREE.Mesh(skyGeo.clone(), skyMat.clone()));
        var envRT = pmrem.fromScene(envScene, 0.04, 1, 500);
        scene.environment = envRT.texture;
        pmrem.dispose();
      } catch (e) { /* enhancement only */ }
    }

    // Tropical daylight: strong warm-white sun, blue sky fill
    refs.hemi = new THREE.HemisphereLight(0xbdd4ee, 0x8f8070, 0.85 * Math.PI);
    scene.add(refs.hemi);
    sun = new THREE.DirectionalLight(0xfff1d8, 1.55 * Math.PI);
    sun.position.set(55, 85, -35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 280;
    sun.shadow.camera.left = -70;
    sun.shadow.camera.right = 70;
    sun.shadow.camera.top = 70;
    sun.shadow.camera.bottom = -70;
    sun.shadow.bias = -0.0004;
    scene.add(sun);
    sunTarget = new THREE.Object3D();
    scene.add(sunTarget);
    sun.target = sunTarget;

    // Base ground
    var baseGround = new THREE.Mesh(
      new THREE.PlaneGeometry(222, 460),            // (stops at the shore, x = 52: swimmers in the bay aren't under it)
      new THREE.MeshStandardMaterial({ color: 0x6b655e, roughness: 1.0 })
    );
    baseGround.rotation.x = -Math.PI / 2;
    baseGround.position.set(-59, -0.08, 0);
    baseGround.receiveShadow = true;
    scene.add(baseGround);
    refs.baseGround = baseGround;

    /* ----- road: 4 lanes + centre divider, zebra crossings, worn asphalt ----- */
    var road = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 420),
      new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.94 })
    );
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    scene.add(road);
    refs.road = road;

    var dashMat = new THREE.MeshBasicMaterial({ color: 0xcfd2d8 });
    var dashGeo = new THREE.PlaneGeometry(0.16, 3.2);
    var cwGeo = new THREE.PlaneGeometry(1.3, 3.2);
    for (var z = -190; z <= 190; z += 9) {
      [-4.4, 4.4].forEach(function (dx) {
        var d = new THREE.Mesh(dashGeo, dashMat);
        d.rotation.x = -Math.PI / 2; d.position.set(dx, 0.02, z); scene.add(d);
      });
      if (z % 40 === 0) {
        for (var cx = -7.2; cx <= 7.2; cx += 1.8) {
          var cw = new THREE.Mesh(cwGeo, dashMat);
          cw.rotation.x = -Math.PI / 2; cw.position.set(cx, 0.025, z); scene.add(cw);
        }
      }
    }

    // centre divider with greenery, broken at crossings (COLLIDER)
    var divMat = refs.divMat = new THREE.MeshStandardMaterial({ color: 0xb9b2a6, roughness: 0.9 });
    var divGeo = new THREE.BoxGeometry(0.9, 0.42, 1);
    for (var dz = -188; dz <= 188; dz += 4) {
      if (Math.abs(((dz % 40) + 40) % 40) < 4 || Math.abs((((dz % 40) + 40) % 40) - 40) < 4) continue; // gap at crossings
      var seg = new THREE.Mesh(divGeo, divMat);
      seg.scale.z = 3.4; seg.position.set(0, 0.21, dz);
      seg.castShadow = true; seg.receiveShadow = true;
      scene.add(seg);
      PH.addBox(0, dz, 0.9, 3.4, null, 0.42);      // low: you can jump it
    }

    /* ----- footpaths (paver blocks) + kerbs ----- */
    var paver = refs.paverMat = new THREE.MeshStandardMaterial({ map: paverTexture(), roughness: 0.95 });
    var fpGeo = new THREE.BoxGeometry(6.5, 0.24, 420);
    [-12.3, 12.3].forEach(function (sx) {
      var fp = new THREE.Mesh(fpGeo, paver);
      fp.position.set(sx, 0.05, 0);
      fp.receiveShadow = true;
      scene.add(fp);
    });

    /* ----- west side: weathered Indian low-rises with shops ----- */
    var unitBox = new THREE.BoxGeometry(1, 1, 1);
    var plasterTints = ["#d9c49a", "#ccb4ab", "#b9c7b4", "#d4b78f", "#c0aec9", "#d8cdb9"];
    var signDefs = [
      ["होटल सागर", "HOTEL SAGAR", "#1d3f8f", "#ffe9a8"],
      ["चाय स्टॉल", "TEA STALL", "#b02020", "#fff4e0"],
      ["मुंबई बाज़ार", "MUMBAI BAZAAR", "#0f7a4d", "#ffffff"],
      ["किराना स्टोर", "GENERAL STORE", "#c7441c", "#fff2cc"],
      ["मेडिकल", "MEDICAL & CHEMIST", "#15508c", "#ffffff"],
      ["ज्वेलर्स", "JEWELLERS", "#7a1f6e", "#ffd98a"]
    ];
    var tankMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.8 });
    var tankGeo = new THREE.CylinderGeometry(0.7, 0.7, 1.1, 10);
    var acMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.6, metalness: 0.3 });
    var acGeo = new THREE.BoxGeometry(0.9, 0.55, 0.4);
    var awnMats = [tarpTexture("#a8463a", "#ddd5c4"), tarpTexture("#3b6a8f", "#ddd5c4"), tarpTexture("#4d7a52", "#ddd5c4")]
      .map(function (t) { return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, side: THREE.DoubleSide }); });
    var shopDark = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.95 });

    var bi = 0;
    for (var bz = -180; bz <= 180; bz += 20) {
      var floors = 3 + (Math.abs(bz * 7) % 4);          // 3–6 floors
      var hgt = 3.4 + floors * 3.1;
      var tint = plasterTints[bi % plasterTints.length];
      var bMat = new THREE.MeshStandardMaterial({
        map: facadeTexture(tint, floors), roughness: 0.9, metalness: 0.02
      });
      var b = new THREE.Mesh(unitBox, bMat);
      b.scale.set(13, hgt, 16);
      b.position.set(-24.5, hgt / 2, bz);
      b.castShadow = true; b.receiveShadow = true;
      scene.add(b);
      PH.addBox(-24.5, bz, 13, 16);
      refs.facades.push({ mat: bMat, tint: tint, floors: floors });
      refs.shopFronts.push({ z: bz, h: hgt });

      // parapet + black water tanks (the Indian skyline signature)
      var para = new THREE.Mesh(unitBox, bMat);
      para.scale.set(13.3, 0.5, 16.3); para.position.set(-24.5, hgt + 0.25, bz);
      scene.add(para);
      var tank = new THREE.Mesh(tankGeo, tankMat);
      tank.position.set(-26 + (bi % 3), hgt + 0.8, bz - 4 + (bi % 5));
      tank.castShadow = true; scene.add(tank);

      // ground-floor shop: dark opening + signboard + striped awning
      var shop = new THREE.Mesh(unitBox, shopDark);
      shop.scale.set(0.3, 2.6, 12);
      shop.position.set(-17.9, 1.3, bz);
      scene.add(shop);
      var sd = signDefs[bi % signDefs.length];
      var sign = new THREE.Mesh(
        new THREE.PlaneGeometry(9, 1.5),
        new THREE.MeshStandardMaterial({ map: signTexture(sd[0], sd[1], sd[2], sd[3]), roughness: 0.7 })
      );
      sign.rotation.y = Math.PI / 2;
      sign.position.set(-17.68, 3.5, bz);
      scene.add(sign);
      var awn = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), awnMats[bi % awnMats.length]);
      awn.rotation.y = Math.PI / 2;
      awn.rotation.x = 0; awn.rotation.z = -0.5;
      awn.position.set(-16.9, 2.6, bz);
      awn.castShadow = true;
      scene.add(awn);

      // AC units stuck on the facade
      for (var a = 0; a < 3; a++) {
        var ac = new THREE.Mesh(acGeo, acMat);
        ac.rotation.y = Math.PI / 2;
        ac.position.set(-17.85, 5.5 + a * 3.1, bz - 4 + a * 3.5);
        ac.castShadow = true;
        scene.add(ac);
        refs.acUnits.push(ac);
      }
      bi++;
    }

    // glass towers behind (modern Mumbai, like the reference skyline)
    var towerMat = new THREE.MeshStandardMaterial({
      map: glassTowerTexture(), roughness: 0.25, metalness: 0.7
    });
    var towerMat2 = new THREE.MeshStandardMaterial({ color: 0xcfc6b8, roughness: 0.75 });
    for (var tz = -170; tz <= 170; tz += 34) {
      var th = 45 + (Math.abs(tz * 11) % 40);
      var tw = 14 + (Math.abs(tz) % 10);
      var tower = new THREE.Mesh(unitBox, (Math.abs(tz / 34) % 2 === 0) ? towerMat : towerMat2);
      tower.scale.set(tw, th, 16);
      tower.position.set(-172 - (Math.abs(tz * 3) % 12), th / 2, tz + 8);   // skyline beyond the city district
      scene.add(tower);
    }
    // under-construction tower with crane silhouette
    var cMat = new THREE.MeshStandardMaterial({ color: 0x8f98a2, roughness: 0.9 });
    var constr = new THREE.Mesh(unitBox, cMat);
    constr.scale.set(14, 58, 14); constr.position.set(-178, 29, 95); scene.add(constr);
    var crane1 = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: 0xc8b23a }));
    crane1.scale.set(0.8, 26, 0.8); crane1.position.set(-172, 71, 95); scene.add(crane1);
    var crane2 = new THREE.Mesh(unitBox, crane1.material);
    crane2.scale.set(18, 0.7, 0.7); crane2.position.set(-165, 83, 95); scene.add(crane2);

    /* ----- street market stalls on the west footpath (COLLIDERS) ----- */
    var crateMat = new THREE.MeshStandardMaterial({ color: 0x9a6b3a, roughness: 0.95 });
    var poleMatS = new THREE.MeshStandardMaterial({ color: 0x6b5438, roughness: 0.9 });
    var fruitMats = [0xd8491f, 0xe8a816, 0x6daa2c, 0xc8311f].map(function (col) {
      return new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 });
    });
    var fruitGeo = new THREE.SphereGeometry(0.09, 7, 5);
    var crateGeo = new THREE.BoxGeometry(1.6, 0.8, 0.9);
    var poleGeoS = new THREE.CylinderGeometry(0.04, 0.04, 2.3, 5);
    var stalls = [];
    for (var mz = -150; mz <= 150; mz += 60) {
      var stall = new THREE.Group();
      stalls.push({ x: -13.4, z: mz, fruits: [] });
      var table = new THREE.Mesh(crateGeo, crateMat);
      table.scale.set(1.3, 1, 1.6); table.position.y = 0.55;
      table.castShadow = true; stall.add(table);
      [[-0.9, 0.8], [0.9, 0.8], [-0.9, -0.8], [0.9, -0.8]].forEach(function (pp) {
        var pole = new THREE.Mesh(poleGeoS, poleMatS);
        pole.position.set(pp[0], 1.15, pp[1]); stall.add(pole);
      });
      var tarp = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2), awnMats[(mz / 60 + 3) % awnMats.length | 0]);
      tarp.rotation.x = -Math.PI / 2 + 0.16;
      tarp.position.y = 2.32;
      tarp.castShadow = true;
      stall.add(tarp);
      // produce piles
      for (var fr = 0; fr < 14; fr++) {
        var fruit = new THREE.Mesh(fruitGeo, fruitMats[fr % fruitMats.length]);
        fruit.position.set(-0.7 + (fr % 5) * 0.32, 1.02 + Math.floor(fr / 10) * 0.14, -0.45 + Math.floor(fr / 5) * 0.4);
        stall.add(fruit); stalls[stalls.length - 1].fruits.push(fruit);
      }
      stall.position.set(-13.4, 0.17, mz);
      scene.add(stall);
      PH.addBox(-13.4, mz, 2.4, 2.1);
    }
    // 🍎 ✋ PICK FRUIT at a stall (the USE button, js/03p-civic.js): one goes from the pile, back in a minute
    (function reg() {
      if (!LVS.Civic || !LVS.Civic.provide) { setTimeout(reg, 500); return; }
      LVS.Civic.provide(function (p, best) {
        if (p.inVehicle || p.swim || (p.lv || 0) !== 0) return null;
        var hit = null, bd = Math.min(best, 1.0);
        stalls.forEach(function (S) {
          var d = Math.hypot(Math.max(0, Math.abs(p.x - S.x) - 1.2), Math.max(0, Math.abs(p.z - S.z) - 1.05));
          if (d < bd) { bd = d; hit = S; }
        });
        if (!hit) return null;
        var left = hit.fruits.filter(function (f) { return f.visible; });
        if (!left.length) return { d: bd, label: "🍎 SOLD OUT — back soon", act: function () {} };
        return { d: bd, label: "🍎 PICK FRUIT · ₹20", act: function () {
          var C = LVS.Civic; if (!C.pay(20)) return;
          var f = left[left.length - 1]; f.visible = false; setTimeout(function () { f.visible = true; }, 60000);
          C.useAt({ x: p.x, z: p.z, y: p.y, yaw: Math.atan2(hit.x - p.x, hit.z - p.z), h: 0, pose: "counter", dur: 2.5,
            done: function () { C.feed({ food: 15, water: 5 }); if (window.showToast) window.showToast("🍎 A juicy fresh fruit — ₹20", 2000); } });
        } };
      });
    })();

    /* ----- east side: promenade, sea wall, tetrapods, beach, sea ----- */
    var wallMat = refs.wallMat = new THREE.MeshStandardMaterial({ color: 0xa8a098, roughness: 0.9 });
    // low sea wall with gaps at crossings so people (not cars) reach the sand
    for (var wz = -190; wz <= 190; wz += 4) {
      var inGap = Math.abs(((wz % 40) + 40) % 40) < 3;
      if (inGap) continue;
      var wallSeg = new THREE.Mesh(unitBox, wallMat);
      wallSeg.scale.set(0.6, 0.85, 3.6);
      wallSeg.position.set(15.8, 0.42, wz);
      wallSeg.castShadow = true; wallSeg.receiveShadow = true;
      scene.add(wallSeg);
      PH.addBox(15.8, wz, 0.6, 3.6, "prop", 0.9);     // 0.85 m: low enough to jump (a jump clears 1.36 m)
    }
    // tetrapods (Marine Drive!) scattered past the wall
    var tetGeo = new THREE.TetrahedronGeometry(0.9);
    var tetMat = refs.tetMat = new THREE.MeshStandardMaterial({ color: 0xb5b0a8, roughness: 0.95 });
    for (var tp = 0; tp < 48; tp++) {
      var tet = new THREE.Mesh(tetGeo, tetMat);
      var tzz = -186 + tp * 7.8;
      tet.position.set(17.2 + (tp % 3) * 0.9, 0.25, tzz);
      tet.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      tet.castShadow = true; tet.receiveShadow = true;
      scene.add(tet);
      PH.addCircle(tet.position.x, tzz, 0.75, "prop", 1.1);   // you can hop over (and the tide can't take you)
    }

    var beach = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 420),
      new THREE.MeshStandardMaterial({ map: sandTexture(), roughness: 1.0 })
    );
    beach.rotation.x = -Math.PI / 2;
    beach.position.set(33, -0.05, 0);
    beach.receiveShadow = true;
    scene.add(beach);
    refs.beach = beach;

    // turquoise-to-deep sea with vertex-coloured gradient and waves
    var oceanGeo = new THREE.PlaneGeometry(170, 420, 40, 90);
    oceanGeo.rotateX(-Math.PI / 2);
    var opos = oceanGeo.attributes.position;
    var ocol = new Float32Array(opos.count * 3);
    var near = new THREE.Color(0x3fbfae), deep = new THREE.Color(0x155f86), mix = new THREE.Color();
    for (var vi = 0; vi < opos.count; vi++) {
      var t = Math.max(0, Math.min(1, (opos.getX(vi) + 85) / 110));
      mix.copy(near).lerp(deep, t);
      ocol[vi * 3] = mix.r; ocol[vi * 3 + 1] = mix.g; ocol[vi * 3 + 2] = mix.b;
    }
    oceanGeo.setAttribute("color", new THREE.BufferAttribute(ocol, 3));
    ocean = new THREE.Mesh(
      oceanGeo,
      new THREE.MeshPhongMaterial({
        vertexColors: true, specular: 0xbfdce8, shininess: 90, color: 0xffffff
      })
    );
    ocean.position.set(135, -0.1, 0);
    scene.add(ocean);
    refs.ocean = ocean;
    oceanBase = new Float32Array(opos.array);

    // surf foam lines
    [51.5, 54].forEach(function (fx, fi) {
      var foam = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6 - fi * 0.6, 420),
        new THREE.MeshBasicMaterial({ color: 0xf2fbff, transparent: true, opacity: 0.55 - fi * 0.15 })
      );
      foam.rotation.x = -Math.PI / 2;
      foam.position.set(fx, -0.03, 0);
      scene.add(foam);
      if (fi === 0) ocean.userData.foam = foam; else ocean.userData.foam2 = foam;
    });
    // water hard-stop so nobody walks into the sea
    PH.addBox(62, 0, 14, 460);

    // hazy skyline across the bay (like the reference photo)
    var bayMat = new THREE.MeshBasicMaterial({ color: 0x8794a3 }); // hazy silhouettes across the bay
    for (var bz2 = -160; bz2 <= 160 && false; bz2 += 18) {      // (the islands stand across the bay now)
      var bh = 18 + (Math.abs(bz2 * 13) % 34);
      var bb = new THREE.Mesh(unitBox, bayMat);
      bb.scale.set(10 + (Math.abs(bz2) % 8), bh, 10);
      bb.position.set(205 + (Math.abs(bz2 * 7) % 20), bh / 2 - 2, bz2 * 1.2);
      scene.add(bb);
    }

    // small boats drifting in the bay
    var hullMat = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.6 });
    var hullMat2 = new THREE.MeshStandardMaterial({ color: 0x27567e, roughness: 0.6 });
    boats = [];
    for (var bt = 0; bt < 4; bt++) {
      var boat = new THREE.Group();
      var hull = new THREE.Mesh(unitBox, bt % 2 === 0 ? hullMat : hullMat2);
      hull.scale.set(1.6, 0.7, 4.2); hull.position.y = 0.3; boat.add(hull);
      var cab = new THREE.Mesh(unitBox, hullMat2);
      cab.scale.set(1.2, 0.8, 1.4); cab.position.set(0, 0.95, -0.4); boat.add(cab);
      boat.position.set(75 + bt * 22, 0, -120 + bt * 70);
      scene.add(boat);
      boats.push({ mesh: boat, spd: 1.2 + bt * 0.5, phase: bt * 2.0 });
    }

    /* ----- trees: palms on the sea side, leafy rain trees on the city side ----- */
    palms = [];
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 0.95 });
    var frondMat = new THREE.MeshStandardMaterial({ color: 0x2a7a3c, roughness: 0.8, side: THREE.DoubleSide });
    var canopyMat = new THREE.MeshStandardMaterial({ color: 0x356b2a, roughness: 0.95 });
    var trunkGeo = new THREE.CylinderGeometry(0.13, 0.24, 6.0, 7);
    (function () {
      var p = trunkGeo.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var y = p.getY(i), t = (y + 3.0) / 6.0;
        p.setX(i, p.getX(i) + t * t * 0.5);
      }
      trunkGeo.computeVertexNormals();
    })();
    var frondGeo = new THREE.PlaneGeometry(0.46, 2.6, 1, 6);
    (function () {
      frondGeo.translate(0, 1.3, 0);
      var p = frondGeo.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var t = p.getY(i) / 2.6;
        p.setZ(i, Math.pow(t, 1.7) * 1.35);
        p.setY(i, p.getY(i) * (1 - t * 0.28));
        p.setX(i, p.getX(i) * (1 - t * 0.85));
      }
      frondGeo.computeVertexNormals();
    })();
    for (var pz = -176; pz <= 176; pz += 16) {
      // palm on the promenade
      var g = new THREE.Group();
      var tr = new THREE.Mesh(trunkGeo, trunkMat);
      tr.position.y = 3.0; tr.castShadow = true; g.add(tr);
      var crown = new THREE.Group();
      crown.position.set(0.5, 6.05, 0);
      for (var k = 0; k < 8; k++) {
        var piv = new THREE.Group();
        piv.rotation.y = (k / 8) * Math.PI * 2 + (k % 2) * 0.22;
        var lf = new THREE.Mesh(frondGeo, frondMat);
        lf.rotation.x = 1.0 + (k % 2) * 0.2;
        lf.castShadow = true;
        piv.add(lf);
        crown.add(piv);
      }
      g.add(crown);
      g.position.set(10.2, 0.17, pz);
      g.rotation.y = pz * 0.37;
      scene.add(g);
      PH.addCircle(10.2, pz, 0.3, "tree");
      palms.push({ crown: crown, phase: pz * 0.31, g: g });

      // leafy rain tree on the city side (offset half a step)
      var lz = pz + 8;
      if (lz <= 176) {
        var tg = new THREE.Group();
        var tt = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 3.4, 7), trunkMat);
        tt.position.y = 1.7; tt.castShadow = true; tg.add(tt);
        for (var cb = 0; cb < 4; cb++) {
          var blob = new THREE.Mesh(new THREE.SphereGeometry(1.5 - cb * 0.12, 8, 6), canopyMat);
          blob.position.set(
            Math.sin(cb * 2.4) * 1.1,
            3.6 + Math.cos(cb * 1.7) * 0.5,
            Math.cos(cb * 2.1) * 1.1
          );
          blob.castShadow = true;
          tg.add(blob);
        }
        tg.position.set(-10.0, 0.17, lz);
        scene.add(tg);
        refs.cityTrees.push(tg);
        PH.addCircle(-10.0, lz, 0.35, "tree");
      }
    }

    // once your palm and coconut models are in, they take the promenade palms' places
    (function hook() {
      if (!(LVS.IslandLife && LVS.IslandLife.onPlants)) { setTimeout(hook, 500); return; }
      LVS.IslandLife.onPlants(function (P) {
        var list = P && P.palm; if (!list || !list.length || !list[0].geo.attributes.color) return;     // (the old palms are only replaced by yours)
        palms.forEach(function (pm, i) {
          var r = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1, pr = list[Math.floor(r * 997) % list.length];
          var m = new THREE.Mesh(pr.geo, pr.mats); m.castShadow = true; m.receiveShadow = true; m.userData.noEdit = true;
          var dm = pr.mats[pr.mats.length - 1].userData.depth; if (dm) m.customDepthMaterial = dm;
          m.position.copy(pm.g.position); var ln = pr.lean; m.rotation.y = ln && Math.hypot(ln.x, ln.z) > 0.4 ? Math.atan2(ln.z, ln.x) + (r - 0.5) * 1.2 : r * Math.PI * 2; m.scale.setScalar(0.68 + r * 0.22);
          pm.g.visible = false; pm.g.parent.add(m); pm.model = m;
        });
      });
    })();

    /* ----- street lights on the divider + bus stop ----- */
    var poleMat = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.5, metalness: 0.6 });
    var lampMat = new THREE.MeshStandardMaterial({ color: 0xf2f2e8, roughness: 0.4 });
    var poleGeo = new THREE.CylinderGeometry(0.07, 0.1, 7.2, 7);
    var armGeo = new THREE.BoxGeometry(2.6, 0.08, 0.08);
    var headGeo = new THREE.BoxGeometry(0.7, 0.12, 0.26);
    for (var lz = -160; lz <= 160; lz += 40) {
      var lp = new THREE.Group();
      var pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 3.6; pole.castShadow = true; lp.add(pole);
      [-1, 1].forEach(function (sgn) {
        var arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(sgn * 1.25, 7.0, 0); lp.add(arm);
        var head = new THREE.Mesh(headGeo, lampMat);
        head.position.set(sgn * 2.4, 6.93, 0); lp.add(head);
      });
      lp.position.set(0, 0.2, lz + 20);
      scene.add(lp);
      PH.addCircle(0, lz + 20, 0.22);
    }
    // bus stop shelter on the east footpath
    (function () {
      var bs = new THREE.Group();
      var roof = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: 0xc43a2a, roughness: 0.7 }));
      roof.scale.set(1.8, 0.12, 6.4); roof.position.y = 2.5; roof.castShadow = true; bs.add(roof);
      [[-2.9], [2.9]].forEach(function (zz) {
        var bp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 6), poleMat);
        bp.position.set(0.7, 1.25, zz[0]); bs.add(bp);
        var bp2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 6), poleMat);
        bp2.position.set(-0.7, 1.25, zz[0]); bs.add(bp2);
      });
      var bench = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9 }));
      bench.scale.set(0.5, 0.1, 5.4); bench.position.set(-0.45, 0.55, 0); bs.add(bench);
      bs.position.set(12.6, 0.17, -22);
      scene.add(bs);
      PH.addBox(12.6, -22, 1.9, 6.6);
    })();

    /* ----- birds over the bay ----- */
    birds = [];
    var birdMat = new THREE.MeshBasicMaterial({ color: 0x2a2f36, side: THREE.DoubleSide });
    var birdGeo = new THREE.PlaneGeometry(0.9, 0.22, 2, 1);
    (function () {
      var p = birdGeo.attributes.position;
      for (var i = 0; i < p.count; i++) {
        if (Math.abs(p.getX(i)) > 0.2) p.setY(i, p.getY(i) + 0.18); // wing kink
      }
    })();
    for (var bd = 0; bd < 6; bd++) {
      var bird = new THREE.Mesh(birdGeo, birdMat);
      scene.add(bird);
      birds.push({ mesh: bird, r: 16 + bd * 5, h: 16 + (bd % 3) * 4, phase: bd * 1.3, cz: -60 + bd * 28 });
    }

    /* ----- collectible rings (kept gameplay) along road & promenade ----- */
    st.rings = [];
    var rGeo = new THREE.TorusGeometry(0.85, 0.14, 12, 28);
    var rMat = new THREE.MeshStandardMaterial({
      color: 0xffd700, emissive: 0x6a4a00, emissiveIntensity: 0.4,
      roughness: 0.2, metalness: 1.0
    });
    for (var rz = -140; rz <= 120; rz += 26) {
      var ring = new THREE.Mesh(rGeo, rMat);
      ring.position.set((rz % 52 === 0) ? 12.3 : (rz % 26 === 0 ? 4.4 : -4.4), 1.4, rz);
      ring.castShadow = true;
      scene.add(ring);
      st.rings.push({ mesh: ring, active: true });
    }

    // the city district west of the seafront (houses, shops, hospital, school...)
    if (LVS.City) LVS.City.build(scene, st);
  }

  /* ---------------- per-frame update ---------------- */

  function update(dt, st) {
    var px = st.player.inVehicle ? st.player.inVehicle.mesh.position.x : st.player.x;
    var pz = st.player.inVehicle ? st.player.inVehicle.mesh.position.z : st.player.z;

    if (sun && sunTarget) {
      sunTarget.position.set(px, 0, pz);
      sun.position.set(px + sunOff[0], sunOff[1], pz + sunOff[2]);
      sunTarget.updateMatrixWorld();
    }

    if (LVS.City) LVS.City.update(dt, st);
    if (st.worldRefs && st.worldRefs.sky) st.worldRefs.sky.position.set(px, 0, pz);

    // sea swell
    if (ocean && oceanBase) {
      var pos = ocean.geometry.attributes.position;
      var t = st.elapsed;
      for (var i = 0; i < pos.count; i++) {
        var ix = i * 3;
        var x0 = oceanBase[ix], z0 = oceanBase[ix + 2];
        pos.setY(i, Math.sin(x0 * 0.10 + t * 1.0) * 0.18 + Math.sin(z0 * 0.06 + t * 0.65 + x0 * 0.03) * 0.15);
      }
      pos.needsUpdate = true;
      ocean.geometry.computeVertexNormals();
      var foam = ocean.userData.foam, foam2 = ocean.userData.foam2;
      if (foam) {
        foam.position.x = 51.5 + Math.sin(t * 0.55) * 1.1;
        foam.material.opacity = 0.42 + Math.sin(t * 0.55) * 0.16;
      }
      if (foam2) foam2.position.x = 54 + Math.sin(t * 0.4 + 1.5) * 0.8;
      // scrolling wave ripples (normal map added by LVS.WorldAssets)
      var nm = ocean.material.normalMap;
      if (nm) { nm.offset.x = t * 0.011; nm.offset.y = t * 0.017; }
    }

    // palms sway in the sea breeze
    for (var p = 0; p < palms.length; p++) {
      var pm = palms[p];
      pm.crown.rotation.z = Math.sin(st.elapsed * 1.1 + pm.phase) * 0.045;
      pm.crown.rotation.x = Math.cos(st.elapsed * 0.9 + pm.phase) * 0.035;
    }

    // birds circle over the bay, boats drift
    for (var b = 0; b < birds.length; b++) {
      var bo = birds[b];
      var a = st.elapsed * 0.35 + bo.phase;
      bo.mesh.position.set(40 + Math.cos(a) * bo.r, bo.h + Math.sin(st.elapsed * 2 + bo.phase) * 0.8, bo.cz + Math.sin(a) * bo.r);
      bo.mesh.rotation.z = Math.sin(st.elapsed * 9 + bo.phase) * 0.45; // wing flap
      bo.mesh.rotation.y = -a;
    }
    for (var bt = 0; bt < boats.length; bt++) {
      var btt = boats[bt];
      btt.mesh.position.z += btt.spd * dt * (bt % 2 === 0 ? 1 : -1);
      if (btt.mesh.position.z > 200) btt.mesh.position.z = -200;
      if (btt.mesh.position.z < -200) btt.mesh.position.z = 200;
      btt.mesh.position.y = Math.sin(st.elapsed * 1.3 + btt.phase) * 0.12;
      btt.mesh.rotation.x = Math.sin(st.elapsed * 1.1 + btt.phase) * 0.03;
    }

    // rings
    for (var r0 = 0; r0 < st.rings.length; r0++) {
      var r = st.rings[r0];
      if (!r.active) continue;
      r.mesh.rotation.y += dt * 2.2;
      var dx = r.mesh.position.x - px, dz = r.mesh.position.z - pz;
      if (dx * dx + dz * dz < 3.6) {
        r.active = false; r.mesh.visible = false;
        st.cash += 250;
        var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + st.cash.toLocaleString();
        LVS.Audio.ring();
        window.showToast("+₹250 Bonus Ring!");
        setTimeout((function (ringObj) { return function () { ringObj.active = true; ringObj.mesh.visible = true; }; })(r), 12000);
      }
    }
  }

  return { build: build, update: update, facadeTexture: facadeTexture, setSunOffset: setSunOffset, sun: function () { return sun; } };
})();
