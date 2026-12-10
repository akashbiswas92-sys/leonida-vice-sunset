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

  function create() {
    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x160c2e);
    scene.add(new THREE.HemisphereLight(0xf6eeff, 0x3b2d5e, 0.58));
    var dlKey = new THREE.DirectionalLight(0xfff4ea, 1.05); scene.add(dlKey);
    var dlFill = new THREE.DirectionalLight(0xffdfd0, 0.45); scene.add(dlFill);
    var dlRim = new THREE.DirectionalLight(0x6be4ff, 0.55); scene.add(dlRim);

    var floorDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.68, 48),
      new THREE.MeshStandardMaterial({ color: 0x221642, roughness: 0.85, metalness: 0.08 })
    );
    floorDisc.rotation.x = -Math.PI / 2; scene.add(floorDisc);
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.50, 0.54, 44), new THREE.MeshBasicMaterial({ color: 0x5ce1ff, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; scene.add(ring);
    var grid = new THREE.GridHelper(3.2, 10, 0x38e0ff, 0x2a1b54); grid.position.y = -0.004; scene.add(grid);

    var camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
    var mcYaw = 30, mcZoom = 1.0, slot = "walk", returnMode = "game";
    var camIdx = 0, mirror = false, loop = true, speed = 1.0, trimS = 0, trimE = 1;
    var previewRig = null, charH = 1.75, charMidY = 0.88, playT = 0;
    var drag = false, lastX = 0, pinchD = 0, poseLandmarker = null;

    function updateMcCamera() {
      var stg = $("mocap-stage"); if (!stg) return;
      var w = Math.max(100, stg.clientWidth), h = Math.max(100, stg.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      var fovR = camera.fov * Math.PI / 180;
      var distV = (charH * 0.62) / Math.tan(fovR / 2);
      var distH = (charH * 0.42) / (Math.tan(fovR / 2) * camera.aspect);
      var dist = Math.max(distV, distH) / mcZoom;
      var rad = mcYaw * Math.PI / 180;
      camera.position.set(Math.sin(rad) * dist, charMidY + charH * 0.04, Math.cos(rad) * dist);
      camera.lookAt(0, charMidY, 0);
      var rKey = rad + 32 * Math.PI / 180, rFill = rad - 48 * Math.PI / 180, rRim = rad + Math.PI;
      dlKey.position.set(Math.sin(rKey) * 4.2, 3.6, Math.cos(rKey) * 4.2);
      dlFill.position.set(Math.sin(rFill) * 3.6, 1.5, Math.cos(rFill) * 3.6);
      dlRim.position.set(Math.sin(rRim) * 3.8, 2.8, Math.cos(rRim) * 3.8);
      var dEl = $("mc-deg"); if (dEl) dEl.textContent = Math.round(((mcYaw % 360) + 360) % 360) + "°";
    }

    function release() {
      if (previewRig) { scene.remove(previewRig.root); LVS.Character.disposeObject(previewRig.root); previewRig = null; }
    }

    function loadPreviewRig() {
      release();
      var p = LVS.State.state.player;
      if (p.customSrc && p.joints) {
        previewRig = LVS.AutoRigger.buildRiggedCharacter(p.customSrc, p.joints, p.extraBones, p.coreImpact, p.flipped, p.coreEdits);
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

    function retargetLandmarks(framesLm) {
      if (!framesLm.length) return null;
      var fxSum = 0, fzSum = 0;
      framesLm.forEach(function (lm) {
        var shL = lm[11], shR = lm[12], hipL = lm[23], hipR = lm[24], heelL = lm[29], toeL = lm[31], nose = lm[0];
        if (!shL || !shR || !hipL || !hipR) return;
        var sx = shL.x - shR.x, sz = (shL.z || 0) - (shR.z || 0);
        var tx = -sz, tz = sx;
        if (heelL && toeL) { tx += (toeL.x - heelL.x) * 1.4; tz += ((toeL.z || 0) - (heelL.z || 0)) * 1.4; }
        if (nose) { tx += (nose.x - (shL.x + shR.x) * 0.5) * 0.6; tz += ((nose.z || 0) - ((shL.z || 0) + (shR.z || 0)) * 0.5) * 0.6; }
        fxSum += tx; fzSum += tz;
      });
      var clipYaw = Math.atan2(fxSum, fzSum);
      if (camIdx === 1) clipYaw = 0;
      else if (camIdx === 2) clipYaw = -Math.PI / 2;
      else if (camIdx === 3) clipYaw = Math.PI / 2;
      else if (camIdx === 4) clipYaw = Math.PI;

      var cy = Math.cos(-clipYaw), sy = Math.sin(-clipYaw);
      function rot(p) {
        var x = p.x * cy - (p.z || 0) * sy, z = p.x * sy + (p.z || 0) * cy;
        return { x: mirror ? -x : x, y: -p.y, z: z };
      }
      function angX(a, b) { return Math.atan2(b.z - a.z, Math.max(0.05, a.y - b.y)); }

      var raw = framesLm.map(function (lm) {
        var sL = rot(lm[11]), sR = rot(lm[12]), eL = rot(lm[13]), eR = rot(lm[14]), wL = rot(lm[15]), wR = rot(lm[16]);
        var hL = rot(lm[23]), hR = rot(lm[24]), kL = rot(lm[25]), kR = rot(lm[26]), aL = rot(lm[27]), aR = rot(lm[28]);
        var thLX = Math.max(-1.1, Math.min(1.1, angX(hL, kL)));
        var thRX = Math.max(-1.1, Math.min(1.1, angX(hR, kR)));
        var shLX = Math.max(0, Math.min(1.8, thLX - angX(kL, aL)));
        var shRX = Math.max(0, Math.min(1.8, thRX - angX(kR, aR)));
        var uArmLX = Math.max(-2.2, Math.min(1.4, angX(sL, eL)));
        var uArmRX = Math.max(-2.2, Math.min(1.4, angX(sR, eR)));
        return {
          hipsY: 0, spineX: 0.04, spineY: (sL.z - sR.z) * 0.4, headY: 0,
          thLX: thLX, shLX: shLX, thRX: thRX, shRX: shRX,
          uArmLX: uArmLX, uArmLZ: 0, fArmLX: -Math.max(0.1, Math.abs(angX(eL, wL) - uArmLX) * 0.6),
          uArmRX: uArmRX, uArmRZ: 0, fArmRX: -Math.max(0.1, Math.abs(angX(eR, wR) - uArmRX) * 0.6)
        };
      });

      for (var pass = 0; pass < 2; pass++) {
        raw = raw.map(function (f, idx) {
          var prev = raw[Math.max(0, idx - 1)], next = raw[Math.min(raw.length - 1, idx + 1)], out = {};
          for (var k in f) out[k] = prev[k] * 0.25 + f[k] * 0.5 + next[k] * 0.25;
          return out;
        });
      }
      var cf = Math.max(1, Math.floor(raw.length * 0.12));
      if (loop && raw.length > cf * 2) {
        for (var i = 0; i < cf; i++) {
          var a = i / cf, end = raw[raw.length - cf + i], st = raw[i];
          for (var k2 in end) end[k2] = end[k2] * (1 - a) + st[k2] * a;
        }
      }
      return { frames: raw, duration: Math.max(0.4, raw.length / 15), loop: loop, speed: speed };
    }

    async function ensurePose() {
      if (poseLandmarker) return poseLandmarker;
      window.showToast("Loading MediaPipe Pose AI…");
      var mod = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs");
      var fileset = await mod.FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
      poseLandmarker = await mod.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task", delegate: "CPU" },
        runningMode: "IMAGE", numPoses: 1
      });
      return poseLandmarker;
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

    async function captureFromVideo(singlePose) {
      var vid = $("mocap-video");
      if (!vid || !vid.duration) { window.showToast("Pick a video first or choose a preset!"); return; }
      try {
        var pl = await ensurePose();
        var c = $("mc-vid-canvas"), ctx = c.getContext("2d");
        var t0 = trimS * vid.duration, t1 = Math.max(t0 + 0.1, trimE * vid.duration);
        var steps = singlePose ? 1 : Math.min(48, Math.max(10, Math.round((t1 - t0) * 12)));
        var lms = [];
        for (var i = 0; i < steps; i++) {
          // single pose captures the frame the user scrubbed to — no seek needed
          if (!singlePose) await seekTo(vid, t0 + (i / Math.max(1, steps - 1)) * (t1 - t0));
          ctx.drawImage(vid, 0, 0, c.width, c.height);
          var res = pl.detect(c);
          if (res && res.worldLandmarks && res.worldLandmarks[0]) lms.push(res.worldLandmarks[0]);
        }
        if (!lms.length) { window.showToast("No human pose detected in video."); return; }
        LVS.State.state.mocapClips[slot] = retargetLandmarks(lms);
        window.showToast("Captured " + lms.length + " frames to " + slot.toUpperCase() + "!");
      } catch (err) { window.showToast("MoCap AI error: " + (err.message || err)); }
    }

    var stg = $("mocap-stage");
    if (stg) {
      stg.addEventListener("pointerdown", function (e) { if (e.target.closest(".stage-bar-l,.stage-bar-r")) return; drag = true; lastX = e.clientX; });
      window.addEventListener("pointermove", function (e) { if (!drag || LVS.State.state.appMode !== "mocap") return; mcYaw -= (e.clientX - lastX) * 0.55; lastX = e.clientX; updateMcCamera(); });
      window.addEventListener("pointerup", function () { drag = false; });
      stg.addEventListener("touchmove", function (e) {
        if (e.touches.length === 2) {
          var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
          if (pinchD > 0) { mcZoom = Math.max(0.6, Math.min(2.6, mcZoom * (d / pinchD))); updateMcCamera(); }
          pinchD = d;
        }
      }, { passive: true });
      stg.addEventListener("touchend", function () { pinchD = 0; });
    }
    document.querySelectorAll("[data-mv]").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll("[data-mv]").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on"); mcYaw = +b.dataset.mv; updateMcCamera();
      });
    });
    on("mc-zin", "click", function () { mcZoom = Math.min(2.6, mcZoom * 1.2); updateMcCamera(); });
    on("mc-zout", "click", function () { mcZoom = Math.max(0.6, mcZoom / 1.2); updateMcCamera(); });
    on("mc-zfit", "click", function () { mcZoom = 1.0; updateMcCamera(); });
    document.querySelectorAll("[data-slot]").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll("[data-slot]").forEach(function (x) { x.classList.remove("on"); });
        b.classList.add("on"); slot = b.dataset.slot;
      });
    });
    document.querySelectorAll("[data-preset]").forEach(function (b) {
      b.addEventListener("click", function () {
        LVS.State.state.mocapClips[slot] = makePreset(b.dataset.preset);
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
    on("mc-spd", "input", function (e) { speed = +e.target.value; $("mc-spd-val").textContent = speed.toFixed(1) + "x"; var c = LVS.State.state.mocapClips[slot]; if (c) c.speed = speed; });
    on("mc-reset-btn", "click", function () { LVS.State.state.mocapClips[slot] = null; window.showToast("Reset " + slot.toUpperCase() + " clip"); });
    on("mc-cap-btn", "click", function () { captureFromVideo(false); });
    on("mc-pose-btn", "click", function () { captureFromVideo(true); });
    on("mc-apply-btn", "click", function () { LVS.State.setMode(returnMode); window.showToast("MoCap applied!"); });
    on("mc-close", "click", function () { LVS.State.setMode(returnMode); });

    function open(rm) {
      returnMode = rm || "game";
      LVS.State.setMode("mocap");
      loadPreviewRig();
    }
    function update(dt) {
      playT += dt;
      if (previewRig) LVS.Animator.update(previewRig, slot, playT, LVS.State.state.player.restPose, LVS.State.state.mocapClips);
      var vid = $("mocap-video");
      if (vid && !vid.paused && vid.duration) {
        var c = $("mc-vid-canvas"); c.getContext("2d").drawImage(vid, 0, 0, c.width, c.height);
        $("mc-scrub").value = vid.currentTime / vid.duration;
        $("mc-time-lbl").textContent = vid.currentTime.toFixed(1) + "s / " + vid.duration.toFixed(1) + "s";
      }
    }
    return { scene: scene, camera: camera, open: open, update: update, updateMcCamera: updateMcCamera, release: release };
  }

  return { create: create };
})();
  
