LVS.MoCapStudio = (function () {
  var $ = LVS.State.$, on = LVS.State.on;
  var CAM_MODES = ["Auto", "Front", "Side ←", "Side →", "Back"];

  function makePreset(name) {
    var frames = [];
    for (var i = 0; i < 36; i++) {
      var p = (i / 36) * Math.PI * 2, s = Math.sin(p), c = Math.cos(p);
      if (name === "swagger") frames.push({ hipsY: Math.abs(s) * 0.04, spineY: -s * 0.16, thLX: s * 0.48, shLX: Math.max(0, -c * 0.5), thRX: -s * 0.48, shRX: Math.max(0, c * 0.5), uArmLX: -s * 0.4, uArmRX: s * 0.4, fArmLX: -0.35, fArmRX: -0.35 });
      else if (name === "boxer") frames.push({ hipsY: Math.abs(s) * 0.03, spineY: 0.3, uArmLX: -1.1 + s * 0.25, fArmLX: -1.4, uArmRX: -1.1 - s * 0.25, fArmRX: -1.4, thLX: -0.2, shLX: 0.3, thRX: 0.15, shRX: 0.25 });
      else if (name === "victory") frames.push({ hipsY: Math.abs(s) * 0.07, spineY: s * 0.3, uArmLX: -2.2 + s * 0.2, uArmLZ: 0.4, uArmRX: -2.2 - s * 0.2, uArmRZ: -0.4, thLX: s * 0.25, thRX: -s * 0.25 });
      else frames.push({ hipsY: 0.02, spineX: -0.08, uArmLX: -0.25, uArmLZ: 0.35, fArmLX: -1.1, uArmRX: -0.25, uArmRZ: -0.35, fArmRX: -1.1 });
    }
    return { frames: frames, duration: 1.2, loop: true, speed: 1.0 };
  }

  // captures are kept on this device, so a reload doesn't lose them
  function keep() {
    try {
      var c = LVS.State.state.mocapClips, o = {};
      Object.keys(c).forEach(function (k) { if (c[k] && c[k].frames) o[k] = c[k]; });
      localStorage.setItem("lvs-mocap-clips", JSON.stringify(o));
    } catch (e) { if (window.showToast) window.showToast("Couldn't keep the capture: storage full"); }
  }

  function create() {
    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x160c2e);
    scene.add(new THREE.HemisphereLight(0xf6eeff, 0x3b2d5e, 0.58 * Math.PI));
    var dlKey = new THREE.DirectionalLight(0xfff4ea, 1.05 * Math.PI); scene.add(dlKey);
    var dlFill = new THREE.DirectionalLight(0xffdfd0, 0.45 * Math.PI); scene.add(dlFill);
    var dlRim = new THREE.DirectionalLight(0x6be4ff, 0.55 * Math.PI); scene.add(dlRim);

    var floorDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.68, 48),
      new THREE.MeshStandardMaterial({ color: 0x221642, roughness: 0.85, metalness: 0.08 })
    );
    floorDisc.rotation.x = -Math.PI / 2; scene.add(floorDisc);
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.50, 0.54, 44), new THREE.MeshBasicMaterial({ color: 0x5ce1ff, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; scene.add(ring);
    var grid = new THREE.GridHelper(3.2, 10, 0x38e0ff, 0x2a1b54); grid.position.y = -0.004; scene.add(grid);

    var camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
    var slot = "walk", returnMode = "game", nav = null;
    var camIdx = 0, mirror = false, loop = true, speed = 1.0, trimS = 0, trimE = 1;
    var previewRig = null, charH = 1.75, charMidY = 0.88, playT = 0;
    var poseLandmarker = null;

    function updateMcCamera() {
      var stg = $("mocap-stage"); if (!stg) return;
      var w = Math.max(100, stg.clientWidth), h = Math.max(100, stg.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      var fovR = camera.fov * Math.PI / 180;
      var dist = fitDist() / nav.zoom;
      var rad = nav.yaw * Math.PI / 180;
      LVS.StudioNav.aim(camera, nav, charMidY, dist);
      var rKey = rad + 32 * Math.PI / 180, rFill = rad - 48 * Math.PI / 180, rRim = rad + Math.PI;
      dlKey.position.set(Math.sin(rKey) * 4.2, 3.6, Math.cos(rKey) * 4.2);
      dlFill.position.set(Math.sin(rFill) * 3.6, 1.5, Math.cos(rFill) * 3.6);
      dlRim.position.set(Math.sin(rRim) * 3.8, 2.8, Math.cos(rRim) * 3.8);
      var dEl = $("mc-deg");
      if (dEl) dEl.textContent = Math.round(((nav.yaw % 360) + 360) % 360) + "°" + (Math.abs(nav.pitch) > 1 ? " " + (nav.pitch > 0 ? "↓" : "↑") + Math.round(Math.abs(nav.pitch)) + "°" : "");
    }
    function fitDist() {
      var fovR = camera.fov * Math.PI / 180;
      var distV = (charH * 0.62) / Math.tan(fovR / 2);
      var distH = (charH * 0.42) / (Math.tan(fovR / 2) * camera.aspect);
      return Math.max(distV, distH);
    }
    // half the visible width/height at the character, for zoom-to-cursor and pan
    function halfExtents(z) {
      var hh = (fitDist() / z) * Math.tan(camera.fov * Math.PI / 360);
      return { w: hh * camera.aspect, h: hh };
    }

    function release() {
      if (previewRig) { scene.remove(previewRig.root); LVS.Character.disposeObject(previewRig.root); previewRig = null; }
    }

    function loadPreviewRig() {
      release();
      var p = LVS.State.state.player;
      if (p.customSrc && p.joints) {
        previewRig = LVS.AutoRigger.buildRiggedCharacter(p.customSrc, p.joints, p.extraBones, p.coreImpact, p.flipped, p.coreEdits);
        previewRig.ownNative = previewRig.native; previewRig.native = null;   // preview the recorded clips, not the model's own (🎞 actions borrow it back)
      } else {
        previewRig = LVS.Character.createDefaultHero();
      }
      scene.add(previewRig.root);
      previewRig.root.updateMatrixWorld(true);
      var box = new THREE.Box3().setFromObject(previewRig.root);
      var sz = new THREE.Vector3(); box.getSize(sz);
      charH = Math.max(0.8, sz.y);
      charMidY = box.min.y + charH * 0.5;
      floorDisc.position.y = box.min.y;
      ring.position.y = box.min.y + 0.005;
      grid.position.y = box.min.y - 0.004;
      requestAnimationFrame(updateMcCamera);
    }

    /* Video landmarks -> rig clip.
       Works in the walker's own body frame (built from their hips), so
       it doesn't matter where the camera stood: straight-on, side or
       three-quarter. Every bone is measured relative to its parent:
       hips (yaw, roll, sway, bounce) -> spine/chest (lean, counter-twist,
       tilt) -> arms; hips -> thighs (forward/back AND across, so a
       catwalk's crossing steps survive) -> knees. */
    var CAP_FPS = 20;
    function retargetLandmarks(samples) {
      if (!samples.length) return null;
      var V = THREE.Vector3, PAIRS = [[11, 12], [13, 14], [15, 16], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32], [7, 8], [1, 4], [2, 5], [3, 6], [9, 10], [17, 18], [19, 20], [21, 22]];
      // optional mirror: swap the person's left and right
      var frames = samples.map(function (s) {
        var w = s.world.map(function (p) { return new V(mirror ? -p.x : p.x, p.y, p.z || 0); });
        var im = s.image.map(function (p) { return { x: mirror ? 1 - p.x : p.x, y: p.y }; });
        if (mirror) PAIRS.forEach(function (pr) {
          var t = w[pr[0]]; w[pr[0]] = w[pr[1]]; w[pr[1]] = t;
          var u = im[pr[0]]; im[pr[0]] = im[pr[1]]; im[pr[1]] = u;
        });
        return { w: w, im: im, W: s.W, H: s.H };
      });
      // global frame: x = the walker's left, y = up, z = their forward
      var Xg = new V();
      frames.forEach(function (f) {
        Xg.add(new V().subVectors(f.w[23], f.w[24])).add(new V().subVectors(f.w[11], f.w[12]));
      });
      Xg.y = 0; if (Xg.lengthSq() < 1e-8) Xg.set(1, 0, 0); Xg.normalize();
      var Yg = new V(0, -1, 0), Zg = new V().crossVectors(Xg, Yg).normalize();
      function rig(p) { return new V(p.dot(Xg), p.dot(Yg), p.dot(Zg)); }

      var qH = new THREE.Quaternion(), qC = new THREE.Quaternion(), qHi = new THREE.Quaternion(), qCi = new THREE.Quaternion();
      var qS = new THREE.Quaternion(), m4 = new THREE.Matrix4(), eul = new THREE.Euler(0, 0, 0, "YXZ");
      function basisQ(x, yHint, q) {
        var z = new V().crossVectors(x, yHint).normalize(), y = new V().crossVectors(z, x).normalize();
        m4.makeBasis(x, y, z); return q.setFromRotationMatrix(m4);
      }
      function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
      // a bone that hangs down, turned by Z then X (the animator's Euler
      // order): x = swing (+ = backwards), z = sideways (+ = towards +x)
      function hang(d) {
        d = d.clone().normalize();
        return { x: Math.atan2(-d.z, -d.y), z: Math.asin(clamp(d.x, -1, 1)) };
      }
      function bend(a, b) { return Math.acos(clamp(a.clone().normalize().dot(b.clone().normalize()), -1, 1)); }

      var out = frames.map(function (f) {
        var P = f.w.map(rig);
        var hipL = P[23], hipR = P[24], shL = P[11], shR = P[12];
        var midH = new V().addVectors(hipL, hipR).multiplyScalar(0.5), midS = new V().addVectors(shL, shR).multiplyScalar(0.5);
        // hips: yaw + roll from the hip line (pitch can't be read from it)
        basisQ(new V().subVectors(hipL, hipR).normalize(), new V(0, 1, 0), qH);
        eul.setFromQuaternion(qH, "YXZ");
        var hipsYaw = eul.y, hipsRoll = eul.z;
        qH.setFromEuler(eul.set(0, hipsYaw, hipsRoll, "YXZ"));
        qHi.copy(qH).invert();
        // chest: shoulder line + torso direction
        basisQ(new V().subVectors(shL, shR).normalize(), new V().subVectors(midS, midH).normalize(), qC);
        qCi.copy(qC).invert();
        qS.copy(qHi).multiply(qC);
        eul.setFromQuaternion(qS, "YXZ");
        var spX = eul.x, spY = eul.y, spZ = eul.z;
        function inH(a, b) { return new V().subVectors(P[b], P[a]).applyQuaternion(qHi); }
        function inC(a, b) { return new V().subVectors(P[b], P[a]).applyQuaternion(qCi); }
        var tL = inH(23, 25), tR = inH(24, 26), sL = inH(25, 27), sR = inH(26, 28);
        var aL = inC(11, 13), aR = inC(12, 14), fL = inC(13, 15), fR = inC(14, 16);
        var hTL = hang(tL), hTR = hang(tR), hAL = hang(aL), hAR = hang(aR);
        // head: ear line yaw, nose-below-ears pitch, both in the chest frame
        var ears = inC(8, 7), nose = new V().subVectors(P[0], new V().addVectors(P[7], P[8]).multiplyScalar(0.5)).applyQuaternion(qCi);
        // image-space hip position (metres) for sway and bounce
        var iH = { x: (f.im[23].x + f.im[24].x) * 0.5 * f.W, y: (f.im[23].y + f.im[24].y) * 0.5 * f.H };
        var iS = { x: (f.im[11].x + f.im[12].x) * 0.5 * f.W, y: (f.im[11].y + f.im[12].y) * 0.5 * f.H };
        var mpp = midS.distanceTo(midH) / Math.max(1, Math.hypot(iS.x - iH.x, iS.y - iH.y));
        return {
          _ix: iH.x * mpp * Xg.x, _iy: -iH.y * mpp,
          // gait signals: left ankle height over the right one, and how far
          // the left ankle / wrist sit behind the right ones
          _lift: P[27].y - P[28].y, _dA: P[28].z - P[27].z, _dW: P[16].z - P[15].z,
          hipsYaw: hipsYaw, hipsRoll: clamp(hipsRoll, -0.35, 0.35),
          spineX: clamp(spX, -0.5, 0.7), spineY: clamp(spY, -0.7, 0.7), spineTiltZ: clamp(spZ, -0.4, 0.4),
          headYaw: clamp(Math.atan2(-ears.z, ears.x), -0.8, 0.8), headPitch: Math.atan2(-nose.y, Math.max(0.01, nose.z)),
          thLX: clamp(hTL.x, -1.4, 1.1), thLZ: clamp(hTL.z - 0.05, -0.45, 0.6),
          thRX: clamp(hTR.x, -1.4, 1.1), thRZ: clamp(-(-hTR.z - 0.05), -0.6, 0.45),
          shLX: clamp(bend(tL, sL), 0, 2.2), shRX: clamp(bend(tR, sR), 0, 2.2),
          uArmLX: clamp(hAL.x, -2.4, 1.4), uArmLZ: clamp(hAL.z - 0.22, -0.4, 1.6),
          uArmRX: clamp(hAR.x, -2.4, 1.4), uArmRZ: clamp(-(-hAR.z - 0.22), -1.6, 0.4),
          fArmLX: -clamp(bend(aL, fL), 0.05, 2.4), fArmRX: -clamp(bend(aR, fR), 0.05, 2.4)
        };
      });

      // keep yaw continuous
      for (var u = 1; u < out.length; u++) {
        var dy = out[u].hipsYaw - out[u - 1].hipsYaw;
        if (dy > Math.PI) out[u].hipsYaw -= 2 * Math.PI; else if (dy < -Math.PI) out[u].hipsYaw += 2 * Math.PI;
      }
      var n0 = out.length, keys = Object.keys(out[0]);
      // remove slow drift (walking towards/away from the camera, turning)
      // but keep each channel's average: a catwalk's legs stay crossed
      if (n0 > 2) keys.forEach(function (k) {
        var xs = 0, ys = 0, xy = 0, xx = 0;
        out.forEach(function (f, i) { xs += i; ys += f[k]; xy += i * f[k]; xx += i * i; });
        var sl = (n0 * xy - xs * ys) / Math.max(1e-9, n0 * xx - xs * xs), mi = xs / n0, my = ys / n0;
        var centre = /^(_ix|_iy|_lift|_dA|_dW|hipsYaw|headYaw|headPitch)$/.test(k);
        out.forEach(function (f, i) { f[k] -= sl * (i - mi) + (centre ? my : 0); });
      });
      if (n0 <= 2) out.forEach(function (f) { f._ix = 0; f._iy = 0; });
      // a tilted camera shows up as a constant hip/shoulder tilt and
      // lopsided legs: keep the movement, centre the tilt, share the
      // average crossing and arm spread evenly between the two sides
      function avg(k) { var t = 0; out.forEach(function (f) { t += f[k]; }); return t / n0; }
      function evenPair(kl, kr) {
        var ml = avg(kl), mr = avg(kr), m = (ml - mr) / 2;
        out.forEach(function (f) { f[kl] += m - ml; f[kr] += -m - mr; });
      }
      if (n0 > 2) {
        ["hipsRoll", "spineTiltZ"].forEach(function (k) { var m = avg(k); out.forEach(function (f) { f[k] -= m; }); });
        evenPair("thLZ", "thRZ"); evenPair("uArmLZ", "uArmRZ");
      }
      // how squarely the walker faces the camera (1 = straight on / away):
      // then depth, and so the forward-back swing, is the AI's weak axis
      var facing = Math.abs(Zg.z), sideW = 1 - facing * facing;
      var res = (loop && n0 >= 16) ? foldStride(out, keys, facing, sideW) : null;
      if (!res) res = linearClip(out, keys);
      return { frames: res.frames, duration: res.duration, loop: loop, speed: speed, v: 2, stride: res.stride || 0 };

      function finish(f) {
        f.hipsX = clamp(f._ix, -0.08, 0.08); f.hipsY = clamp(f._iy, -0.07, 0.07);
        f.hipsYaw = clamp(f.hipsYaw, -0.6, 0.6); f.headYaw = clamp(f.headYaw, -0.6, 0.6); f.headPitch = clamp(f.headPitch, -0.5, 0.5);
        ["_ix", "_iy", "_lift", "_dA", "_dW"].forEach(function (k) { delete f[k]; });
        return f;
      }

      /* Walking is periodic: find the stride from the ankle heights (they
         alternate cleanly from any viewpoint), fold every stride in the
         video onto one averaged stride and loop that. */
      function foldStride(arr, ks, facing, sideW) {
        var n = arr.length, best = 0, bestL = 0, F = CAP_FPS;
        var lo = Math.round(0.7 * F), hi = Math.min(Math.round(2.4 * F), Math.floor(n / 1.15));
        var lift = arr.map(function (f) { return f._lift; });
        function ac(L) {
          var sa = 0, sb = 0, sab = 0, saa = 0, sbb = 0, m = n - L;
          for (var i = 0; i < m; i++) { var x = lift[i], y = lift[i + L]; sa += x; sb += y; sab += x * y; saa += x * x; sbb += y * y; }
          var cv = sab - sa * sb / m, va = saa - sa * sa / m, vb = sbb - sb * sb / m;
          return cv / Math.sqrt(Math.max(1e-12, va * vb));
        }
        var acs = {};
        for (var L = lo; L <= hi; L++) { acs[L] = ac(L); if (acs[L] > best) { best = acs[L]; bestL = L; } }
        if (!bestL || best < 0.35) return null;
        var per = bestL;
        if (acs[bestL - 1] !== undefined && acs[bestL + 1] !== undefined) {
          var y0 = acs[bestL - 1], y1 = acs[bestL], y2 = acs[bestL + 1], den = y0 - 2 * y1 + y2;
          if (Math.abs(den) > 1e-9) per = bestL + clamp(0.5 * (y0 - y2) / den, -0.5, 0.5);
        }
        var w = 2 * Math.PI / per, sa2 = 0, sb2 = 0;
        lift.forEach(function (v, i) { sa2 += v * Math.sin(w * i); sb2 += v * Math.cos(w * i); });
        // phase: 0 = left foot leaving the ground, pi/2 = left mid-swing,
        // pi = left heel strike
        var th = Math.atan2(sb2, sa2);
        var ph = arr.map(function (f, i) { return w * i + th; });
        // stride length (ankles) and arm swing (wrists) along the walker's forward
        var ampA = 0, ampW = 0;
        arr.forEach(function (f, i) { ampA += f._dA * Math.cos(ph[i]); ampW += f._dW * Math.cos(ph[i]); });
        ampA *= 2 / n; ampW *= 2 / n;
        var N = Math.max(12, Math.round(per)), frames = [];
        for (var j = 0; j <= N; j++) {
          var pj = 2 * Math.PI * (j % N) / N, o = {}, ws = 0;
          ks.forEach(function (k) { o[k] = 0; });
          for (var i = 0; i < n; i++) {
            var d = ((ph[i] - pj) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
            var wt = Math.exp(-0.5 * Math.pow(d / (2 * Math.PI / N * 0.9), 2));
            ws += wt;
            ks.forEach(function (k) { o[k] += arr[i][k] * wt; });
          }
          ks.forEach(function (k) { o[k] /= Math.max(1e-9, ws); });
          // forward-back swing rebuilt on the measured rhythm and stride:
          // from the front the AI can't see depth well, from the side it can
          var A = clamp(Math.asin(clamp(Math.abs(ampA) / 1.64, 0, 0.9)) * 1.15, 0.22, 0.55);
          var Aw = clamp(Math.asin(clamp(Math.abs(ampW) / 1.1, 0, 0.9)) * 1.1, 0.08, 0.5);
          var c = Math.cos(pj);
          var syn = {
            thLX: A * c, thRX: -A * c,
            shLX: 0.06 + 1.6 * A * Math.pow(Math.max(0, Math.sin(pj + 0.2)), 1.5),
            shRX: 0.06 + 1.6 * A * Math.pow(Math.max(0, Math.sin(pj + 0.2 + Math.PI)), 1.5),
            uArmLX: -Aw * c, uArmRX: Aw * c,
            fArmLX: -0.15 - 0.5 * Aw * Math.max(0, c), fArmRX: -0.15 - 0.5 * Aw * Math.max(0, -c),
            hipsYaw: 0.25 * A * c, spineY: -0.4 * A * c, spineX: 0.04
          };
          for (var sk in syn) o[sk] = sideW * o[sk] + (1 - sideW) * syn[sk];
          // and the reverse: from the side, sideways detail is depth
          var lat = Math.min(1, facing * 1.6);
          ["thLZ", "thRZ", "hipsRoll", "spineTiltZ", "_ix"].forEach(function (k2) { o[k2] *= lat; });
          frames.push(finish(o));
        }
        return { frames: frames, duration: per / F, stride: per / F };
      }

      // not a walk (or too short to find a stride): play it as recorded
      function linearClip(arr, ks) {
        function smooth(a2) {
          return a2.map(function (f, idx) {
            var p = a2[Math.max(0, idx - 1)], nx = a2[Math.min(a2.length - 1, idx + 1)], o = {};
            for (var k in f) o[k] = p[k] * 0.25 + f[k] * 0.5 + nx[k] * 0.25;
            return o;
          });
        }
        var cut = smooth(arr), n = cut.length;
        if (loop && n > 3) {
          var first = cut[0], last = cut[n - 1], diff = {};
          for (var k3 in first) diff[k3] = last[k3] - first[k3];
          cut.forEach(function (f, i) { var a = i / (n - 1); for (var k4 in diff) f[k4] -= diff[k4] * a; });
        }
        return { frames: cut.map(finish), duration: Math.max(0.4, (n - 1) / CAP_FPS) };
      }
    }

    // the "full" pose model is far steadier on limbs than "lite"; fall
    // back to lite if it can't be fetched
    async function ensurePose() {
      if (poseLandmarker) return poseLandmarker;
      window.showToast("Loading MediaPipe Pose AI…");
      var base = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
      var mod = await import(base + "/vision_bundle.mjs");
      var fileset = await mod.FilesetResolver.forVisionTasks(base + "/wasm");
      var models = ["pose_landmarker_full", "pose_landmarker_lite"];
      for (var i = 0; i < models.length; i++) {
        try {
          poseLandmarker = await mod.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/" + models[i] + "/float16/1/" + models[i] + ".task", delegate: "CPU" },
            runningMode: "IMAGE", numPoses: 1,
            minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4
          });
          return poseLandmarker;
        } catch (err) { if (i === models.length - 1) throw err; }
      }
    }

    // Race-safe seek: listener attached BEFORE setting currentTime, no-op seeks
    // are skipped, and a timeout keeps a dropped 'seeked' event from hanging the
    // capture loop forever (the old code awaited a promise that could never resolve).
    function seekTo(vid, t) {
      return new Promise(function (res) {
        if (Math.abs(vid.currentTime - t) < 0.01) { res(); return; }
        var done = false;
        var tid = setTimeout(function () { if (!done) { done = true; res(); } }, 1500);
        vid.addEventListener("seeked", function onSeek() {
          vid.removeEventListener("seeked", onSeek);
          if (!done) { done = true; clearTimeout(tid); res(); }
        });
        vid.currentTime = t;
      });
    }

    /* Pose detection needs pixels: the old code fed the AI the 160x100
       preview, where a walker far from the camera is ~25 px tall. Frames
       now go in at up to 640 px, and once the person is found the next
       frames are cropped around them (so they fill the picture). */
    var detCanvas = null;
    function detectFrame(pl, vid, box) {
      if (!detCanvas) detCanvas = document.createElement("canvas");
      var W = vid.videoWidth || 640, H = vid.videoHeight || 360;
      var sx = 0, sy = 0, sw = W, sh = H;
      if (box) {
        var side = Math.max(box.w * W, box.h * H) * 1.5;
        sw = Math.min(W, side); sh = Math.min(H, side);
        sx = Math.max(0, Math.min(W - sw, box.cx * W - sw / 2));
        sy = Math.max(0, Math.min(H - sh, box.cy * H - sh / 2));
      }
      var sc = Math.min(1, 640 / Math.max(sw, sh));
      detCanvas.width = Math.max(16, Math.round(sw * sc)); detCanvas.height = Math.max(16, Math.round(sh * sc));
      detCanvas.getContext("2d").drawImage(vid, sx, sy, sw, sh, 0, 0, detCanvas.width, detCanvas.height);
      var res = pl.detect(detCanvas);
      if (!res || !res.worldLandmarks || !res.worldLandmarks[0] || !res.landmarks || !res.landmarks[0]) return null;
      // image landmarks back into whole-frame 0..1 coordinates
      var image = res.landmarks[0].map(function (p) { return { x: (sx + p.x * sw) / W, y: (sy + p.y * sh) / H }; });
      var x0 = 1, x1 = 0, y0 = 1, y1 = 0;
      image.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
      return {
        world: res.worldLandmarks[0], image: image, W: W, H: H,
        box: { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }
      };
    }

    async function captureFromVideo(singlePose) {
      var vid = $("mocap-video");
      if (!vid || !vid.duration) { window.showToast("Pick a video first or choose a preset!"); return; }
      try {
        var pl = await ensurePose();
        var c = $("mc-vid-canvas"), ctx = c.getContext("2d");
        var t0 = trimS * vid.duration, t1 = Math.max(t0 + 0.1, trimE * vid.duration);
        var steps = singlePose ? 1 : Math.min(160, Math.max(10, Math.round((t1 - t0) * CAP_FPS) + 1));
        var samples = [], box = null, found = 0, last = null;
        for (var i = 0; i < steps; i++) {
          // single pose captures the frame the user scrubbed to — no seek needed
          if (!singlePose) await seekTo(vid, t0 + (i / CAP_FPS));
          ctx.drawImage(vid, 0, 0, c.width, c.height);
          var r = detectFrame(pl, vid, box);
          if (!r && box) r = detectFrame(pl, vid, null);   // lost them: look at the whole frame
          if (r) { box = r.box; last = r; found++; }
          else box = null;
          // keep the timing even when a frame is missed
          if (r || last) samples.push(r || last);
          if (!singlePose && i % 4 === 0) window.showToast("Capturing motion… " + Math.round((i + 1) / steps * 100) + "%");
        }
        if (!found) { window.showToast("No human pose detected in video."); return; }
        var wasLoop = loop; if (slot === "action") loop = false;            // an action plays once, start to end
        var clip = retargetLandmarks(samples);
        loop = wasLoop;
        LVS.State.state.mocapClips[slot] = clip; keep();
        playT = 0;
        if (slot === "action" && intoAction(clip)) return;
        window.showToast("Captured " + clip.frames.length + " frames (" + clip.duration.toFixed(1) + "s" + (clip.loop ? " loop" : "") + ") to " + slot.toUpperCase() + (slot === "action" ? " — ✔ APPLY to give it events" : "!"));
      } catch (err) { window.showToast("MoCap AI error: " + (err.message || err)); }
    }

    var stg = $("mocap-stage");
    nav = LVS.StudioNav.create(stg, {
      yaw: 30, zoomMin: 0.5, zoomMax: 6,
      isActive: function () { return LVS.State.state.appMode === "mocap"; },
      ignore: ".stage-bar-l,.stage-bar-r",
      halfExtents: halfExtents,
      onChange: function () { updateMcCamera(); syncMcViewBtns(); }
    });
    function syncMcViewBtns() {
      document.querySelectorAll("[data-mv]").forEach(function (x) {
        var p = x.dataset.mp ? +x.dataset.mp : 0;
        x.classList.toggle("on", Math.abs(((nav.yaw - +x.dataset.mv) % 360 + 360) % 360) < 0.5 && Math.abs(nav.pitch - p) < 0.5);
      });
      var mv = $("mc-move"); if (mv) mv.classList.toggle("on", nav.move);
    }
    if (stg) {
      var hint = document.createElement("div");
      hint.className = "stage-hint";
      hint.textContent = "Drag: turn · Two fingers: zoom & move";
      stg.appendChild(hint);
    }
    document.querySelectorAll("[data-mv]").forEach(function (b) {
      b.addEventListener("click", function () { nav.setView(+b.dataset.mv, b.dataset.mp ? +b.dataset.mp : 0); });
    });
    on("mc-zin", "click", function () { nav.zoomBy(1.25); });
    on("mc-zout", "click", function () { nav.zoomBy(1 / 1.25); });
    on("mc-zfit", "click", function () { nav.fit(); });
    on("mc-move", "click", function () { nav.move = !nav.move; syncMcViewBtns(); });
    document.querySelectorAll("[data-slot]").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll("[data-slot]").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on"); slot = b.dataset.slot;
        if (slot !== "action") selAct = null;
        else if (!selAct) { var L = AS() ? AS().list() : []; if (L.length) pickAct(L[L.length - 1].id); }
        renderActs();
      });
    });
    document.querySelectorAll("[data-preset]").forEach(function (b) {
      b.addEventListener("click", function () {
        LVS.State.state.mocapClips[slot] = makePreset(b.dataset.preset); keep();
        if (slot === "action" && intoAction(LVS.State.state.mocapClips.action)) return;
        window.showToast("Applied " + b.textContent + " to " + slot.toUpperCase());
      });
    });
    on("mocap-video-input", "change", function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      var vid = $("mocap-video"); vid.src = URL.createObjectURL(f);
      vid.onloadedmetadata = function () {
        $("mc-time-lbl").textContent = "0.0s / " + vid.duration.toFixed(1) + "s";
        $("mc-te-val").textContent = vid.duration.toFixed(1) + "s";
        vid.currentTime = 0.05;
      };
      vid.onseeked = function () {
        var c = $("mc-vid-canvas"); c.getContext("2d").drawImage(vid, 0, 0, c.width, c.height);
      };
    });
    on("mc-play-btn", "click", function () {
      var vid = $("mocap-video"); if (!vid || !vid.duration) return;
      if (vid.paused) { vid.play(); $("mc-play-btn").textContent = "⏸ Pause"; }
      else { vid.pause(); $("mc-play-btn").textContent = "▶ Play"; }
    });
    on("mc-scrub", "input", function (e) {
      var vid = $("mocap-video"); if (!vid || !vid.duration) return;
      vid.currentTime = (+e.target.value) * vid.duration;
      $("mc-time-lbl").textContent = vid.currentTime.toFixed(1) + "s / " + vid.duration.toFixed(1) + "s";
    });
    on("mc-trim-s", "input", function (e) { trimS = +e.target.value; var d = ($("mocap-video").duration || 0); $("mc-ts-val").textContent = (trimS * d).toFixed(1) + "s"; });
    on("mc-trim-e", "input", function (e) { trimE = +e.target.value; var d = ($("mocap-video").duration || 0); $("mc-te-val").textContent = (trimE * d).toFixed(1) + "s"; });
    on("mc-cam-btn", "click", function () { camIdx = (camIdx + 1) % CAM_MODES.length; $("mc-cam-btn").textContent = "🎥 Cam: " + CAM_MODES[camIdx]; });
    on("mc-mirror-btn", "click", function () { mirror = !mirror; $("mc-mirror-btn").className = "tbtn" + (mirror ? " on" : ""); $("mc-mirror-btn").textContent = "🪞 Mirror: " + (mirror ? "ON" : "OFF"); });
    on("mc-loop-btn", "click", function () { loop = !loop; $("mc-loop-btn").className = "tbtn" + (loop ? " on" : ""); $("mc-loop-btn").textContent = "🔁 Loop: " + (loop ? "ON" : "OFF"); });
    on("mc-spd", "input", function (e) { speed = +e.target.value; $("mc-spd-val").textContent = speed.toFixed(1) + "x"; var c = LVS.State.state.mocapClips[slot]; if (c) { c.speed = speed; keep(); } });
    on("mc-reset-btn", "click", function () { LVS.State.state.mocapClips[slot] = null; keep(); window.showToast("Reset " + slot.toUpperCase() + " clip"); });
    on("mc-cap-btn", "click", function () { captureFromVideo(false); });
    on("mc-pose-btn", "click", function () { captureFromVideo(true); });
    on("mc-apply-btn", "click", function () {
      keep();
      LVS.State.setMode(returnMode);
      if (slot === "action" && selAct && AS() && AS().get(selAct) && AS().get(selAct).clip) { AS().edit(selAct); AS().reflow(); window.showToast("Now set what “" + AS().get(selAct).name + "” does: pin, drop, grab, reactions"); return; }
      window.showToast("MoCap applied!");
    });
    on("mc-close", "click", function () { LVS.State.setMode(returnMode); if (AS()) AS().reflow(); });

    /* ---------------- 🤝 your actions: many, each named, each with its own capture ---------------- */
    var selAct = null;
    function AS() { return LVS.ActionStudio || null; }
    function escH(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
    function setSlot(k) {
      slot = k;
      document.querySelectorAll("[data-slot]").forEach(function (x) { x.classList.toggle("on", x.dataset.slot === k); });
    }
    function pickAct(id) {
      var a = AS() && AS().get(id); if (!a) return;
      selAct = id; setSlot("action");
      LVS.State.state.mocapClips.action = a.clip || null; playT = 0;
      renderActs();
    }
    // a capture (or a preset) goes into the picked action; a new one is made if none is picked
    function intoAction(clip) {
      var A = AS(); if (!A || !clip) return false;
      if (!selAct || !A.get(selAct)) { var n = A.create(""); selAct = n.id; }
      var a = A.setClip(selAct, clip);
      renderActs();
      window.showToast("Captured " + clip.frames.length + " frames (" + clip.duration.toFixed(1) + "s) into “" + a.name + "” — ⚡ What it does to give it events", 3200);
      return true;
    }
    function evLine(a) {
      var E = { pin: "📌", drop: "🫳", grab: "✊", release: "👐", react: "🎭", hit: "💥", say: "💬" };
      return (a.events || []).slice().sort(function (x, y) { return x.t - y.t; }).map(function (ev) { return (E[ev.type] || "•") + ev.t.toFixed(1) + "s"; }).join(" ");
    }
    function renderActs() {
      var box = $("mc-actions"), A = AS(); if (!box) return;
      if (!A) { box.style.display = "none"; return; }
      var L = A.list(), a = selAct ? A.get(selAct) : null;
      if (!a) selAct = null;
      var T = { none: "alone", object: "with an object", person: "with a person" };
      var h = '<b style="font-size:12px">🤝 Your actions</b> <span style="opacity:.7">— add and name as many as you like, capture each one, then set what it does to objects and people.</span>';
      h += '<div class="mca-row">' + (L.length ? L.map(function (q) {
        return '<button type="button" class="tbtn mca-chip' + (q.id === selAct ? " on" : "") + '" data-act="' + q.id + '">' + escH(q.name) +
          "<small>" + (q.clip ? q.clip.duration.toFixed(1) + "s · " + (q.events || []).length + "⚡" : "no capture") + "</small></button>";
      }).join("") : '<span style="opacity:.6">None yet — add one below.</span>') + "</div>";
      h += '<div class="mca-row"><input id="mca-new" maxlength="40" placeholder="New action name, e.g. Pick up the box"><button type="button" class="tbtn mca-go" data-actdo="new">＋ Add action</button></div>';
      if (a) {
        h += '<div class="mca-sel"><div class="mca-row" style="margin-top:0"><input id="mca-name" maxlength="40" value="' + escH(a.name) + '" title="Rename"></div>' +
          '<div style="margin-top:4px">' + (a.clip
            ? "✔ " + a.clip.frames.length + " frames, " + a.clip.duration.toFixed(1) + "s · " + T[a.target || "none"] + " · starts " + ({ menu: "from 🎬 Actions", button: "with a button on screen", auto: "by itself in reach" }[a.start || "menu"]) +
              (a.events && a.events.length ? "<br>Events: " + evLine(a) : "<br>No events yet: ⚡ What it does.")
            : "⚠ No animation yet. 🎞 Pick a video, trim it, then 🎬 Capture Motion (or a preset): it goes into “" + escH(a.name) + "”.") + "</div>" +
          '<div class="mca-row">' +
          '<button type="button" class="tbtn mca-go" data-actdo="events"' + (a.clip ? "" : " disabled style=\"opacity:.45\"") + '>⚡ What it does</button>' +
          '<button type="button" class="tbtn" data-actdo="preview"' + (a.clip ? "" : " disabled style=\"opacity:.45\"") + '>▶ Preview</button>' +
          '<button type="button" class="tbtn del" data-actdo="del">🗑 Delete</button></div></div>';
      } else if (slot === "action" && L.length) h += '<div style="margin-top:4px;opacity:.75">Tap an action to capture into it.</div>';
      box.innerHTML = h;
    }
    (function wireActs() {
      var box = $("mc-actions"); if (!box) return;
      box.addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b || !AS()) return;
        if (b.dataset.act) { pickAct(b.dataset.act); return; }
        var d = b.dataset.actdo, A = AS();
        if (d === "new") {
          var inp = $("mca-new"), nm = inp ? inp.value.trim() : "";
          var n = A.create(nm); pickAct(n.id);
          window.showToast("Added “" + n.name + "”. Now 🎞 Pick a video and 🎬 Capture Motion into it", 2600);
          return;
        }
        if (!selAct) return;
        if (d === "events") { A.edit(selAct); A.reflow(); return; }
        if (d === "preview") { var a = A.get(selAct); if (a && a.clip) { LVS.State.state.mocapClips.action = a.clip; setSlot("action"); playT = 0; } return; }
        if (d === "del") { var a2 = A.get(selAct); if (a2 && confirm("Delete “" + a2.name + "”?")) { A.remove(selAct); selAct = null; LVS.State.state.mocapClips.action = null; renderActs(); } return; }
      });
      box.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter" && e.target.id === "mca-new") { var b = box.querySelector('[data-actdo="new"]'); if (b) b.click(); } });
      box.addEventListener("change", function (e) { if (e.target.id === "mca-name" && selAct && AS()) { AS().rename(selAct, e.target.value); renderActs(); } });
    })();

    function open(rm) {
      returnMode = rm || "game";
      LVS.State.setMode("mocap");
      loadPreviewRig();
      if (AS()) { AS().onChange(renderActs); AS().reflow(); }
      renderActs();
    }
    function update(dt) {
      playT += dt;
      var A = AS(), pv = null;
      if (A) { A.previewTick(dt); pv = A.previewPose(); }
      if (previewRig && pv && pv.native && previewRig.ownNative && (previewRig.native = previewRig.ownNative) && LVS.Animator.playNative(previewRig, pv.native, pv.t, LVS.State.state.player.restPose)) { previewRig.native = null; }
      else if (previewRig && pv) { previewRig.native = null; LVS.Animator.update(previewRig, "pose", pv.t, LVS.State.state.player.restPose, { pose: pv.clip }); }     // ⚡ scrubbing the events
      else if (previewRig) LVS.Animator.update(previewRig, slot, playT, LVS.State.state.player.restPose, LVS.State.state.mocapClips);
      var vid = $("mocap-video");
      if (vid && !vid.paused && vid.duration) {
        var c = $("mc-vid-canvas"); c.getContext("2d").drawImage(vid, 0, 0, c.width, c.height);
        $("mc-scrub").value = vid.currentTime / vid.duration;
        $("mc-time-lbl").textContent = vid.currentTime.toFixed(1) + "s / " + vid.duration.toFixed(1) + "s";
      }
    }
    return { scene: scene, camera: camera, open: open, update: update, updateMcCamera: updateMcCamera, release: release, retarget: retargetLandmarks };
  }

  return { create: create };
})();
  
