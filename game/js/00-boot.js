window.LVS = window.LVS || {};
window._engineReady = false;
window._lvsBootStarted = false;
window._pendingAction = null;
window._lastScriptErr = "";
window._errRetryMode = false;

// the title screen's green loading bar: only ever fills, never goes back
window._lvsBarF = 0;
window.LVSBar = function (f) {
  f = Math.max(window._lvsBarF, Math.min(1, f || 0)); window._lvsBarF = f;
  var el = document.getElementById("load-fill"); if (el) el.style.width = Math.max(2, f * 100).toFixed(1) + "%";
};
function lvsOnTitle() { var t = document.getElementById("title-screen"); return !!t && t.style.display !== "none" && getComputedStyle(t).display !== "none"; }
window.LVSOnTitle = lvsOnTitle;

window.showToast = function (msg, ms) {
  var el = document.getElementById("toast");
  if (!el) return;
  if (!window._worldReady && lvsOnTitle()) return;        // while loading, the title shows only the green bar
  el.textContent = msg;
  el.style.display = "block";
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(function () { el.style.display = "none"; }, ms || 2600);
};

window.showError = function (msg, allowRetry) {
  var b = document.getElementById("error-banner");
  var t = document.getElementById("error-text");
  var btn = document.getElementById("error-btn");
  var st = document.getElementById("engine-status");
  if (t) t.textContent = msg;
  window._errRetryMode = !!allowRetry;
  if (btn) btn.textContent = allowRetry ? "Retry" : "OK";
  if (b) b.style.display = "flex";
  if (st && allowRetry) { st.className = "status-pill err"; st.textContent = "⚠ Engine Error"; }
};

window._dismissError = function () {
  var b = document.getElementById("error-banner");
  if (b) b.style.display = "none";
  if (window._errRetryMode) {
    var st = document.getElementById("engine-status");
    if (st) { st.className = "status-pill"; st.textContent = "⏳ Retrying 3D Engine..."; }
    window._bootThree(true);
  }
};

window.onerror = function (msg, src, line) {
  // Cross-origin scripts (CDN three.js, MediaPipe) report the opaque "Script
  // error." with no detail — surfacing that as a banner only confuses players.
  if (String(msg).indexOf("Script error") === 0 && !line) return;
  window._lastScriptErr = msg + (line ? " (line " + line + ")" : "");
  window.showError("Error: " + window._lastScriptErr, false);
};
window.addEventListener("unhandledrejection", function (e) {
  var m = (e && e.reason && (e.reason.message || String(e.reason))) || "Unhandled Promise error";
  window._lastScriptErr = m;
  window.showError("Async Error: " + m, false);
});

/* ⛶ Full screen: hides the browser's address and tool bars (the button sits by 📷 Chase).
   On a phone or tablet the game goes full screen by itself when you tap ENTER VICE CITY. */
