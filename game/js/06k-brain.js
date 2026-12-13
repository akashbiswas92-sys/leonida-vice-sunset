/* MODULE 6k: 🤖 AI BRAINS — residents with a personality of their own,
   written and voiced by Google's Gemini models (optional).

   Off until you add your own Gemini API key (👥 Cast → 🏘 City residents →
   🤖 AI brains). The key stays in this browser (localStorage) and is only
   ever sent to Google's Gemini API (generativelanguage.googleapis.com).
   Without a key everything works as before: scripted talk, the
   browser's own voices.

   With a key, each resident you meet (talk to, watch, play, or tap
   "🤖 Give a brain") gets a profile from the text model:
   - personality, traits, how they speak, likes and dislikes, a dream,
     how brave and how chatty they are, and a Gemini voice that suits them;
   - a plan for each game day: what they mean to do (an intention), and
     whether they spend their free morning and evening on errands, visits,
     the park or at home. Their routine (js/06d-population.js) follows it;
     their bravery decides whether they fight back (js/06f-fight.js).
   - Talking (T): you type (or say, 🎤) anything; they answer in character,
     knowing the time, what they're doing, where their family is, who you
     are (their husband, a neighbour …) and what you talked about before.
     The answer can come with an action: walk off, go home, fight, run.
   - Their lines are spoken by the TTS model in their own voice (or the
     browser's voices if that fails).
   Profiles, plans and the last few exchanges are kept per resident
   (lvs-brain-<id>). Model names can be changed in the settings; if one
   isn't available, the next in the list is tried. */
