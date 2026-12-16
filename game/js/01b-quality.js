/* =========================================================================
   LVS.Quality — graphics settings by device (🎛 Studios → ⚙ Graphics)
   - Auto (the default) picks Low, Medium or High from the device (phone or
     not, memory, cores), then steps down once at a time while the frame rate
     stays under 26 fps for two 4-second spells in a row.
   - Low: no shadows, pixel ratio 1, plants and props drawn to 40 % of the
     distance. Medium: 1024 shadows, ratio 1.25, 70 %. High: 2048, up to 1.5,
     all of it (as the game always was).
   - Stored in localStorage "lvs-quality" (auto | low | medium | high).
   ========================================================================= */
window.LVS = window.LVS || {};

LVS.Quality = (function () {
  var PRESETS = {
    low:    { name: "Low",    pr: 1,    shadows: false, shadowMap: 1024, draw: 0.4 },
    medium: { name: "Medium", pr: 1.25, shadows: true,  shadowMap: 1024, draw: 0.7 },
    high:   { name: "High",   pr: 1.5,  shadows: true,  shadowMap: 2048, draw: 1 }
  };
  var ORDER = ["auto", "low", "medium", "high"];
  var level = "auto", eff = "high", st = null, listeners = [];
  try { var sv = localStorage.getItem("lvs-quality"); if (ORDER.indexOf(sv) >= 0) level = sv; } catch (e) {}

  function guess() {
    var ua = navigator.userAgent || "", phone = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820);
    var mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
    if (!phone) return mem >= 4 ? "high" : "medium";
    return mem >= 6 && cores >= 8 ? "medium" : "low";
  }
  function resolve() { eff = level === "auto" ? guess() : level; }
  resolve();

  function sunOf() {
    var s = null; if (st && st.scene) st.scene.traverse(function (o) { if (!s && o.isDirectionalLight && o.castShadow) s = o; });
    return s;
  }
  function apply() {
    if (!st || !st.renderer) return;
    var q = PRESETS[eff], R = st.renderer;
    R.setPixelRatio(Math.min(q.pr, window.devicePixelRatio || 1));
    R.setSize(window.innerWidth, window.innerHeight);
    if (R.shadowMap.enabled !== q.shadows) {
      R.shadowMap.enabled = q.shadows;
      st.scene.traverse(function (o) {            // materials compile with or without shadows: rebuild them
        var m = o.material; if (!m) return;
        (Array.isArray(m) ? m : [m]).forEach(function (x) { x.needsUpdate = true; });
      });
    }
    var sun = sunOf();
    if (sun && sun.shadow.mapSize.x !== q.shadowMap) {
      sun.shadow.mapSize.set(q.shadowMap, q.shadowMap);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    listeners.forEach(function (f) { try { f(eff); } catch (e) {} });
  }

  // Auto: watch the frame rate in the city and step down when it's too low
  var fr = { t: 0, n: 0, slow: 0, last: 0 };
  function frame() {
    if (level !== "auto" || !st || st.appMode !== "game" || document.hidden) { fr.t = 0; fr.n = 0; return; }
    var now = performance.now();
    if (!fr.last) { fr.last = now; return; }
    var dt = now - fr.last; fr.last = now;
    if (dt > 500) return;                          // a hitch (tab switch, loading): not counted
    fr.t += dt; fr.n++;
    if (fr.t < 4000) return;
    var fps = fr.n * 1000 / fr.t; fr.t = 0; fr.n = 0;
    fr.slow = fps < 26 ? fr.slow + 1 : 0;
    if (fr.slow >= 2 && eff !== "low") {
      fr.slow = 0;
      eff = eff === "high" ? "medium" : "low";
      apply();
      if (window.showToast) window.showToast("⚙ Graphics: Auto → " + PRESETS[eff].name + " (it was running slowly)", 2600);
    }
  }

  function init(state) {
    st = state;
    apply();
    (function loop() { frame(); requestAnimationFrame(loop); })();
  }
  function set(l) {
    if (ORDER.indexOf(l) < 0) return;
    level = l; try { localStorage.setItem("lvs-quality", l); } catch (e) {}
    resolve(); fr.slow = 0; apply();
  }
  function cycle() { set(ORDER[(ORDER.indexOf(level) + 1) % ORDER.length]); return label(); }
  function label() { return level === "auto" ? "Auto (" + PRESETS[eff].name + ")" : PRESETS[eff].name; }

  return {
    init: init, set: set, cycle: cycle, label: label, level: function () { return level; }, effective: function () { return eff; },
    draw: function () { return PRESETS[eff].draw; },                // how far plants and props are drawn (× their own distance)
    onChange: function (f) { listeners.push(f); }, PRESETS: PRESETS
  };
})();