window.LVSFull = {
  can: function () { var d = document.documentElement; return !!(d.requestFullscreen || d.webkitRequestFullscreen); },
  on: function () { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
  set: function (want) {
    try {
      var d = document.documentElement;
      if (want && !window.LVSFull.on()) {
        var pr = (d.requestFullscreen || d.webkitRequestFullscreen).call(d, { navigationUI: "hide" });
        var lock = function () { try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape").catch(function () {}); } catch (e) {} };
        if (pr && pr.then) pr.then(lock).catch(function () {}); else lock();
      } else if (!want && window.LVSFull.on()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } catch (e) {}
  },
  label: function () {
    var b = document.getElementById("btn-full"); if (!b) return;
    if (!window.LVSFull.can()) { b.style.display = "none"; return; }
    b.textContent = window.LVSFull.on() ? "⛶ Exit full" : "⛶ Full screen";
  }
};
document.addEventListener("fullscreenchange", function () { window.LVSFull.label(); });
document.addEventListener("webkitfullscreenchange", function () { window.LVSFull.label(); });

window.enterViceCity = function () {
  try { if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) window.LVSFull.set(true); } catch (e) {}
  if (!window._engineReady) { window._pendingAction = { type: "game" }; window.showToast("Entering Vice City once 3D engine loads…"); return; }
  LVS.Main.enterGame();
};
window.openMoCapTitle = function () {
  if (!window._engineReady) { window._pendingAction = { type: "mocap" }; window.showToast("Opening MoCap once 3D engine loads…"); return; }
  LVS.Main.openMoCap("title");
};
window.openUrlModal = function () {
  var m = document.getElementById("url-modal");
  if (m) { m.style.display = "flex"; var i = document.getElementById("url-input"); if (i) i.focus(); }
};
window.handleCharFileSelect = function (inp) {
  var f = inp && inp.files && inp.files[0];
  if (!f) return;
  var ext = (f.name || "").toLowerCase().split(".").pop();
  if (["glb", "gltf", "fbx", "obj"].indexOf(ext) < 0) {
    inp.value = "";
    window.showToast("Please pick a .glb, .gltf, .fbx or .obj 3D file.", 3200);
    return;
  }
  // Create blobUrl synchronously inside onchange before Android revokes content:// permission
  var blobUrl = URL.createObjectURL(f);
  var payload = { file: f, blobUrl: blobUrl, inputEl: inp };
  if (!window._engineReady) {
    window._pendingAction = { type: "file", payload: payload };
    window.showToast("Loading character once 3D engine is ready…");
    return;
  }
  LVS.Main.loadCharFile(payload);
};

function loadScriptWithTimeout(url, timeoutMs) {
  return new Promise(function (resolve, reject) {
    var s = document.createElement("script");
    var done = false;
    var tid = setTimeout(function () {
      if (done) return; done = true;
      try { s.remove(); } catch (e) {}
      reject(new Error("Timeout: " + url));
    }, timeoutMs || 15000);
    s.src = url;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = function () { if (done) return; done = true; clearTimeout(tid); resolve(); };
    s.onerror = function () {
      if (done) return; done = true; clearTimeout(tid);
      try { s.remove(); } catch (e) {}
      reject(new Error("Failed: " + url));
    };
    document.head.appendChild(s);
  });
}

function raceThreeMirrors(cacheBust) {
  var qs = cacheBust ? ("?cb=" + Date.now()) : "";
  var urls = [
    "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js" + qs,
    "https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js" + qs,
    "https://unpkg.com/three@0.128.0/build/three.min.js" + qs,
    "https://fastly.jsdelivr.net/npm/three@0.128.0/build/three.min.js" + qs
  ];
  return new Promise(function (resolve, reject) {
    if (window.THREE) { resolve(); return; }
    var finished = false, fails = 0;
    urls.forEach(function (u, idx) {
      setTimeout(function () {
        if (finished || window.THREE) { if (!finished) { finished = true; resolve(); } return; }
        loadScriptWithTimeout(u, 15000).then(function () {
          if (!finished && window.THREE) { finished = true; resolve(); }
        }).catch(function () {
          fails++;
          if (!finished && fails >= urls.length) { finished = true; reject(new Error("All Three.js CDN mirrors failed")); }
        });
      }, idx * 750);
    });
  });
}

LVS.ensureGLTFLoader = function () {
  if (window.THREE && THREE.GLTFLoader) return Promise.resolve();
  if (LVS._gltfPromise) return LVS._gltfPromise;
  var urls = [
    "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js",
    "https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js",
    "https://fastly.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"
  ];
  LVS._gltfPromise = loadScriptWithTimeout(urls[0], 12000)
    .catch(function () { return loadScriptWithTimeout(urls[1], 12000); })
    .catch(function () { return loadScriptWithTimeout(urls[2], 12000); })
    .catch(function (err) { LVS._gltfPromise = null; throw err; });
  return LVS._gltfPromise;
};

/* Loads a realistic rigged + animated human (three.js Soldier sample,
   a Mixamo-quality skinned character with Idle/Walk/Run clips) plus
   SkeletonUtils for cloning skinned meshes. Resolves with the gltf. */
LVS.ensureHumanModel = function () {
  if (LVS._humanPromise) return LVS._humanPromise;
  var skel = [
    "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/utils/SkeletonUtils.js",
    "https://unpkg.com/three@0.128.0/examples/js/utils/SkeletonUtils.js",
    "https://fastly.jsdelivr.net/npm/three@0.128.0/examples/js/utils/SkeletonUtils.js"
  ];
  var models = [
    "https://cdn.jsdelivr.net/gh/mrdoob/three.js@r128/examples/models/gltf/Soldier.glb",
    "https://threejs.org/examples/models/gltf/Soldier.glb"
  ];
  function loadModel(i) {
    return new Promise(function (resolve, reject) {
      if (i >= models.length) { reject(new Error("All human-model mirrors failed")); return; }
      new THREE.GLTFLoader().load(models[i], resolve, undefined, function () {
        loadModel(i + 1).then(resolve, reject);
      });
    });
  }
  LVS._humanPromise = LVS.ensureGLTFLoader()
    .then(function () {
      if (window.THREE && THREE.SkeletonUtils) return;
      return loadScriptWithTimeout(skel[0], 12000)
        .catch(function () { return loadScriptWithTimeout(skel[1], 12000); })
        .catch(function () { return loadScriptWithTimeout(skel[2], 12000); });
    })
    .then(function () { return loadModel(0); })
    .then(function (gltf) { LVS._humanGLTF = gltf; return gltf; })
    .catch(function (err) { LVS._humanPromise = null; throw err; });
  return LVS._humanPromise;
};

/* SkeletonUtils alone — needed to clone any skinned character. */
LVS.ensureSkeletonUtils = function () {
  if (window.THREE && THREE.SkeletonUtils) return Promise.resolve();
  if (LVS._skelPromise) return LVS._skelPromise;
  var urls = [
    "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/utils/SkeletonUtils.js",
    "https://unpkg.com/three@0.128.0/examples/js/utils/SkeletonUtils.js",
    "https://fastly.jsdelivr.net/npm/three@0.128.0/examples/js/utils/SkeletonUtils.js"
  ];
  LVS._skelPromise = loadScriptWithTimeout(urls[0], 12000)
    .catch(function () { return loadScriptWithTimeout(urls[1], 12000); })
    .catch(function () { return loadScriptWithTimeout(urls[2], 12000); })
    .catch(function (err) { LVS._skelPromise = null; throw err; });
  return LVS._skelPromise;
};

/* FBXLoader (+ fflate) for the Mixamo character library. */
LVS.ensureFBXLoader = function () {
  if (window.THREE && THREE.FBXLoader) return Promise.resolve();
  if (LVS._fbxPromise) return LVS._fbxPromise;
  var cdns = [
    "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/",
    "https://unpkg.com/three@0.128.0/examples/js/",
    "https://fastly.jsdelivr.net/npm/three@0.128.0/examples/js/"
  ];
  function tryCdn(i) {
    if (i >= cdns.length) return Promise.reject(new Error("FBXLoader mirrors failed"));
    var p = window.fflate ? Promise.resolve() : loadScriptWithTimeout(cdns[i] + "libs/fflate.min.js", 12000);
    return p.then(function () { return loadScriptWithTimeout(cdns[i] + "loaders/FBXLoader.js", 12000); })
      .catch(function () { return tryCdn(i + 1); });
  }
  LVS._fbxPromise = tryCdn(0).catch(function (err) { LVS._fbxPromise = null; throw err; });
  return LVS._fbxPromise;
};

window._bootThree = function (forceRetry) {
  if (window._engineReady && !forceRetry) return;
  window.LVSBar(0.04);
  raceThreeMirrors(!!forceRetry).then(
    function onThreeLoaded() {
      if (LVS.Main && typeof LVS.Main.boot === "function") {
        try {
          LVS.Main.boot();
        } catch (bootErr) {
          window.showError("Engine Boot Error: " + (bootErr.message || bootErr), true);
          return;
        }
        LVS.ensureGLTFLoader().catch(function () {});
      } else {
        window.showError("Engine Boot Error: LVS.Main did not register." + (window._lastScriptErr ? " (" + window._lastScriptErr + ")" : ""), true);
      }
    },
    function onCdnFailed() {
      window.showError("Failed to load Three.js CDN. Check internet connection & tap Retry.", true);
    }
  );
};

setTimeout(function () {
  if (window._lvsBootStarted) return;
  var req = ["State","Audio","Physics","World","Vehicles","Character","Pedestrians","AutoRigger","Animator","RigStudio","MoCapStudio","Controls","Main"];
  var miss = req.filter(function (k) { return !LVS[k]; });
  if (miss.length) {
    window.showError("Missing module(s): " + miss.join(", ") + (window._lastScriptErr ? " (" + window._lastScriptErr + ")" : ""), true);
  }
}, 2500);
  
