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
    t.colorSpace = THREE.SRGBColorSpace;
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
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /* ---------- shared materials ---------- */
  function ensureShared() {
    if (sm) return;
    sg = { wheels: {} };
    sm = {
      glass: new THREE.MeshStandardMaterial({ color: 0x0b1820, metalness: 0.3, roughness: 0.04, envMapIntensity: 0.9, transparent: true, opacity: 0.42, depthWrite: false }), // tinted glass: you see who sits inside
      tire: new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.96, envMapIntensity: 0.4 }),
      rim: new THREE.MeshStandardMaterial({ color: 0xc4c8cf, roughness: 0.22, metalness: 1.0 }),
      rimDark: new THREE.MeshStandardMaterial({ color: 0x3a3d44, roughness: 0.3, metalness: 0.9 }),
      disc: new THREE.MeshStandardMaterial({ color: 0x6a6a6e, roughness: 0.45, metalness: 0.8 }),
      chrome: new THREE.MeshStandardMaterial({ color: 0xe2e6ee, roughness: 0.08, metalness: 1.0 }),
      black: new THREE.MeshStandardMaterial({ color: 0x0f1013, roughness: 0.55 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.35, metalness: 0.2 }),
      liner: new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 1, side: THREE.DoubleSide }),
      headlight: new THREE.MeshPhysicalMaterial({ color: 0xeef3f8, emissive: 0xdfe8f2, emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.05, clearcoat: 1 }),
      drl: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 1.4 }),
      taillight: new THREE.MeshPhysicalMaterial({ color: 0x7a0c14, emissive: 0xb01822, emissiveIntensity: 0.55, roughness: 0.08, clearcoat: 1 }),
      indicator: new THREE.MeshStandardMaterial({ color: 0xd88a1a, emissive: 0x8a4a00, emissiveIntensity: 0.4, roughness: 0.2 }),
      red: new THREE.MeshStandardMaterial({ color: 0xff2244, emissive: 0xff2244, emissiveIntensity: 2.4 }),
      blue: new THREE.MeshStandardMaterial({ color: 0x2299ff, emissive: 0x2299ff, emissiveIntensity: 2.4 }),
      lensOff: new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.85 }),
      stripe: new THREE.MeshStandardMaterial({ map: policeStripeTexture(), roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }),
      plate: new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.5 }),
      seat: new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.9 }),
      cabin: new THREE.MeshStandardMaterial({ color: 0x302c29, roughness: 0.95 }),            // upholstery, door cards
      dash: new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.6 }),
      gauge: new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x3a8cc8, emissiveIntensity: 0.9, roughness: 0.3 }),
      shadow: new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.85 })
    };
  }

  /* Factory clear-coat paint: base metal flake under a glossy lacquer. */
  function paint(color, metallic) {
    var light = new THREE.Color(color).getHSL({}).l > 0.75;
    return new THREE.MeshPhysicalMaterial({
      color: color, metalness: metallic === undefined ? (light ? 0.1 : 0.45) : metallic,
      roughness: light ? 0.4 : 0.34, clearcoat: 0.8, clearcoatRoughness: 0.06, envMapIntensity: 0.8
    });
  }

  function contactShadowTexture() {
    var c = makeCanvas(128, 128), ctx = c.getContext("2d");
    var g = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
    g.addColorStop(0, "rgba(0,0,0,0.75)");
    g.addColorStop(0.55, "rgba(0,0,0,0.45)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  /* ---------- profile curves ---------- */
  // Catmull-Rom through [z, value] keys, clamped at the ends
  function curve(keys) {
    return function (z) {
      if (z <= keys[0][0]) return keys[0][1];
      var n = keys.length;
      if (z >= keys[n - 1][0]) return keys[n - 1][1];
      var i = 0;
      while (i < n - 2 && z > keys[i + 1][0]) i++;
      var p0 = keys[Math.max(0, i - 1)][1], p1 = keys[i][1], p2 = keys[i + 1][1], p3 = keys[Math.min(n - 1, i + 2)][1];
      var t = (z - keys[i][0]) / (keys[i + 1][0] - keys[i][0]), t2 = t * t, t3 = t2 * t;
      return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    };
  }

  function sgnPow(v, e) { return (v < 0 ? -1 : 1) * Math.pow(Math.abs(v), e); }

  /* Sweep a rounded cross-section along z. section(z) returns
     {b: bottom y, t: top y, wb: half-width at bottom, wt: half-width at
     top, n: squareness}. Closed with flat caps at both ends. */
  function loft(z0, z1, steps, section, ring) {
    ring = ring || 28;
    var pos = [], idx = [];
    for (var s = 0; s <= steps; s++) {
      // denser stations near the ends, where the shape turns fastest
      var u = s / steps, z = z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(u * Math.PI));
      var c = section(z), cy = (c.b + c.t) / 2, hh = (c.t - c.b) / 2, e = 2 / (c.n || 5);
      for (var r = 0; r <= ring; r++) {
        // seam at the bottom, where nobody looks
        var a = -Math.PI / 2 + (r / ring) * Math.PI * 2;
        var y = cy + hh * sgnPow(Math.sin(a), e);
        var k = (y - c.b) / Math.max(1e-4, c.t - c.b);
        var w = c.wb + (c.wt - c.wb) * k;
        pos.push(w * sgnPow(Math.cos(a), e), y, z);
      }
    }
    var R = ring + 1;
    for (var s2 = 0; s2 < steps; s2++) for (var r2 = 0; r2 < ring; r2++) {
      var a0 = s2 * R + r2, b0 = a0 + R;
      idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
    }
    // end caps
    [0, steps].forEach(function (s3, end) {
      var base = s3 * R, cyc = 0, ccx = 0, czz = pos[base * 3 + 2];
      for (var r3 = 0; r3 < ring; r3++) cyc += pos[(base + r3) * 3 + 1];
      cyc /= ring;
      var ci = pos.length / 3;
      pos.push(ccx, cyc, czz);
      for (var r4 = 0; r4 < ring; r4++) {
        if (end) idx.push(ci, base + r4, base + r4 + 1);
        else idx.push(ci, base + r4 + 1, base + r4);
      }
    });
    var g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function mesh(geo, mat, parent, shadow) {
    var m = new THREE.Mesh(geo, mat);
    if (shadow !== false) m.castShadow = true;
    parent.add(m);
    return m;
  }

  /* A slim box from p to q (pillars, struts). */
  // sink: shift the slab down by half its depth, so its upper edge (not its middle) runs from p to q
  function strut(p, q, w, d, mat, parent, sink) {
    var a = new THREE.Vector3().fromArray(p), b = new THREE.Vector3().fromArray(q);
    var len = a.distanceTo(b);
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, len, d), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    var dir = b.sub(a).normalize(), xa = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1));
    if (xa.lengthSq() < 1e-6) m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    else {
      xa.normalize(); var za = new THREE.Vector3().crossVectors(xa, dir);
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xa, dir, za));
      if (sink) m.position.addScaledVector(za, (za.y > 0 ? -1 : 1) * d / 2);
    }
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  function blob(mat, parent, x, y, z, sx, sy, sz) {
    if (!sg.blob) sg.blob = new THREE.SphereGeometry(1, 16, 10);
    var m = new THREE.Mesh(sg.blob, mat);
    m.position.set(x, y, z); m.scale.set(sx, sy, sz);
    parent.add(m);
    return m;
  }

  /* ---------- wheels: lathe-turned tyre, 5-spoke alloy, brake disc ---------- */
  function wheelParts(R, width) {
    var key = R + ":" + width;
    if (sg.wheels[key]) return sg.wheels[key];
    var rimR = R * 0.64, pts = [], i;
    // tyre cross-section: tread band with rounded shoulders and sidewalls
    for (i = 0; i <= 12; i++) {
      var a = -Math.PI / 2 + (i / 12) * Math.PI;
      pts.push(new THREE.Vector2(R - 0.035 + Math.cos(a) * 0.035, Math.sin(a) * width / 2 * 0.98));
    }
    var tread = pts.slice();
    var lathe = [new THREE.Vector2(rimR, -width / 2 * 0.9)].concat(tread, [new THREE.Vector2(rimR, width / 2 * 0.9)]);
    var tire = new THREE.LatheGeometry(lathe, 32);
    tire.rotateZ(Math.PI / 2);
    var barrel = new THREE.CylinderGeometry(rimR, rimR, width * 0.8, 24, 1, true);
    barrel.rotateZ(Math.PI / 2);
    var face = new THREE.CylinderGeometry(rimR * 0.98, rimR * 0.98, 0.02, 24);
    face.rotateZ(Math.PI / 2);
    var hub = new THREE.CylinderGeometry(rimR * 0.24, rimR * 0.26, 0.05, 12);
    hub.rotateZ(Math.PI / 2);
    var spoke = new THREE.BoxGeometry(0.035, rimR * 0.78, rimR * 0.2);
    spoke.translate(0, rimR * 0.5, 0);
    var disc = new THREE.CylinderGeometry(rimR * 0.82, rimR * 0.82, 0.025, 20);
    disc.rotateZ(Math.PI / 2);
    sg.wheels[key] = { tire: tire, barrel: barrel, face: face, hub: hub, spoke: spoke, disc: disc, rimR: rimR, width: width };
    return sg.wheels[key];
  }

  function makeWheel(R, width, side, rimMat) {
    var p = wheelParts(R, width), w = new THREE.Group();
    var out = side * width * 0.36;
    mesh(p.tire, sm.tire, w);
    mesh(p.barrel, sm.disc, w, false);
    var disc = mesh(p.disc, sm.disc, w, false); disc.position.x = -side * 0.02;
    var face = mesh(p.face, sm.black, w, false); face.position.x = out - side * 0.03; // dark gaps between spokes
    for (var i = 0; i < 5; i++) {
      var sp = mesh(p.spoke, rimMat || sm.rim, w, false);
      sp.position.x = out;
      sp.rotation.x = (i / 5) * Math.PI * 2;
    }
    var hub = mesh(p.hub, rimMat || sm.rim, w, false); hub.position.x = out + side * 0.01;
    return w;
  }

  function addWheels(g, spec) {
    var wheels = [];
    spec.axles.forEach(function (az) {
      [-1, 1].forEach(function (side) {
        var w = makeWheel(spec.R, spec.tireW, side, spec.rimMat);
        w.position.set(side * (spec.track), spec.R, az);
        g.add(w);
        wheels.push(w);
      });
      // dark arch liner so nobody sees through the wheel well
      var lin = new THREE.Mesh(new THREE.CylinderGeometry(spec.R + 0.05, spec.R + 0.05, spec.W * 2 - 0.1, 16, 1, true, -Math.PI / 2, Math.PI), sm.liner);
      lin.rotation.z = Math.PI / 2;
      lin.position.set(0, spec.R, az);
      g.add(lin);
    });
    g.userData.wheels = wheels;
  }

  /* ---------- body styles ---------- */
  var STYLES = {
    sedan: {
      L: 4.55, W: 0.9, R: 0.33, tireW: 0.22, axles: [1.38, -1.32],
      top: [[-2.27, 0.6], [-2.2, 0.86], [-1.95, 0.97], [-1.35, 1.0], [0.9, 0.98], [1.6, 0.9], [2.1, 0.79], [2.27, 0.58]],
      bot: [[-2.27, 0.38], [-1.95, 0.27], [1.95, 0.27], [2.27, 0.38]],
      wid: [[-2.27, 0.76], [-2.0, 0.87], [-1.3, 0.9], [1.3, 0.9], [2.0, 0.85], [2.27, 0.7]],
      gA: 0.9, gC: -1.45,
      roof: [[-1.45, 0.99], [-1.05, 1.28], [-0.6, 1.41], [0.0, 1.43], [0.3, 1.39], [0.9, 0.99]],
      bPillar: -0.25, lampY: 0.78
    },
    hatch: {
      L: 3.95, W: 0.86, R: 0.31, tireW: 0.2, axles: [1.24, -1.22],
      top: [[-1.97, 0.62], [-1.92, 0.94], [-1.75, 1.0], [0.85, 0.98], [1.4, 0.9], [1.85, 0.78], [1.97, 0.58]],
      bot: [[-1.97, 0.38], [-1.7, 0.26], [1.7, 0.26], [1.97, 0.38]],
      wid: [[-1.97, 0.78], [-1.7, 0.85], [1.2, 0.86], [1.75, 0.8], [1.97, 0.68]],
      gA: 0.85, gC: -1.82,
      roof: [[-1.82, 1.0], [-1.74, 1.4], [-1.45, 1.5], [0.15, 1.52], [0.42, 1.46], [0.85, 0.99]],
      bPillar: -0.4, lampY: 0.8
    },
    suv: {
      L: 4.45, W: 0.93, R: 0.37, tireW: 0.25, axles: [1.4, -1.36],
      top: [[-2.22, 0.74], [-2.18, 1.05], [-1.95, 1.12], [0.95, 1.12], [1.5, 1.08], [2.08, 0.99], [2.22, 0.72]],
      bot: [[-2.22, 0.48], [-1.95, 0.37], [1.95, 0.37], [2.22, 0.48]],
      wid: [[-2.22, 0.86], [-2.0, 0.92], [1.6, 0.93], [2.05, 0.9], [2.22, 0.8]],
      gA: 0.95, gC: -2.02, n: 6,
      roof: [[-2.02, 1.13], [-1.98, 1.7], [-1.7, 1.8], [0.3, 1.82], [0.58, 1.75], [0.95, 1.13]],
      bPillar: -0.45, lampY: 0.92
    }
  };

  /* Build a modern car of the given body style. opts: {paint, roofMat,
     rimMat}. Faces +z; wheels in userData.wheels. */
  function makeCar(bodyMat, kind, opts) {
    ensureShared();
    opts = opts || {};
    var S = STYLES[kind] || STYLES.sedan;
    var g = new THREE.Group();
    var top = curve(S.top), bot = curve(S.bot), wid = curve(S.wid), roof = curve(S.roof);
    var R = S.R, track = S.W - S.tireW * 0.5 - 0.035;
    var arch = R + 0.06;
    function archBottom(z) {
      var b = bot(z);
      S.axles.forEach(function (az) {
        var d = Math.abs(z - az);
        if (d < arch) b = Math.max(b, R + Math.sqrt(arch * arch - d * d) * 0.98);
      });
      return b;
    }
    // lower body: bumpers, wings, doors, bonnet and boot as one shell
    var body = loft(-S.L / 2, S.L / 2, 72, function (z) {
      var w = wid(z);
      return { b: archBottom(z), t: top(z), wb: w * 0.96, wt: w * 0.94, n: S.n || 5 };
    });
    mesh(body, bodyMat, g);

    // greenhouse: tumblehome glass from the belt line to the roof
    var gl = loft(S.gC, S.gA, 40, function (z) {
      var w = wid(z), t = roof(z), b = top(z) - 0.04;
      return { b: b, t: Math.max(t, b + 0.02), wb: w * 0.9, wt: w * 0.66, n: 4 };
    }, 24);
    mesh(gl, sm.glass, g);

    // roof panel and pillars in body colour
    var rA = S.gA - (S.gA - S.roof[S.roof.length - 2][0]) * 0.95, rC = S.roof[1][0] + 0.06;
    var roofMat = opts.roofMat || bodyMat;
    var rp = loft(rC, rA, 24, function (z) {
      var w = wid(z), t = roof(z);
      return { b: t - 0.075, t: t + 0.014, wb: w * 0.7, wt: w * 0.63, n: 4 };
    }, 24);
    mesh(rp, roofMat, g);
    g.userData.roofMesh = rp;
    [-1, 1].forEach(function (sd) {
      var zA = S.gA - 0.02, zR = S.roof[S.roof.length - 2][0];
      // A pillar along the windscreen edge
      strut([sd * wid(zA) * 0.89, top(zA) - 0.02, zA], [sd * wid(zR) * 0.67, roof(zR) - 0.02, zR], 0.07, 0.06, roofMat, g);
      // B pillar
      var zb = S.bPillar;
      strut([sd * wid(zb) * 0.905, top(zb) - 0.02, zb], [sd * wid(zb) * 0.665, roof(zb) - 0.04, zb], 0.05, 0.1, sm.trim, g);
      // C pillar: wide panel at the rear of the glasshouse
      var zc0 = S.gC + 0.05, zc1 = S.roof[1][0] + 0.12;
      strut([sd * wid(zc0) * 0.9, top(zc0) - 0.01, zc0 + 0.06], [sd * wid(zc1) * 0.67, roof(zc1) - 0.03, zc1], 0.05, 0.22, roofMat, g, true);
      // mirrors on stalks at the A pillar base
      blob(bodyMat, g, sd * (wid(zA) + 0.09), top(zA) + 0.1, zA - 0.15, 0.1, 0.065, 0.075).castShadow = true;
      blob(sm.black, g, sd * (wid(zA) + 0.02), top(zA) + 0.06, zA - 0.12, 0.05, 0.02, 0.04);
      // door handles
      [S.bPillar + 0.55, S.bPillar - 0.6].forEach(function (hz) {
        if (hz > S.gC + 0.15) blob(sm.chrome, g, sd * (wid(hz) * 0.955 + 0.012), top(hz) - 0.1, hz, 0.012, 0.018, 0.09);
      });
    });

    // lights: headlamp lenses with LED strip, wraparound tail lamps
    var zF = S.L / 2, zB = -S.L / 2, ly = S.lampY;
    [-1, 1].forEach(function (sd) {
      var wf = wid(zF - 0.12);
      blob(sm.headlight, g, sd * (wf - 0.2), ly, zF - 0.13, 0.22, 0.065, 0.13);
      blob(sm.drl, g, sd * (wf - 0.2), ly - 0.045, zF - 0.075, 0.18, 0.012, 0.06);
      blob(sm.indicator, g, sd * (wf - 0.03), ly, zF - 0.2, 0.04, 0.04, 0.09);
      var wr = wid(zB + 0.12);
      blob(sm.taillight, g, sd * (wr - 0.15), top(zB + 0.12) - 0.1, zB + 0.1, 0.22, 0.07, 0.1);
    });
    blob(sm.taillight, g, 0, top(zB + 0.08) - 0.1, zB + 0.06, wid(zB) * 0.6, 0.018, 0.04); // light bar
    // grille and lower intake
    blob(sm.trim, g, 0, ly - 0.05, zF - 0.03, wid(zF) * 0.48, 0.09, 0.05);
    blob(sm.chrome, g, 0, ly + 0.035, zF - 0.02, wid(zF) * 0.48, 0.008, 0.04);
    blob(sm.black, g, 0, 0.4, zF - 0.04, wid(zF) * 0.62, 0.07, 0.05);
    // number plates
    if (!sg.plate) sg.plate = new THREE.PlaneGeometry(0.52, 0.12);
    var pf = new THREE.Mesh(sg.plate, sm.plate); pf.position.set(0, 0.5, zF + 0.012); g.add(pf);
    var pr = new THREE.Mesh(sg.plate, sm.plate); pr.position.set(0, top(zB) - 0.2, zB - 0.012); pr.rotation.y = Math.PI; g.add(pr);

    addWheels(g, { axles: S.axles, R: R, tireW: S.tireW, track: track, W: S.W, rimMat: opts.rimMat });
    groundShadow(g, S.W * 2.3, S.L * 1.08);
    g.userData.radius = 1.5;
    g.userData.style = S;
    g.userData.prof = { top: top, wid: wid, roof: roof };
    // the cabin, seen through the glass. The lower body is a closed shell, so everything is built
    // above its top: upholstery over it, seats and headrests, the dashboard with lit dials, a
    // right-hand-drive steering wheel, the console and gear lever, door sills, the mirror.
    var zc = (S.gA + S.gC) / 2, fl = bot(zc) + 0.05;
    var lid = -1; for (var zz = S.gC; zz <= S.gA; zz += 0.1) lid = Math.max(lid, top(zz));
    lid += 0.006;
    var cl = S.gA - S.gC, wi = wid(zc) * 0.86;
    function box(mat, x, y, z, sx, sy, sz, rx) {
      if (!sg.box) sg.box = new THREE.BoxGeometry(1, 1, 1);
      var m = new THREE.Mesh(sg.box, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz);
      if (rx) m.rotation.x = rx;
      g.add(m); return m;
    }
    box(sm.cabin, 0, lid, zc, wi * 2, 0.012, cl * 0.98);                               // seat cushions, floor in the dark
    [-1, 1].forEach(function (sd) { box(sm.cabin, sd * wi * 0.97, lid + 0.03, zc, 0.06, 0.06, cl * 0.92); });   // door sills, armrests
    var zf = S.bPillar + 0.12, zr = Math.max(S.gC + 0.35, S.bPillar - 0.72), wx = wid(zc) * 0.4;
    var roofAt = function (z) { return roof(Math.max(S.gC, Math.min(S.gA, z))); };
    // front seats: backrest and headrest behind each hip
    [-1, 1].forEach(function (sd) {
      var zb = zf - 0.27, ht = Math.min(0.26, roofAt(zb) - lid - 0.2);
      box(sm.seat, sd * wx, lid + ht / 2, zb, 0.46, ht, 0.1, -0.18);
      box(sm.seat, sd * wx, lid + ht + 0.08, zb - 0.03, 0.24, 0.13, 0.08, -0.1);
    });
    // rear bench
    var zbr = zr - 0.27, hr = Math.max(0.06, Math.min(0.2, roofAt(zbr) - lid - 0.16));
    box(sm.seat, 0, lid + hr / 2, zbr, wi * 1.75, hr, 0.1, -0.2);
    [-1, 1].forEach(function (sd) { box(sm.seat, sd * wx, lid + hr + 0.06, zbr - 0.03, 0.22, 0.1, 0.07); });
    // dashboard under the windscreen
    var zg = S.gA; while (zg > S.gA - 0.8 && roof(zg) - lid < 0.2) zg -= 0.02;          // where the glass clears the dash
    var zd = zg - 0.17;
    box(sm.dash, 0, lid + 0.06, zd, wid(zd) * 1.5, 0.12, 0.3);
    box(sm.dash, -wx, lid + 0.14, zd - 0.08, 0.34, 0.07, 0.16);                       // instrument hood
    [-0.08, 0.08].forEach(function (dx) {
      if (!sg.dial) sg.dial = new THREE.CircleGeometry(0.045, 20);
      var d = new THREE.Mesh(sg.dial, sm.gauge); d.position.set(-wx + dx, lid + 0.13, zd - 0.161); d.rotation.y = Math.PI; g.add(d);
    });
    box(sm.gauge, 0, lid + 0.1, zd - 0.155, 0.2, 0.08, 0.01);                       // centre screen
    box(sm.dash, 0, lid + 0.03, (zd + zf) / 2 - 0.05, 0.16, 0.06, zd - zf);          // console between the seats
    blob(sm.chrome, g, 0, lid + 0.1, zf + 0.3, 0.025, 0.025, 0.025);                 // gear knob
    box(sm.dash, 0, lid + 0.05, zf + 0.3, 0.012, 0.09, 0.012);
    // steering wheel on the right (India drives on the left)
    if (!sg.wheelRing) { sg.wheelRing = new THREE.TorusGeometry(0.17, 0.02, 8, 28); sg.hub = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16); }
    var sw = new THREE.Group(); sw.position.set(-wx, lid + 0.07, Math.min(zf + 0.42, zd - 0.24)); sw.rotation.x = -0.5; g.add(sw);
    sw.add(new THREE.Mesh(sg.wheelRing, sm.dash));
    var hub = new THREE.Mesh(sg.hub, sm.dash); hub.rotation.x = Math.PI / 2; sw.add(hub);
    [0, 2.1, -2.1].forEach(function (a) { var sp = new THREE.Mesh(sg.box, sm.dash); sp.scale.set(0.015, 0.15, 0.015); sp.position.set(Math.sin(a) * 0.09, -Math.cos(a) * 0.09, 0); sp.rotation.z = -a; sw.add(sp); });
    // rear-view mirror under the roof at the top of the windscreen
    var zm = S.gA - (S.gA - S.roof[S.roof.length - 2][0]) * 0.85;
    box(sm.dash, 0, roof(zm) - 0.1, zm - 0.04, 0.22, 0.06, 0.02);
    // seats for the people: y is the hip, f the floor their feet rest on (inside the shell)
    var sy = fl + 0.14; fl -= 0.08;
    g.userData.driverSeat = { x: -wx, y: sy, z: zf, f: fl };
    g.userData.seats = [{ x: wx, y: sy, z: zf, f: fl }, { x: -wx, y: sy, z: zr, f: fl }, { x: wx, y: sy, z: zr, f: fl }];
    return g;
  }

  function groundShadow(g, w, l) {
    var sh = new THREE.Mesh(new THREE.PlaneGeometry(w, l), sm.shadow);
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.02;
    sh.renderOrder = -1;
    g.add(sh);
  }

  /* Mumbai police SUV: white body, blue/red POLICE band, roof lightbar,
     push bar. */
  function makePoliceSUV() {
    ensureShared();
    var g = makeCar(paint(0xf1f2ef), "suv", { rimMat: sm.rimDark });
    var S = g.userData.style, P = g.userData.prof;
    if (!sg.stripe) sg.stripe = new THREE.PlaneGeometry(3.3, 0.26);
    [-1, 1].forEach(function (sd) {
      var st = new THREE.Mesh(sg.stripe, sm.stripe);
      st.position.set(sd * (P.wid(0) * 0.955 + 0.012), 0.86, -0.1);
      st.rotation.y = sd * Math.PI / 2;
      g.add(st);
    });
    var ry = P.roof(-0.4);
    var bar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.28), sm.black);
    bar.position.set(0, ry + 0.06, -0.4); g.add(bar);
    var lbGeo = new THREE.BoxGeometry(0.5, 0.11, 0.24);
    var lb1 = new THREE.Mesh(lbGeo, sm.red); lb1.position.set(-0.27, ry + 0.14, -0.4); g.add(lb1);
    var lb2 = new THREE.Mesh(lbGeo, sm.blue); lb2.position.set(0.27, ry + 0.14, -0.4); g.add(lb2);
    var lbOff = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 0.22), sm.lensOff); lbOff.position.set(0, ry + 0.14, -0.4); g.add(lbOff);
    g.userData.lb1 = lb1; g.userData.lb2 = lb2;
    // push bar
    var zf = S.L / 2 + 0.08;
    strut([-0.55, 0.42, zf], [-0.55, 0.92, zf], 0.05, 0.05, sm.trim, g);
    strut([0.55, 0.42, zf], [0.55, 0.92, zf], 0.05, 0.05, sm.trim, g);
    strut([-0.6, 0.9, zf], [0.6, 0.9, zf], 0.05, 0.05, sm.trim, g);
    strut([-0.6, 0.55, zf], [0.6, 0.55, zf], 0.05, 0.05, sm.trim, g);
    return g;
  }

  /* Kaali-peeli: black hatch with a canary-yellow roof and TAXI lamp. */
  function makeTaxi() {
    ensureShared();
    var yellow = paint(0xe8b818, 0.2);
    var g = makeCar(paint(0x111214, 0.45), "hatch", { roofMat: yellow });
    var P = g.userData.prof;
    var sign = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.2), new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0x8a6a10, emissiveIntensity: 0.4 }));
    sign.position.set(0, P.roof(-0.3) + 0.08, -0.3);
    g.add(sign);
    return g;
  }

  /* Auto-rickshaw: black lower tub, yellow canopy, three wheels. */
  function makeAuto() {
    ensureShared();
    var g = new THREE.Group();
    var yellow = paint(0xe0ad10, 0.1);
    var black = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.6, envMapIntensity: 0.5 });
    // tub: narrow nose widening to the passenger bench
    var w = curve([[-1.25, 0.62], [-0.6, 0.66], [0.4, 0.6], [1.0, 0.36], [1.3, 0.3]]);
    var t = curve([[-1.25, 0.78], [-0.5, 0.82], [0.6, 0.85], [1.1, 1.0], [1.3, 0.95]]);
    mesh(loft(-1.25, 1.3, 40, function (z) { return { b: 0.28, t: t(z), wb: w(z) * 0.95, wt: w(z), n: 4 }; }), black, g);
    // canopy: rounded hood over the cab
    var cw = curve([[-1.25, 0.66], [0.0, 0.7], [0.9, 0.62]]);
    var ct = curve([[-1.25, 1.62], [-0.8, 1.78], [0.4, 1.8], [0.95, 1.66]]);
    mesh(loft(-1.25, 0.95, 30, function (z) { return { b: ct(z) - 0.2, t: ct(z), wb: cw(z), wt: cw(z) * 0.86, n: 3 }; }), yellow, g);
    // windscreen, posts, bench
    var ws = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.62), sm.glass);
    ws.position.set(0, 1.32, 0.95); ws.rotation.x = -0.2; g.add(ws);
    [[-0.62, -1.15], [0.62, -1.15], [-0.55, 0.9], [0.55, 0.9]].forEach(function (p) {
      strut([p[0], 0.8, p[1]], [p[0], p[0] < 0 && p[1] > 0 ? 1.62 : 1.64, p[1]], 0.04, 0.04, black, g);
    });
    var bench = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.5), sm.seat); bench.position.set(0, 0.86, -0.7); g.add(bench);
    var back = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.5, 0.1), sm.seat); back.position.set(0, 1.12, -1.0); g.add(back);
    blob(sm.headlight, g, 0, 0.95, 1.31, 0.09, 0.09, 0.05);
    blob(sm.taillight, g, -0.5, 0.7, -1.26, 0.06, 0.05, 0.03);
    blob(sm.taillight, g, 0.5, 0.7, -1.26, 0.06, 0.05, 0.03);
    var wheels = [];
    [[0, 1.05, 0], [-0.62, -0.75, -1], [0.62, -0.75, 1]].forEach(function (p) {
      var wh = makeWheel(0.22, 0.12, p[2] || 1, sm.rimDark);
      wh.position.set(p[0], 0.22, p[1]); g.add(wh); wheels.push(wh);
    });
    g.userData.wheels = wheels;
    groundShadow(g, 1.9, 3.0);
    g.userData.radius = 1.1;
    return g;
  }

  /* Red city bus (BEST-style): boxy shell, dark window band, cream belt. */
  function makeBus() {
    ensureShared();
    var g = new THREE.Group();
    // fleet enamel, not showroom lacquer
    var red = new THREE.MeshStandardMaterial({ color: 0x7a140e, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.55 });
    var cream = new THREE.MeshStandardMaterial({ color: 0xe0d8c2, roughness: 0.55 });
    var L = 10.2;
    mesh(loft(-L / 2, L / 2, 30, function (z) {
      var e = Math.min(1, (L / 2 - Math.abs(z)) / 0.35);
      return { b: 0.4, t: 3.05 - (1 - e) * 0.25, wb: 1.2 - (1 - e) * 0.08, wt: 1.17 - (1 - e) * 0.12, n: 9 };
    }), red, g);
    // cream belt line, then separate glass panes set into the red sides
    mesh(loft(-L / 2 + 0.05, L / 2 + 0.02, 20, function () { return { b: 1.55, t: 1.68, wb: 1.222, wt: 1.222, n: 10 }; }), cream, g, false);
    var pane = new THREE.PlaneGeometry(1.0, 0.86);
    for (var z = -L / 2 + 0.75; z < L / 2 - 0.6; z += 1.12) {
      [-1, 1].forEach(function (sd) {
        if (sd < 0 && Math.abs(z - 3.4) < 0.7) return; // door
        var p = new THREE.Mesh(pane, sm.glass);
        p.position.set(sd * 1.207, 2.2, z);
        p.rotation.y = sd * Math.PI / 2;
        g.add(p);
      });
    }
    var ws = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.2), sm.glass);
    ws.position.set(0, 2.15, L / 2 + 0.005); g.add(ws);
    var rw = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.7), sm.glass);
    rw.position.set(0, 2.3, -L / 2 - 0.005); rw.rotation.y = Math.PI; g.add(rw);
    // door (dark glass panel, kerb side)
    var door = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.2), sm.glass);
    door.position.set(-1.207, 1.5, 3.4); door.rotation.y = -Math.PI / 2; g.add(door);
    [-1, 1].forEach(function (sd) {
      blob(sm.headlight, g, sd * 0.85, 0.85, L / 2 - 0.01, 0.16, 0.09, 0.04);
      blob(sm.taillight, g, sd * 0.95, 0.95, -L / 2 + 0.01, 0.1, 0.14, 0.04);
    });
    addWheels(g, { axles: [3.0, -2.9], R: 0.5, tireW: 0.3, track: 1.02, W: 1.2, rimMat: sm.rimDark });
    groundShadow(g, 2.9, 11);
    g.userData.radius = 2.6;
    return g;
  }

  /* Fewer draw calls: a car is ~40 small parts (≈75 draws with its wheels). The parts that never
     move on their own are merged into one mesh per material; each wheel the same, inside its own
     group (it still turns). `keep` (police light bars) stay as they are. ~75 → ~20 draws a car. */
  function mergeStatic(g, keep) {
    var U = THREE.BufferGeometryUtils; if (!U || !U.mergeGeometries) return g;
    var skip = new Set(keep || []);
    (g.userData.wheels || []).forEach(function (w) { skip.add(w); mergeInto(w, w, new Set()); });
    mergeInto(g, g, skip);
    return g;
  }
  function mergeInto(root, scope, skip) {
    var buckets = {}, inv = new THREE.Matrix4();
    root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
    (function walk(o) {
      o.children.slice().forEach(function (c) {
        if (skip.has(c)) return;
        if (c.isMesh && !c.isSkinnedMesh && !c.isInstancedMesh && c.parent === root && c.children.length === 0 && !Array.isArray(c.material) && c.visible) {
          var m = c.material, k = m.uuid + "|" + c.castShadow + "|" + c.receiveShadow + "|" + c.renderOrder;
          (buckets[k] || (buckets[k] = [])).push(c);
        } else if (c.isGroup && c.parent === root && !skip.has(c)) { /* nested groups stay */ }
      });
    })(root);
    Object.keys(buckets).forEach(function (k) {
      var list = buckets[k]; if (list.length < 2) return;
      var geos = list.map(function (c) {
        var src = c.geometry, gg = new THREE.BufferGeometry();
        ["position", "normal", "uv"].forEach(function (a) { if (src.attributes[a]) gg.setAttribute(a, src.attributes[a].clone()); });
        if (!gg.attributes.normal) gg.computeVertexNormals();
        if (!gg.attributes.uv) gg.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(gg.attributes.position.count * 2), 2));
        if (src.index) gg.setIndex(src.index.clone());
        else { var n = gg.attributes.position.count, ix = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (var i = 0; i < n; i++) ix[i] = i; gg.setIndex(new THREE.BufferAttribute(ix, 1)); }
        gg.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld));
        return gg;
      });
      var merged = THREE.BufferGeometryUtils.mergeGeometries(geos, false); geos.forEach(function (x) { x.dispose(); });
      if (!merged) return;
      var first = list[0], mm = new THREE.Mesh(merged, first.material);
      mm.castShadow = first.castShadow; mm.receiveShadow = first.receiveShadow; mm.renderOrder = first.renderOrder;
      list.forEach(function (c) { root.remove(c); });
      root.add(mm);
    });
  }

  function build(scene, st) {
    ensureShared();
    st.cars = []; st.police = [];
    // common Indian road mix: lots of white & silver, one red hatch, grey SUV
    var fleet = [
      { mk: function () { return makeCar(paint(0xeef0f2), "sedan"); }, enter: true, desc: "white sedan" },
      { mk: function () { return makeCar(paint(0xa9adb3), "suv"); }, enter: true, desc: "silver SUV" },
      { mk: makeTaxi, enter: true, desc: "black-and-yellow taxi" },
      { mk: function () { return makeCar(paint(0x7c0f0c, 0.3), "hatch"); }, enter: true, desc: "red hatchback" },
      { mk: function () { return makeCar(paint(0x22303f), "suv"); }, enter: true, desc: "dark blue SUV" },
      { mk: makeBus, enter: true, bus: true, desc: "city bus" },
      { mk: makeBus, enter: true, bus: true, desc: "city bus" },
      { mk: makeBus, enter: true, bus: true, desc: "city bus" },
      { mk: function () { return makeCar(paint(0xc9c4b8), "hatch"); }, enter: true, desc: "beige hatchback" },
      { mk: function () { return makeCar(paint(0x2b2c30), "sedan"); }, enter: true, desc: "black sedan" }
    ];
    for (var i = 0; i < fleet.length; i++) {
      var lane = i % 2 === 0 ? (i % 4 === 0 ? -6.3 : -2.2) : (i % 4 === 1 ? 6.3 : 2.2);
      var m = mergeStatic(fleet[i].mk());
      m.position.set(lane, 0, -100 + i * 28);
      if (fleet[i].bus && LVS.GlbVehicles) LVS.GlbVehicles.dress(m, "bus");      // the user's bus model (js/04c-glbvehicles.js)
      m.rotation.y = lane < 0 ? 0 : Math.PI;
      scene.add(m);
      st.cars.push({
        mesh: m, lane: lane, isPlayer: false, isPolice: false, desc: fleet[i].desc || "auto-rickshaw",
        enterable: fleet[i].enter, radius: m.userData.radius || 1.5,
        speed: (lane < 0 ? 1 : -1) * (fleet[i].bus ? 7 : fleet[i].slow ? 6.5 : 9.5),
        cruise: (fleet[i].bus ? 7 : fleet[i].slow ? 6.5 : 9.5),
        yaw: lane < 0 ? 0 : Math.PI
      });
    }
    for (var p = 0; p < 2; p++) {
      var pm = makePoliceSUV(); mergeStatic(pm, [pm.userData.lb1, pm.userData.lb2]);
      pm.position.set(p === 0 ? -6.3 : 6.3, 0, -140 + p * 260);
      if (LVS.GlbVehicles) LVS.GlbVehicles.dress(pm, "police");                   // the Mumbai Police jeep model
      scene.add(pm);
      st.police.push({ mesh: pm, speed: 0, yaw: 0, isPolice: true, radius: 1.5, desc: "police jeep" });
    }
    // police helicopter
    var box = new THREE.BoxGeometry(1, 1, 1);
    var hg = new THREE.Group();
    var hBody = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), paint(0xf0f2f4));
    hBody.scale.set(0.85, 0.75, 2.0); hBody.castShadow = true; hg.add(hBody);
    var hGlass = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), sm.glass);
    hGlass.scale.set(0.7, 0.55, 0.9); hGlass.position.set(0, 0.15, 1.2); hg.add(hGlass);
    var hStripe = new THREE.Mesh(box, sm.stripe);
    hStripe.scale.set(1.72, 0.26, 2.2); hStripe.position.y = -0.1; hg.add(hStripe);
    var hTail = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.22, 3.0, 10), paint(0xf0f2f4));
    hTail.rotation.x = Math.PI / 2; hTail.position.set(0, 0.25, -3.1); hg.add(hTail);
    var fin = new THREE.Mesh(box, paint(0xf0f2f4)); fin.scale.set(0.06, 0.7, 0.4); fin.position.set(0, 0.55, -4.5); hg.add(fin);
    [-0.6, 0.6].forEach(function (sx) {
      var sk = new THREE.Mesh(box, sm.trim); sk.scale.set(0.06, 0.06, 2.6); sk.position.set(sx, -0.95, 0.1); hg.add(sk);
    });
    var mast = new THREE.Mesh(box, sm.trim); mast.scale.set(0.12, 0.35, 0.12); mast.position.y = 0.85; hg.add(mast);
    var rotor = new THREE.Mesh(box, sm.black);
    rotor.scale.set(9.0, 0.04, 0.22); rotor.position.y = 1.03; hg.add(rotor);
    hg.position.set(0, 24, -60); hg.visible = false;
    scene.add(hg);
    st.heli = { mesh: hg, rotor: rotor };
  }

  /* 🎫 BOARD: ride as a passenger (🚗 ENTER VEHICLE takes the wheel). Near a bus at its stop, an
     auto with its driver, or the end of the ferry's pier while her door is down. */
  function boardTarget(st) {
    var p = st.player; if (p.inVehicle || p.swim || p.ferry || st.instructor) return null;
    var bus = LVS.Traffic && LVS.Traffic.busNear ? LVS.Traffic.busNear() : null;
    if (bus) return { kind: "bus", label: "🎫 BOARD BUS · ₹" + (LVS.Traffic.BUS_FARE || 15) };
    var fs = LVS.Ferry && LVS.Ferry.boardSpot ? LVS.Ferry.boardSpot(p.x, p.z) : null;
    if (fs) return { kind: "ferry", spot: fs, label: "🎫 BOARD FERRY · ₹" + LVS.Ferry.FARE };
    var au = null;
    if (LVS.Autos && LVS.Autos.list) LVS.Autos.list().forEach(function (a) {
      if (au || !a.driver || a.job || a.car.isPlayer || (a.state !== "idle" && a.state !== "cruise")) return;
      var m = a.car.mesh.position; if (Math.hypot(m.x - p.x, m.z - p.z) < 6) au = a;
    });
    if (au) return { kind: "auto", auto: au, label: "🎫 BOARD AUTO" };
    return null;
  }
  function boardVehicle(st) {
    var t = boardTarget(st);
    if (!t) { if (window.showToast) window.showToast("🎫 Nothing to board here: stand by a bus at its stop, an auto with its driver, or the end of the ferry pier when she's in", 3200); return false; }
    if (t.kind === "bus") return LVS.Traffic.tryBus(st);
    if (t.kind === "ferry") return LVS.Ferry.board(st, st.player, t.spot.x, t.spot.z);
    if (t.kind === "auto") { LVS.Autos.toggleUI(true); if (window.showToast) window.showToast("🛺 " + (t.auto.driver.first || "The driver") + " nods: where to? Pick it in the list", 3000); return true; }
    return false;
  }
  var boardT = 0, boardHint = null;
  function boardUI(st, dt) {
    boardT -= dt; if (boardT > 0) return; boardT = 0.25;
    var b = LVS.State.$("btn-board"); if (!b) return;
    var t = st.appMode === "game" ? boardTarget(st) : null;
    b.style.display = t ? "block" : "none";
    if (t && b.textContent !== t.label) b.textContent = t.label;
    var touch = LVS.State.$("touch-controls"), hidden = !touch || touch.style.display === "none";
    if (t && hidden && boardHint !== t.kind && window.showToast) window.showToast("Press H to board" + (t.kind === "bus" ? " the bus" : t.kind === "ferry" ? " the ferry" : " the auto") + " · F to take the wheel", 2600);
    boardHint = t ? t.kind : null;
  }
  function toggleEnterExit(st) {
    if (st.player.inVehicle && LVS.Traffic && LVS.Traffic.leaving(st)) return;    // a bus passenger: off at a stop (js/04d-traffic.js)
    if (!st.player.inVehicle && st.player.ferry && LVS.Ferry && LVS.Ferry.helm(st)) return;   // on the ferry's deck: ⚓ the wheel (js/03n-ferry.js)
    if (st.player.inVehicle) {
      var v = st.player.inVehicle;
      v.isPlayer = false; st.player.inVehicle = null;
      if (v.onExit) try { v.onExit(v); } catch (e) {}
      if (v.onFerry && LVS.Ferry) {            // aboard the ferry: out onto her deck (js/03n-ferry.js)
        LVS.Ferry.stepOut(st, v);
        var bcf = LVS.State.$("btn-car"); if (bcf) bcf.textContent = "🚗 ENTER VEHICLE";
        var spf = LVS.State.$("speed-pill"); if (spf) spf.style.display = "none";
        return;
      }
      if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("car", "{you} got out of the " + v.desc, v.mesh.position.x, v.mesh.position.z, { r: 18 });
      var vp = v.mesh.position, ex = null, I = LVS.Islands;
      // step out to the side (whichever side has ground to stand on)
      [[-Math.cos(v.yaw) * 1.6, Math.sin(v.yaw) * 1.6], [Math.cos(v.yaw) * 1.6, -Math.sin(v.yaw) * 1.6], [-2.4, 0], [2.4, 0], [0, 0]].some(function (o) {
        var x = vp.x + o[0], z = vp.z + o[1];
        if (I && !I.stand(x, z)) return false;
        ex = LVS.Physics.resolveCircle(I ? x : Math.max(-150, Math.min(54, x)), I ? z : Math.max(-195, Math.min(195, z)), 0.4);
        return true;
      });
      if (!ex) ex = { x: vp.x, z: vp.z };                  // nowhere dry beside it: out where it stands
      st.player.x = ex.x; st.player.z = ex.z; st.player.y = LVS.Physics.groundY(ex.x, ex.z);
      if (st.player.root) st.player.root.visible = true;
      var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚗 ENTER VEHICLE";
      var sp = LVS.State.$("speed-pill"); if (sp) sp.style.display = "none";
      return;
    }
    var best = null, bestD = 36;
    st.cars.concat(st.police || []).forEach(function (c) {
      // free to take, or someone at the wheel you'll pull out: a traffic car, bus or police jeep, an auto
      var driven = c.auto && LVS.Autos && LVS.Autos.list().some(function (a) { return a.car === c && a.driver; });
      if ((!c.enterable && !driven) || c.onFerry || (st.player.riding && st.player.riding.auto && st.player.riding.auto.car === c)) return;
      var dx = c.mesh.position.x - st.player.x, dz = c.mesh.position.z - st.player.z;
      var d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = c; }
    });
    if (!best) { window.showToast("Walk closer to a vehicle!"); return; }
    if ((best.traffic || best.auto) && LVS.Traffic) LVS.Traffic.jack(best);   // someone at the wheel: you pull them out (js/04d-traffic.js)
    best.isPlayer = true; best.speed = 0; best.steer = 0;
    if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("car", "{you} got into the " + best.desc + " and took it", best.mesh.position.x, best.mesh.position.z, { r: 18 });
    st.player.inVehicle = best;
    if (st.player.root) st.player.root.visible = false;
    var bc2 = LVS.State.$("btn-car"); if (bc2) bc2.textContent = "🚪 EXIT VEHICLE";
    var sp2 = LVS.State.$("speed-pill"); if (sp2) sp2.style.display = "block";
    LVS.Audio.click();
  }

  /* Move a vehicle with world collision: front+rear probe circles slide
     along buildings/walls; heavy correction scrubs speed. */
  function moveWithCollision(c, dt) {
    var m = c.mesh, f = footprint(c), sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
    var nx = m.position.x + sy * c.speed * dt;
    var nz = m.position.z + cy * c.speed * dt;
    // the body is a row of circles, nose to tail: a trunk, a post or a wall corner stops whichever part meets it
    var w = Math.max(0.55, f.hx * 0.95), reach = Math.max(0, f.hz - w), hit = false;
    var probes = [f.cz + reach, f.cz + reach * 0.5, f.cz, f.cz - reach * 0.5, f.cz - reach];
    for (var pass = 0; pass < 2; pass++) {
      for (var k = 0; k < probes.length; k++) {
        var px = nx + sy * probes[k], pz = nz + cy * probes[k];
        var r = LVS.Physics.resolveCircle(px, pz, w);
        if (r.hit) { hit = true; nx += r.x - px; nz += r.z - pz; }
      }
    }
    if (hit) {
      // head-on into a trunk, a post or a wall: it stops dead (a little bounce), it doesn't squeeze round it;
      // a glancing blow scrapes along
      var mx = sy * c.speed * dt, mz = cy * c.speed * dt, px0 = nx - m.position.x - mx, pz0 = nz - m.position.z - mz;
      var pl = Math.hypot(px0, pz0), dir = c.speed >= 0 ? 1 : -1;
      if (pl > 1e-4 && -(px0 * sy + pz0 * cy) * dir > 0.6 * pl) {
        if (Math.abs(c.speed) > 6 && LVS.Audio && LVS.Audio.click) try { LVS.Audio.click(); } catch (e) {}
        nx = m.position.x + px0 * 0.5; nz = m.position.z + pz0 * 0.5; c.speed *= -0.15;
      } else c.speed *= Math.pow(0.02, dt); // scrub speed on contact
    }
    m.position.x = nx;
    m.position.z = nz;
  }

  /* where a driven vehicle may go: the city's roads (not the beach), the
     outskirts, the sea link and the islands (js/03d-islands.js); it follows
     the ground and tilts with the slope. The whole body has to fit: every
     corner on ground it can stand on (not over a bridge rail, into a wall
     or out over the water), and no slope steeper than a road could take */
  var MAX_GRADE = 0.62;      // about 32°: steeper than that, the tyres spin and it rolls back
  function islandGround(x, z) {
    var I = LVS.Islands;
    if (!I || !I.ground || (z > -211 && x < 55)) return null;
    return I.ground(x, z);
  }
  function corners(c, x, z) {
    var f = footprint(c), sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), out = [];
    [[-1, 1], [1, 1], [-1, -1], [1, -1], [0, 1], [0, -1]].forEach(function (q) {
      var lx = q[0] * f.hx, lz = f.cz + q[1] * f.hz;
      out.push([x + lx * cy + lz * sy, z - lx * sy + lz * cy]);
    });
    return out;
  }
  function bodyFits(c, x, z, y) {
    var I = LVS.Islands;
    if (!I || !I.stand) return true;
    var cs = corners(c, x, z);
    for (var k = 0; k < cs.length; k++) if (!I.stand(cs[k][0], cs[k][1], y, 1.2)) return false;
    return true;
  }
  function gradeOk(ox, oz, x, z) {
    var g0 = islandGround(ox, oz), g1 = islandGround(x, z);
    if (g0 === null || g1 === null) return true;
    var d = Math.hypot(x - ox, z - oz);
    return d < 1e-4 || (g1 - g0) / d <= MAX_GRADE;
  }
  function carStep(c, ox, oz, dt) {
    var m = c.mesh.position, I = LVS.Islands;
    if (c.sunk) { sinkStep(c, dt); return; }
    if (I) {
      var tx = m.x, tz = m.z;
      var s = I.step(ox, oz, tx, tz, m.y, 0.7);
      // the body as a whole, and the hill: only where it was fitting already (never trap a car that's somehow half in)
      if ((s.x !== ox || s.z !== oz) && bodyFits(c, ox, oz, m.y)) {
        var ok = function (x, z) { return bodyFits(c, x, z, m.y) && gradeOk(ox, oz, x, z); };
        if (!ok(s.x, s.z)) {
          if (s.x !== ox && ok(s.x, oz)) s = { x: s.x, z: oz, ok: false };
          else if (s.z !== oz && ok(ox, s.z)) s = { x: ox, z: s.z, ok: false };
          else s = { x: ox, z: oz, ok: false };
        }
      } else if (!gradeOk(ox, oz, s.x, s.z)) s = { x: ox, z: oz, ok: false };
      // off the shore at speed: it goes in, and a car is no boat
      if (!s.ok && Math.abs(c.speed) > 3 && I.sea && I.sea(tx, tz) && !(tz > -211 && tx < 56)) s = { x: tx, z: tz, ok: true };
      if (!s.ok) c.speed *= Math.pow(0.05, dt);
      m.x = s.x; m.z = s.z;
      if (m.z > -195 && m.z < 195 && m.x < 56) m.x = Math.max(-150, Math.min(15, m.x));   // the city strip: off the beach. Beyond it the islands' ground decides (I.step)
    } else { m.x = Math.max(-150, Math.min(15, m.x)); m.z = Math.max(-195, Math.min(195, m.z)); }
    var dw = waterDepth(m.x, m.z);
    if (dw > 0.55) { startSink(c, dw); sinkStep(c, dt); return; }
    if (dw > 0.15) c.speed *= Math.pow(0.25, dt);          // fording a shallow stream: the water drags at it
    settle(c, dt);
  }

  /* water: a lake, a river or the sea over this spot, and how deep (0 = dry) */
  function waterDepth(x, z) {
    var W = LVS.Water, I = LVS.Islands;
    if (!W || !W.surfaceAt || !I || (z > -211 && x < 56)) return 0;
    if (I.onBridge && I.onBridge(x, z)) return 0;
    if (LVS.Ferry && LVS.Ferry.pierY && LVS.Ferry.pierY(x, z) !== null) return 0;
    var ws = W.surfaceAt(x, z); if (ws === null) return 0;
    var g = I.ground ? I.ground(x, z) : null;
    if (g === null) return 3;                                   // open sea: no bottom to speak of
    return Math.max(0, ws - g);
  }
  /* a land vehicle in deep water floods and goes down: whoever is at the wheel gets out and swims */
  function startSink(c, depth) {
    if (c.sunk) return;
    var W = LVS.Water, m = c.mesh.position, ws = W.surfaceAt(m.x, m.z) || 0;
    var g = LVS.Islands.ground ? LVS.Islands.ground(m.x, m.z) : null;
    c.sunk = { t: 0, surf: ws, bed: g === null ? ws - 3.2 : Math.max(g, ws - 3.2), roll: (Math.random() - 0.5) * 0.5, out: false };
    c.speed *= 0.3; c.enterable0 = c.enterable; c.enterable = false;
    if (LVS.Swim && LVS.Swim.splash) try { LVS.Swim.splash(m.x, m.z, 0.9); } catch (e) {}
    var st = LVS.State.state;
    if (st && st.player.inVehicle === c && window.showToast) window.showToast("🌊 The " + (c.desc || "car") + " is in the water and filling fast — get out!", 3200);
    if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("water", "the " + (c.desc || "car") + " went into the water and sank", m.x, m.z, { r: 40 });
  }
  function sinkStep(c, dt) {
    var S = c.sunk, m = c.mesh.position;
    S.t += dt;
    c.speed *= Math.pow(0.02, dt);
    m.x += Math.sin(c.yaw) * c.speed * dt; m.z += Math.cos(c.yaw) * c.speed * dt;
    // floats a moment, nose drops as the engine floods, then down to the bottom
    var k = Math.min(1, S.t / 4.5), want = S.t < 1.2 ? S.surf - 0.6 : S.surf - 0.6 + (S.bed - S.surf + 0.6) * Math.min(1, (S.t - 1.2) / 3.3);
    m.y += (want - m.y) * Math.min(1, dt * 3);
    c.mesh.rotation.order = "YXZ";
    c.mesh.rotation.x += (0.32 * k - c.mesh.rotation.x) * Math.min(1, dt * 2);
    c.mesh.rotation.z += (S.roll * k - c.mesh.rotation.z) * Math.min(1, dt * 2);
    var st = LVS.State.state;
    if (!S.out && S.t > 1.4 && st && st.player.inVehicle === c) {
      S.out = true;
      bailOut(st, c);
    }
  }
  function bailOut(st, c) {
    var p = st.player, m = c.mesh.position;
    c.isPlayer = false; p.inVehicle = null;
    if (c.onExit) try { c.onExit(c); } catch (e) {}
    var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚗 ENTER VEHICLE";
    var sp = LVS.State.$("speed-pill"); if (sp) sp.style.display = "none";
    if (p.root) p.root.visible = true;
    var sx = m.x - Math.cos(c.yaw) * 1.4, sz = m.z + Math.sin(c.yaw) * 1.4;
    if (LVS.Swim && LVS.Swim.isSea && LVS.Swim.isSea(sx, sz) && LVS.Swim.wade(st, p, sx, sz)) { if (window.showToast) window.showToast("🏊 Out through the window — swim for it!", 3000); return; }
    // a lake or a river: you scramble out and wade to the bank
    var L = LVS.Swim && LVS.Swim.nearestLand ? LVS.Swim.nearestLand(sx, sz) : { x: sx, z: sz };
    p.x = L.x; p.z = L.z; p.y = LVS.Physics.groundY(L.x, L.z); p.vy = 0;
    if (window.showToast) window.showToast("🌊 You got out through the window and waded to the bank, soaked", 3200);
  }

  function settle(c, dt) {
    if (c.sunk) { sinkStep(c, dt); return; }
    var m = c.mesh.position, PH = LVS.Physics, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    var gy = PH.groundY(m.x, m.z, 0, m.y), gf = PH.groundY(m.x + fx * 1.2, m.z + fz * 1.2, 0, m.y), gb = PH.groundY(m.x - fx * 1.2, m.z - fz * 1.2, 0, m.y);
    m.y += (Math.max(gy, (gf + gb) / 2) - m.y) * Math.min(1, dt * 12);
    // a wheelbase reads the slope; a kerb, a bank or a ledge under one end never tips it on its nose
    var pitch = Math.max(-0.3, Math.min(0.3, Math.atan2(gb - gf, 2.4)));
    c.mesh.rotation.x += (pitch - c.mesh.rotation.x) * Math.min(1, dt * 8);
    c.mesh.rotation.order = "YXZ";
  }

  // how each kind handles: pull (m/s²), top speed, brakes, reverse, wheelbase, full lock
  var HANDLING = {
    car: { acc: 9, top: 34, brk: 11, rev: 8, wb: 2.6, lock: 0.6 },
    police: { acc: 9, top: 37, brk: 12, rev: 9, wb: 2.8, lock: 0.58 },
    auto: { acc: 4.2, top: 19, brk: 8, rev: 5, wb: 1.9, lock: 0.65 },
    bus: { acc: 2.8, top: 25, brk: 7, rev: 4, wb: 5.6, lock: 0.62 },
    truck: { acc: 3.2, top: 27, brk: 7.5, rev: 4, wb: 4.8, lock: 0.6 }
  };
  function handlingOf(c) {
    if (c.auto) return HANDLING.auto;
    if (c.isPolice) return HANDLING.police;
    if (/bus/i.test(c.desc || "")) return HANDLING.bus;
    if (c.siren || /truck|engine|lorry/i.test(c.desc || "")) return HANDLING.truck;
    return HANDLING.car;
  }
  // you at the wheel: ⛽ GAS and 🛑 BRAKE (the two big buttons, or W / S, Space brakes too),
  // the stick or A / D only steers. Weight, grip and brakes by the kind of vehicle.
  function driveMine(c, dt, st) {
    var playerSpeeding = false, H = handlingOf(c);
    var gas = st.gas || st.keys["KeyW"] || st.keys["ArrowUp"] ? 1 : 0;
    var brk = st.brake || st.keys["KeyS"] || st.keys["ArrowDown"] || st.keys["Space"] ? 1 : 0;
    var turn = Math.max(-1, Math.min(1, (st.keys["KeyA"] || st.keys["ArrowLeft"] ? 1 : 0) - (st.keys["KeyD"] || st.keys["ArrowRight"] ? 1 : 0) - st.joyX));
    var v = c.speed || 0;
    if (gas) {
      if (v < -0.3) v = Math.min(0, v + H.brk * dt);                                 // rolling back: stop first
      else v += H.acc * Math.max(0, 1 - Math.pow(Math.max(0, v) / H.top, 2)) * dt;   // the engine pulls less as it nears top speed
    }
    if (brk) {
      if (v > 0.25) v = Math.max(0, v - H.brk * dt);                                  // braking
      else if (!gas) v = Math.max(-H.rev, v - H.acc * 0.55 * dt);                     // stopped, still holding: reverse
    }
    if (!gas && !brk) v -= Math.sign(v) * Math.min(Math.abs(v), (0.9 + 0.0016 * v * v) * dt);   // coasting: rolling and air drag
    v -= v * Math.abs(v) * 0.0006 * dt;                                                 // air drag at speed
    c.speed = Math.max(-H.rev, Math.min(H.top, v));
    // steering: the wheel turns over a moment, full lock at walking pace, less and less as it goes faster
    var want = turn * H.lock / (1 + Math.pow(Math.abs(c.speed) / 13, 2));
    c.steer = (c.steer || 0) + (want - (c.steer || 0)) * Math.min(1, dt * 5);
    c.yaw += c.speed / H.wb * Math.tan(c.steer) * dt;
    c.mesh.rotation.y = c.yaw;
    var ox = c.mesh.position.x, oz = c.mesh.position.z;
    moveWithCollision(c, dt);
    carStep(c, ox, oz, dt);
    st.player.x = c.mesh.position.x; st.player.z = c.mesh.position.z; st.player.yaw = c.yaw;
    var sp = LVS.State.$("speed-pill"); if (sp) sp.textContent = Math.round(Math.abs(c.speed) * 2.5) + " KMPH";
    if (Math.abs(c.speed) > 22) {
      playerSpeeding = true;
      if (LVS.Brain && LVS.Brain.note && !(c.noteT > st.elapsed)) { c.noteT = st.elapsed + 8; LVS.Brain.note("car", "the " + c.desc + " came racing past at " + Math.round(Math.abs(c.speed) * 2.5) + " km/h, {you} driving", c.mesh.position.x, c.mesh.position.z, { r: 28 }); }
      if (st.wanted < 3) {
        st.wantedTimer += dt;
        if (st.wantedTimer > 3.5) { st.wanted = Math.min(3, st.wanted + 1); st.wantedTimer = 0; }
      }
    }
    return playerSpeeding;
  }

  function update(dt, st) {
    boardUI(st, dt);
    var px = st.player.inVehicle ? st.player.inVehicle.mesh.position.x : st.player.x;
    var pz = st.player.inVehicle ? st.player.inVehicle.mesh.position.z : st.player.z;
    var playerSpeeding = false;

    st.cars.forEach(function (c) {
      if (c.onFerry) return;          // carried across the bay (js/03n-ferry.js)
      if (c.sunk && !c.isPlayer) { sinkStep(c, dt); return; }   // gone down in the water
      if (c.isPlayer) {
        if (driveMine(c, dt, st)) playerSpeeding = true;
      } else if (c.parked) {                         // parked (a World Studio vehicle, js/11d-worldstudio.js): stays put till you take it
        c.speed = 0;
      } else if (!c.auto && !c.traffic) {           // (the autos drive themselves: js/04b-autos.js; owned cars and buses: js/04d-traffic.js)
        // NPC traffic: cruise in lane, brake behind anything ahead
        var ahead = c.speed >= 0 ? 1 : -1;
        var lookZ = c.mesh.position.z + ahead * (c.radius + 5.5);
        var blocked = false;
        // player (on foot or driving) ahead in my lane?
        if (!st.instructor && Math.abs(px - c.lane) < 1.6 && (lookZ - pz) * ahead > -6 && Math.abs(lookZ - pz) < 7) blocked = true;
        // people crossing in my lane (drivers see them late, so near misses happen)
        if (!blocked && st.peds) {
          for (var q = 0; q < st.peds.length; q++) {
            var pq = st.peds[q];
            if (pq.off) continue;
            if (Math.abs(pq.x - c.mesh.position.x) > 1.5) continue;
            var pg = (pq.z - c.mesh.position.z) * ahead;
            if (pg > 0 && pg < c.radius + 4.5) { blocked = true; break; }
          }
        }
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
      // a fire engine's beacons flash while it's out
      if (c.siren && c.mesh.userData.lb1) { var fl = Math.floor(st.elapsed * 6) % 2 === 0; c.mesh.userData.lb1.visible = c.isPlayer && fl; c.mesh.userData.lb2.visible = c.isPlayer && !fl; }
      // wheel spin
      var ws = c.mesh.userData.wheels;
      if (ws) for (var wi = 0; wi < ws.length; wi++) ws[wi].rotation.x += c.speed * dt * (ws[wi].userData.k || 1.6);
    });

    // wanted level cools down when behaving
    if (st.wanted > 0 && !playerSpeeding) {
      st.wantedTimer -= dt;
      if (st.wantedTimer < -12) { st.wanted--; st.wantedTimer = 0; }
    }

    var starsEl = LVS.State.$("stars-pill");
    if (starsEl) starsEl.textContent = "★★★★★".slice(0, st.wanted) + "☆☆☆☆☆".slice(st.wanted);
    st.police.forEach(function (p) {
      if (p.sunk && !p.isPlayer) { sinkStep(p, dt); return; }
      if (p.isPlayer) { if (driveMine(p, dt, st)) playerSpeeding = true; return; }      // you took it (js/04d-traffic.js)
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
      if (pws && st.wanted > 0) for (var wj = 0; wj < pws.length; wj++) pws[wj].rotation.x += (p.speed || 0) * dt * (pws[wj].userData.k || 1.6);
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

  /* A vehicle's real footprint: an oriented box measured once from its model. pushOut moves a
     walker's circle (x, z, r) out of every car, bus, auto and police jeep (js/12-main.js). */
  function footprint(c) {
    var now = performance.now();
    if (c._fp && now - c._fp.t < 1000) return c._fp;
    var nk = 0; c.mesh.traverse(function () { nk++; });                    // a GLB body that loads later: measure again
    if (c._fp && c._fp.n === nk) { c._fp.t = now; return c._fp; }
    var m = c.mesh, q = m.quaternion.clone(), ps = m.position.clone();
    m.quaternion.identity(); m.position.set(0, 0, 0); m.updateMatrixWorld(true);
    var bb = new THREE.Box3();
    m.traverse(function (o) { if (o.isMesh && o.visible && o.geometry && !(o.material && o.material.transparent && o.material.opacity < 0.6 && !o.material.depthWrite)) bb.expandByObject(o); });
    m.quaternion.copy(q); m.position.copy(ps); m.updateMatrixWorld(true);
    if (bb.isEmpty()) bb.set(new THREE.Vector3(-0.9, 0, -2.2), new THREE.Vector3(0.9, 1.5, 2.2));
    var sc = m.scale.x || 1;
    c._fp = { hx: Math.min(1.6, (bb.max.x - bb.min.x) / 2 * 0.92), hz: (bb.max.z - bb.min.z) / 2 * 0.95, cx: (bb.max.x + bb.min.x) / 2, cz: (bb.max.z + bb.min.z) / 2, sc: sc, n: nk, t: now };
    return c._fp;
  }
  // how far a circle (x, z, r) is inside vehicle c's footprint, and which way out: { nx, nz, pen } or null
  function boxHit(c, x, z, r) {
    var m = c.mesh.position, dx = x - m.x, dz = z - m.z;
    if (dx * dx + dz * dz > 64) return null;
    var f = footprint(c), yw = c.mesh.rotation.y, cy = Math.cos(yw), sy = Math.sin(yw);
    var lx = dx * cy - dz * sy - f.cx, lz = dx * sy + dz * cy - f.cz;          // in its own frame, nose along +z
    var ex = f.hx + r - Math.abs(lx), ez = f.hz + r - Math.abs(lz);
    if (ex <= 0 || ez <= 0) return null;
    var ax = 0, az = 0, pen;
    if (ex < ez) { ax = lx < 0 ? -1 : 1; pen = ex; } else { az = lz < 0 ? -1 : 1; pen = ez; }
    return { nx: ax * cy + az * sy, nz: -ax * sy + az * cy, pen: pen };
  }
  return { boardVehicle: boardVehicle, boardTarget: boardTarget, boxHit: boxHit, footprint: footprint, build: build, update: update, toggleEnterExit: toggleEnterExit, settle: settle, carStep: carStep, waterDepth: waterDepth, sunk: function (c) { return !!(c && c.sunk); }, ensureShared: function () { ensureShared(); return sm; }, makeWheel: function (R, w, side) { ensureShared(); return makeWheel(R, w, side, sm.rimDark); }, makeAuto: makeAuto, groundShadow: groundShadow };
})();
