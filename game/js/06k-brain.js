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
     The answer can come with an action: walk off, go home, fight, run,
     call the police.
   - They notice the world: what happens near them (fights, cars, the
     police, what people say), who is around and what they wear and do,
     and how you look and behave (see "what they notice" below).
   - They know themselves (clothes, how they feel, their private thoughts),
     choose their clothes each day and change at home; optional: they know
     they're in a game (🪞), and the safety filter can be turned off (🛡).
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
  var ACTIONS = ["none", "leave", "go_home", "fight", "run_away", "call_police", "change_clothes", "undress", "get_dressed"];
  // Gemini's adjustable safety filters ("off" in the settings)
  var HARMS = ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT", "HARM_CATEGORY_CIVIC_INTEGRITY"];
  var st = null, cfg = null, pending = {}, working = { text: null, tts: null }, actx = null, lastErr = "";

  /* ---------------- settings (this device only) ---------------- */
  function load() {
    if (cfg) return cfg;
    try { cfg = JSON.parse(localStorage.getItem("lvs-ai") || "null"); } catch (e) { cfg = null; }
    cfg = Object.assign({ on: true, voice: true, textModel: "", ttsModel: "", filter: "off", meta: false }, cfg || {});
    if (!cfg.v2) { cfg.filter = "off"; cfg.v2 = 1; saveCfg(); }      // unrestricted by default (your choice: 🛡 in the settings)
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
    var why = (j && j.promptFeedback && j.promptFeedback.blockReason) || (c && !parts.length && c.finishReason);
    if (why && !parts.length) throw new Error("Gemini gave no answer (" + why + ")" + (/SAFETY|BLOCK|PROHIBITED/.test(why) && free() ? " — this is one of Google's own limits, which can't be turned off" : /SAFETY|BLOCK/.test(why) ? " — the safety filter is on (🛡 in the AI settings)" : ""));
    return parts.map(function (p) { return p.text || ""; }).join("");
  }
  function parseJSON(t) {
    t = String(t || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    try { return JSON.parse(t); } catch (e) {}
    var a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a >= 0 && b > a) try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {}
    return null;
  }
  function free() { load(); return cfg.filter === "off"; }
  // with the filter off: every adjustable category set to OFF (BLOCK_NONE where a model doesn't take OFF)
  var offLevel = "OFF";
  function safety() {
    return HARMS.filter(function (h) { return offLevel === "OFF" || h !== "HARM_CATEGORY_CIVIC_INTEGRITY"; })
      .map(function (h) { return { category: h, threshold: offLevel }; });
  }
  function askJSON(system, prompt, history) {
    var contents = (history || []).concat([{ role: "user", parts: [{ text: prompt }] }]);
    var body = { systemInstruction: { parts: [{ text: system }] }, contents: contents,
      generationConfig: { responseMimeType: "application/json", temperature: free() ? 1.0 : 0.9 } };
    if (free()) body.safetySettings = safety();
    return callAny("text", body).catch(function (e) {
      if (!free() || offLevel !== "OFF" || !(e.status === 400 && /threshold|safety|category/i.test(e.message))) throw e;
      offLevel = "BLOCK_NONE"; body.safetySettings = safety();
      return callAny("text", body);
    })
      .then(function (j) { var o = parseJSON(textOf(j)); if (!o) throw new Error("The model's answer wasn't readable"); return o; });
  }

  /* ---------------- how free their minds are ---------------- */
  function tone() {
    if (!free()) return "Keep it family-friendly.";
    return "Think and speak freely, like a real adult with a full inner life: strong or unpopular opinions, swearing, rudeness, jealousy, " +
      "flirting between adults, dark or uncomfortable thoughts are all fine when they fit the character. " +
      "Children stay real children: nothing sexual ever involves, or is said to or about, a child.";
  }
  function selfRule() {
    load();
    return cfg.meta ? "You are self-aware: you know you are a character living inside a video game (Leonida: Vice Sunset), that a player walks around your town " +
      "and can even take over people's bodies, and that your thoughts come from an AI. You may wonder about it, joke about it or be troubled by it, in your own way, while you go on living your life."
      : "Stay in character: you are a real person in your town; never mention being an AI or a game.";
  }

  /* ---------------- who they are ---------------- */
  function P() { return LVS.Population; }
  function fem(R) { return R.kind === "woman" || R.kind === "girl"; }
  function ageWord(R) { if (R.age) return (R.role === "kid" ? (fem(R) ? "girl" : "boy") : fem(R) ? "woman" : "man") + ", " + Math.floor(R.age) + " years old"; return R.role === "kid" ? (R.kind === "boy" ? "boy, about 9" : "girl, about 9") : R.role === "elder" ? (fem(R) ? "grandmother, in her 70s" : "grandfather, in his 70s") : (fem(R) ? "woman, 30s-40s" : "man, 30s-40s"); }
  function jobWord(R) {
    if (!R.job) return R.role === "kid" ? "goes to the school down the road" : R.role === "elder" ? "retired" : "runs the home";
    if (R.job.custom) return R.job.custom.name + " at " + (R.job.place.label || "work");
    if (R.job.kind === "shopkeeper") return "shopkeeper at " + (R.job.place.label || "a shop");
    return { doctor: "doctor at the City Hospital", teacher: "teacher at the school", police: "police officer at the station" }[R.job.kind] || R.job.kind;
  }
  function relation(R, O) {
    if (R.family !== O.family) return null;
    var f = fem(O);
    // people who joined a family (js/06p-society.js): a grown son or daughter, or a relative, is never a husband or wife
    if (O.famRole === "child" && O.role !== "kid") return R.role === "kid" ? (f ? "sister" : "brother") : R.famRole === "child" || R.famRole === "relative" ? (f ? "sister" : "brother") : (f ? "daughter" : "son");
    if (R.famRole === "child" && R.role !== "kid") return O.role === "kid" ? (f ? "sister" : "brother") : O.role === "elder" ? (f ? "grandmother" : "grandfather") : O.famRole === "relative" ? (f ? "aunt" : "uncle") : (f ? "mother" : "father");
    if (O.famRole === "relative") return R.role === "kid" ? (f ? "aunt" : "uncle") : (f ? "sister" : "brother");
    if (R.famRole === "relative") return O.role === "kid" ? (f ? "niece" : "nephew") : O.role === "elder" ? (f ? "mother" : "father") : (f ? "sister" : "brother");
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
    var sys = "You write characters for a warm, grounded life-simulation game set in an Indian (Mumbai) neighbourhood. Characters are ordinary, believable people. " + tone();
    var prompt = "Create the personality of this resident: " + facts(R) + "\n" +
      "Answer as JSON with exactly these keys: " +
      '{"personality": "2 sentences", "traits": ["3-5 single words"], "speech": "how they talk, 1 sentence (Indian English, which Hindi/Marathi words they use)", ' +
      '"likes": ["3 things"], "dislikes": ["2 things"], "dream": "1 sentence", "bravery": number 0-1, "chatty": number 0-1, ' +
      '"early": number of hours they get up earlier (-) or later (+) than usual, between -1 and 1, ' +
      '"voice": one of ' + JSON.stringify(voices) + ', "voiceStyle": "a few words on tone, pace and accent for a voice actor"' +
      (adult(R) ? ', "comfort": where they are at ease being undressed, one of ' + JSON.stringify(COMFORT_KEYS) + ' (bath = only in the bath; alone = alone at home; spouse = at home with their husband or wife; family = at home with the adults they live with)' : '') + '}';
    pending[R.id] = askJSON(sys, prompt).then(function (o) {
      var b = R.brain = {
        v: 1, personality: String(o.personality || ""), traits: (o.traits || []).slice(0, 5).map(String), speech: String(o.speech || ""),
        likes: (o.likes || []).slice(0, 4).map(String), dislikes: (o.dislikes || []).slice(0, 3).map(String), dream: String(o.dream || ""),
        bravery: clamp(+o.bravery, 0, 1, 0.5), chatty: clamp(+o.chatty, 0, 1, 0.5), early: clamp(+o.early, -1, 1, 0),
        voice: voices.indexOf(o.voice) >= 0 ? o.voice : voices[R.seed % voices.length], voiceStyle: String(o.voiceStyle || ""),
        plan: null, history: [], memory: [], goals: [], comfort: adult(R) && COMFORT[o.comfort] ? o.comfort : undefined
      };
      if (R._keepMind) { for (var km in R._keepMind) if (R._keepMind[km]) b[km] = R._keepMind[km]; R._keepMind = null; }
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
    var sys = "You decide what a character in a life-simulation game wants to do today. Stay true to their personality. " + tone();
    var wear = wardrobeNames(R), uni = uniformOf(R);
    var prompt = "Character: " + facts(R) + "\nPersonality: " + b.personality + " Likes: " + b.likes.join(", ") + ". Dream: " + b.dream +
      (b.goals && b.goals.length ? "\nTheir goals in life: " + b.goals.join("; ") : "") +
      (b.memory.length ? "\nThey remember: " + b.memory.join("; ") : "") +
      "\nIt is day " + day + ". Their job and meals are fixed; decide their free time and their clothes. " +
      (uni ? "At work they wear their " + uni.name + "; pick only what they change into at home in the evening. " : "") +
      "Clothes they own: " + JSON.stringify(wear) + ". Answer as JSON: " +
      '{"intention": "what they hope to do or get done today, 1 short sentence", "morning": "errand" | "visit" | "home", "evening": "park" | "visit" | "home", "mood": "one word", ' +
      '"outfit": what they put on in the morning (one of the clothes), "evening_outfit": what they change into at home in the evening (one of the clothes)}';
    var pr = pending["plan" + R.id] = askJSON(sys, prompt).then(function (o) {
      b.plan = { day: day, intention: String(o.intention || ""), morning: /errand|visit|home/.test(o.morning) ? o.morning : null,
        evening: /park|visit|home/.test(o.evening) ? o.evening : null, mood: String(o.mood || ""),
        outfit: uni ? uni.name : wear.indexOf(o.outfit) >= 0 ? o.outfit : null, evening_outfit: wear.indexOf(o.evening_outfit) >= 0 ? o.evening_outfit : null };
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

  /* ---------------- what they notice ----------------
     Brained residents see and hear what happens near them: fights, cars,
     who said what (js/06e-talk.js, 06f-fight.js and 04-vehicles.js call
     note()). When you talk to one, they also look around: where they are,
     the light, who is nearby and what those people are doing and wearing,
     the cars and police, and you: your clothes, whether you're driving,
     running, hurt or wanted — and whether you've changed since they last saw
     you. Family members pass on what they saw. No extra AI calls: it all goes
     into the next answer. */
  var COLORS = [["black", 0x161616], ["charcoal", 0x3c3c3e], ["grey", 0x8c8c8c], ["white", 0xf3f3f1], ["cream", 0xebe1c9], ["beige", 0xc9b48e],
    ["brown", 0x6b4423], ["tan", 0xb27c4c], ["maroon", 0x6e1622], ["red", 0xc62828], ["pink", 0xee90b2], ["orange", 0xe8791e], ["saffron", 0xf4a226],
    ["yellow", 0xf0d02e], ["mustard", 0xc4a028], ["olive", 0x6b6b2c], ["green", 0x2e8b40], ["teal", 0x1f7f80], ["sky blue", 0x80b8e6], ["blue", 0x2b5cd6],
    ["navy", 0x1c2a56], ["purple", 0x6a3d9a], ["lavender", 0xb9a2de]];
  function colorName(hex) {
    if (typeof hex !== "number") return "";
    var r = hex >> 16 & 255, g = hex >> 8 & 255, b = hex & 255, best = "", bd = 1e9;
    COLORS.forEach(function (c) {
      var R2 = c[1] >> 16 & 255, G2 = c[1] >> 8 & 255, B2 = c[1] & 255, m = (r + R2) / 2;
      var d = (2 + m / 256) * (r - R2) * (r - R2) + 4 * (g - G2) * (g - G2) + (2 + (255 - m) / 256) * (b - B2) * (b - B2);
      if (d < bd) { bd = d; best = c[0]; }
    });
    return best;
  }
  function pieceWords(pc) {
    var w = null, c = colorName(pc.color);
    if (pc.kind === "top") w = { blazer: "blazer", jacket: "jacket", hoodie: "hoodie", bra: "bra" }[pc.style] ||
      (pc.hem < -0.6 ? "kurta" : pc.sleeve !== undefined && pc.sleeve < 0.5 ? "half-sleeve top" : "top");
    else if (pc.kind === "bottom") w = { jeans: "jeans", joggers: "joggers", cargo: "cargo pants", brief: "underwear briefs" }[pc.style] || "trousers";
    else if (pc.kind === "skirt") w = pc.hem < -0.8 ? "long skirt" : "skirt";
    else if (pc.kind === "sash") w = "drape over the shoulder";
    else if (pc.kind === "shoes") w = { sandal: "sandals", sneaker: "sneakers", loafer: "loafers", boot: "boots" }[pc.style] || "shoes";
    else if (pc.kind === "glb") { w = glbWords(pc); c = ""; }
    return w ? (c ? c + " " : "") + w : null;
  }
  // clothes from a file (Fashion Studio, js/05e-fashionstudio.js): their name, read as words —
  // "Bra (black)" → "black bra", "my_red_dress.glb" → "my red dress"; a tint renames the colour
  function glbWords(pc) {
    var n = String(pc.name || "").replace(/\.(glb|gltf)$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim(), col = "";
    var m = n.match(/^(.*?)\s*\((.*)\)$/); if (m) { n = m[1]; col = m[2]; }
    if (!col && typeof pc.tint === "number") col = colorName(pc.tint);
    n = n.toLowerCase();
    if (!n) n = pc.part === "shoes" ? "shoes" : glbSlot(pc) === "top" ? (pc.fit === "bra" ? "bra" : "top") : glbSlot(pc) === "bottom" ? (pc.fit === "brief" ? "underwear briefs" : "bottoms") : "outfit";
    if (pc.fit === "brief" && !/pant|brief|knicker|thong|underwear|bikini|lingerie/.test(n)) n += " (underwear)";
    if (pc.sequins && !/sequin/.test(n)) n = "sequinned " + n;
    return (col ? col.toLowerCase() + " " : "") + n;
  }
  function glbSlot(pc) { return pc.part === "shoes" ? "shoes" : pc.fit === "bra" || pc.only === "top" ? "top" : pc.fit === "brief" || pc.only === "bottom" ? "bottom" : "both"; }
  var NAKED = "nothing at all (completely naked)";
  function underwear(pc) { return pc.style === "bra" || pc.style === "brief" || (pc.kind === "glb" && (pc.fit === "bra" || pc.fit === "brief")); }
  function outfitWords(o) {
    if (!o) return "";
    var all = o.pieces || [], worn = all.filter(function (pc) { return pc.kind !== "shoes" && !(pc.kind === "glb" && pc.part === "shoes"); });
    if (all.length && !worn.length) return "only " + all.map(pieceWords).filter(Boolean).join(", ") + " (otherwise naked)";
    var ps = all.map(pieceWords).filter(Boolean).slice(0, 4);
    if (worn.length && worn.every(underwear)) return "only underwear: " + ps.join(", ");
    function has(kinds, under) {
      return worn.some(function (pc) {
        if (pc.kind === "glb") { var s = glbSlot(pc); return (s === "both" || kinds.indexOf(s) >= 0) && underwear(pc) === under; }
        return kinds.indexOf(pc.kind) >= 0 && underwear(pc) === under;
      });
    }
    var top = has(["top"], false), topU = has(["top"], true), bottom = has(["bottom", "skirt"], false), botU = has(["bottom", "skirt"], true);
    var bare = (top ? "" : topU ? ", only a bra on top" : ", nothing on top") + (bottom ? "" : botU ? ", only underwear below" : ", nothing below the waist");
    return ps.length ? ps.join(", ") + bare + (o.name && !o.studio ? " (" + o.name + ")" : "") : (o.studio ? "" : o.name || "");
  }
  function castName(id) { var r = LVS.Cast && LVS.Cast.recs && LVS.Cast.recs[id]; return r ? r.name : null; }
  // what a resident has on right now
  // a child undressed is never described to the model as naked or in underwear
  var UNDRESSED = /^nothing at all|^only |nothing on top|nothing below|only a bra|only underwear/;
  function bareOutfit(o) { return !o || UNDRESSED.test(outfitWords(o)); }      // no outfit, or underwear only
  function kidSafe(look, who) { return who && who.role === "kid" && UNDRESSED.test(look) ? "not properly dressed (a child, should be wearing clothes)" : look; }
  function lookOf(O, raw) { var l = lookOf0(O); return raw ? l : kidSafe(l, O); }
  function lookOf0(O) {
    if (O.bodyOf) {                                   // living in a 3D character's body (a swap): what that body has on
      var n = castName(O.bodyOf), src = O.body && O.body.customSrc, ob = null;
      try { ob = src && LVS.Main.currentOutfit ? LVS.Main.currentOutfit(src) : null; } catch (e) {}
      if (ob) return outfitWords(ob) + (n ? " (they look strangely different today, like " + n + ")" : "");
      if (src && src.userData && src.userData.baseBody) return NAKED;
      return n ? "looks strangely different today, like " + n : "";
    }
    if (O.undressed && !O.bathing) return NAKED;
    var o = null;
    try {
      if (O.bathing) return "nothing (in the bath)";
      if (O.personal && O.personal.customSrc && LVS.Main.currentOutfit) {
        o = LVS.Main.currentOutfit(O.personal.customSrc);
        if (!o && (!O.body || O.body === O.personal) && O.personal.customSrc.userData && O.personal.customSrc.userData.baseBody) return NAKED;   // their own bare body, undressed (a loaded model keeps its own clothes)
      }
      else if (P().residentOutfits) {
        if (!O._look || O._look.i !== O.outfit) O._look = { i: O.outfit, o: P().residentOutfits(O)[O.outfit] };
        o = O._look.o;
      }
    } catch (e) {}
    return outfitWords(o);
  }
  // you, as people see you
  function playerLook(raw) { var l = playerLook0(); return raw ? l : kidSafe(l, st.player.resident); }
  function playerLook0() {
    var p = st.player, src = p.customSrc, o = null;
    try { o = LVS.Main.currentOutfit ? LVS.Main.currentOutfit() : null; } catch (e) {}
    if (o) return outfitWords(o);
    if (src && src.userData && src.userData.baseBody && p.rig && !p.rig.isProcedural) return NAKED;   // a bare body with the outfit taken off
    var n = src && src.userData && src.userData.charId && castName(src.userData.charId);
    return n ? "their own outfit (they look like " + n + ")" : "ordinary clothes";
  }
  function shortLook(look) { return String(look || "").split(",")[0].replace(/\s*\(.*$/, ""); }
  function strangerIn(look) {
    if (look === NAKED) return "a naked stranger";
    if (/^only /.test(look)) return "a stranger in just underwear";
    var l = shortLook(look);
    return "a stranger" + (l && !/ordinary|their own/.test(l) ? " in a " + l : "");
  }
  function playerTag() {
    var me = st.player.resident;
    if (me) return me.name;
    return strangerIn(playerLook());
  }
  function playerDoing() {
    var p = st.player, out = [], F = LVS.Fight && LVS.Fight._me;
    if (p.inVehicle) out.push("sitting in the " + (p.inVehicle.desc || "car") + (Math.abs(p.inVehicle.speed || 0) > 22 ? ", driving far too fast" : ""));
    else if (st.sprinting) out.push("running");
    if (F && F.down) out.push("lying knocked out on the ground");
    else if (F && F.max && F.hp < F.max * 0.5) out.push("bruised and hurt, as if from a fight");
    var foes = LVS.Fight && LVS.Fight._fighters ? LVS.Fight._fighters().filter(function (R) { return R.ctl && R.ctl.mode === "fight"; }) : [];
    if (foes.length) out.push("in a fist fight with " + foes.slice(0, 3).map(function (R) { return R.name; }).join(", "));
    if (st.blocking) out.push("holding up their fists");
    if (st.wanted > 0) out.push("wanted by the police (" + st.wanted + " star" + (st.wanted > 1 ? "s" : "") + ")");
    return out.join("; ");
  }
  function absMin() { var pp = P(); return pp ? pp.clock.day * 1440 + pp.clock.min : 0; }
  function ago(at) {
    var m = absMin() - at, pp = P();
    if (m < 3) return "just now";
    if (m < 60) return Math.round(m) + " minutes ago";
    if (m < 180) return "about " + Math.round(m / 60) + " hours ago";
    var day = Math.floor(at / 1440), d = pp ? pp.clock.day - day : 0;
    return d <= 0 ? "earlier today" : d === 1 ? "yesterday" : d + " days ago";
  }
  function sleeping(R) { return (R.act === "sleep" || R.act === "nap") && R.state !== "walk"; }
  function bldg(x, z) { return LVS.City && LVS.City.buildingAt ? LVS.City.buildingAt(x, z) : null; }
  var log = [], dirty = {};
  // something happened at x,z; brained residents near enough remember it
  function note(kind, text, x, z, o) {
    o = o || {};
    var pp = P(); if (!st || !pp || !pp.ready || !pp.ready() || !on()) return;
    if (text.indexOf("{you}") >= 0) text = text.split("{you}").join(playerTag());
    var at = absMin(), r = o.r || 20, speech = kind === "say", inB = bldg(x, z);
    log.push({ at: at, kind: kind, t: text, x: x, z: z }); if (log.length > 80) log.shift();
    pp.all().forEach(function (R) {
      if (!R.brain || R.played || R === o.by || (o.skip && o.skip.indexOf(R) >= 0) || !R.root) return;
      var d = Math.hypot(R.x - x, R.z - z), heard = false;
      if (d > r) return;
      if (sleeping(R)) { if (speech || d > r * 0.4) return; heard = true; }      // a loud fight wakes the nearest
      if (bldg(R.x, R.z) !== inB) { if (speech || d > r * 0.5) return; heard = true; }   // through a wall: only noise
      var b = R.brain, list = speech ? (b.heard = b.heard || []) : (b.seen = b.seen || []);
      var t = text.split(R.name).join("you");
      if (list.length && list[list.length - 1].t === t) return;
      var e = { at: at, t: t, h: heard ? 1 : 0 }; if (t !== text) e.o = text;      // o: as others would say it
      list.push(e);
      if (list.length > (speech ? 10 : 12)) list.shift();
      dirty[R.id] = R;
    });
  }
  function flush() { Object.keys(dirty).forEach(function (id) { keep(dirty[id]); }); dirty = {}; }
  function placeOf(R) {
    if (R.ride) {
      if (R.ride.where) return R.ride.where;              // on the ferry, in the sea
      var A = R.ride.auto;
      if (R.ride.driver) return "driving your auto-rickshaw " + A.plate + " (" + (LVS.Islands ? LVS.Islands.areaAt(R.x, R.z) : "on the road") + ")";
      return "riding in the back of " + (A.driver ? A.driver.first + "'s" : "an") + " auto-rickshaw, now at " + (LVS.Islands ? LVS.Islands.areaAt(R.x, R.z) : "the road");
    }
    if (LVS.Islands && (R.z < -211 || R.x > 55)) return "at " + LVS.Islands.areaAt(R.x, R.z);
    var b = bldg(R.x, R.z);
    if (b) return b === R.family.home.building ? "at home (" + (b.label || "home") + ")" : "inside " + (b.label || "a building");
    var best = null, bd = 30;
    (LVS.City.places ? LVS.City.places() : []).forEach(function (q) { var d = Math.hypot(q.x - R.x, q.z - R.z); if (q.label && d < bd) { bd = d; best = q; } });
    return best ? (best.kind === "park" ? "in " : "on the street outside ") + best.label : "out on the street";
  }
  function lightNow() {
    var h = P().clock.min / 60;
    return h < 5 ? "the middle of the night, dark" : h < 7 ? "dawn" : h < 11 ? "morning" : h < 16 ? "bright afternoon" : h < 18.3 ? "late afternoon" : h < 19.6 ? "sunset over the bay" : h < 22 ? "evening, street lights on" : "late at night, dark";
  }
  function stateOf(O) {
    var c = O.ctl;
    if (c) return c.mode === "down" ? "lying knocked down on the ground" : c.mode === "fight" ? (c.police ? "chasing someone to arrest them" : "fighting") : "running away scared";
    if (O.talk) return "talking with you";
    return O.doing || "around";
  }
  // what they can see around them right now
  function surroundings(R) {
    var pp = P(), me = st.player.resident, inB = bldg(R.x, R.z), ppl = [];
    pp.all().forEach(function (O) {
      if (O === R || O === me || !O.root) return;          // (root.visible is only on-screen culling)
      var d = Math.hypot(O.x - R.x, O.z - R.z);
      if (d > (inB ? 12 : 20) || bldg(O.x, O.z) !== inB) return;
      ppl.push({ O: O, d: d });
    });
    ppl.sort(function (a, b) { return a.d - b.d; });
    var lines = ppl.slice(0, 6).map(function (e) {
      var O = e.O, rel = relation(R, O), lk = lookOf(O);
      return O.name + (rel ? " (your " + rel + ")" : "") + ", " + Math.round(e.d) + " m away, " + stateOf(O) + (lk ? ", wearing " + lk : "");
    });
    if (ppl.length > 6) lines.push((ppl.length - 6) + " more neighbours");
    if (!inB) {
      var peds = (st.peds || []).filter(function (q) { return !q.off && Math.hypot(q.x - R.x, q.z - R.z) < 20; }).length;
      var ko = (st.peds || []).filter(function (q) { return q.ko && Math.hypot(q.x - R.x, q.z - R.z) < 20; }).length;
      if (peds) lines.push(peds + " passer" + (peds > 1 ? "s" : "") + "-by");
      if (ko) lines.push(ko + " passer-by lying knocked out");
      var cars = (st.cars || []).filter(function (c) { return !c.isPlayer && c.mesh && Math.hypot(c.mesh.position.x - R.x, c.mesh.position.z - R.z) < 22; }).map(function (c) { return "a " + c.desc; });
      if (cars.length) lines.push("traffic: " + cars.slice(0, 3).join(", "));
      var cops = (st.police || []).filter(function (c) { return c.mesh && Math.hypot(c.mesh.position.x - R.x, c.mesh.position.z - R.z) < 40; });
      if (cops.length) lines.push(cops.length + " police jeep" + (cops.length > 1 ? "s" : "") + (st.wanted > 0 ? " with sirens flashing" : " parked nearby"));
      if (st.heli && st.heli.mesh && st.heli.mesh.visible) lines.push("a police helicopter circling overhead");
    }
    return lines;
  }
  function recent(list, mins, n) {
    var now = absMin();
    return (list || []).filter(function (e) { return now - e.at <= mins; }).slice(-n);
  }
  function talkerKey() { var me = st.player.resident; return me ? "res:" + me.id : "cast:" + (LVS.Cast && LVS.Cast.active ? LVS.Cast.active() : "hero"); }
  // everything they notice, as lines for the model
  function senses(R) {
    var b = R.brain, out = [];
    out.push("Where you are: " + placeOf(R) + ". It is " + lightNow() + ".");
    var around = surroundings(R);
    out.push("Around you: " + (around.length ? around.join("; ") : "nobody else") + ".");
    var seen = recent(b.seen, 1440, 6);
    if (seen.length) out.push("Things you saw or heard happen: " + seen.map(function (e) { return e.t + " (" + (e.h ? "you only heard it, " : "") + ago(e.at) + ")"; }).join("; ") + ".");
    var heard = recent(b.heard, 240, 5);
    if (heard.length) out.push("What people said near you: " + heard.map(function (e) { return e.t + " (" + ago(e.at) + ")"; }).join("; ") + ".");
    var mine = (b.seen || []).map(function (e) { return e.o || e.t; }), told = [];
    R.family.members.forEach(function (O) {
      if (O === R || !O.brain) return;
      recent(O.brain.seen, 1440, 4).forEach(function (e) {
        var t = e.o || e.t;
        if (!e.h && mine.indexOf(t) < 0 && told.length < 3) told.push(O.first + " told you: " + t.split(R.name).join("you") + " (" + ago(e.at) + ")");
      });
    });
    if (told.length) out.push("What your family told you: " + told.join("; ") + ".");
    return out.join("\n");
  }
  // the person in front of them
  function talkerSeen(R) {
    var b = R.brain, look = playerLook(), doing = playerDoing(), key = talkerKey(), last = b.lastLook, out = "They are wearing " + look + "." + (look === NAKED ? " (You can plainly see they have no clothes on.)" : /^only /.test(look) ? " (They are out in their underwear.)" : "");
    if (doing) out += " Right now they are " + doing + ".";
    if (last && last.who === key && last.look && last.look !== look) out += " Last time you saw them (" + ago(last.at) + ") they wore " + last.look + ", so they have changed clothes.";
    b.lastLook = { who: key, look: look, at: absMin() };
    var f = feelOf(R, key, st.player.resident || null);
    if (f) out += " How you feel about them: " + feelText(f) + ".";
    return out;
  }

  /* ---------------- themselves, and their clothes ---------------- */
  function wardrobeNames(R) { var pp = P(); return pp && pp.wardrobeOf ? pp.wardrobeOf(R).map(function (o) { return o.name; }) : []; }
  function uniformOf(R) { var pp = P(); return R.job && pp && pp.wardrobeOf ? pp.wardrobeOf(R).filter(function (o) { return o.job; })[0] || null : null; }
  function selfNow(R) {
    var b = R.brain, c = R.ctl, h = P().clock.min / 60, out = [], feel = [];
    var mine = lookOf(R);
    out.push("You are wearing " + (mine || "your usual clothes") + ".");
    if (mine === NAKED) out.push("You are naked right now: you have no clothes on at all, you know it, and so does anyone who sees you. React to that the way you really would (embarrassed, defiant, carefree, cold…), and keep it in mind.");
    else if (/^only |nothing on top|nothing below|only a bra|only underwear/.test(mine)) out.push("You are only half dressed right now and you know it; anyone can see it.");
    else if (/in the bath/.test(mine)) out.push("You are in the bath, naked.");
    var cf = comfortText(R); if (cf) out.push(cf);
    var w = wardrobeNames(R);
    if (w.length > 1) out.push("Your clothes at home: " + w.join(", ") + ". You can go home and change whenever you like.");
    if (c && c.mode === "down") feel.push("dazed, lying on the ground");
    else if (c && c.hp < c.max) feel.push(c.hp < c.max * 0.5 ? "badly hurt" : "bruised");
    else if ((b.seen || []).some(function (e) { return absMin() - e.at < 180 && /(attacked|knocked|punched|beat) you\b/.test(e.t); })) feel.push("still sore from being hit");
    if (h >= 22.5 || h < 5.5) feel.push("sleepy"); else if (h < 7.5) feel.push("only just awake");
    if (b.plan && b.plan.mood) feel.push("in a " + b.plan.mood + " mood today");
    if (feel.length) out.push("You feel " + feel.join(", ") + ".");
    var th = (b.thoughts || []).slice(-3);
    if (th.length) out.push("Your recent private thoughts: " + th.map(function (e) { return '"' + e.t + '"'; }).join("; ") + ".");
    return "About you right now: " + out.join(" ");
  }
  // what they mean to have on now
  function wantWear(R) {
    var b = R.brain, pl = b.plan, pp = P(), h = pp.clock.min / 60;
    if (b.wantNow && absMin() < b.wantNow.until) return b.wantNow.name;
    if (!pl || pl.day !== pp.clock.day) return null;
    return h < 17.5 ? pl.outfit : pl.evening_outfit || pl.outfit;
  }
  // they asked themselves to change (a talk): home first, then change
  function dressFor(R, name) {
    var pp = P(); if (!R || !R.brain || !pp || wardrobeNames(R).indexOf(name) < 0) return false;
    var home = bldg(R.x, R.z) === R.family.home.building;
    R.brain.wantNow = { name: name, until: absMin() + 240, back: !home };
    if (!home) R.goHome = true;
    if (!home && !R.ctl) try { pp.begin(R, "tv", false); } catch (e) {}
    dirty[R.id] = R;
    return true;
  }
  // every couple of seconds: anyone at home who wants other clothes changes
  function dressing() {
    var pp = P(); if (!pp || !pp.ready || !pp.ready() || !on() || !pp.changeOutfit) return;
    pp.all().forEach(function (R) {
      var b = R.brain;
      if (!b || R.played || !R.root || R.ctl || R.bathing || R.undressed || R.talk || R.convo || R.state === "ctl" || sleeping(R)) return;   // (walking between rooms is fine)
      if (bldg(R.x, R.z) !== R.family.home.building) return;
      var name = wantWear(R); if (!name) return;
      var o = pp.wardrobeOf(R).filter(function (x) { return x.name === name; })[0];
      if (!o) return;
      if (o.idx !== R.outfit) {
        if (!pp.changeOutfit(R, o.idx)) return;
        note("dress", R.name + " changed into " + (lookOf(R) || name), R.x, R.z, { r: 10, by: R });
        b.wore = { name: name, at: absMin() }; dirty[R.id] = R;
      }
      if (b.wantNow && b.wantNow.back) {        // done: back to what they were doing
        b.wantNow.back = false; dirty[R.id] = R; if (!R.bareSince) R.goHome = false;
        try { pp.begin(R, pp.wanted(R, pp.hourNow()), false); } catch (e) {}
      }
    });
  }

  /* ---------------- feelings: who they like, and who they're drawn to ----------------
     b.feel[key] = { n: name, a: affection -1..1, l: attraction 0..1 }. Talks and
     reactions update it. Attraction only ever exists between two adults who
     aren't family (a married couple starts in love); a kiss needs it on both
     sides, or a couple. Code checks this, whatever the model says. */
  function adult(X) { return !!X && (X.role === "adult" || X.role === "elder"); }
  function spouse(A, B) { var r = A && B && A.family === B.family ? relation(A, B) : null; return r === "husband" || r === "wife"; }
  function keyOfRes(O) { return "res:" + O.id; }

  /* ---------------- 🧺 comfort: where, and with whom, an adult is at ease undressed ----------------
     Each adult has a level (their AI personality picks it; ✏️ Edit mind changes it). The code checks
     it: only at home, never with a child anywhere in the house, and only in front of people on
     their list (you count as who you're playing; a visitor never). Children never undress. */
  var COMFORT = { bath: "only in the bath", alone: "alone at home", spouse: "at home with my husband or wife", family: "at home with the adults I live with" };
  var COMFORT_KEYS = Object.keys(COMFORT);
  function comfortOf(R) {
    if (!adult(R)) return "bath";
    var c = R.brain && R.brain.comfort;
    return COMFORT[c] ? c : R.comfort || (R.comfort = COMFORT_KEYS[R.seed % 4] === "family" ? "bath" : COMFORT_KEYS[R.seed % 4]);
  }
  function okWith(R, O) {
    if (!O) return false;
    if (O === "player") { var me = st.player.resident; if (!me) return false; O = me; }
    if (O === R) return true;
    if (!adult(O)) return false;
    var c = comfortOf(R);
    return c === "family" ? O.family === R.family : c === "spouse" ? spouse(R, O) : false;
  }
  // who can see R right now, inside their home (people awake within 12 m, you included)
  function watchers(R) {
    var home = R.family.home.building, out = [];
    P().all().forEach(function (O) {
      if (O === R || O.played || !O.root || bldg(O.x, O.z) !== home) return;
      if (O.role === "kid") { out.push(O); return; }                       // a child anywhere in the house counts
      if (!sleeping(O) && Math.hypot(O.x - R.x, O.z - R.z) < 12) out.push(O);
    });
    var p = st.player;
    if (!p.inVehicle && bldg(p.x, p.z) === home && Math.hypot(p.x - R.x, p.z - R.z) < 12) out.push("player");
    return out;
  }
  function mayUndress(R) {
    if (!R || !adult(R) || R.played || !R.root || R.bathing || R.body && R.body !== R.personal) return false;
    if (comfortOf(R) === "bath" || bldg(R.x, R.z) !== R.family.home.building) return false;
    return watchers(R).every(function (O) { return O !== "player" && O.role !== "kid" && okWith(R, O) || O === "player" && okWith(R, "player"); });
  }
  function comfortText(R) {
    if (!adult(R)) return "";
    var c = comfortOf(R);
    return "You're comfortable being undressed " + (c === "bath" ? "only in the bath; otherwise you always stay dressed" : COMFORT[c] + ", never in front of children or anyone else") + "." +
      (R.undressed ? " You chose to be undressed at home right now; you'll cover up if anyone else comes in." : "");
  }
  // may A ever feel attraction towards O ("player" = you)?
  function mayLove(A, O) {
    if (!adult(A)) return false;
    // you: only while you play an adult resident (a visitor's age isn't known, so never)
    if (O === "player") { var me = st.player.resident; return !!me && adult(me) && (me.family !== A.family || spouse(A, me)); }
    return adult(O) && (O.family !== A.family || spouse(A, O));
  }
  function feelOf(R, key, O) {
    var b = R.brain; if (!b) return null;
    b.feel = b.feel || {};
    if (!b.feel[key] && O && O !== "player") {
      if (spouse(R, O)) b.feel[key] = { n: O.name, a: 0.8, l: 0.8 };
      else if (O.family === R.family) b.feel[key] = { n: O.name, a: 0.65, l: 0 };
    }
    return b.feel[key] || null;
  }
  function setFeel(R, key, O, aff, att, name) {
    var b = R.brain; if (!b) return;
    var f = feelOf(R, key, O) || { n: name || (O && O.name) || "them", a: 0, l: 0 };
    if (isFinite(+aff)) f.a = Math.max(-1, Math.min(1, f.a * 0.5 + (+aff) * 0.5));
    f.l = mayLove(R, O) && isFinite(+att) ? Math.max(0, Math.min(1, f.l * 0.5 + (+att) * 0.5)) : 0;
    if (name) f.n = name;
    b.feel[key] = f; dirty[R.id] = R;
  }
  function canKiss(R, T) {
    if (!R || !mayLove(R, T)) return false;                         // grown-ups only, never family (but a spouse)
    // 💞 both feel it, in the Relations stats (js/06o-relations.js)
    if (T !== "player" && LVS.Relations && mayLove(T, R) && LVS.Relations.get(R, T).lust >= 60 && LVS.Relations.get(T, R).lust >= 60) return true;
    if (!R.brain && !(T && T !== "player" && spouse(R, T))) return false;
    if (T === "player") { var me = st.player.resident, f = feelOf(R, talkerKey(), me || null); return me && spouse(R, me) || !!(f && f.l >= 0.6); }
    if (spouse(R, T)) return true;
    var a = feelOf(R, keyOfRes(T), T), c = T.brain ? feelOf(T, keyOfRes(R), R) : null;
    return !!(a && a.l >= 0.6 && c && c.l >= 0.5 && mayLove(T, R));
  }
  function feelText(f) {
    if (!f) return "";
    var a = f.a, l = f.l;
    return (a > 0.6 ? "you love them dearly" : a > 0.25 ? "you like them" : a > -0.25 ? "you feel neutral about them" : a > -0.6 ? "you dislike them" : "you can't stand them") +
      (l > 0.7 ? ", and you're in love with them" : l > 0.4 ? ", and you're attracted to them" : l > 0.15 ? ", and you find them a little attractive" : "");
  }
  function movesFor(R, T) {
    var G = LVS.Gestures; if (!G) return [];
    var pairs = ["hug", "handshake", "high_five", "pat_back", "push"].concat(mayLove(R, T) ? ["kiss"] : []);
    return { solo: G.names(), pairs: pairs };
  }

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
      (fam.length ? " Your family: " + fam.join("; ") + "." : "") + (places.length ? " Places in the neighbourhood: " + places.join(", ") + "." : "") + gazetteer(R);
  }
  // the wider world, as everyone who lives here knows it (js/03d-islands.js, js/03e-temple.js, js/04b-autos.js)
  var gazCache = null;
  function gazetteer(R) {
    var I = LVS.Islands; if (!I || !I.places) return "";
    if (!gazCache) {
      var far = I.places().map(function (p) {
        var fare = p.kind === "stop" && p.key !== "stand" && LVS.Autos ? ", about ₹" + LVS.Autos.fareFor(LVS.Autos.routeMetres(I.stops().stand, p.stop)) + " by auto from the stand" : "";
        return p.name + " (" + p.area + ": " + p.desc + fare + ")";
      });
      gazCache = " The wider world you know well: the city strip runs along Seafront Road by the bay; at its north end the road goes on to the north outskirts and the temple, and the Sagar Setu sea link crosses the bay east to the Navadweep Islands, a big hilly archipelago with a town, a desert oasis, a forest, a lake, snowy foothills and a jetty, joined by dirt tracks. Places: " + far.join("; ") + "." +
        (LVS.Autos ? " Auto-rickshaws (green and yellow, " + LVS.Autos.count + " of them) wait at the auto stand on Seafront Road from 7 am to 9:30 pm; anyone can take one anywhere on the map (fare ₹25 plus about ₹18 a km)." : "");
    }
    var inRoom = LVS.Settlements && LVS.Settlements.roomAt ? LVS.Settlements.roomAt(R.x, R.z) : null;
    var built = LVS.WorldStudio && LVS.WorldStudio.at ? LVS.WorldStudio.at(R.x, R.z) : null;
    if (built) inRoom = { name: built.name + (built.role ? " (" + built.role + ")" : "") };
    return gazCache + (LVS.Settlements && LVS.Settlements.describe ? LVS.Settlements.describe() : "") + (LVS.WorldStudio && LVS.WorldStudio.describe ? LVS.WorldStudio.describe() : "") + (I.areaAt ? " Right now you are " + (inRoom ? "inside " + inRoom.name + ", " : "") + "at " + I.areaAt(R.x, R.z) + "." : "");
  }
  // something about you caught their eye in the street (js/06l-react.js): one line, out loud, and what they do
  var REACTS = ["none", "walk_away", "run_away", "call_police", "stare"];
  function react(R, what) {
    var b = R.brain; if (!b || !on()) return Promise.reject(new Error("off"));
    var sys = "You are " + R.name + " in a life-simulation game set in a Mumbai bayfront neighbourhood. " + facts(R) +
      "\nPersonality: " + b.personality + " Traits: " + b.traits.join(", ") + ". How you speak: " + b.speech +
      (b.goals && b.goals.length ? " Your goals: " + b.goals.join("; ") + "." : "") +
      (b.memory.length ? " Your memories: " + b.memory.join("; ") + "." : "") +
      "\nRules: " + selfRule() + " " + tone() + " Bravery " + b.bravery.toFixed(1) + "/1." +
      "\nYou have an open mind: react to whatever you notice however you genuinely would — greet, tease, ask, worry, gossip, scold, flirt (adults), joke, ignore. One short line you say or call out loud (Indian English, a little Hindi is fine), or nothing if you'd just carry on." +
      "\nAnswer as JSON: {\"say\": \"your words, or empty\", \"action\": one of " + JSON.stringify(REACTS) + ", \"thought\": \"what you privately think, 1 sentence\"" +
      (LVS.Gestures ? ", \"move\": \"a body movement, or empty: one of " + JSON.stringify(LVS.Gestures.names()) + ", or with someone: hug, handshake, high_five, pat_back, push, kiss (only with an adult you're both in love with), or any other short move name (it will be learned)\", " +
        "\"with\": \"the name of the person (from the people around you) for a move done with someone, 'them' for the person you noticed, or empty\"" : "") +
      ", \"feel\": {\"who\": \"a name from the people around you, or 'them'\", \"affection\": -1 to 1, \"attraction\": 0 to 1 (only between adults who aren't family)} or null}";
    var prompt = situation(R) + "\n" + selfNow(R) + "\n" + senses(R) + "\nWhat you notice right now: " + what;
    return askJSON(sys, prompt).then(function (o) {
      var out = { say: String(o.say || "").slice(0, 160), action: REACTS.indexOf(o.action) >= 0 ? o.action : "none", thought: String(o.thought || "").slice(0, 200),
        move: LVS.Gestures && o.move ? LVS.Gestures.norm(o.move) : "", with: null };
      var near = function (nm) {
        nm = String(nm || "").toLowerCase().trim(); if (!nm) return null;
        if (/^(them|you|the player)$/.test(nm)) return "player";
        var me = st.player.resident; if (me && (me.name.toLowerCase() === nm || me.first.toLowerCase() === nm)) return "player";
        return P().all().filter(function (O) { return O !== R && O.root && !O.played && (O.name.toLowerCase() === nm || O.first.toLowerCase() === nm) && Math.hypot(O.x - R.x, O.z - R.z) < 15; })[0] || null;
      };
      out.with = near(o.with);
      if (out.move === "kiss" && !(out.with && canKiss(R, out.with))) out.move = "";
      if (o.feel && o.feel.who) { var fw = near(o.feel.who); if (fw) setFeel(R, fw === "player" ? talkerKey() : keyOfRes(fw), fw === "player" ? (st.player.resident || "player") : fw, o.feel.affection, o.feel.attraction, fw === "player" ? playerTag() : fw.name); }
      if (out.thought) { (b.thoughts = b.thoughts || []).push({ at: absMin(), t: out.thought }); b.thoughts = b.thoughts.slice(-6); }
      dirty[R.id] = R;
      return out;
    });
  }
  function chat(R, said) {
    var b = R.brain;
    var sys = "You are " + R.name + " in a life-simulation game set in a Mumbai bayfront neighbourhood. " + facts(R) +
      "\nPersonality: " + b.personality + " Traits: " + b.traits.join(", ") + ". How you speak: " + b.speech +
      " Likes: " + b.likes.join(", ") + ". Dislikes: " + b.dislikes.join(", ") + ". Your dream: " + b.dream + "." +
      (b.plan ? " Today you intend to: " + b.plan.intention + " Mood: " + b.plan.mood + "." : "") +
      (b.goals && b.goals.length ? " Your goals in life: " + b.goals.join("; ") + "." : "") +
      (b.memory.length ? " Your memories (many are about the person talking to you): " + b.memory.join("; ") + "." : "") +
      "\nRules: " + selfRule() + " You know yourself: your body, your clothes, how you feel, your memories and your own private thoughts (each message tells you about yourself right now). Speak naturally in 1-3 short sentences (Indian English, a little Hindi is fine). " +
      tone() + " If someone is rude or threatening, react the way your personality would (bravery " + b.bravery.toFixed(1) + "/1)." +
      " You notice the world around you (described in each message): the place, the light, the people near you and what they do, wear and say, what happened recently and how the person in front of you looks and behaves." +
      " Like a real person, react to what stands out or matters to you (a fight you saw, new clothes, a speeding car, someone hurt), but don't list everything. What others told you may be wrong." +
      "\nAnswer as JSON: {\"say\": \"your words\", \"mood\": \"one word\", \"action\": one of " + JSON.stringify(ACTIONS) +
      " (shocked, disgusted or angry doesn't mean you must go: you can stay and say what you think, ask, scold or argue; choose leave, go_home or run_away only when you really want this talk over. " +
      "leave = end the talk and walk off, go_home, fight = you start a fist fight, run_away, call_police = you phone the police about them, " +
      "change_clothes = you go home and change into \"outfit\"" +
      (mayUndress(R) ? ", undress = you take your clothes off here, because you're at ease with them" : "") + (R.undressed ? ", get_dressed = you put your clothes back on" : "") + "), \"outfit\": \"with change_clothes only: one of " + JSON.stringify(wardrobeNames(R)) + "\", " +
      "\"thought\": \"what you privately think right now and don't say, 1 honest sentence\", " +
      (LVS.Gestures ? "\"move\": \"a body movement you make now, or empty: one of " + JSON.stringify(movesFor(R, "player").solo) + ", or with them: one of " + JSON.stringify(movesFor(R, "player").pairs) +
        ", or any other short move name you want to do (it will be learned)\", " : "") +
      "\"feelings\": {\"affection\": -1 to 1, \"attraction\": 0 to 1 (" + (mayLove(R, "player") ? "romantic or physical attraction to them" : "always 0: they are family, a child, or someone whose age you can't be sure of") + ")}, \"remember\": \"one short fact worth remembering about them, or empty\", " +
      "\"replies\": [\"3 short things the other person might say next\"]}";
    var now = situation(R) + "\n" + selfNow(R) + "\n" + senses(R) + "\nThe person talking to you: " + whoIsTalking(R) + ". " + talkerSeen(R) + "\n" +
      (said ? "They say: \"" + said + "\"" : "They have just walked up to you. Greet them in your own way.");
    var hist = (b.history || []).slice(-12).map(function (h) { return { role: h.r === "me" ? "model" : "user", parts: [{ text: h.t }] }; });
    return askJSON(sys, now, hist).then(function (o) {
      var out = { say: String(o.say || "…").slice(0, 400), mood: String(o.mood || ""), action: ACTIONS.indexOf(o.action) >= 0 ? o.action : "none",
        replies: (o.replies || []).slice(0, 3).map(function (x) { return String(x).slice(0, 80); }),
        thought: String(o.thought || "").slice(0, 240), outfit: wardrobeNames(R).indexOf(o.outfit) >= 0 ? o.outfit : null };
      if (out.action === "change_clothes" && !out.outfit) out.action = "none";
      out.move = LVS.Gestures && o.move ? LVS.Gestures.norm(o.move) : "";
      if (out.move === "kiss" && !canKiss(R, "player")) out.move = "";
      if (o.feelings) setFeel(R, talkerKey(), st.player.resident || "player", o.feelings.affection, o.feelings.attraction, st.player.resident ? st.player.resident.name : LVS.Brain.playerTag());
      if (out.thought) { (b.thoughts = b.thoughts || []).push({ at: absMin(), t: out.thought }); b.thoughts = b.thoughts.slice(-6); }
      if (said) b.history.push({ r: "you", t: said });
      b.history.push({ r: "me", t: out.say });
      b.history = b.history.slice(-16);
      var rm = o.remember && String(o.remember).trim().slice(0, 120);
      if (rm && b.memory.indexOf(rm) < 0) { b.memory.push(rm); b.memory = b.memory.slice(-20); }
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
    // nobody far off is heard (and no voice is fetched for them)
    var vol = LVS.Talk && LVS.Talk.hearVol ? LVS.Talk.hearVol(R) : 1;
    if (vol < 0.04) return Promise.reject(new Error("too far to hear"));
    // only their words: some voice models read a spoken direction ("Say in a calm accent: …") out loud.
    // Their voice (picked with the profile) gives them their sound.
    var b = R.brain, words = String(text).replace(/[*_~`#]/g, "").trim();
    var body = { contents: [{ parts: [{ text: words }] }],
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: b.voice } } } } };
    if (free()) body.safetySettings = safety();
    // a voice model that doesn't take safety settings: once more without them
    return callAny("tts", body).catch(function (e) {
      if (!body.safetySettings || e.status !== 400) throw e;
      delete body.safetySettings; return callAny("tts", body);
    }).then(function (j) {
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
        var s = ctx.createBufferSource(), gn = ctx.createGain(); s.buffer = buf;
        // as loud as where you are now (they may have walked off while it was fetched)
        gn.gain.value = LVS.Talk && LVS.Talk.hearVol ? LVS.Talk.hearVol(R) : 1;
        s.connect(gn); gn.connect(ctx.destination); s.start();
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
          '<button type="button" data-c="ai-filter" style="' + BTN + '">' + (cfg.filter === "off" ? "🔓 Safety filter: off (mature)" : "🛡 Safety filter: standard") + '</button>' +
          '<button type="button" data-c="ai-meta" style="' + BTN + '">' + (cfg.meta ? "🪞 Know they're in a game: yes" : "🪞 Know they're in a game: no") + '</button>' +
          '<button type="button" data-c="ai-forget" style="' + BTN + '">🗑 Remove key</button>' : '') + '</div>' +
        (k && cfg.filter === "off" ? '<div style="font-size:10.5px;opacity:.7;margin-top:4px">Filter off: Gemini\'s adjustable filters are set to OFF and residents may swear, argue, flirt (adults) and think dark thoughts. Google\'s own core limits still apply and children always stay children.</div>' : '') +
        '<details style="margin-top:5px;font-size:11px"><summary style="cursor:pointer;opacity:.8">Models</summary>' +
        '<label style="display:block;margin-top:4px">Text <input id="ai-tm" value="' + esc(cfg.textModel) + '" placeholder="' + TEXT_MODELS[0] + '" style="width:70%;padding:3px 5px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:11px system-ui"></label>' +
        '<label style="display:block;margin-top:4px">Voice <input id="ai-vm" value="' + esc(cfg.ttsModel) + '" placeholder="' + TTS_MODELS[0] + '" style="width:70%;padding:3px 5px;border-radius:6px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:11px system-ui"></label>' +
        '<div style="opacity:.65;margin-top:3px">Empty = the defaults; if a model isn\'t available the next one is tried. In use: ' + esc(working.text || "—") + ' · ' + esc(working.tts || "—") + '</div></details>' +
        movesHtml(BTN) +
        (lastErr ? '<div style="color:#ff9a9a;font-size:11px;margin-top:4px">Last error: ' + esc(lastErr) + '</div>' : '');
    }
    return h + '</div>';
  }
  // 🎭 the moves residents have learned (js/06m-gestures.js); each can be deleted
  function movesHtml(BTN) {
    var G = LVS.Gestures, l = G ? G.learned() : [];
    return '<div style="font-size:11px;margin-top:5px"><b>🎭 Moves they\'ve learned</b> <span style="opacity:.65">(' + (G ? G.BUILTIN.length - 2 : 0) + ' built in)</span><br>' +
      (l.length ? l.map(function (m) { return '<span style="display:inline-block;margin:2px 4px 0 0;padding:1px 6px;border-radius:8px;background:rgba(255,255,255,.08)">' + esc(m.replace(/_/g, " ")) +
        ' <a data-c="ai-move-del" data-m="' + esc(m) + '" style="cursor:pointer;opacity:.7">✕</a></span>'; }).join("") :
        '<span style="opacity:.65">None yet — when a resident wants a move nobody knows, Gemini teaches it to everyone.</span>') + '</div>';
  }
  // 💞 how they feel about the people they know
  function feelsHtml(b) {
    var l = Object.keys(b.feel || {}).map(function (k) { return b.feel[k]; }).filter(function (f) { return f && (Math.abs(f.a) > 0.2 || f.l > 0.15); })
      .sort(function (x, y) { return (y.l + Math.abs(y.a)) - (x.l + Math.abs(x.a)); }).slice(0, 4);
    return l.length ? '<br><span style="opacity:.85">💞 ' + l.map(function (f) { return esc(f.n) + ': ' + (f.l > 0.7 ? "in love" : f.l > 0.4 ? "attracted" : f.a > 0.6 ? "loves dearly" : f.a > 0.25 ? "likes" : f.a < -0.6 ? "can't stand" : f.a < -0.25 ? "dislikes" : "a little attracted"); }).join(' · ') + '</span>' : '';
  }
  function noticedHtml(b) {
    var l = recent((b.seen || []).concat(b.heard || []).sort(function (x, y) { return x.at - y.at; }), 1440, 3);
    return l.length ? '<br><span style="opacity:.85">👁 Noticed: ' + l.map(function (e) { return esc(e.t) + ' <span style="opacity:.6">(' + ago(e.at) + ')</span>'; }).join(' · ') + '</span>' : '';
  }
  /* ✏️ their mind, by hand: what you write is theirs for good (lvs-brain-<id>) */
  var editing = null;
  function lines(a, f) { return (a || []).map(f || function (x) { return x; }).join("\n"); }
  function editorHtml(R, BTN) {
    var b = R.brain, ta = "width:100%;box-sizing:border-box;padding:5px 7px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:11.5px system-ui;resize:vertical";
    function box(id, label, val, rows, hint) {
      return '<label style="display:block;margin-top:6px;font-size:11px;opacity:.85">' + label + (hint ? ' <span style="opacity:.6">' + hint + '</span>' : '') + '</label>' +
        '<textarea id="' + id + '" rows="' + rows + '" style="' + ta + '">' + esc(val) + '</textarea>';
    }
    var pl = b.plan && P() && b.plan.day === P().clock.day ? b.plan : null;
    return '<div style="margin-top:5px;padding:6px 8px;border-radius:8px;background:rgba(120,90,255,.14);font-size:11px">' +
      '<b>✏️ ' + esc(R.first) + '\'s mind</b> <span style="opacity:.65">— one per line; kept for good</span>' +
      box("mind-pers", "Personality", b.personality, 2) +
      box("mind-traits", "Traits", lines(b.traits), 2, "(one per line)") +
      box("mind-goals", "🎯 Goals in life", lines(b.goals), 3, "(they work towards these every day)") +
      box("mind-dream", "💭 Dream", b.dream, 2) +
      box("mind-speech", "🗣 How they talk", b.speech, 2) +
      box("mind-likes", "👍 Likes", lines(b.likes), 2, "(one per line)") +
      box("mind-dislikes", "👎 Dislikes", lines(b.dislikes), 2, "(one per line)") +
      '<label style="display:block;margin-top:6px;font-size:11px;opacity:.85">💪 Bravery <span style="opacity:.6">(0 = timid, 1 = fearless: whether they fight back, flee or step in)</span></label><input id="mind-brave" type="range" min="0" max="1" step="0.05" value="' + (+b.bravery || 0.5) + '" style="width:100%">' +
      '<label style="display:block;margin-top:6px;font-size:11px;opacity:.85">💬 Chattiness <span style="opacity:.6">(0 = quiet, 1 = talks to everyone)</span></label><input id="mind-chatty" type="range" min="0" max="1" step="0.05" value="' + (+b.chatty || 0.5) + '" style="width:100%">' +
      (adult(R) ? '<label style="display:block;margin-top:6px;font-size:11px;opacity:.85">🧺 At ease undressed <span style="opacity:.6">(never with children around)</span></label>' +
        '<select id="mind-comfort" style="' + ta + '">' + COMFORT_KEYS.map(function (k) { return '<option value="' + k + '"' + (comfortOf(R) === k ? " selected" : "") + '>' + esc(COMFORT[k]) + '</option>'; }).join("") + '</select>' : '') +
      (pl ? box("mind-today", "Today's intention", pl.intention, 2) : "") +
      box("mind-mem", "🧠 Memories", lines(b.memory), 4) +
      box("mind-th", "💬 Thoughts", lines(b.thoughts, function (t) { return t.t; }), 3) +
      box("mind-seen", "👁 What they saw and heard", lines((b.seen || []).concat(b.heard || []).sort(function (x, y) { return x.at - y.at; }), function (e) { return e.t; }), 3, "(delete lines to make them forget)") +
      '<div style="display:flex;gap:5px;margin-top:6px"><button type="button" data-c="ai-mind-save" data-r="' + R.id + '" style="' + BTN + 'background:#5ce1ff;color:#111;font-weight:700">💾 Save</button>' +
      '<button type="button" data-c="ai-mind-cancel" data-r="' + R.id + '" style="' + BTN + '">Cancel</button>' +
      '<button type="button" data-c="ai-mind-wipe" data-r="' + R.id + '" style="' + BTN + '">🧽 Forget talks</button></div></div>';
  }
  function saveMind(R, panel) {
    var b = R.brain; if (!b) return;
    function val(id) { var el = panel.querySelector("#" + id); return el ? el.value : null; }
    function list(id, max) { var v = val(id); return v === null ? null : v.split("\n").map(function (x) { return x.trim(); }).filter(Boolean).slice(0, max); }
    var v;
    if ((v = val("mind-pers")) !== null) b.personality = v.trim();
    if ((v = list("mind-traits", 6))) b.traits = v;
    if ((v = list("mind-goals", 8))) b.goals = v;
    if ((v = val("mind-dream")) !== null) b.dream = v.trim();
    if ((v = val("mind-speech")) !== null) b.speech = v.trim();
    if ((v = list("mind-likes", 6))) b.likes = v;
    if ((v = list("mind-dislikes", 6))) b.dislikes = v;
    if ((v = val("mind-brave")) !== null && isFinite(+v)) b.bravery = Math.max(0, Math.min(1, +v));
    if ((v = val("mind-chatty")) !== null && isFinite(+v)) b.chatty = Math.max(0, Math.min(1, +v));
    if ((v = val("mind-comfort")) !== null && COMFORT[v] && adult(R)) b.comfort = v;
    if ((v = val("mind-today")) !== null && b.plan) b.plan.intention = v.trim();
    if ((v = list("mind-mem", 20))) b.memory = v;
    var th = list("mind-th", 12);
    if (th) { var at = absMin(); b.thoughts = th.map(function (t) { var o = (b.thoughts || []).filter(function (e) { return e.t === t; })[0]; return o || { at: at, t: t }; }); }
    var sn = list("mind-seen", 30);
    if (sn) {
      var keepE = function (e) { return sn.indexOf(e.t) >= 0; };
      b.seen = (b.seen || []).filter(keepE); b.heard = (b.heard || []).filter(keepE);
      var known = b.seen.concat(b.heard).map(function (e) { return e.t; });
      sn.forEach(function (t) { if (known.indexOf(t) < 0) b.seen.push({ at: absMin(), t: t }); });   // a new line: something they now "saw"
    }
    keep(R);
  }
  function residentHtml(R, BTN) {
    attach(R);
    if (!key()) return "";
    var b = R.brain;
    if (!b) return '<div style="margin-top:5px"><button type="button" data-c="ai-gen" data-r="' + R.id + '" style="' + BTN + '">' + (pending[R.id] ? "⏳ Thinking…" : "🤖 Give " + esc(R.first) + " a brain") + '</button></div>';
    if (editing === R.id) return editorHtml(R, BTN);
    return '<div style="margin-top:5px;padding:5px 7px;border-radius:8px;background:rgba(120,90,255,.1);font-size:11px;line-height:1.4">' +
      '🤖 <b>' + esc(b.traits.join(" · ")) + '</b><br>' + esc(b.personality) +
      (b.plan && P() && b.plan.day === P().clock.day ? '<br>🎯 Today: ' + esc(b.plan.intention) + (b.plan.mood ? ' <span style="opacity:.7">(' + esc(b.plan.mood) + ')</span>' : '') : '') +
      (b.plan && b.plan.day === (P() && P().clock.day) && (b.plan.outfit || b.plan.evening_outfit) ? '<br>👗 Today: ' + esc(b.plan.outfit || "—") + ' · evening: ' + esc(b.plan.evening_outfit || "—") : '') +
      (b.thoughts && b.thoughts.length ? '<br><i style="opacity:.85">💭 ' + esc(b.thoughts[b.thoughts.length - 1].t) + '</i>' : '') +
      noticedHtml(b) + feelsHtml(b) +
      '<br><span style="opacity:.7">💭 Dream: ' + esc(b.dream) + ' · 🎙 ' + esc(b.voice) + '</span>' +
      (b.goals && b.goals.length ? '<br>🎯 Goals: ' + esc(b.goals.join(" · ")) : '') +
      (adult(R) ? '<br><span style="opacity:.75">🧺 At ease undressed: ' + esc(COMFORT[comfortOf(R)]) + (R.undressed ? ' (undressed now)' : '') + '</span>' : '') +
      (b.memory && b.memory.length ? '<br><span style="opacity:.8">🧠 ' + esc(b.memory.slice(-3).join(" · ")) + '</span>' : '') +
      '<br><button type="button" data-c="ai-mind" data-r="' + R.id + '" style="' + BTN + 'padding:1px 6px;font-size:10px">✏️ Edit mind</button>' +
      ' <button type="button" data-c="ai-regen" data-r="' + R.id + '" style="' + BTN + 'padding:1px 6px;font-size:10px">↻ New personality</button></div>';
  }
  // the Cast panel's clicks for this card; returns true when handled
  function onClick(c, R, panel, done, el) {
    if (c === "ai-move-del" && el && LVS.Gestures) { LVS.Gestures.forget(el.dataset.m); done(); return true; }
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
    if (c === "ai-filter") { load(); cfg.filter = cfg.filter === "off" ? "standard" : "off"; offLevel = "OFF"; saveCfg(); done(); return true; }
    if (c === "ai-meta") { load(); cfg.meta = !cfg.meta; saveCfg(); done(); return true; }
    if (c === "ai-mind" && R) { editing = R.id; done(); return true; }
    if (c === "ai-mind-cancel") { editing = null; done(); return true; }
    if (c === "ai-mind-save" && R) {
      saveMind(R, panel); editing = null; done();
      if (window.showToast) window.showToast("🧠 " + R.first + " will remember", 1600);
      return true;
    }
    if (c === "ai-mind-wipe" && R && R.brain) { R.brain.history = []; keep(R); if (window.showToast) window.showToast(R.first + " forgot your conversations", 1600); return true; }
    if (c === "ai-test") {
      lastErr = "";
      callAny("text", { contents: [{ parts: [{ text: "Reply with the single word: ready" }] }] })
        .then(function (j) { if (window.showToast) window.showToast("✅ Gemini answered: " + textOf(j).trim().slice(0, 40) + " (" + working.text + ")", 2600); done(); },
          function (e) { if (window.showToast) window.showToast("⚠ " + (e.message || e), 3500); done(); });
      return true;
    }
    if ((c === "ai-gen" || c === "ai-regen") && R) {
      if (c === "ai-regen") {          // a new personality; their memories, thoughts and goals stay
        var old = R.brain; R.brain = null; try { localStorage.removeItem("lvs-brain-" + R.id); } catch (e) {}
        if (old) R._keepMind = { memory: old.memory, thoughts: old.thoughts, goals: old.goals, seen: old.seen, heard: old.heard, history: old.history };
      }
      var pr = meet(R); done();
      pr.then(function () { if (!R.brain && window.showToast) window.showToast("⚠ " + (lastErr || "No answer"), 3000); done(); });
      return true;
    }
    return false;
  }

  function init(state) {
    if (st) return; st = state; load();
    // brains made on an earlier visit come back as residents appear
    setInterval(function () {
      try { dressing(); } catch (e) { if (window.console) console.warn("Brain dressing:", e.message); }
      flush();
      // the police coming after you is news
      var w = st.wanted || 0;
      if (w > (init.w || 0)) note("police", w === 1 ? "police started looking for {you}" : "police are chasing {you} hard now (" + w + " stars)", st.player.x, st.player.z, { r: 45 });
      init.w = w;
    }, 2000);
    var t = setInterval(function () {
      var pp = P(); if (!pp || !pp.ready || !pp.ready()) return;
      clearInterval(t);
      pp.all().forEach(attach);
    }, 2000);
  }
  return { init: init, on: on, ensure: ensure, meet: meet, chat: chat, note: note, react: react, ask: askJSON, canKiss: canKiss, bareOutfit: bareOutfit, comfortOf: comfortOf, mayUndress: mayUndress, COMFORT: COMFORT, feelOf: feelOf, mayLove: mayLove, playerDoing: function () { return playerDoing(); }, editing: function () { return editing; }, relation: relation, playerTag: function () { return playerTag(); }, NAKED: NAKED, senses: senses, selfNow: selfNow, dressFor: dressFor, wantWear: wantWear, talkerSeen: talkerSeen, lookOf: lookOf, playerLook: playerLook, speak: speak, stopVoice: stopVoice, audio: audio,
    leisure: leisure, wakeShift: wakeShift, bravery: bravery, dayPlan: dayPlan, settingsHtml: settingsHtml, residentHtml: residentHtml, onClick: onClick,
    lastError: function () { return lastErr; } };
})();
