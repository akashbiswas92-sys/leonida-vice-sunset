LVS.State = (function () {
  function $(id) { return document.getElementById(id); }
  function on(id, ev, fn) { var el = $(id); if (el) el.addEventListener(ev, fn); return el; }

  var state = {
    appMode: "title",
    touchEnabled: ("ontouchstart" in window) || (navigator.maxTouchPoints > 0),
    renderer: null, scene: null, camera: null,
    elapsed: 0, cash: 1250, wanted: 0, wantedTimer: 0,
    camMode: 0, camYaw: 0, camPitch: 0.24,
    keys: {}, joyX: 0, joyY: 0, sprinting: false, emoteTimer: 0,
    player: {
      x: 0, y: 0, z: 0, vy: 0, yaw: 0, speed: 0, onGround: true,
      inVehicle: null, root: null, rig: null, customSrc: null,
      joints: null, extraBones: [], coreImpact: {}, coreEdits: {}, restPose: {}, flipped: false
    },
    mocapClips: { walk: null, sprint: null, idle: null, jump: null, emote: null, action: null },
    rings: [], cars: [], peds: [], police: [], heli: null
  };

  function setMode(mode) {
    state.appMode = mode;
    if (document.body) document.body.setAttribute("data-mode", mode);
    var map = {
      "title-screen": mode === "title" ? "flex" : "none",
      "hud-top": mode === "game" ? "flex" : "none",
      "touch-controls": (mode === "game" && state.touchEnabled) ? "flex" : "none",
      "desktop-hint": (mode === "game" && !state.touchEnabled) ? "block" : "none",
      "rig-studio": mode === "rig" ? "flex" : "none",
      "mocap-studio": mode === "mocap" ? "flex" : "none"
    };
    for (var k in map) { var el = $(k); if (el) el.style.display = map[k]; }
  }

  /* The right-hand column of buttons (Outfit, Edit, Cast, Minds, People):
     one stack that always starts below the top HUD bar, so the buttons never
     overlap however the bar wraps on a narrow phone screen. */
  var stack = null;
  function placeStack() {
    if (!stack) return;
    var hud = document.getElementById("hud-top"), top = 150;
    if (hud && hud.offsetHeight) {
      var b = 0;
      Array.prototype.forEach.call(hud.querySelectorAll("button, .pill, div"), function (el) { if (el.offsetParent && el.offsetHeight < 80) b = Math.max(b, el.getBoundingClientRect().bottom); });
      if (b > 0) top = b + 8;
    }
    stack.style.top = Math.round(top) + "px";
  }
  function sideButton(btn, order) {
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "side-stack";
      stack.style.cssText = "position:fixed;right:12px;top:150px;z-index:2000;display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none;";
      document.body.appendChild(stack);
      window.addEventListener("resize", placeStack);
      setInterval(placeStack, 600);
    }
    btn.style.position = "static"; btn.style.top = ""; btn.style.right = "";
    btn.style.pointerEvents = "auto";
    btn.dataset.order = order;
    var next = null;
    Array.prototype.forEach.call(stack.children, function (c) { if (!next && +c.dataset.order > order) next = c; });
    stack.insertBefore(btn, next);
    placeStack();
  }
  return { $: $, on: on, state: state, setMode: setMode, sideButton: sideButton };
})();
  
