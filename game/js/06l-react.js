/* MODULE 6l: 👀 STREET REACTIONS — people react to what they see you do,
   without being spoken to.

   A few times a second this looks at you as others see you:
   - no clothes on a bare body, or only underwear (js/06k-brain.js playerLook);
   - lying knocked out (js/06f-fight.js);
   - the police after you (wanted) with officers or jeeps close by;
   - tearing past in a car.
   Residents (js/06d-population.js) and passers-by (js/06b-minds.js) within
   sight react:
   - residents shout a line (speech bubble, and their voice if 🔊 Voices is
     set to everyone), remember it, and may act: timid ones hurry off, a
     police officer stops you (you're wanted), some phone the police;
   - passers-by get a line in their thought bubble and may back off;
   - residents with an AI brain (🤖, when it's on) make up their own line
     and choice with the text model, spoken in their AI voice. At most one
     AI reaction every 15 s, and each resident once a minute or so, to keep
     the requests (billed to your key) down; everyone else uses the
     scripted lines below. Nobody reacts to you undressed in your own home.
   - People who know you (your family and neighbours when you play a
     resident; anyone you've talked to) say hello as you pass; brained ones
     in their own words, and now and then they react to anything about you. */
LVS.React = (function () {
  var st = null, timer = null, lastShout = 0, lastAI = 0, lastNote = {};
  var LINES = {
    naked: {
      adult: ["Arre! Where are your clothes?!", "Shameless! Cover yourself!", "Hai Ram, what is this?!", "Oye! Put something on!", "Are you mad? Go home and get dressed!", "Someone call the police, there's a naked person here!"],
      laugh: ["Hahaha! Lost a bet, did you?", "Bhai, the dhobi didn't bring your clothes back?", "Free show on the street today!"],
      elder: ["Hai Ram! In my day nobody did such things!", "Besharam! Have you no shame?", "Cover up, cover up! There are children here!"],
      kid: ["Hee hee! No clothes!", "Look! That person has no clothes on!", "Eww! Mummy, look!"],
      police: ["Hey! Stop right there! You can't walk around like that!", "Oi! Public indecency! You're coming with me!"],
      ped: ["😳 No clothes?!", "🙈 Not looking!", "😂 Lost a bet?", "😱 Hai Ram!", "📱 Calling the police…"],
      memo: "Saw someone walking around naked", news: "{you} was walking around in the street with no clothes on", flee: 0.3, police: 0.12, cop: true
    },
    undies: {
      adult: ["Arre, forgot your pants?", "Going to the beach dressed like that?", "Bhai, put some proper clothes on!", "Is this a new fashion or what?"],
      laugh: ["Hahaha, nice underwear!", "Fashion show, kya?"],
      elder: ["Besharam! Go home and dress properly!", "Tch tch tch. What is this generation coming to?"],
      kid: ["Hee hee, underwear!", "Look, that person is in their underwear!"],
      police: ["You there! Go and get dressed, now!"],
      ped: ["😳 Underwear?!", "🙈 Oh my…", "😂 Nice outfit!"],
      memo: "Saw someone walking around in their underwear", news: "{you} was walking around in the street in only underwear", flee: 0.12, police: 0, cop: false
    },
    down: {
      adult: ["Arre, are you okay?!", "Someone call an ambulance!", "Are they breathing? Hello? Hello!", "Don't move them, wait for help!"],
      laugh: ["Serves them right, picking fights."],
      elder: ["Hai Ram! Someone help them!", "Get some water, quickly!"],
      kid: ["That person fell down!", "Are they sleeping?"],
      police: ["Stay down. You're not going anywhere."],
      ped: ["😟 Are they okay?", "🚑 Someone call an ambulance!", "😨 What happened?"],
      memo: "Saw someone knocked out in the street", news: "{you} was lying knocked out in the street", flee: 0, police: 0, cop: false
    },
    chase: {
      adult: ["Police! Run!", "Arre, what did they do?", "Chor! Chor!", "Stop them, stop them!"],
      laugh: ["Run, run! Hahaha!"],
      elder: ["These young people, always in trouble."],
      kid: ["Police! Police!", "Wow, a chase!"],
      police: ["Stop! Police!"],
      ped: ["🚔 The police are after them!", "😨 Keep away from them!", "👀 What did they do?"],
      memo: "Saw the police chasing someone", news: "the police were chasing {you} through the street", flee: 0.25, police: 0, cop: false
    },
    speed: {
      adult: ["Arre, slow down!", "Pagal hai kya?! You'll kill someone!", "Oye! This isn't a race track!"],
      laugh: ["Hahaha, Formula One, kya?"],
      elder: ["Hai Ram! These drivers!"],
      kid: ["Vroom vroom! So fast!"],
      police: ["Hey! Slow down!"],
      ped: ["😱 Slow down!", "🚗💨 Maniac!"],
      memo: "A car nearly ran me over", news: "the {car} came tearing past far too fast", flee: 0.4, police: 0, cop: false
    }
  };
  function pick(a) { return a[Math.floor(Math.random() * a.length) % a.length]; }
  function now() { return st.elapsed; }
  function P() { return LVS.Population; }
  function bldg(x, z) { return LVS.City && LVS.City.buildingAt ? LVS.City.buildingAt(x, z) : null; }
  function rngF(seed) { var x = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function bravery(R) {
    var ai = LVS.Brain && R.brain ? LVS.Brain.bravery(R) : null;
    return ai !== null ? ai : rngF(R.seed * 7.31) + (R.kind === "man" ? 0.3 : 0);
  }

  // what stands out about you right now (most striking first), or null
  function spectacle() {
    var p = st.player, F = LVS.Fight && LVS.Fight._me, car = p.inVehicle;
    if (F && F.down) return "down";
    if (!car && LVS.Brain && LVS.Brain.playerLook) {
      var look = LVS.Brain.playerLook(), home = p.resident && bldg(p.x, p.z) === p.resident.family.home.building;
      if (!home && look === LVS.Brain.NAKED) return "naked";
      if (!home && /^only /.test(look)) return "undies";
    }
    if (st.wanted > 0 && ((st.police || []).some(function (c) { return c.mesh && Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z) < 35; }) ||
      (LVS.Fight && LVS.Fight._fighters && LVS.Fight._fighters().some(function (R) { return R.ctl && R.ctl.police; })))) return "chase";
    if (car && Math.abs(car.speed || 0) > 22) return "speed";
    return null;
  }
  // what they see, in words, for an AI brain
  function describe(key) {
    var tag = LVS.Brain.playerTag(), car = st.player.inVehicle;
    return {
      naked: tag + " is walking around in the street completely naked, no clothes on at all, right in front of you.",
      undies: tag + " is walking around in the street in nothing but their underwear, right in front of you.",
      down: tag + " is lying knocked out on the ground near you.",
      chase: "The police are chasing " + tag + " right past you.",
      speed: "The " + ((car && car.desc) || "car") + " (" + tag + " driving) just tore past you far too fast, nearly hitting people."
    }[key];
  }

  function residentLine(R, L) {
    var police = R.job && R.job.kind === "police";
    if (police) return { text: pick(L.police), police: true };
    if (R.role === "kid") return { text: pick(L.kid) };
    if (R.role === "elder") return { text: pick(L.elder) };
    var b = bravery(R), r = rngF(R.seed * 3.7 + Math.floor(now() / 30));
    if (b > 0.9 && r < 0.35) return { text: pick(L.laugh) };
    return { text: pick(L.adult), flee: b < 0.45 && Math.random() < L.flee * 2, call: Math.random() < L.police };
  }
  function act(R, what, key) {
    var L = LINES[key];
    if (what.police && L.cop) { st.wanted = Math.max(st.wanted || 0, 1); st.wantedTimer = 0; }
    if (what.call && L.police) {
      st.wanted = Math.max(st.wanted || 0, 1); st.wantedTimer = 0;
      if (window.showToast) window.showToast("📞 " + R.first + " called the police on you!", 2200);
    }
    if (what.flee && LVS.Fight && LVS.Fight.flee) LVS.Fight.flee(R);
  }
  // a brained resident makes up their own reaction (one at a time)
  function aiReact(R, key) {
    lastAI = now(); R.reactAI = now();
    var B = LVS.Brain, talk = LVS.Talk;
    B.react(R, describe(key)).then(function (o) {
      if (!R.root || R.played || R.ctl) return;
      if (o.say) {
        var c = talk._convo && talk._convo();
        talk.show(R, o.say);
        if (talk.heard) talk.heard(R, o.say);
        if (!c) B.speak(R, o.say).catch(function () {});
      }
      if (o.action === "run_away" && LVS.Fight && LVS.Fight.flee) LVS.Fight.flee(R);
      else if (o.action === "walk_away") { try { P().begin(R, P().wanted(R, P().hourNow()), false); } catch (e) {} }
      else if (o.action === "call_police") {
        st.wanted = Math.max(st.wanted || 0, 1); st.wantedTimer = 0;
        if (window.showToast) window.showToast("📞 " + R.first + " called the police on you!", 2200);
      }
    }, function () {
      var w = residentLine(R, LINES[key]);              // no answer: the scripted way
      LVS.Talk.shout(R, w.text); act(R, w, key);
    });
  }

  /* ---------------- people who know you say hello ----------------
     Your family and neighbours when you play a resident (by name, or
     Papa / Mummy …), and anyone you've talked to before. Residents with an
     AI brain greet you (or don't) in their own words, and now and then
     react to whatever they notice about you, however they like. */
  var lastGreet = 0, lastGlance = 0;
  var HELLO = {
    family: ["{n}! There you are!", "Arre {n}, where have you been?", "{n}! Come, come!", "{n}, you're back!"],
    near: ["Arre {n}! Kaise ho?", "Namaste, {n}!", "Hi {n}! All well?", "{g}, {n}!", "{n}! Long time!"],
    kid: ["Hi {n}!", "Namaste {n}!", "{n}! {n}! Look at me!"],
    met: ["Oh, hello again!", "Arre, you again! Hello!", "Hi! Remember me?", "{g}! Nice to see you again."]
  };
  function knows(R) {
    var me = st.player.resident;
    if (me) return { name: LVS.Talk.call ? LVS.Talk.call(R, me) : me.first, family: R.family === me.family, rel: LVS.Brain && LVS.Brain.relation ? LVS.Brain.relation(R, me) : null };
    if (R.met || (R.brain && ((R.brain.history || []).length || (R.brain.memory || []).length))) return { name: null, met: true };
    return null;
  }
  function greet(t, aiOn) {
    if (t - lastGreet < 6 || st.player.inVehicle) return false;
    var p = st.player, inB = bldg(p.x, p.z), pp = P(), best = null;
    pp.residents().forEach(function (R) {
      if (!R.root || R.root.visible === false || R.ctl || R.bathing || R.talk || R.convo || (R.lie && R.state === "stay")) return;
      if ((R.act === "sleep" || R.act === "nap") && R.state !== "walk") return;
      if (R.greetT > t - 150 || bldg(R.x, R.z) !== inB) return;
      var d = Math.hypot(R.x - p.x, R.z - p.z);
      if (d < 2.5 || d > 9) return;
      var k = knows(R); if (!k) return;
      if (!best || d < best.d) best = { R: R, d: d, k: k };
    });
    if (!best) return false;
    var R = best.R, k = best.k; R.greetT = t; lastGreet = t;
    if (aiOn && R.brain && t - lastAI > 15) {
      var who = LVS.Brain.playerTag() + (k.rel ? ", your " + k.rel : k.family ? ", family" : k.name ? ", a neighbour you know well" : ", someone you've met and talked to before");
      aiSay(R, who + ", is passing by " + Math.round(best.d) + " m away and hasn't seen you yet. Greet them, call out, or let them pass — as you like.");
      return true;
    }
    var h = P().hourNow(), g = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
    var set = k.met ? HELLO.met : k.family ? HELLO.family : R.role === "kid" ? HELLO.kid : HELLO.near;
    LVS.Talk.shout(R, pick(set).split("{n}").join(k.name || "").split("{g}").join(g).replace(/\s+([!?,])/g, "$1"));
    return true;
  }
  // an AI brain's own line about you (anything at all), spoken in their voice
  function aiSay(R, what) {
    lastAI = now(); R.reactAI = now();
    LVS.Brain.react(R, what).then(function (o) {
      if (!R.root || R.played || R.ctl || !o.say) return;
      var talk = LVS.Talk, c = talk._convo && talk._convo();
      talk.show(R, o.say); if (talk.heard) talk.heard(R, o.say);
      if (!c) LVS.Brain.speak(R, o.say).catch(function () {});
      if (o.action === "run_away" && LVS.Fight && LVS.Fight.flee) LVS.Fight.flee(R);
      else if (o.action === "call_police") { st.wanted = Math.max(st.wanted || 0, 1); st.wantedTimer = 0; if (window.showToast) window.showToast("📞 " + R.first + " called the police on you!", 2200); }
    }, function () {});
  }
  // now and then, the nearest brained resident just reacts to you, open-minded
  function glance(t) {
    if (t - lastAI < 45 || t - lastGlance < 45 || st.player.inVehicle) return;
    var p = st.player, inB = bldg(p.x, p.z), best = null;
    P().residents().forEach(function (R) {
      if (!R.brain || !R.root || R.ctl || R.talk || R.convo || R.bathing || (R.lie && R.state === "stay") || R.reactAI > t - 150) return;
      if (bldg(R.x, R.z) !== inB) return;
      var d = Math.hypot(R.x - p.x, R.z - p.z);
      if (d < 8 && (!best || d < best.d)) best = { R: R, d: d };
    });
    if (!best) return;
    lastGlance = t;
    var B = LVS.Brain, doing = B.playerDoing ? B.playerDoing() : "";
    aiSay(best.R, B.playerTag() + " is " + Math.round(best.d) + " m from you" + (doing ? ", " + doing : "") + ", wearing " + B.playerLook() + ". React however you genuinely like — or not at all.");
  }

  function tick() {
    if (!st || st.appMode !== "game") return;
    var pp = P(); if (!pp || !pp.ready || !pp.ready()) return;
    var aiOn0 = LVS.Brain && LVS.Brain.on && LVS.Brain.on();
    var key = spectacle();
    if (!key) { if (!greet(now(), aiOn0) && aiOn0) glance(now()); return; }
    var L = LINES[key], p = st.player, inB = bldg(p.x, p.z), t = now(), shouted = 0;
    // brained residents remember it, and pass it on (js/06k-brain.js)
    if (LVS.Brain && LVS.Brain.note && !(lastNote[key] > t - 20)) {
      lastNote[key] = t;
      LVS.Brain.note("sight", L.news.replace("{car}", (p.inVehicle && p.inVehicle.desc) || "car"), p.x, p.z, { r: 18 });
    }
    // residents: the closest first
    var near = pp.residents().filter(function (R) {
      if (!R.root || R.root.visible === false || R.ctl || R.bathing || R.talk || (R.lie && R.state === "stay")) return false;
      if ((R.act === "sleep" || R.act === "nap") && R.state !== "walk") return false;
      var d = Math.hypot(R.x - p.x, R.z - p.z);
      if (d > (key === "speed" ? 9 : 13) || bldg(R.x, R.z) !== inB) return false;
      R._rd = d;
      return !(R.reactT && R.reactT[key] > t - 45);
    }).sort(function (a, b) { return a._rd - b._rd; });
    var aiOn = LVS.Brain && LVS.Brain.on && LVS.Brain.on();
    near.slice(0, 3).forEach(function (R) {
      if (t - lastShout < 1.3 || shouted >= 1) return;
      (R.reactT = R.reactT || {})[key] = t;
      if (R.convo) R.convo = null;                        // a chat in progress stops
      if (aiOn && R.brain && t - lastAI > 15 && !(R.reactAI > t - 60) && R._rd < 11) { aiReact(R, key); shouted++; lastShout = t; return; }
      var w = residentLine(R, L);
      LVS.Talk.shout(R, w.text);
      act(R, w, key);
      shouted++; lastShout = t;
    });
    // passers-by
    if (LVS.Minds && LVS.Minds.react) (st.peds || []).forEach(function (q) {
      if (q.off || !q.mind || q.kind !== "walk") return;
      var d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d > 11 || (q.reactT && q.reactT[key] > t - 30)) return;
      (q.reactT = q.reactT || {})[key] = t;
      var cop = (q.role || "adult") === "police";
      LVS.Minds.react(q, cop ? "👮 " + pick(L.police) : pick(L.ped), !cop && Math.random() < L.flee, L.memo);
      if (cop && L.cop) { st.wanted = Math.max(st.wanted || 0, 1); st.wantedTimer = 0; }
    });
  }

  function init(state) {
    if (st) return; st = state;
    timer = setInterval(function () { try { tick(); } catch (e) { if (window.console) console.warn("React:", e.message); } }, 400);
  }
  return { init: init, spectacle: spectacle, tick: tick, greet: greet, LINES: LINES, HELLO: HELLO };
})();
