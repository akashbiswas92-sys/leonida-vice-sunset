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

  /* The right-hand column of buttons (Studios, Outfit, Edit, Cast, Minds, Society…):
     one stack that always starts below the top HUD bar, so the buttons never
     overlap however the bar wraps on a narrow phone screen. When the whole column
     won't fit above the touch pad (a phone held sideways), it folds into one
     "☰ Menu" button; tapped, the buttons open in two columns beside the pad and
     close again once one is used or you tap elsewhere. */
  var stack = null, menuBtn = null, menuOpen = false, folded = false;
  function visible(el) { return !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== "none"; }   // (offsetParent is null for fixed elements)
  function placeStack() {
    if (!stack) return;
    var hud = document.getElementById("hud-top"), top = 150;
    if (hud && hud.offsetHeight) {
      var b = 0;
      Array.prototype.forEach.call(hud.querySelectorAll("button, .pill, div"), function (el) { if (el.offsetParent && el.offsetHeight < 80) b = Math.max(b, el.getBoundingClientRect().bottom); });
      if (b > 0) top = b + 8;
    }
    stack.style.top = Math.round(top) + "px";
    // room below: down to the touch pad (when shown), else the bottom of the screen
    var pad = document.querySelector("#touch-controls .pad-right"), limit = window.innerHeight - 10, padW = 0;
    if (pad && visible(document.getElementById("touch-controls"))) { var pr = pad.getBoundingClientRect(); limit = pr.top - 8; padW = pr.width; }
    var items = Array.prototype.filter.call(stack.children, function (c) { return c !== menuBtn && c.style.display !== "none"; });
    var need = 0; items.forEach(function (c) { need += (c.offsetHeight || c._h || 34) + 6; if (c.offsetHeight) c._h = c.offsetHeight; });
    var fold = items.length > 1 && top + need > limit;
    if (fold !== folded) { folded = fold; if (!fold) menuOpen = false; }
    menuBtn.style.display = folded ? "" : "none";
    menuBtn.textContent = folded && menuOpen ? "✕ Close" : "☰ Menu";
    Array.prototype.forEach.call(stack.children, function (c) {
      if (c === menuBtn) return;
      c.style.visibility = folded && !menuOpen ? "hidden" : "";
      c.style.position = folded && !menuOpen ? "absolute" : "static";     // out of the flow while folded
    });
    if (folded && menuOpen) {
      stack.style.display = "grid"; stack.style.gridTemplateColumns = "repeat(2, auto)"; stack.style.justifyItems = "end";
      stack.style.right = Math.round(padW ? Math.min(padW + 22, window.innerWidth * 0.45) : 12) + "px";
      menuBtn.style.gridColumn = "1 / -1";
    } else {
      stack.style.display = "flex"; stack.style.right = "12px"; menuBtn.style.gridColumn = "";
    }
  }
  function sideButton(btn, order) {
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "side-stack";
      stack.style.cssText = "position:fixed;right:12px;top:150px;z-index:2000;display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none;";
      document.body.appendChild(stack);
      menuBtn = document.createElement("button");
      menuBtn.id = "btn-side-menu"; menuBtn.type = "button"; menuBtn.dataset.order = -1;
      menuBtn.style.cssText = "background:rgba(27,30,39,0.9);color:#fff;border:1px solid rgba(255,255,255,0.3);border-radius:18px;padding:7px 14px;font:700 13px system-ui;cursor:pointer;pointer-events:auto;display:none;";
      menuBtn.onclick = function (e) { e.stopPropagation(); menuOpen = !menuOpen; placeStack(); };
      stack.appendChild(menuBtn);
      // a button used, or a tap anywhere else: the folded menu closes
      stack.addEventListener("click", function (e) {
        if (!folded || !menuOpen || e.target === menuBtn) return;
        setTimeout(function () { menuOpen = false; placeStack(); }, 0);
      });
      document.addEventListener("pointerdown", function (e) {
        if (!folded || !menuOpen) return;
        var sm = document.getElementById("studios-menu");
        if (stack.contains(e.target) || (sm && sm.contains(e.target))) return;
        menuOpen = false; placeStack();
      }, true);
      window.addEventListener("resize", placeStack);
      window.addEventListener("orientationchange", function () { setTimeout(placeStack, 300); });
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
  
