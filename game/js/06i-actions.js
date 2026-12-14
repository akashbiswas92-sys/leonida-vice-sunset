/* MODULE 6i: 🎬 ACTIONS — the extra animations a loaded character came with.
   A rigged model (Mixamo, Meshy ...) often brings more clips than the game's
   Idle / Walk / Run / Jump / Emote: waving, agreeing, a dance, a pose. The
   ones not picked for those (Cast → 🎞) are listed here, in the fight pad's corner (or
   press G on a keyboard). Tap one to play it; it plays on until you move,
   or tap it again. */
LVS.Actions = (function () {
  var st = null, btn = null, menu = null, playing = null, t0 = 0, lastKey = "";

  function list() {
    var p = st && st.player;
    if (!p || !p.rig || p.rig.isProcedural || p.inVehicle) return [];
    var L = LVS.NativeAnim && LVS.NativeAnim.extras ? LVS.NativeAnim.extras(p.rig).slice() : [];
    // 🤝 your own actions (js/06n-actionstudio.js) come first
    var mine = LVS.ActionStudio ? LVS.ActionStudio.list().filter(function (a) { return a.clip && a.clip.frames; }).map(function (a) { return { name: "act:" + a.id, label: "🤝 " + a.name, duration: a.clip.duration / (a.speed || 1), custom: true }; }) : [];
    return mine.concat(L);
  }
  function pretty(n) { return String(n).replace(/^.*\|/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim(); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function play(name) {
    if (/^act:/.test(name)) { playing = null; if (menu) menu.style.display = "none"; sync(); LVS.ActionStudio.start(name.slice(4)); return; }
    if (playing === name) { stop(); return; }
    playing = name; t0 = st.elapsed;
    if (menu) menu.style.display = "none";
    if (window.showToast) window.showToast("🎬 " + pretty(name) + " — move to stop", 1500);
    sync();
  }
  function stop() { playing = null; sync(); }
  function toggleMenu() {
    var L = list();
    if (!L.length) {
      if (LVS.ActionStudio && st.player.rig && !st.player.rig.isProcedural) { LVS.ActionStudio.toggle(true); if (window.showToast) window.showToast("No actions yet — make one here", 1800); return; }
      if (window.showToast) window.showToast("This character has no extra actions", 1600); return;
    }
    if (!menu) {
      menu = document.createElement("div"); menu.id = "actions-menu";
      menu.style.cssText = "position:fixed;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 230px);z-index:2003;width:min(230px,70vw);max-height:46vh;overflow:auto;" +
        "background:rgba(18,16,28,0.95);border:1px solid rgba(255,255,255,0.2);border-radius:14px;padding:6px;display:none;font:600 13px system-ui;color:#fff;";
      document.body.appendChild(menu);
      // a tap anywhere else closes it (the 🎬 button toggles it itself)
      document.addEventListener("pointerdown", function (e) {
        if (menu.style.display === "none" || menu.contains(e.target) || (btn && btn.contains(e.target))) return;
        menu.style.display = "none";
      }, true);
      menu.addEventListener("click", function (e) {
        if (e.target.closest("[data-x]")) { menu.style.display = "none"; return; }
        if (e.target.closest("[data-studio-open]")) { menu.style.display = "none"; LVS.ActionStudio.toggle(true); return; }
        var b = e.target.closest("[data-a]"); if (!b) return;
        if (b.dataset.a === "") stop(); else play(b.dataset.a);
        menu.style.display = "none";
      });
    }
    if (menu.style.display !== "none") { menu.style.display = "none"; return; }
    menu.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;padding:2px 4px 6px"><span style="opacity:.7;font:11px system-ui">🎬 Actions</span>' +
      '<button type="button" data-x="1" aria-label="Close" style="background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.2);color:#fff;border-radius:12px;width:28px;height:28px;font-size:14px;cursor:pointer">✕</button></div>' + L.map(function (c) {
      var on = c.name === playing;
      return '<button type="button" data-a="' + esc(c.name) + '" style="display:block;width:100%;text-align:left;margin:0 0 4px;padding:8px 10px;border-radius:10px;cursor:pointer;color:#fff;font:600 13px system-ui;' +
        'border:1px solid ' + (on ? '#5ce1ff' : 'rgba(255,255,255,.15)') + ';background:' + (on ? 'rgba(34,180,220,.3)' : 'rgba(40,36,58,.9)') + '">' + (on ? "■ " : "▶ ") + esc(c.label || pretty(c.name)) +
        ' <span style="opacity:.55;font-weight:400;font-size:11px">' + c.duration.toFixed(1) + 's</span></button>';
    }).join("") + (LVS.ActionStudio ? '<button type="button" data-studio-open="1" style="display:block;width:100%;margin:0 0 4px;padding:7px;border-radius:10px;border:1px dashed rgba(255,255,255,.3);background:transparent;color:#fff;font:600 12px system-ui;cursor:pointer">＋ Make an action (🤝 Action Studio)</button>' : "") + (playing ? '<button type="button" data-a="" style="display:block;width:100%;padding:7px;border-radius:10px;border:none;background:#444;color:#fff;font:600 12px system-ui;cursor:pointer">Stop</button>' : '');
    place();
    menu.style.display = "block";
  }
  // above the fight pad (or the action buttons), never over the 🎬 button that opened it
  function place() {
    var pad = document.getElementById("fight-pad") || (btn && btn.parentNode), r = pad && pad.getBoundingClientRect && pad.getBoundingClientRect();
    var bottom = r && r.height ? Math.max(12, window.innerHeight - r.top + 8) : 230;
    menu.style.bottom = bottom + "px";
    menu.style.maxHeight = Math.max(120, window.innerHeight - bottom - 90) + "px";
  }
  function sync() {
    if (!btn) return;
    var L = list(), key = L.map(function (c) { return c.name; }).join("|");
    var p = st.player, canMake = !!(LVS.ActionStudio && p && p.rig && !p.rig.isProcedural && !p.inVehicle);
    btn.style.display = L.length || canMake ? "" : "none";
    btn.classList.toggle("on", !!playing);
    if (key !== lastKey) { lastKey = key; if (playing && key.split("|").indexOf(playing) < 0) playing = null; if (menu) menu.style.display = "none"; }
  }
  /* The player's animation this frame: the action, or null (moving stops it). */
  function current(moving) {
    if (!playing) return null;
    var p = st.player;
    if (moving || !p.onGround || p.inVehicle || st.fightLock || st.blocking) { stop(); return null; }
    return { name: playing, t: st.elapsed - t0 };
  }
  function init(state) {
    if (st) return;
    st = state;
    window.addEventListener("keydown", function (e) {
      if (e.code === "KeyG" && st.appMode === "game" && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) toggleMenu();
    });
    // the button sits in the fight pad's top-left corner (js/06j-fightpad.js),
    // or with Block and Punch without it
    var tries = 0, wait = setInterval(function () {
      var fp = document.getElementById("fight-pad"), punch = document.getElementById("btn-punch");
      if (!fp && !punch && ++tries < 600) return;
      clearInterval(wait);
      btn = document.createElement("button");
      btn.id = "btn-actions"; btn.type = "button"; btn.className = "act-btn";
      btn.innerHTML = "<span>🎬</span><span>ACTIONS</span>";
      if (fp) {
        btn.className = "act-btn pad-mini"; btn.innerHTML = "🎬"; btn.title = "Actions (G)";
        btn.style.left = "2px"; btn.style.top = "4px";
        btn.addEventListener("pointerdown", function (e) { e.preventDefault(); toggleMenu(); });
        fp.appendChild(btn); sync(); return;
      }
      btn.style.display = "none";
      btn.addEventListener("pointerdown", function (e) { e.preventDefault(); toggleMenu(); });
      if (punch && punch.parentNode) punch.parentNode.insertBefore(btn, punch.parentNode.firstChild);
      else { var pad = document.querySelector("#touch-controls .pad-right"); if (pad) pad.insertBefore(btn, pad.firstChild); }
      sync();
    }, 500);
    setInterval(sync, 700);
  }
  return { init: init, current: current, refresh: sync, play: play, stop: stop, list: list };
})();
