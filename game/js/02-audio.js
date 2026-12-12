LVS.Audio = (function () {
  var ctx = null;
  function ensure() {
    try {
      if (!ctx) { var AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
      if (ctx && ctx.state === "suspended") ctx.resume();
    } catch (e) {}
    return ctx;
  }
  function beep(freq, dur, type, vol, endFreq) {
    var c = ensure(); if (!c) return;
    try {
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, c.currentTime);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, c.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.08, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
      o.connect(g); g.connect(c.destination);
      o.start(); o.stop(c.currentTime + dur);
    } catch (e) {}
  }
  return {
    click: function () { beep(640, 0.05, "triangle", 0.05, 880); },
    step: function () { beep(115, 0.045, "sine", 0.04, 55); },
    jump: function () { beep(220, 0.16, "sine", 0.07, 460); },
    ring: function () { beep(780, 0.14, "triangle", 0.09, 1320); },
    engine: function (spd) { beep(75 + Math.min(140, Math.abs(spd) * 4), 0.08, "sawtooth", 0.025); },
    hit: function (soft) { beep(soft ? 220 : 140, 0.09, "square", soft ? 0.04 : 0.09, 55); },
    whoosh: function () { beep(520, 0.12, "sine", 0.025, 190); },
    thud: function () { beep(95, 0.3, "sine", 0.12, 40); },
    siren: function (t) { beep(620 + Math.sin(t * 6) * 180, 0.12, "square", 0.02); }
  };
})();
  
