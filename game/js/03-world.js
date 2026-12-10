/* MODULE 3: OCEAN DRIVE SUNSET OPEN WORLD — Realism pass:
   procedural textures, PCF soft shadows, PMREM environment reflections,
   animated specular ocean, swaying palms, lit building facades, street lamps. */
LVS.World = (function () {
  var sun = null, sunTarget = null;
  var ocean = null, oceanBase = null;
  var palms = [];

  /* ---------- procedural texture helpers ---------- */

  function makeCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    return c;
  }

  function noisyTexture(base, grain, w, h, repX, repY) {
    var c = makeCanvas(w || 128, h || 128), ctx = c.getContext("2d");
    ctx.fillStyle = base; ctx.fillRect(0, 0, c.width, c.height);
    var img = ctx.getImageData(0, 0, c.width, c.height), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (Math.random() - 0.5) * grain;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX || 1, repY || 1);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function asphaltTexture() {
    var tex = noisyTexture("#27222e", 26, 128, 128, 3, 60);
    return tex;
  }

  function sidewalkTexture() {
    var c = makeCanvas(128, 128), ctx = c.getContext("2d");
    ctx.fillStyle = "#b8aec6"; ctx.fillRect(0, 0, 128, 128);
    var img = ctx.getImageData(0, 0, 128, 128), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (Math.random() - 0.5) * 18;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
    ctx.strokeStyle = "rgba(60,50,80,0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(128, 0);
    ctx.moveTo(0, 64); ctx.lineTo(128, 64);
    ctx.moveTo(64, 0); ctx.lineTo(64, 128);
    ctx.stroke();
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 105);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function sandTexture() {
    var c = makeCanvas(128, 128), ctx = c.getContext("2d");
    ctx.fillStyle = "#e8bd85"; ctx.fillRect(0, 0, 128, 128);
    var img = ctx.getImageData(0, 0, 128, 128), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (Math.random() - 0.5) * 22;
      d[i] += n; d[i + 1] += n * 0.9; d[i + 2] += n * 0.7;
    }
    ctx.putImageData(img, 0, 0);
    // ripple streaks left by the tide
    ctx.strokeStyle = "rgba(190,140,90,0.25)";
    for (var r = 0; r < 9; r++) {
      ctx.beginPath();
      var y = 8 + r * 14 + Math.random() * 6;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(32, y + 5, 96, y - 5, 128, y + 3);
      ctx.stroke();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 48);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /* Facade + matching emissive (lit windows) canvases for one building tint. */
  function facadeCanvases(tintCss, litProbability) {
    var w = 128, h = 256;
    var day = makeCanvas(w, h), dctx = day.getContext("2d");
    var lit = makeCanvas(w, h), lctx = lit.getContext("2d");
    dctx.fillStyle = tintCss; dctx.fillRect(0, 0, w, h);
    // subtle stucco noise
    var img = dctx.getImageData(0, 0, w, h), d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var n = (Math.random() - 0.5) * 14;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    dctx.putImageData(img, 0, 0);
    lctx.fillStyle = "#000"; lctx.fillRect(0, 0, w, h);
    // window grid: 5 columns x 10 rows
    var cols = 5, rows = 10, mx = 10, my = 12;
    var ww = (w - mx * 2) / cols, wh = (h - my * 2) / rows;
    for (var cxi = 0; cxi < cols; cxi++) {
      for (var ryi = 0; ryi < rows; ryi++) {
        var x = mx + cxi * ww + 3, y = my + ryi * wh + 4;
        var isLit = Math.random() < litProbability;
        // glass: dark cool reflection by day, warm interior when lit
        dctx.fillStyle = isLit ? "#ffd9a0" : "#24304e";
        dctx.fillRect(x, y, ww - 6, wh - 8);
        dctx.fillStyle = "rgba(255,255,255,0.18)";
        dctx.fillRect(x, y, ww - 6, 3);
        if (isLit) {
          var g = lctx.createLinearGradient(x, y, x, y + wh - 8);
          g.addColorStop(0, "#ffca7a"); g.addColorStop(1, "#ff9a5c");
          lctx.fillStyle = g;
          lctx.fillRect(x, y, ww - 6, wh - 8);
        }
      }
    }
    // ledge lines
    dctx.fillStyle = "rgba(0,0,0,0.22)";
    for (var ry2 = 0; ry2 <= rows; ry2++) dctx.fillRect(0, my + ry2 * wh - 1, w, 2);
    return { day: day, lit: lit };
  }

  function texFromCanvas(c, srgb) {
    var t = new THREE.CanvasTexture(c);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = 4;
    return t;
  }

  /* ---------- sunset sky with sun disc, glow, clouds, stars ---------- */

  function buildSkyTexture() {
    // On a sky sphere the horizon sits at v = 0.5, so the whole sunset band has
    // to live in the TOP half of the canvas (0..256); anything below 256 is
    // under the ground plane and never visible.
    var c = makeCanvas(1024, 512), ctx = c.getContext("2d");
    var gr = ctx.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0.00, "#0b0420");
    gr.addColorStop(0.18, "#2b0e44");
    gr.addColorStop(0.30, "#5e1b63");
    gr.addColorStop(0.38, "#a62e62");
    gr.addColorStop(0.44, "#e65a54");
    gr.addColorStop(0.475, "#ff9a58");
    gr.addColorStop(0.50, "#ffd98f");
    gr.addColorStop(0.56, "#d96a4e");
    gr.addColorStop(0.75, "#4a1838");
    gr.addColorStop(1.00, "#1a0a24");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 1024, 512);

    // stars at the zenith only
    for (var s = 0; s < 170; s++) {
      var sy = Math.pow(Math.random(), 2.2) * 95;
      ctx.fillStyle = "rgba(255,255,255," + (0.25 + Math.random() * 0.6) + ")";
      ctx.fillRect(Math.random() * 1024, sy, 1.3, 1.3);
    }

    // sun glow + disc just above the horizon, azimuth over the ocean (+x/-z),
    // matching the directional light offset (45, 42, -80)
    var sx = 595, syy = 238;
    var glow = ctx.createRadialGradient(sx, syy, 6, sx, syy, 260);
    glow.addColorStop(0, "rgba(255,236,190,0.95)");
    glow.addColorStop(0.16, "rgba(255,185,115,0.62)");
    glow.addColorStop(0.45, "rgba(255,125,85,0.28)");
    glow.addColorStop(1, "rgba(255,110,80,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 270, syy - 270, 540, 540);
    ctx.fillStyle = "#fff3cf";
    ctx.beginPath(); ctx.arc(sx, syy, 38, 0, Math.PI * 2); ctx.fill();
    // soft halo around the disc
    var halo = ctx.createRadialGradient(sx, syy, 38, sx, syy, 85);
    halo.addColorStop(0, "rgba(255,230,170,0.65)");
    halo.addColorStop(1, "rgba(255,200,130,0)");
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(sx, syy, 85, 0, Math.PI * 2); ctx.fill();

    // horizontal dusk clouds in the visible band, backlit near the sun
    for (var cl = 0; cl < 16; cl++) {
      var cy = 130 + Math.random() * 105;
      var cx2 = Math.random() * 1024;
      var cwid = 110 + Math.random() * 240;
      var cht = 5 + Math.random() * 11;
      var nearSun = Math.abs(cx2 - sx) < 280 && cy > 185;
      var cg = ctx.createLinearGradient(0, cy - cht, 0, cy + cht);
      cg.addColorStop(0, nearSun ? "rgba(96,28,66,0.55)" : "rgba(40,16,66,0.5)");
      cg.addColorStop(0.75, nearSun ? "rgba(255,150,110,0.5)" : "rgba(150,62,118,0.35)");
      cg.addColorStop(1, nearSun ? "rgba(255,205,145,0.38)" : "rgba(95,42,100,0.22)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx2, cy, cwid, cht, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  /* ---------- build ---------- */

  function build(scene, st) {
    scene.fog = new THREE.FogExp2(0x46204f, 0.0040);

    var skyTex = buildSkyTexture();
    var skyGeo = new THREE.SphereGeometry(260, 24, 16);
    var skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false });
    var sky = new THREE.Mesh(skyGeo, skyMat);
    scene.add(sky);

    // PMREM environment from the sky — gives cars/characters real sunset reflections
    if (st.renderer) {
      try {
        var pmrem = new THREE.PMREMGenerator(st.renderer);
        var envScene = new THREE.Scene();
        envScene.add(new THREE.Mesh(skyGeo.clone(), skyMat.clone()));
        var envRT = pmrem.fromScene(envScene, 0.04, 1, 500);
        scene.environment = envRT.texture;
        pmrem.dispose();
      } catch (e) { /* env reflections are an enhancement only */ }
    }

    // Lighting: warm low sun + cool sky bounce + gentle amber ground bounce
    scene.add(new THREE.HemisphereLight(0xcf9ad8, 0x3a2b52, 0.55));
    var amb = new THREE.AmbientLight(0x30204a, 0.5);
    scene.add(amb);
    sun = new THREE.DirectionalLight(0xffb070, 1.35);
    sun.position.set(45, 42, -80);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 240;
    sun.shadow.camera.left = -60;
    sun.shadow.camera.right = 60;
    sun.shadow.camera.top = 60;
    sun.shadow.camera.bottom = -60;
    sun.shadow.bias = -0.0004;
    scene.add(sun);
    sunTarget = new THREE.Object3D();
    scene.add(sunTarget);
    sun.target = sunTarget;

    // Base ground so no void shows between strips
    var baseGround = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 460),
      new THREE.MeshStandardMaterial({ color: 0x241b30, roughness: 1.0 })
    );
    baseGround.rotation.x = -Math.PI / 2;
    baseGround.position.set(-40, -0.08, 0);
    baseGround.receiveShadow = true;
    scene.add(baseGround);

    // Road with asphalt texture
    var road = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 420),
      new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.92, metalness: 0.0 })
    );
    road.rotation.x = -Math.PI / 2;
    road.receiveShadow = true;
    scene.add(road);

    // Lane paint
    var lineMat = new THREE.MeshBasicMaterial({ color: 0xd9b63a });
    var lineGeo = new THREE.PlaneGeometry(0.18, 420);
    [-0.22, 0.22].forEach(function (lx) {
      var l = new THREE.Mesh(lineGeo, lineMat);
      l.rotation.x = -Math.PI / 2; l.position.set(lx, 0.02, 0); scene.add(l);
    });
    var dashMat = new THREE.MeshBasicMaterial({ color: 0xcfd2da });
    var dashGeo = new THREE.PlaneGeometry(0.18, 4);
    var cwGeo = new THREE.PlaneGeometry(1.4, 3.2);
    for (var z = -190; z <= 190; z += 10) {
      [-4.5, 4.5].forEach(function (dx) {
        var d = new THREE.Mesh(dashGeo, dashMat);
        d.rotation.x = -Math.PI / 2; d.position.set(dx, 0.02, z); scene.add(d);
      });
      if (z % 40 === 0) {
        for (var cx = -7.5; cx <= 7.5; cx += 2.5) {
          var cw = new THREE.Mesh(cwGeo, dashMat);
          cw.rotation.x = -Math.PI / 2; cw.position.set(cx, 0.025, z); scene.add(cw);
        }
      }
    }

    // Sidewalks with concrete slabs
    var swMat = new THREE.MeshStandardMaterial({ map: sidewalkTexture(), roughness: 0.95 });
    var swGeo = new THREE.BoxGeometry(8, 0.25, 420);
    [-13, 13].forEach(function (sx) {
      var sw = new THREE.Mesh(swGeo, swMat);
      sw.position.set(sx, 0.1, 0);
      sw.receiveShadow = true;
      scene.add(sw);
    });

    // Curb glow strip along ocean side promenade
    var promMat = new THREE.MeshStandardMaterial({ color: 0xcdb9d8, roughness: 0.9 });
    var prom = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 420), promMat);
    prom.position.set(17.6, 0.12, 0);
    prom.receiveShadow = true;
    scene.add(prom);

    // Beach & ocean
    var beach = new THREE.Mesh(
      new THREE.PlaneGeometry(45, 420),
      new THREE.MeshStandardMaterial({ map: sandTexture(), roughness: 1.0 })
    );
    beach.rotation.x = -Math.PI / 2;
    beach.position.set(39, -0.05, 0);
    beach.receiveShadow = true;
    scene.add(beach);

    var oceanGeo = new THREE.PlaneGeometry(180, 420, 40, 90);
    oceanGeo.rotateX(-Math.PI / 2);
    ocean = new THREE.Mesh(
      oceanGeo,
      new THREE.MeshPhongMaterial({
        color: 0x0d5f86,
        specular: 0xffc488,
        shininess: 120,
        reflectivity: 0.4
      })
    );
    ocean.position.set(145, -0.12, 0);
    scene.add(ocean);
    oceanBase = new Float32Array(oceanGeo.attributes.position.array);

    // Foam line where surf meets sand
    var foam = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 420),
      new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.55 })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(56, -0.04, 0);
    scene.add(foam);
    ocean.userData.foam = foam;

    // Art-deco strip: textured facades with lit windows + neon crowns
    var unitBox = new THREE.BoxGeometry(1, 1, 1);
    var tints = ["#c98ba4", "#7fb6c9", "#cfa98b", "#a391c9", "#8fb8ad"];
    var neonCols = [0xff3e8a, 0x38e0ff, 0xffbe0b, 0xc77dff];
    var neonMats = neonCols.map(function (c) {
      return new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.6, roughness: 0.4 });
    });
    var facades = tints.map(function (t) { return facadeCanvases(t, 0.42); });

    for (var bz = -180; bz <= 180; bz += 20) {
      var h = 12 + ((Math.abs(bz * 7) % 18));
      var bi = Math.abs(bz / 20) | 0;
      var fc = facades[bi % facades.length];
      var mapT = texFromCanvas(fc.day, true);
      var litT = texFromCanvas(fc.lit, true);
      mapT.repeat.set(1, Math.max(1, Math.round(h / 14)));
      litT.repeat.set(1, Math.max(1, Math.round(h / 14)));
      mapT.wrapS = mapT.wrapT = THREE.RepeatWrapping;
      litT.wrapS = litT.wrapT = THREE.RepeatWrapping;
      var bMat = new THREE.MeshStandardMaterial({
        map: mapT,
        emissiveMap: litT,
        emissive: 0xffffff,
        emissiveIntensity: 0.85,
        roughness: 0.82,
        metalness: 0.05
      });
      var b = new THREE.Mesh(unitBox, bMat);
      b.scale.set(14, h, 15);
      b.position.set(-25, h / 2, bz);
      b.castShadow = true;
      b.receiveShadow = true;
      scene.add(b);
      // rooftop block
      var roofMat = new THREE.MeshStandardMaterial({ color: 0x2c2440, roughness: 0.9 });
      var roof = new THREE.Mesh(unitBox, roofMat);
      roof.scale.set(6, 1.6, 7);
      roof.position.set(-25, h + 0.8, bz);
      roof.castShadow = true;
      scene.add(roof);
      // neon crown strip facing the street
      var neon = new THREE.Mesh(unitBox, neonMats[bi % neonMats.length]);
      neon.scale.set(0.4, 0.45, 14.4);
      neon.position.set(-17.9, h - 1.2, bz);
      scene.add(neon);
    }

    // Distant skyline silhouette behind the strip
    var skylineMat = new THREE.MeshBasicMaterial({ color: 0x1c1030 });
    for (var sz = -190; sz <= 190; sz += 16) {
      var sh = 22 + ((Math.abs(sz * 13) % 30));
      var sb = new THREE.Mesh(unitBox, skylineMat);
      sb.scale.set(12 + (Math.abs(sz) % 9), sh, 12);
      sb.position.set(-52 - (Math.abs(sz * 3) % 10), sh / 2, sz);
      scene.add(sb);
    }

    // Palm trees: curved trunks + arched frond blades, animated sway
    palms = [];
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4330, roughness: 0.95 });
    var frondMat = new THREE.MeshStandardMaterial({ color: 0x1f7a46, roughness: 0.8, side: THREE.DoubleSide });
    var trunkGeo = new THREE.CylinderGeometry(0.14, 0.26, 6.2, 7);
    // gentle lean baked into the trunk
    (function () {
      var p = trunkGeo.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var y = p.getY(i), t = (y + 3.1) / 6.2;
        p.setX(i, p.getX(i) + t * t * 0.5);
      }
      trunkGeo.computeVertexNormals();
    })();
    var frondGeo = new THREE.PlaneGeometry(0.46, 2.6, 1, 6);
    (function () {
      frondGeo.translate(0, 1.3, 0); // base of the blade at the origin (crown)
      var p = frondGeo.attributes.position;
      for (var i = 0; i < p.count; i++) {
        var t = p.getY(i) / 2.6;                   // 0 at base, 1 at tip
        p.setZ(i, Math.pow(t, 1.7) * 1.35);        // arch outward/down
        p.setY(i, p.getY(i) * (1 - t * 0.28));     // tip drops
        p.setX(i, p.getX(i) * (1 - t * 0.85));     // taper to a point
      }
      frondGeo.computeVertexNormals();
    })();
    for (var pz = -175; pz <= 175; pz += 18) {
      [-10.5, 10.5].forEach(function (px) {
        var g = new THREE.Group();
        var tr = new THREE.Mesh(trunkGeo, trunkMat);
        tr.position.y = 3.1;
        tr.castShadow = true;
        g.add(tr);
        var crown = new THREE.Group();
        crown.position.set(0.5, 6.25, 0);
        for (var k = 0; k < 8; k++) {
          var piv = new THREE.Group();
          piv.rotation.y = (k / 8) * Math.PI * 2 + (k % 2) * 0.22;
          var lf = new THREE.Mesh(frondGeo, frondMat);
          // tilt each blade outward (~30° above horizontal); alternates sag more
          lf.rotation.x = 1.0 + (k % 2) * 0.2;
          piv.add(lf);
          crown.add(piv);
        }
        crown.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
        g.add(crown);
        // coconut cluster
        var coco = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 5), trunkMat);
        coco.position.set(0.5, 6.1, 0.1);
        g.add(coco);
        g.position.set(px, 0.2, pz);
        g.rotation.y = (px + pz) * 0.37; // vary orientation
        scene.add(g);
        palms.push({ crown: crown, phase: (pz * 0.31 + px) });
      });
    }

    // Street lamps (emissive heads; sun does the lighting, lamps sell the dusk)
    var poleMat = new THREE.MeshStandardMaterial({ color: 0x39324a, roughness: 0.6, metalness: 0.6 });
    var lampMat = new THREE.MeshStandardMaterial({ color: 0xffe9b8, emissive: 0xffc96a, emissiveIntensity: 2.2 });
    var poleGeo = new THREE.CylinderGeometry(0.05, 0.08, 4.4, 6);
    var armGeo = new THREE.BoxGeometry(1.1, 0.06, 0.06);
    var headGeo = new THREE.SphereGeometry(0.14, 8, 6);
    for (var lz = -168; lz <= 168; lz += 42) {
      [-13.5, 13.5].forEach(function (lx) {
        var lg = new THREE.Group();
        var pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 2.2; pole.castShadow = true; lg.add(pole);
        var arm = new THREE.Mesh(armGeo, poleMat);
        arm.position.set(lx < 0 ? 0.5 : -0.5, 4.3, 0); lg.add(arm);
        var head = new THREE.Mesh(headGeo, lampMat);
        head.position.set(lx < 0 ? 1.0 : -1.0, 4.26, 0); lg.add(head);
        lg.position.set(lx, 0.2, lz);
        scene.add(lg);
      });
    }

    // Collectible golden rings (now reflective metal)
    st.rings = [];
    var rGeo = new THREE.TorusGeometry(0.85, 0.14, 12, 28);
    var rMat = new THREE.MeshStandardMaterial({
      color: 0xffd700, emissive: 0x8a5200, emissiveIntensity: 0.6,
      roughness: 0.18, metalness: 1.0
    });
    for (var rz = -140; rz <= 120; rz += 26) {
      var ring = new THREE.Mesh(rGeo, rMat);
      ring.position.set((rz % 52 === 0) ? 0 : (rz % 26 === 0 ? 4.5 : -4.5), 1.4, rz);
      ring.castShadow = true;
      scene.add(ring);
      st.rings.push({ mesh: ring, active: true });
    }
  }

  /* ---------- per-frame update ---------- */

  function update(dt, st) {
    var px = st.player.inVehicle ? st.player.inVehicle.mesh.position.x : st.player.x;
    var pz = st.player.inVehicle ? st.player.inVehicle.mesh.position.z : st.player.z;

    // keep the shadow frustum centred on the player
    if (sun && sunTarget) {
      sunTarget.position.set(px, 0, pz);
      sun.position.set(px + 45, 42, pz - 80);
      sunTarget.updateMatrixWorld();
    }

    // animated swell: two crossing sine waves + glint drift
    if (ocean && oceanBase) {
      var pos = ocean.geometry.attributes.position;
      var t = st.elapsed;
      for (var i = 0; i < pos.count; i++) {
        var ix = i * 3;
        var x0 = oceanBase[ix], z0 = oceanBase[ix + 2];
        pos.setY(i, Math.sin(x0 * 0.11 + t * 1.1) * 0.22 + Math.sin(z0 * 0.07 + t * 0.7 + x0 * 0.03) * 0.18);
      }
      pos.needsUpdate = true;
      ocean.geometry.computeVertexNormals();
      var foam = ocean.userData.foam;
      if (foam) {
        foam.position.x = 56 + Math.sin(t * 0.6) * 0.9;
        foam.material.opacity = 0.4 + Math.sin(t * 0.6) * 0.18;
      }
    }

    // palm sway
    for (var p = 0; p < palms.length; p++) {
      var pm = palms[p];
      pm.crown.rotation.z = Math.sin(st.elapsed * 1.1 + pm.phase) * 0.045;
      pm.crown.rotation.x = Math.cos(st.elapsed * 0.9 + pm.phase) * 0.035;
    }

    // ring spin & pickup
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
        window.showToast("+$250 Vice Ring!");
        setTimeout((function (ringObj) { return function () { ringObj.active = true; ringObj.mesh.visible = true; }; })(r), 12000);
      }
    }
  }

  return { build: build, update: update };
})();
