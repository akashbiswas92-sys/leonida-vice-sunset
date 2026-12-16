LVS.Controls = (function () {
  var $ = LVS.State.$, on = LVS.State.on;
  var CAMS = ["📷 Chase", "📷 Wide", "📷 Front", "📷 Top", "📷 First person"];

  function init(cb) {
    var st = LVS.State.state;
    window.addEventListener("keydown", function (e) {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;   // typing (a chat, a name) never moves you
      st.keys[e.code] = true;
      if (st.appMode !== "game") return;
      if (e.code === "Space" && st.player.onGround && !st.player.inVehicle && !driving()) { st.player.vy = 7.0; st.player.onGround = false; LVS.Audio.jump(); }
      if (e.code === "KeyE") { if (st.player.swim && LVS.Swim) LVS.Swim.dive(); else st.emoteTimer = 2.4; }      // in the water: 🤿 dive
      if (e.code === "KeyF") LVS.Vehicles.toggleEnterExit(st);
      if (e.code === "KeyU" && LVS.Civic) LVS.Civic.use();                 // ✋ use what's in front of you: the ATM, a table, a cooler (js/03p-civic.js)
      if (e.code === "KeyH" && LVS.Vehicles.boardVehicle) LVS.Vehicles.boardVehicle(st);           // 🎫 ride as a passenger
      // camera: + / − zoom, Page Up / Page Down tilt, B cycles the views
      if (e.code === "Equal" || e.code === "NumpadAdd") st.camZoom = Math.max(0.35, (st.camZoom || 1) / 1.15);
      if (e.code === "Minus" || e.code === "NumpadSubtract") st.camZoom = Math.min(2.6, (st.camZoom || 1) * 1.15);
      if (e.code === "PageUp") st.camTilt = Math.min(1.25, (st.camTilt || 0) + 0.12);
      if (e.code === "PageDown") st.camTilt = Math.max(-0.5, (st.camTilt || 0) - 0.12);
      if (e.code === "KeyB" && $("btn-cam")) $("btn-cam").click();
    });
    window.addEventListener("keyup", function (e) { st.keys[e.code] = false; });

    on("btn-hud-url", "click", function () { if (cb.onOpenUrl) cb.onOpenUrl(); });
    on("btn-rerig", "click", function () { if (cb.onReRig) cb.onReRig(1); });
    on("btn-restpose", "click", function () { if (cb.onReRig) cb.onReRig(2); });
    on("btn-flip", "click", function () { if (cb.onFlip) cb.onFlip(); });
    on("btn-mocap-hud", "click", function () { if (cb.onMoCap) cb.onMoCap(); });
    on("btn-cam", "click", function () {
      st.camMode = (st.camMode + 1) % CAMS.length;
      $("btn-cam").textContent = CAMS[st.camMode];
    });
    on("btn-full", "click", function () { if (window.LVSFull) window.LVSFull.set(!window.LVSFull.on()); });
    if (window.LVSFull) window.LVSFull.label();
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
    // at the wheel (a car, an auto, a bus, the ferry's helm) SPRINT is ⛽ GAS and JUMP is 🛑 BRAKE, held down
    on("btn-sprint", "click", function () { if (driving()) return; st.sprinting = !st.sprinting; $("btn-sprint").classList.toggle("on", st.sprinting); });
    on("btn-sprint", "pointerdown", function (e) { if (!driving()) return; e.preventDefault(); st.gas = true; });
    on("btn-jump", "pointerdown", function (e) {
      e.preventDefault();
      if (driving()) { st.brake = true; return; }
      if (st.player.onGround && !st.player.inVehicle) { st.player.vy = 7.0; st.player.onGround = false; LVS.Audio.jump(); }
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (ev) {
      on("btn-sprint", ev, function () { st.gas = false; });
      on("btn-jump", ev, function () { st.brake = false; });
    });
    // the two buttons say what they do now
    var wasDriving = null;
    setInterval(function () {
      var d = driving(); if (d === wasDriving) return; wasDriving = d;
      var s = $("btn-sprint"), j = $("btn-jump");
      if (s) { s.innerHTML = d ? "<span>⛽</span><span>GAS</span>" : "<span>⚡</span><span>SPRINT</span>"; s.classList.toggle("on", !d && !!st.sprinting); s.classList.toggle("drive", d); }
      if (j) { j.innerHTML = d ? "<span>🛑</span><span>BRAKE</span>" : "<span>↑</span><span>JUMP</span>"; j.classList.toggle("drive", d); }
      if (!d) { st.gas = false; st.brake = false; }
    }, 150);
    on("btn-emote", "click", function () { if (st.player.swim && LVS.Swim) LVS.Swim.dive(); else st.emoteTimer = 2.4; });
    on("btn-car", "click", function () { LVS.Vehicles.toggleEnterExit(st); });
    on("btn-board", "click", function () { LVS.Vehicles.boardVehicle(st); });

    function driving() {
      var p = st.player, v = p.inVehicle;
      if (v && v.isPlayer && !p.bus) return true;
      return !!(p.ferry && LVS.Ferry && LVS.Ferry.atHelm && LVS.Ferry.atHelm());
    }
    var cv = $("webgl-canvas"), orb = false, ox = 0, oy = 0;
    if (cv) {
      // a short tap without dragging picks a person to look at up close.
      // Only fingers that start on the city count (the joystick and buttons are
      // their own fingers): one drags the camera round and up or down, two pinch to zoom
      var tx0 = 0, ty0 = 0, tt0 = 0, moved = 0, fingers = {}, pinch0 = 0, zoom0 = 1;
      var nF = function () { return Object.keys(fingers).length; };
      var spread = function () { var k = Object.keys(fingers); return k.length < 2 ? 0 : Math.hypot(fingers[k[0]].x - fingers[k[1]].x, fingers[k[0]].y - fingers[k[1]].y); };
      cv.addEventListener("pointerdown", function (e) {
        if (st.appMode !== "game") return;
        fingers[e.pointerId] = { x: e.clientX, y: e.clientY };
        if (nF() === 1) { orb = e.pointerId; ox = e.clientX; oy = e.clientY; tx0 = e.clientX; ty0 = e.clientY; tt0 = performance.now(); moved = 0; }
        else if (nF() === 2) { orb = false; moved = 99; pinch0 = spread(); zoom0 = st.camZoom || 1; }
      });
      window.addEventListener("pointermove", function (e) {
        if (st.appMode !== "game" || !fingers[e.pointerId]) return;
        fingers[e.pointerId].x = e.clientX; fingers[e.pointerId].y = e.clientY;
        if (nF() >= 2) { var sp = spread(); if (pinch0 > 10 && sp > 10) st.camZoom = Math.max(0.35, Math.min(2.6, zoom0 * pinch0 / sp)); return; }
        if (orb !== e.pointerId) return;
        moved = Math.max(moved, Math.hypot(e.clientX - tx0, e.clientY - ty0));
        var dx = e.clientX - ox, dy = e.clientY - oy; ox = e.clientX; oy = e.clientY;
        if (!(LVS.Face && LVS.Face.orbit(dx))) { st.camYaw -= dx * 0.008; st.camTilt = Math.max(-0.5, Math.min(1.25, (st.camTilt || 0) + dy * 0.005)); }
        else LVS.Face.zoom(dy * 4);        // in a face close-up, dragging up or down zooms in or out
      });
      var lift = function (e) {
        if (!fingers[e.pointerId]) return;
        if (orb === e.pointerId && moved < 10 && performance.now() - tt0 < 450 && LVS.Face && e.type === "pointerup") LVS.Face.tap(e.clientX, e.clientY);
        delete fingers[e.pointerId];
        if (orb === e.pointerId) orb = false;
        var k = Object.keys(fingers); if (k.length === 1) { orb = +k[0]; ox = fingers[k[0]].x; oy = fingers[k[0]].y; }
      };
      window.addEventListener("pointerup", lift); window.addEventListener("pointercancel", lift);
      cv.addEventListener("wheel", function (e) {
        if (st.appMode !== "game") return;
        e.preventDefault();
        if (LVS.Face && LVS.Face.zoom(e.deltaY)) return;
        st.camZoom = Math.max(0.35, Math.min(2.6, (st.camZoom || 1) * (1 + Math.max(-0.3, Math.min(0.3, e.deltaY * 0.0012)))));
      }, { passive: false });
    }
  }

  /* Minimap centred on the player (north up = -z), 0.55 px per metre:
     sea, beach, the seafront road and shops, and the city district's
     streets, blocks and buildings. */
  var mapCache = null;
  function renderMinimap() {
    var c = $("minimap"); if (!c) return;
    var ctx = c.getContext("2d"), st = LVS.State.state;
    var px = st.player.inVehicle ? st.player.inVehicle.mesh.position.x : st.player.x;
    var pz = st.player.inVehicle ? st.player.inVehicle.mesh.position.z : st.player.z;
    var K = 0.55, cx = c.width / 2, cy = c.height / 2;
    function X(x) { return cx + (x - px) * K; }
    function Y(z) { return cy + (z - pz) * K; }
    function rect(x0, x1, z0, z1, col) {
      var a = X(x0), b = X(x1), t = Y(z0), u = Y(z1);
      if (b < 0 || a > c.width || u < 0 || t > c.height) return;
      ctx.fillStyle = col; ctx.fillRect(a, t, Math.max(1, b - a), Math.max(1, u - t));
    }
    if (LVS.WorldMap) LVS.WorldMap.drawMini(ctx, X, Y, K, c.width, c.height);     // the whole world (js/11c-worldmap.js)
    else { ctx.fillStyle = "#8f877a"; ctx.fillRect(0, 0, c.width, c.height); rect(52, 400, -400, 400, "#2fa8a0"); }
    if (!LVS.WorldMap) {
    rect(16, 52, -400, 400, "#e9d6a9");
    rect(-9, 9, -210, 210, "#565a60");
    rect(-15.5, -9, -210, 210, "#a89f8c"); rect(9, 15.5, -210, 210, "#a89f8c");
    for (var bz = -180; bz <= 180; bz += 20) rect(-31, -18, bz - 8, bz + 8, "#b5a58c");
    if (!mapCache && LVS.City) mapCache = LVS.City.mapRects();
    if (mapCache) for (var i = 0; i < mapCache.length; i++) { var r = mapCache[i]; rect(r.x0, r.x1, r.z0, r.z1, r.col); }
    }
    function dot(x, z, col, rr) {
      var mx = X(x), my = Y(z);
      if (mx < -4 || mx > c.width + 4 || my < -4 || my > c.height + 4) return;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(mx, my, rr, 0, Math.PI * 2); ctx.fill();
    }
    if (st.residents) st.residents.forEach(function (r) { if (!r.inside) dot(r.x, r.z, "#f3e3c3", 1.2); });
    st.cars.forEach(function (v) { dot(v.mesh.position.x, v.mesh.position.z, "#5ce1ff", 2.2); });
    st.police.forEach(function (v) { dot(v.mesh.position.x, v.mesh.position.z, "#ff3b5c", 2.6); });
    st.rings.forEach(function (r) { if (r.active) dot(r.mesh.position.x, r.mesh.position.z, "#ffd700", 2.2); });
    if (LVS.WorldMap) LVS.WorldMap.drawMiniMarks(ctx, X, Y, c.width, c.height);
    // facing arrow
    var yaw = st.player.inVehicle ? st.player.inVehicle.yaw : st.player.yaw;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-yaw + Math.PI);
    ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#222"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -5.5); ctx.lineTo(4, 4); ctx.lineTo(0, 2); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  return { init: init, renderMinimap: renderMinimap };
})();
  
