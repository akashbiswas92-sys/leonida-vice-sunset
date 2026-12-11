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
    mocapClips: { walk: null, sprint: null, idle: null, jump: null, emote: null },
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

  return { $: $, on: on, state: state, setMode: setMode };
})();
  