LVS.Brain = (function () {
  var API = "https://generativelanguage.googleapis.com/v1beta/models/";
  var TEXT_MODELS = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest"];
  var TTS_MODELS = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts", "gemini-2.5-flash-preview-tts"];
  var FEM_VOICES = ["Kore", "Aoede", "Leda", "Zephyr", "Callirrhoe", "Autonoe", "Despina", "Erinome", "Laomedeia", "Achernar", "Gacrux", "Pulcherrima", "Vindemiatrix", "Sulafat"];
  var MAL_VOICES = ["Puck", "Charon", "Fenrir", "Orus", "Enceladus", "Iapetus", "Umbriel", "Algieba", "Algenib", "Rasalgethi", "Alnilam", "Schedar", "Achird", "Zubenelgenubi", "Sadachbia", "Sadaltager"];
  var ACTIONS = ["none", "leave", "go_home", "fight", "run_away"];
  var st = null, cfg = null, pending = {}, working = { text: null, tts: null }, actx = null, lastErr = "";

  /* ---------------- settings (this device only) ---------------- */
  function load() {
    if (cfg) return cfg;
    try { cfg = JSON.parse(localStorage.getItem("lvs-ai") || "null"); } catch (e) { cfg = null; }
    cfg = Object.assign({ on: true, voice: true, textModel: "", ttsModel: "" }, cfg || {});
    return cfg;
  }
  function saveCfg() { try { localStorage.setItem("lvs-ai", JSON.stringify(cfg)); } catch (e) {} }
  function key() { try { return localStorage.getItem("lvs-ai-key") || ""; } catch (e) { return ""; } }
  function setKey(k) { try { if (k) localStorage.setItem("lvs-ai-key", k.trim()); else localStorage.removeItem("lvs-ai-key"); } catch (e) {} working.text = working.tts = null; }
  function on() { load(); return !!(cfg.on && key()); }

  /* ---------------- talking to Gemini ---------------- */
  function call(model, body) {
    return fetch(API + encodeURIComponent(model) + ":generateContent", {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key() }, body: JSON.stringify(body)
    }).then(function (r) {
      if (r.ok) return r.json();
      return r.text().then(function (t) {
        var msg = t; try { msg = JSON.parse(t).error.message || t; } catch (e) {}
        var err = new Error(String(msg).slice(0, 220)); err.status = r.status; throw err;
      });
    });
  }
  // the first model in the list that answers (a missing one is skipped)
  function callAny(kind, body) {
    load();
    var mine = kind === "tts" ? cfg.ttsModel : cfg.textModel, base = kind === "tts" ? TTS_MODELS : TEXT_MODELS;
    var list = (working[kind] ? [working[kind]] : []).concat(mine ? [mine] : [], base).filter(function (m, i, a) { return m && a.indexOf(m) === i; });
    var i = 0;
    function next(prevErr) {
      if (i >= list.length) return Promise.reject(prevErr || new Error("no model"));
      var m = list[i++];
      return call(m, body).then(function (j) { working[kind] = m; return j; }, function (e) {
        if (e.status === 404 || e.status === 400 && /model|not found|not supported/i.test(e.message)) return next(e);
        throw e;
      });
    }
    return next().catch(function (e) { lastErr = e.message || String(e); throw e; });
  }
  function textOf(j) {
    var c = j && j.candidates && j.candidates[0], parts = c && c.content && c.content.parts || [];
    return parts.map(function (p) { return p.text || ""; }).join("");
  }
  function parseJSON(t) {
    t = String(t || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    try { return JSON.parse(t); } catch (e) {}
    var a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a >= 0 && b > a) try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {}
    return null;
  }
  function askJSON(system, prompt, history) {
    var contents = (history || []).concat([{ role: "user", parts: [{ text: prompt }] }]);
    return callAny("text", { systemInstruction: { parts: [{ text: system }] }, contents: contents,
      generationConfig: { responseMimeType: "application/json", temperature: 0.9 } })
      .then(function (j) { var o = parseJSON(textOf(j)); if (!o) throw new Error("The model's answer wasn't readable"); return o; });
  }

  /* ---------------- who they are ---------------- */
  function P() { return LVS.Population; }
  function fem(R) { return R.kind === "woman" || R.kind === "girl"; }
  function ageWord(R) { return R.role === "kid" ? (R.kind === "boy" ? "boy, about 9" : "girl, about 9") : R.role === "elder" ? (fem(R) ? "grandmother, in her 70s" : "grandfather, in his 70s") : (fem(R) ? "woman, 30s-40s" : "man, 30s-40s"); }
  function jobWord(R) {
    if (!R.job) return R.role === "kid" ? "goes to the school down the road" : R.role === "elder" ? "retired" : "runs the home";
    if (R.job.kind === "shopkeeper") return "shopkeeper at " + (R.job.place.label || "a shop");
    return { doctor: "doctor at the City Hospital", teacher: "teacher at the school", police: "police officer at the station" }[R.job.kind] || R.job.kind;
  }
  function relation(R, O) {
    if (R.family !== O.family) return null;
    var f = fem(O);
    if (O.role === "kid") return R.role === "elder" ? (f ? "granddaughter" : "grandson") : R.role === "kid" ? (f ? "sister" : "brother") : (f ? "daughter" : "son");
    if (O.role === "elder") return R.role === "kid" ? (f ? "grandmother" : "grandfather") : (f ? "mother" : "father");
    if (R.role === "kid") return f ? "mother" : "father";
    if (R.role === "elder") return f ? "daughter(-in-law)" : "son";
    return f ? "wife" : "husband";
  }
  function store(R) { try { return JSON.parse(localStorage.getItem("lvs-brain-" + R.id) || "null"); } catch (e) { return null; } }
  function keep(R) { if (R.brain) try { localStorage.setItem("lvs-brain-" + R.id, JSON.stringify(R.brain)); } catch (e) {} }
  function attach(R) { if (!R.brain) { var b = store(R); if (b) R.brain = b; } return R.brain; }
  function facts(R) {
    var fam = R.family.members.filter(function (m) { return m !== R; }).map(function (m) { return m.first + " (" + relation(R, m) + ")"; });
    return R.name + ", " + ageWord(R) + ", " + jobWord(R) + ". Lives at " + (R.family.home.label || "home") + " in a Mumbai bayfront neighbourhood" +
      (fam.length ? " with " + fam.join(", ") : "") + ".";
  }
  function makeProfile(R) {
    if (pending[R.id]) return pending[R.id];
    var voices = fem(R) ? FEM_VOICES : MAL_VOICES;
    var sys = "You write characters for a warm, grounded life-simulation game set in an Indian (Mumbai) neighbourhood. Characters are ordinary, believable people. Keep everything family-friendly.";
    var prompt = "Create the personality of this resident: " + facts(R) + "\n" +
      "Answer as JSON with exactly these keys: " +
      '{"personality": "2 sentences", "traits": ["3-5 single words"], "speech": "how they talk, 1 sentence (Indian English, which Hindi/Marathi words they use)", ' +
      '"likes": ["3 things"], "dislikes": ["2 things"], "dream": "1 sentence", "bravery": number 0-1, "chatty": number 0-1, ' +
      '"early": number of hours they get up earlier (-) or later (+) than usual, between -1 and 1, ' +
      '"voice": one of ' + JSON.stringify(voices) + ', "voiceStyle": "a few words on tone, pace and accent for a voice actor"}';
    pending[R.id] = askJSON(sys, prompt).then(function (o) {
      var b = R.brain = {
        v: 1, personality: String(o.personality || ""), traits: (o.traits || []).slice(0, 5).map(String), speech: String(o.speech || ""),
        likes: (o.likes || []).slice(0, 4).map(String), dislikes: (o.dislikes || []).slice(0, 3).map(String), dream: String(o.dream || ""),
        bravery: clamp(+o.bravery, 0, 1, 0.5), chatty: clamp(+o.chatty, 0, 1, 0.5), early: clamp(+o.early, -1, 1, 0),
        voice: voices.indexOf(o.voice) >= 0 ? o.voice : voices[R.seed % voices.length], voiceStyle: String(o.voiceStyle || ""),
        plan: null, history: [], memory: []
      };
      keep(R); delete pending[R.id];
      return b;
    }, function (e) { delete pending[R.id]; throw e; });
    return pending[R.id];
  }
  function clamp(v, a, b, d) { return isFinite(v) ? Math.max(a, Math.min(b, v)) : d; }
  function ensure(R) { attach(R); return R.brain ? Promise.resolve(R.brain) : makeProfile(R); }

  /* ---------------- their day ---------------- */
  function dayPlan(R) {
    var b = attach(R), pp = P(); if (!b || !pp || !on()) return Promise.resolve(null);
    var day = pp.clock.day;
    if (b.plan && b.plan.day === day) return Promise.resolve(b.plan);
    if (pending["plan" + R.id]) return pending["plan" + R.id];
    var sys = "You decide what a character in a life-simulation game wants to do today. Stay true to their personality. Family-friendly.";
    var prompt = "Character: " + facts(R) + "\nPersonality: " + b.personality + " Likes: " + b.likes.join(", ") + ". Dream: " + b.dream +
      (b.memory.length ? "\nThey remember: " + b.memory.join("; ") : "") +
      "\nIt is day " + day + ". Their job and meals are fixed; decide their free time. Answer as JSON: " +
      '{"intention": "what they hope to do or get done today, 1 short sentence", "morning": "errand" | "visit" | "home", "evening": "park" | "visit" | "home", "mood": "one word"}';
    var pr = pending["plan" + R.id] = askJSON(sys, prompt).then(function (o) {
      b.plan = { day: day, intention: String(o.intention || ""), morning: /errand|visit|home/.test(o.morning) ? o.morning : null,
        evening: /park|visit|home/.test(o.evening) ? o.evening : null, mood: String(o.mood || "") };
      keep(R); delete pending["plan" + R.id];
      return b.plan;
    }, function (e) { delete pending["plan" + R.id]; throw e; });
    return pr;
  }
  // a resident you meet: profile first, then today's plan (quietly)
  function meet(R) {
    if (!on() || !R) return Promise.resolve(null);
    return ensure(R).then(function () { return dayPlan(R); }).catch(function () { return null; });
  }
  // the routine asks: what does their plan say for this free slot? (js/06d-population.js)
  function leisure(R, slot) {
    var b = R.brain, pl = b && b.plan;
    if (!pl || !P() || pl.day !== P().clock.day) return null;
    var v = slot === "morning" ? pl.morning : pl.evening;
    return v === "home" ? "tv" : v || null;
  }
  function wakeShift(R) { return R.brain ? R.brain.early || 0 : 0; }
  function bravery(R) { return R.brain && isFinite(R.brain.bravery) ? R.brain.bravery * 1.6 : null; }

  /* ---------------- conversation ---------------- */
  function whoIsTalking(R) {
    var p = st.player, me = p.resident;
    if (me) { var rel = relation(R, me); return me.name + (rel ? ", your " + rel : ", a neighbour from " + (me.family.home.label || "nearby")); }
    var rec = LVS.Cast && LVS.Cast.recs[LVS.Cast.active()];
    return (rec ? rec.name : "a visitor") + ", someone from out of town you don't know well";
  }
  function situation(R) {
    var pp = P(), fam = R.family.members.filter(function (m) { return m !== R; }).map(function (m) { return m.first + " is " + (m.doing || "around"); });
    var places = (LVS.City && LVS.City.places ? LVS.City.places() : []).filter(function (q) { return q.label; }).slice(0, 14).map(function (q) { return q.label; });
    return "Time: " + pp.clockText() + " on day " + pp.clock.day + ". You are " + (R.doing || "at home") + "." +
      (fam.length ? " Your family: " + fam.join("; ") + "." : "") + (places.length ? " Places in the neighbourhood: " + places.join(", ") + "." : "");
  }
  function chat(R, said) {
    var b = R.brain;
    var sys = "You are " + R.name + " in a life-simulation game set in a Mumbai bayfront neighbourhood. " + facts(R) +
      "\nPersonality: " + b.personality + " Traits: " + b.traits.join(", ") + ". How you speak: " + b.speech +
      " Likes: " + b.likes.join(", ") + ". Dislikes: " + b.dislikes.join(", ") + ". Your dream: " + b.dream + "." +
      (b.plan ? " Today you intend to: " + b.plan.intention + " Mood: " + b.plan.mood + "." : "") +
      (b.memory.length ? " You remember about the person talking to you: " + b.memory.join("; ") + "." : "") +
      "\nRules: stay in character, never mention being an AI or a game. Speak naturally in 1-3 short sentences (Indian English, a little Hindi is fine). " +
      "Keep it family-friendly. If someone is rude or threatening, react the way your personality would (bravery " + b.bravery.toFixed(1) + "/1)." +
      "\nAnswer as JSON: {\"say\": \"your words\", \"mood\": \"one word\", \"action\": one of " + JSON.stringify(ACTIONS) +
      " (leave = end the talk and walk off, go_home, fight = you start a fist fight, run_away), \"remember\": \"one short fact worth remembering about them, or empty\", " +
      "\"replies\": [\"3 short things the other person might say next\"]}";
    var now = situation(R) + "\nThe person talking to you: " + whoIsTalking(R) + ".\n" +
      (said ? "They say: \"" + said + "\"" : "They have just walked up to you. Greet them in your own way.");
    var hist = (b.history || []).slice(-12).map(function (h) { return { role: h.r === "me" ? "model" : "user", parts: [{ text: h.t }] }; });
    return askJSON(sys, now, hist).then(function (o) {
      var out = { say: String(o.say || "…").slice(0, 400), mood: String(o.mood || ""), action: ACTIONS.indexOf(o.action) >= 0 ? o.action : "none",
        replies: (o.replies || []).slice(0, 3).map(function (x) { return String(x).slice(0, 80); }) };
      if (said) b.history.push({ r: "you", t: said });
      b.history.push({ r: "me", t: out.say });
      b.history = b.history.slice(-16);
      var rm = o.remember && String(o.remember).trim().slice(0, 120);
      if (rm && b.memory.indexOf(rm) < 0) { b.memory.push(rm); b.memory = b.memory.slice(-8); }
      keep(R);
      return out;
    });
  }

  /* ---------------- their voice ---------------- */
  function audio() {
    if (!actx) { var A = window.AudioContext || window.webkitAudioContext; if (A) actx = new A(); }
    if (actx && actx.state === "suspended") actx.resume();
    return actx;
  }
  var playing = null;
  function stopVoice() { if (playing) { try { playing.stop(); } catch (e) {} playing = null; } }
  // speaks the line; resolves with its length in seconds (rejects: use another voice)
  function speak(R, text) {
    load();
    if (!on() || !cfg.voice || !R.brain) return Promise.reject(new Error("off"));
    var ctx = audio(); if (!ctx) return Promise.reject(new Error("no audio"));
    var b = R.brain, style = (b.voiceStyle || "natural") + (R.role === "kid" ? ", a child's voice" : R.role === "elder" ? ", an elderly voice" : "");
    var body = { contents: [{ parts: [{ text: "Say in a natural Indian English accent (" + style + "): " + text }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: b.voice } } } } };
    return callAny("tts", body).then(function (j) {
      var parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
      var part = parts.filter(function (p) { return p.inlineData && p.inlineData.data; })[0];
      if (!part) throw new Error("no audio in the answer");
      var mime = part.inlineData.mimeType || "", bin = atob(part.inlineData.data), n = bin.length, bytes = new Uint8Array(n);
      for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
      var ready;
      if (/L16|pcm/i.test(mime) || !mime) {
        var rate = +((/rate=(\d+)/.exec(mime) || [])[1]) || 24000, cnt = n >> 1, buf = ctx.createBuffer(1, cnt, rate), ch = buf.getChannelData(0), dv = new DataView(bytes.buffer);
        for (var k = 0; k < cnt; k++) ch[k] = dv.getInt16(k * 2, true) / 32768;
        ready = Promise.resolve(buf);
      } else ready = ctx.decodeAudioData(bytes.buffer);
      return ready.then(function (buf) {
        stopVoice();
        var s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start();
        playing = s; s.onended = function () { if (playing === s) playing = null; };
        return buf.duration;
      });
    });
  }

  /* ---------------- the settings card and a resident's lines (Cast panel) ---------------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var open = false;
  function settingsHtml(BTN) {
    load();
    var k = key(), h = '<div style="margin:4px 0 6px;padding:6px 8px;border-radius:10px;background:rgba(120,90,255,.12);border:1px solid rgba(160,130,255,.3)">' +
      '<div data-c="ai-open" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer"><b>🤖 AI brains (Gemini)</b><span style="font-size:11px;opacity:.8">' +
      (k ? (cfg.on ? "on" : "off") : "add your key") + ' ' + (open ? "▲" : "▼") + '</span></div>';
    if (open) {
      h += '<div style="font-size:11px;opacity:.75;margin:5px 0">Residents get their own personality, daily plans and voice from Google\'s Gemini. Use your own Gemini API key (from Google AI Studio). It is kept only in this browser and sent only to Google.</div>' +
        '<input id="ai-key" type="password" autocomplete="off" placeholder="' + (k ? "•••••• saved — type to replace" : "Gemini API key") + '" style="width:100%;box-sizing:border-box;padding:6px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:12px system-ui">' +
        '<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:5px">' +
        '<button type="button" data-c="ai-save" style="' + BTN + '">💾 Save key</button>' +
        (k ? '<button type="button" data-c="ai-test" style="' + BTN + '">🧪 Test</button><button type="button" data-c="ai-toggle" style="' + BTN + '">' + (cfg.on ? "⏸ Turn off" : "▶ Turn on") + '</button>' +
          '<button type="button" data-c="ai-voice" style="' + BTN + '">' + (cfg.voice ? "🔊 AI voices: on" : "🔇 AI voices: off") + '</button>' +
          '<button type="button" data-c="ai-forget" style="' + BTN + '">🗑 Remove key</button>' : '') + '</div>' +
        '<details style="margin-top:5px;font-size:11px"><summary style="cursor:pointer;opacity:.8">Models</summary>' +
        '<label style="display:block;margin-top:4px">Text <input id="ai-tm" value="' + esc(cfg.textModel) + '" placeholder="' + TEXT_MODELS[0] + '" style="width:70%;padding:3px 5px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:11px system-ui"></label>' +
        '<label style="display:block;margin-top:4px">Voice <input id="ai-vm" value="' + esc(cfg.ttsModel) + '" placeholder="' + TTS_MODELS[0] + '" style="width:70%;padding:3px 5px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:11px system-ui"></label>' +
        '<div style="opacity:.65;margin-top:3px">Empty = the defaults; if a model isn\'t available the next one is tried. In use: ' + esc(working.text || "—") + ' · ' + esc(working.tts || "—") + '</div></details>' +
        (lastErr ? '<div style="color:#ff9a9a;font-size:11px;margin-top:4px">Last error: ' + esc(lastErr) + '</div>' : '');
    }
    return h + '</div>';
  }
  function residentHtml(R, BTN) {
    attach(R);
    if (!key()) return "";
    var b = R.brain;
    if (!b) return '<div style="margin-top:5px"><button type="button" data-c="ai-gen" data-r="' + R.id + '" style="' + BTN + '">' + (pending[R.id] ? "⏳ Thinking…" : "🤖 Give " + esc(R.first) + " a brain") + '</button></div>';
    return '<div style="margin-top:5px;padding:5px 7px;border-radius:8px;background:rgba(120,90,255,.1);font-size:11px;line-height:1.4">' +
      '🤖 <b>' + esc(b.traits.join(" · ")) + '</b><br>' + esc(b.personality) +
      (b.plan && P() && b.plan.day === P().clock.day ? '<br>🎯 Today: ' + esc(b.plan.intention) + (b.plan.mood ? ' <span style="opacity:.7">(' + esc(b.plan.mood) + ')</span>' : '') : '') +
      '<br><span style="opacity:.7">💭 Dream: ' + esc(b.dream) + ' · 🎙 ' + esc(b.voice) + '</span>' +
      ' <button type="button" data-c="ai-regen" data-r="' + R.id + '" style="' + BTN + 'padding:1px 6px;font-size:10px">↻ New</button></div>';
  }
  // the Cast panel's clicks for this card; returns true when handled
  function onClick(c, R, panel, done) {
    if (c === "ai-open") { open = !open; done(); return true; }
    if (c === "ai-save") {
      var ki = panel.querySelector("#ai-key"), tm = panel.querySelector("#ai-tm"), vm = panel.querySelector("#ai-vm");
      load();
      if (tm) cfg.textModel = tm.value.trim(); if (vm) cfg.ttsModel = vm.value.trim();
      if (ki && ki.value.trim()) { setKey(ki.value); cfg.on = true; }
      saveCfg(); lastErr = ""; done();
      if (window.showToast) window.showToast(key() ? "🤖 AI brains ready" : "No key saved", 1800);
      return true;
    }
    if (c === "ai-forget") { setKey(""); done(); return true; }
    if (c === "ai-toggle") { load(); cfg.on = !cfg.on; saveCfg(); done(); return true; }
    if (c === "ai-voice") { load(); cfg.voice = !cfg.voice; saveCfg(); done(); return true; }
    if (c === "ai-test") {
      lastErr = "";
      callAny("text", { contents: [{ parts: [{ text: "Reply with the single word: ready" }] }] })
        .then(function (j) { if (window.showToast) window.showToast("✅ Gemini answered: " + textOf(j).trim().slice(0, 40) + " (" + working.text + ")", 2600); done(); },
          function (e) { if (window.showToast) window.showToast("⚠ " + (e.message || e), 3500); done(); });
      return true;
    }
    if ((c === "ai-gen" || c === "ai-regen") && R) {
      if (c === "ai-regen") { R.brain = null; try { localStorage.removeItem("lvs-brain-" + R.id); } catch (e) {} }
      var pr = meet(R); done();
      pr.then(function () { if (!R.brain && window.showToast) window.showToast("⚠ " + (lastErr || "No answer"), 3000); done(); });
      return true;
    }
    return false;
  }

  function init(state) {
    if (st) return; st = state; load();
    // brains made on an earlier visit come back as residents appear
    var t = setInterval(function () {
      var pp = P(); if (!pp || !pp.ready || !pp.ready()) return;
      clearInterval(t);
      pp.all().forEach(attach);
    }, 2000);
  }
  return { init: init, on: on, ensure: ensure, meet: meet, chat: chat, speak: speak, stopVoice: stopVoice, audio: audio,
    leisure: leisure, wakeShift: wakeShift, bravery: bravery, dayPlan: dayPlan, settingsHtml: settingsHtml, residentHtml: residentHtml, onClick: onClick,
    lastError: function () { return lastErr; } };
})();
