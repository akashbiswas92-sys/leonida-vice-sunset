LVS.Controls = (function () {
  var $ = LVS.State.$, on = LVS.State.on;

  function init(cb) {
    var st = LVS.State.state;
    window.addEventListener("keydown", function (e) {
      st.keys[e.code] = true;
      if (st.appMode !== "game") return;
      if (e.code === "Space" && st.player.onGround && !st.player.inVehicle) { st.player.vy = 6.4; st.player.onGround = false; LVS.Audio.jump(); }
      if (e.code === "KeyE") st.emoteTimer = 2.4;
      if (e.code === "KeyF") LVS.Vehicles.toggleEnterExit(st);
    });
    window.addEventListener("keyup", function (e) { st.keys[e.code] = false; });

    on("btn-hud-url", "click", function () { if (cb.onOpenUrl) cb.onOpenUrl(); });
    on("btn-rerig", "click", function () { if (cb.onReRig) cb.onReRig(1); });
    on("btn-restpose", "click", function () { if (cb.onReRig) cb.onReRig(2); });
    on("btn-flip", "click", function () { if (cb.onFlip) cb.onFlip(); });
    on("btn-mocap-hud", "click", function () { if (cb.onMoCap) cb.onMoCap(); });
    on("btn-cam", "click", function () {
      st.camMode = (st.camMode + 1) % 3;
      $("btn-cam").textContent = ["📷 Chase", "📷 Wide", "📷 Front"][st.camMode];
    });
    on("btn-touch-toggle", "click", function () {
      st.touchEnabled = !st.touchEnabled;
      $("btn-touch-toggle").textContent = "📱 Touch: " + (st.touchEnabled ? "ON" : "OFF");
      LVS.State.setMode("game");
    });

    var base = $("joy-base"), knob = $("joy-knob"), jId = null;
    if (base) {
      base.addEventListener("pointerdown", function (e) { jId = e.pointerId; base.setPointerCapture(jId); });
      base.addEventListener("pointermove", function (e) {
        if (e.pointerId !== jId) return;
        var rc = base.getBoundingClientRect(), cx = rc.left + rc.width / 2, cy = rc.top + rc.height / 2;
        var dx = e.clientX - cx, dy = e.clientY - cy, maxR = rc.width * 0.36;
        var d = Math.hypot(dx, dy); if (d > maxR) { dx = dx / d * maxR; dy = dy / d * maxR; }
        st.joyX = dx / maxR; st.joyY = dy / maxR;
        knob.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
      });
      var endJoy = function () { jId = null; st.joyX = 0; st.joyY = 0; knob.style.transform = "translate(-50%, -50%)"; };
      base.addEventListener("pointerup", endJoy); base.addEventListener("pointercancel", endJoy);
    }
    on("btn-sprint", "click", function () { st.sprinting = !st.sprinting; $("btn-sprint").classList.toggle("on", st.sprinting); });
    on("btn-jump", "click", function () { if (st.player.onGround && !st.player.inVehicle) { st.player.vy = 6.4; st.player.onGround = false; LVS.Audio.jump(); } });
    on("btn-emote", "click", function () { st.emoteTimer = 2.4; });
    on("btn-car", "click", function () { LVS.Vehicles.toggleEnterExit(st); });

    var cv = $("webgl-canvas"), orb = false, ox = 0;
    if (cv) {
      cv.addEventListener("pointerdown", function (e) { if (st.appMode === "game") { orb = true; ox = e.clientX; } });
      window.addEventListener("pointermove", function (e) { if (orb && st.appMode === "game") { st.camYaw -= (e.clientX - ox) * 0.008; ox = e.clientX; } });
      window.addEventListener("pointerup", function () { orb = false; });
    }
  }

  function renderMinimap() {
    var c = $("minimap"); if (!c) return;
    var ctx = c.getContext("2d"), st = LVS.State.state;
    ctx.fillStyle = "#a89f8c"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#565a60"; ctx.fillRect(22, 0, 34, c.height);
    ctx.fillStyle = "#e9d6a9"; ctx.fillRect(56, 0, 12, c.height);
    ctx.fillStyle = "#2fa8a0"; ctx.fillRect(68, 0, 14, c.height);
    var px = st.player.inVehicle ? st.player.inVehicle.mesh.position.x : st.player.x;
    var pz = st.player.inVehicle ? st.player.inVehicle.mesh.position.z : st.player.z;
    function dot(x, z, col, r) {
      var mx = 39 + (x - px) * 1.1, my = 56 + (z - pz) * 0.55;
      if (my < -4 || my > c.height + 4) return;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill();
    }
    st.cars.forEach(function (v) { dot(v.mesh.position.x, v.mesh.position.z, "#5ce1ff", 2.5); });
    st.police.forEach(function (v) { dot(v.mesh.position.x, v.mesh.position.z, "#ff3b5c", 3); });
    st.rings.forEach(function (r) { if (r.active) dot(r.mesh.position.x, r.mesh.position.z, "#ffd700", 2.5); });
    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(39, 56, 3.8, 0, Math.PI * 2); ctx.fill();
  }

  return { init: init, renderMinimap: renderMinimap };
})();
  
