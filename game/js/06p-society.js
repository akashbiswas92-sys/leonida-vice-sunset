/* =====================================================================
   MODULE 6p: 🏛 SOCIETY — jobs, money, needs, the years, and instructing people
   ---------------------------------------------------------------------
   🏢 Jobs      Make a job (name, hours, wage), give it a building (and a
                floor), tag people to it: they go there on its hours and
                work there (js/06d-population.js wanted / begin). Grown-ups
                only: a child's job is school.
   💰 Money     Everyone has their own cash and, once the city has a bank
                (a job whose name says bank), a bank account. Wages are paid
                for the hours worked, pensions to the elders, fares to the
                auto drivers. Meals at the café, groceries at the grocer,
                medicine at the chemist: the money goes to whoever keeps
                that shop.
   🍛 Needs     Hunger, thirst and energy go down through the day. Home
                meals come from the family's pantry (the cook buys more);
                with nothing at home a grown-up eats out. Children are
                always fed: at home, at school, or by the family.
   🎂 The years Everyone has an age, and a year passes every few days
                (you choose). Children grow up at 18. Two single grown-ups
                who aren't family and love each other may marry and move in
                together. A married couple may have a baby (kept as a family
                record until the child is 5, then they join the city as a
                schoolchild). Elders may pass away: off unless you switch it on.
   🎓 Instructor With it on there is no main character: you float about
                unseen, tap anyone, and tell them what to do. They take it
                as their own idea; if they can't do it, they wish they could
                (and the wish goes on the 🧩 missing list).
   🧩 Missing   What the city lacks — buildings, skills, animations — from
                what people wished for and what the systems need, and (with
                an AI key) what the AI thinks is missing.

   CHILDREN STAY CHILDREN: no jobs, no marriage, no romance, never
   undressed, no baths here (they wash), nothing sexual in any order an
   instructor gives. Those orders are refused for them.
   ===================================================================== */
window.LVS = window.LVS || {};

LVS.Society = (function () {
  var st = null, KEY = "lvs-society", D = null, panel = null, btn = null, tab = "jobs", lastTick = null, saveT = 0;
  function P() { return LVS.Population && LVS.Population.ready && LVS.Population.ready() ? LVS.Population : null; }
  function Pany() { return LVS.Population || null; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 2000); }
  function kid(R) { return !R || R.role === "kid" || R.kind === "boy" || R.kind === "girl"; }
  function grown(R) { return !!R && !kid(R); }

  /* ---------------- saved state ---------------- */
  function blank() {
    return { cfg: { yearDays: 12, needs: true, marriages: true, births: true, deaths: false }, citizens: [], jobs: [], money: {}, needs: {}, ages: {}, pantry: {},
      babies: [], log: [], wishes: [], grown: {}, dead: [], families: [], moves: {}, day: 0, nextId: 1 };
  }
  function load() {
    if (D) return D;
    try { D = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { D = null; }
    var b = blank();
    if (!D) D = b; else for (var k in b) if (D[k] === undefined) D[k] = b[k];
    for (var c in b.cfg) if (D.cfg[c] === undefined) D.cfg[c] = b.cfg[c];
    return D;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} }
  function logIt(text) { var pp = Pany(); D.log.push({ day: pp && pp.clock ? pp.clock.day : 0, t: text }); D.log = D.log.slice(-60); }
  function residentById(id) { var pp = Pany(); return pp && pp.all ? pp.all().filter(function (R) { return R.id === id; })[0] : null; }

  /* ---------------- ages ---------------- */
  function ageOf(R) {
    if (D.ages[R.id] === undefined) {
      var s = R.seed || 1;
      // grown-ups 24-57: about a third of them middle-aged (45+); elders 66-81
      D.ages[R.id] = R.role === "kid" ? 6 + s % 7 : R.role === "elder" ? 66 + s % 16 : 24 + (s * 7) % 34;
    }
    R.age = D.ages[R.id];
    return R.age;
  }

  /* ---------------- money ---------------- */
  function acct(R) {
    var m = D.money[R.id];
    if (!m) {
      var s = R.seed || 1;
      m = D.money[R.id] = R.role === "kid" ? { cash: 20 + s % 80, bank: 0 } : R.role === "elder" ? { cash: 400 + s % 600, bank: 15000 + (s % 9) * 2500 } : { cash: 800 + (s % 12) * 150, bank: 4000 + (s % 7) * 3000 };
    }
    return m;
  }
  function bankExists() { return (LVS.Civic && LVS.Civic.has("bank")) || D.jobs.some(function (j) { return /bank/i.test(j.name); }); }
  function pay(R, amt) {
    var m = acct(R);
    if (m.cash >= amt) { m.cash -= amt; return true; }
    if (bankExists() && m.cash + m.bank >= amt) { m.bank -= amt - m.cash; m.cash = 0; return true; }   // the card
    return false;
  }
  function earn(R, amt) { if (!R || !(amt > 0)) return; var m = acct(R); if (bankExists() && R.role !== "kid") m.bank += amt; else m.cash += amt; }
  var WAGE = { shopkeeper: 70, doctor: 220, teacher: 130, police: 120, driver: 35 };
  function wageOf(R) { return R.job ? (R.job.custom ? +R.job.custom.wage || 0 : WAGE[R.job.kind] || 80) : 0; }
  var PRICE = { cafe: 60, bakery: 30, grocery: 45, pharmacy: 80, clothes: 450 };

  /* ---------------- needs ---------------- */
  function needs(R) { return D.needs[R.id] || (D.needs[R.id] = { food: 70 + (R.seed % 25), water: 75, energy: 80 }); }
  function pantry(fam) { if (D.pantry[fam.id] === undefined) D.pantry[fam.id] = fam.members.length * 4; return D.pantry[fam.id]; }
  function cl(v) { return Math.max(0, Math.min(100, v)); }

  /* ---------------- jobs ---------------- */
  function placeById(id) { return LVS.City.places().filter(function (p) { return p.id === id; })[0] || null; }
  function applyJobs(live) {
    var pp = Pany(); if (!pp || !pp.all) return;
    var taken = {};
    D.jobs.forEach(function (J) {
      var pl = placeById(J.place);
      (J.people || []).forEach(function (id) {
        var R = residentById(id); if (!R || kid(R) || !pl || !pl.building) return;
        if (R.job && R.job.kind === "driver") return;                  // the autos need their drivers
        if (!R.job || !R.job.custom) R._origJob = R.job || null;
        var sd = pp.visitSpot ? pp.visitSpot(pl.building, R.rnd) : { via: [], spot: [0, 0, null] };
        R.job = { place: pl, kind: "custom", custom: J, sd: sd };
        taken[R.id] = 1;
      });
    });
    // anyone taken off a job goes back to what they did before
    pp.all().forEach(function (R) {
      if (R.job && R.job.custom && !taken[R.id]) { R.job = R._origJob || null; R._origJob = undefined; if (live) restart(R); }
      else if (taken[R.id] && live) restart(R);
    });
  }
  function restart(R) {
    var pp = P(); if (!pp || R.played || R.ride || R.ctl) return;
    try { pp.begin(R, pp.wanted(R, pp.hourNow()), false); } catch (e) {}
  }

  /* ---------------- restoring everything when the families are made ---------------- */
  function restore() {
    load();
    var pp = Pany(); if (!pp) return;
    // the families newlyweds started
    D.families.forEach(function (f) { pp.addFamily(f); });
    // those who have passed away
    D.dead.forEach(function (id) { var R = residentById(id); if (R) pp.removePerson(R); });
    // children who have grown up
    Object.keys(D.grown).forEach(function (id) { var R = residentById(id), g = D.grown[id]; if (R) growApply(R, g); });
    // citizens you added (js/06c-cast.js 🏠 Move in) and children who joined
    D.citizens.forEach(function (c) { if (!residentById(c.id)) pp.addPerson(c); });
    // moves (marriages)
    Object.keys(D.moves).forEach(function (id) {
      var R = residentById(id), mv = D.moves[id], fam = pp.families().filter(function (f) { return f.id === mv.fam; })[0];
      if (R && fam && R.family !== fam) pp.movePerson(R, fam, mv.famRole || null);
    });
    applyJobs(false);
    // ages from before middle age came in (all grown-ups were 26-47) are drawn again
    if (D.ageV !== 2) {
      pp.all().forEach(function (R) { if (R.role === "adult" && !R.added && !D.grown[R.id]) delete D.ages[R.id]; });
      D.ageV = 2;
    }
    pp.all().forEach(function (R) { ageOf(R); if (R.role === "adult" && R.age >= 60) becomeElder(R, true); });
    if (!D.babySeed) { D.babySeed = 1; seedBabies(pp); }
  }
  /* 🧓 at 60 a grown-up is an elder: greying, slower, an elder's day */
  function becomeElder(R, quiet) {
    R.role = "elder"; R.grey = true; R.speed = Math.min(R.speed || 1, 0.8 + (R.seed % 7) * 0.02);
    if (LVS.Ages && LVS.Ages.restyle) LVS.Ages.restyle(R);
    if (!quiet) logIt("🧓 " + R.first + " " + R.family.surname + " turned 60");
  }
  /* 👶 the city starts with a few babies and toddlers in young families */
  function seedBabies(pp) {
    var Y = Math.max(1, +D.cfg.yearDays || 12), n = 0;
    pp.families().forEach(function (f, i) {
      if (n >= 7) return;
      var ad = f.members.filter(function (R) { return R.role === "adult" && !R.famRole; });
      if (ad.length !== 2 || ad[0].kind === ad[1].kind) return;
      var kids = f.members.filter(kid).length, h = 2166136261;
      for (var c = 0; c < f.id.length + 3; c++) { h ^= (f.id.charCodeAt(c) || (i * 31 + c)); h = Math.imul(h, 16777619) >>> 0; }
      if (kids >= 2 || (kids ? (h >>> 4) % 3 !== 0 : (h >>> 4) % 10 >= 7)) return;
      // the parents of a baby are young enough to be
      ad.forEach(function (R, j) { if ((R.age || 30) > 40) { D.ages[R.id] = R.age = 27 + ((h >>> (6 + j)) % 12); } });
      var boy = (h >>> 3) % 2 === 0, used = {};
      f.members.forEach(function (R) { used[R.first] = 1; });
      var list = (boy ? BOYS : GIRLS).filter(function (x) { return !used[x]; }), nm = list[(h >>> 5) % list.length] || (boy ? "Veer" : "Ira");
      var age = 0.2 + (((h >>> 9) % 97) / 97) * 4.3;
      D.babies.push({ fam: f.id, name: nm, kind: boy ? "boy" : "girl", born: pp.clock.day - Math.round(age * Y) });
      n++;
    });
    save();
  }
  // babies and toddlers (not yet five) with their age in years (js/06q-ages.js shows them)
  function babies() {
    load(); var pp = Pany(), Y = Math.max(1, +D.cfg.yearDays || 12), day = pp && pp.clock ? pp.clock.day + pp.clock.min / 1440 : 0;
    return D.babies.map(function (b) { return { rec: b, age: Math.max(0, (day - b.born) / Y) }; });
  }
  function growApply(R, g) {
    R.role = "adult"; R.kind = g.kind; R.outfit = g.outfit; R.famRole = "child";
    R.seat = undefined; R.washAt = undefined; R.bed = "sofaBed"; R.bathAt = 7.3; R.speed = 1.2;
  }

  /* ---------------- each game minute ---------------- */
  function update(dt) {
    var pp = P(); if (!pp || !st || st.appMode !== "game") return;
    load();
    var now = pp.gameNow ? pp.gameNow() : pp.clock.day * 1440 + pp.clock.min;
    if (lastTick === null) { lastTick = now; D.day = D.day || pp.clock.day; return; }
    var dm = now - lastTick; if (dm < 5) { instructorFrame(); return; }
    lastTick = now; if (dm > 240) dm = 240;
    var dh = dm / 60;
    pp.all().forEach(function (R) { tickPerson(R, dh); });
    if (pp.clock.day !== D.day) { var days = Math.max(1, Math.min(5, pp.clock.day - D.day)); D.day = pp.clock.day; for (var k = 0; k < days; k++) newDay(); }
    if ((saveT += dm) > 30) { saveT = 0; save(); }
    if (panel && panel.style.display !== "none" && !(document.activeElement && panel.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) && Date.now() - touched > 2500) render(true);
    instructorFrame();
  }
  function tickPerson(R, dh) {
    ageOf(R); var n = needs(R), m = acct(R), fam = R.family, sleeping = (R.act === "sleep" || R.act === "nap") && R.state === "stay";
    if (D.cfg.needs) {
      n.food = cl(n.food - 6 * dh); n.water = cl(n.water - 8 * dh);
      n.energy = cl(n.energy + (sleeping ? (R.act === "sleep" ? 13 : 9) : -4.5) * dh);
      var atHome = R.inside && R.inside === fam.home.building;
      if (atHome && !sleeping) n.water = cl(n.water + 14 * dh);                       // water at home
      // a meal at home, once per sitting
      if (R.act === "eat" && R.state === "stay") {
        var meal = Math.floor((LVS.Population.hourNow() + 1) / 4);
        if (R._meal !== meal) {
          R._meal = meal;
          if (pantry(fam) > 0) { D.pantry[fam.id]--; n.food = cl(n.food + 60); n.water = cl(n.water + 25); }
          else if (kid(R)) { n.food = cl(n.food + 50); logIt("The " + fam.surname + " pantry was empty — " + R.first + " was fed from the neighbours' kitchen"); }   // children are always fed
          else R.hungryHome = true;
        }
      }
      if (R.act === "school" && R.state === "stay" && R._schoolMeal !== D.day) { R._schoolMeal = D.day; n.food = cl(n.food + 40); n.water = cl(n.water + 30); }   // the school's midday meal
    }
    // at work: wages by the hour
    if (R.act === "work" && R.state === "stay" && R.job && !kid(R)) earn(R, wageOf(R) * dh);
    else if (R.ride && R.ride.driver) earn(R, wageOf(R) * dh * 0.5);
    // at a shop: buy what they came for
    if (R.act === "errand" && R.state === "stay" && R.then && R.then.shop && R._visit !== R.then) {
      R._visit = R.then;
      var shop = R.then.shop, kindS = shop.shop || "", price = PRICE[kindS] || 50, keeper = shopKeeper(shop), what = null;
      if (kid(R)) { if (kindS === "bakery" && m.cash >= 20) { m.cash -= 20; earn(keeper, 20); n.food = cl(n.food + 15); what = "a snack"; } }
      else if (kindS === "grocery" && pantry(fam) < fam.members.length * 3) {
        var cost = price * fam.members.length;
        if (pay(R, cost)) { D.pantry[fam.id] += fam.members.length * 4; earn(keeper, cost); what = "groceries for the family"; R.hungryHome = false; }
        else logIt(R.first + " couldn't afford groceries (₹" + cost + ")");
      } else if (kindS === "cafe" || kindS === "bakery") {
        if (pay(R, price)) { earn(keeper, price); n.food = cl(n.food + 55); n.water = cl(n.water + 45); what = "a meal"; R.hungryHome = false; }
      } else if (kindS === "pharmacy" && (R.role === "elder" || R.rnd() < 0.3)) { if (pay(R, price)) { earn(keeper, price); what = "medicine"; } }
      else if (kindS === "clothes" && m.cash > 3000 && R.rnd() < 0.3) { if (pay(R, price)) { earn(keeper, price); what = "new clothes"; } }
      if (what) R.bought = what;
      R.wantShop = null; R.wantPlace = null;
    }
  }
  function shopKeeper(shop) { var pp = P(); return pp ? pp.all().filter(function (O) { return O.job && O.job.place === shop && (O.job.kind === "shopkeeper" || O.job.custom); })[0] || null : null; }
  function newDay() {
    var pp = P(); if (!pp) return;
    var Y = Math.max(1, +D.cfg.yearDays || 12), all = pp.all().slice();
    all.forEach(function (R) {
      var was = ageOf(R); D.ages[R.id] = R.age = was + 1 / Y;
      if (Math.floor(R.age) > Math.floor(was) && Math.floor(R.age) === 18 && kid(R)) growUp(R);
      if (R.role === "adult" && R.age >= 60 && was < 60 && !R.played) becomeElder(R, false);
      if (R.role === "adult" && Math.floor(R.age) === 45 && Math.floor(was) === 44) logIt(R.first + " " + R.family.surname + " turned 45 — middle-aged now");
      var m = acct(R);
      if (R.role === "elder") earn(R, 300);                                        // pension
      if (bankExists() && grown(R)) {                                             // the bank: keep a little cash about
        if (m.cash > 3000) { m.bank += m.cash - 1500; m.cash = 1500; }
        else if (m.cash < 300 && m.bank > 1000) { m.bank -= 1000; m.cash += 1000; }
      }
    });
    if (D.cfg.deaths) all.forEach(function (R) {
      if (R.role !== "elder" || R.played || R.age < 80) return;
      if (Math.random() < (R.age - 78) / (Y * 70)) passAway(R);
    });
    if (D.cfg.marriages) tryMarriages();
    if (D.cfg.births) tryBirths(Y);
    // babies who are old enough start school and join the city
    D.babies = D.babies.filter(function (b) {
      if ((pp.clock.day - b.born) / Y < 5) return true;
      var fam = pp.families().filter(function (f) { return f.id === b.fam; })[0]; if (!fam) return false;
      var spec = { id: "b" + (D.nextId++) + Date.now().toString(36).slice(-3), first: b.name, kind: b.kind, role: "kid", famId: fam.id, seed: 7000 + D.nextId * 11 };
      D.citizens.push(spec); var R = pp.addPerson(spec);
      if (R) { D.ages[R.id] = R.age = 5; logIt(b.name + " " + fam.surname + " turned 5 and started school"); }
      return false;
    });
    save();
  }
  function growUp(R) {
    var pp = P(); if (!pp || R.played || R.bodyOf) return;
    var kindN = R.kind === "girl" ? "woman" : "man";
    var list = (pp.OUTFITS[kindN] || []).filter(function (o) { return !o.job && !o.elder; });
    var g = { kind: kindN, outfit: list.length ? list[R.seed % list.length].idx : 0 };
    D.grown[R.id] = g;
    growApply(R, g);
    pp.rebody(R);
    restart(R);
    logIt(R.first + " " + R.family.surname + " turned 18 — a grown-up now");
  }
  function passAway(R) {
    var pp = P(); if (!pp) return;
    var name = R.name;
    if (pp.removePerson(R)) { D.dead.push(R.id); logIt("🕯 " + name + " passed away, aged " + Math.floor(R.age)); toast("🕯 " + name + " passed away", 3000); }
  }
  function singles() {
    var pp = P(); if (!pp) return [];
    var B = LVS.Brain;
    return pp.all().filter(function (R) {
      if (R.role !== "adult" || R.played || (R.age || 30) < 21) return false;
      return !R.family.members.some(function (O) { return O !== R && B && B.relation && (B.relation(R, O) === "husband" || B.relation(R, O) === "wife"); });
    });
  }
  function tryMarriages() {
    var RL = LVS.Relations, pp = P(); if (!RL || !pp) return;
    var S = singles();
    for (var i = 0; i < S.length; i++) for (var j = i + 1; j < S.length; j++) {
      var A = S[i], B = S[j];
      if (A.family === B.family) continue;                                     // never family
      var a = RL.get(A, B), b = RL.get(B, A);
      if (!a || !b || a.love < 70 || b.love < 70 || Math.min(a.trust, b.trust) < 40) continue;
      marry(A, B); return;
    }
  }
  function marry(A, B) {
    var pp = P(), fid = "m" + (D.nextId++) + Date.now().toString(36).slice(-4);
    var spec = { id: fid, surname: (A.kind === "man" ? A : B).family.surname, seed: A.seed + B.seed };
    var fam = pp.addFamily(spec);
    if (!fam) {
      // no free home: the one who lives alone takes the other in
      fam = A.family.members.length === 1 ? A.family : B.family.members.length === 1 ? B.family : null;
      if (!fam) return false;
    } else D.families.push({ id: fid, surname: spec.surname, home: fam.home.id, seed: spec.seed });
    [A, B].forEach(function (R) { if (R.family !== fam) { pp.movePerson(R, fam, null); D.moves[R.id] = { fam: fam.id }; } else R.famRole = null; });
    logIt("💍 " + A.first + " and " + B.first + " got married and live at " + fam.home.label);
    toast("💍 " + A.first + " and " + B.first + " got married!", 3000);
    save(); return true;
  }
  var BOYS = ["Aarav", "Vihaan", "Kabir", "Ishaan", "Reyansh", "Advik"], GIRLS = ["Anaya", "Diya", "Myra", "Kiara", "Saanvi", "Ira"];
  function tryBirths(Y) {
    var pp = P(), B = LVS.Brain;
    pp.families().forEach(function (f) {
      var ad = f.members.filter(function (R) { return R.role === "adult" && !R.famRole; });
      if (ad.length !== 2 || !(B && B.relation && /husband|wife/.test(B.relation(ad[0], ad[1]) || ""))) return;
      if (ad.some(function (R) { return (R.age || 30) > 44; })) return;
      var kids = f.members.filter(kid).length + D.babies.filter(function (b) { return b.fam === f.id; }).length;
      if (kids >= 3) return;
      if (D.babies.some(function (b) { return b.fam === f.id && pp.clock.day - b.born < Y; })) return;
      if (Math.random() < 0.12 / Y) {            // about one couple in eight has a baby in a year
        var boy = Math.random() < 0.5, nm = (boy ? BOYS : GIRLS)[Math.floor(Math.random() * 6)];
        D.babies.push({ fam: f.id, name: nm, kind: boy ? "boy" : "girl", born: pp.clock.day });
        logIt("👶 A baby " + (boy ? "boy" : "girl") + ", " + nm + ", was born to the " + f.surname + " family");
        toast("👶 " + nm + " was born to the " + f.surname + " family", 3000);
      }
    });
  }

  /* ---------------- what people do: orders, hunger, tiredness ----------------
     Called first thing in js/06d-population.js wanted(). */
  var LEISURE = { tv: 1, idle: 1, park: 1, visit: 1, errand: 1, play: 1, study: 1 };
  function override(R, h) {
    if (!D) load();
    var pp = Pany(), now = pp && pp.gameNow ? pp.gameNow() : 0;
    if (R.order) {
      if (now < R.order.until) return R.order.act;
      R.order = null; R.wantPlace = null;
    }
    if (!D.cfg.needs || !D.needs[R.id]) return null;
    var n = D.needs[R.id];
    // don't break sleep, work or school for it: only free time
    var base = R._baseAct;
    if (n.food < 22 && h > 7 && h < 21.5) {
      if (kid(R)) return null;                                        // children eat with the family / at school
      if (pantry(R.family) > 0 && !R.hungryHome) return "eat";
      var m = acct(R);
      if (m.cash + (bankExists() ? m.bank : 0) >= 60) { R.wantShop = "cafe"; return "errand"; }
    }
    if (R.family.cook === R && grown(R) && pantry(R.family) < 2 && h > 9 && h < 19 && !(R.job && h > 8 && h < 18)) { R.wantShop = "grocery"; return "errand"; }
    if (n.energy < 12 && h > 9 && h < 20 && !(R.job && R.act === "work")) return "nap";
    return null;
  }

  /* ---------------- 🎓 instructor mode ---------------- */
  var ins = { on: false, sel: null, box: null, busy: false, hidden: false, last: null };
  /* unseen, you stand where the person you're instructing is: the camera stays on them,
     and when you stop instructing you're back in your body right beside the last one you told */
  function besideOf(R) {
    var PH = LVS.Physics, I = LVS.Islands, a = (R.yaw || 0) + Math.PI / 2, out = null;
    [0.9, -0.9, 1.6, -1.6, 0].some(function (d) {
      var x = R.x + Math.sin(a) * d, z = R.z + Math.cos(a) * d;
      if (I && I.stand && !I.stand(x, z)) return false;
      var r = PH.resolveCircle(x, z, 0.4, 0, 0); if (d && r.hit) return false;
      out = { x: x, z: z }; return true;
    });
    return out || { x: R.x, z: R.z };
  }
  function standBy(R, beside) {
    var p = st.player; if (!R || p.inVehicle) return;
    var o = beside ? besideOf(R) : { x: R.x, z: R.z };
    p.x = o.x; p.z = o.z; p.y = LVS.Physics.groundY(p.x, p.z); p.lv = 0; p.vy = 0; p.onGround = true;
    if (beside) p.yaw = Math.atan2(R.x - p.x, R.z - p.z);
    if (p.root) { p.root.position.set(p.x, p.y, p.z); p.root.rotation.set(0, p.yaw || 0, 0); }
    if (LVS.Cast && LVS.Cast.followed) LVS.Cast.followed(p.x, p.z);
  }
  // nobody chases, minds or bumps into someone who isn't there
  function unseen() { st.wanted = 0; st.wantedTimer = 0; }
  var ACTS = {
    home: { act: "tv", words: /\b(go home|home|relax|watch tv|tv)\b/, say: "go home and relax" },
    sleep: { act: "sleep", words: /\b(sleep|bed|go to bed)\b/, say: "get some sleep" },
    nap: { act: "nap", words: /\b(nap|rest|lie down)\b/, say: "have a nap" },
    eat: { act: "eat", words: /\b(eat|dinner|lunch|breakfast|food|hungry)\b/, say: "eat something" },
    cook: { act: "cook", words: /\b(cook|make food|kitchen)\b/, say: "cook", grownOnly: true },
    work: { act: "work", words: /\b(work|job|office|shift)\b/, say: "go to work", grownOnly: true, needJob: true },
    school: { act: "school", words: /\b(school|class)\b/, say: "go to school", kidOnly: true },
    park: { act: "park", words: /\b(park|walk|stroll)\b/, say: "go for a walk in the park" },
    play: { act: "play", words: /\b(play)\b/, say: "go and play" },
    study: { act: "study", words: /\b(study|homework|read)\b/, say: "study" },
    visit: { act: "visit", words: /\b(visit|friends|neighbours?)\b/, say: "visit the neighbours" },
    shop: { act: "errand", words: /\b(shop|shopping|buy|market|groceries)\b/, say: "go shopping" },
    meal: { act: "errand", shop: "cafe", words: /\b(cafe|café|eat out|restaurant|tea|chai|coffee|drink)\b/, say: "get something at the café" },
    bath: { act: "bath", words: /\b(bath|shower)\b/, say: "have a bath", grownOnly: true, kidAlt: "wash" },
    wash: { act: "wash", words: /\b(wash|brush)\b/, say: "wash up" },
    temple: { act: "temple", words: /\b(temple|pray|mandir)\b/, say: "go to the temple", grownOnly: true }
  };
  // orders that are never carried out for a child (and not for anyone by an instructor)
  var NEVER_KID = /\b(undress|naked|nude|strip|take off|kiss|sex|touch|lust|date|marry|flirt)\b/i;
  var NEVER = /\b(sex|nude|naked|strip)\b/i;
  function gestureFor(text) {
    var G = LVS.Gestures; if (!G || !G.names) return null;
    var names = G.names().filter(function (k) { return !(G.PAIRS && G.PAIRS[k]) && k !== "kiss"; });
    var t = text.toLowerCase().replace(/[^a-z ]/g, " ");
    for (var i = 0; i < names.length; i++) { var w = names[i].replace(/_/g, " "); if (t.indexOf(w) >= 0) return names[i]; }
    return null;
  }
  function placeFor(text) {
    var t = text.toLowerCase(), best = null;
    LVS.City.places().forEach(function (p) {
      if (!p.building || !p.label) return;
      var l = p.label.toLowerCase();
      if (t.indexOf(l) >= 0 || (p.kind !== "house" && p.kind !== "flat" && t.indexOf(p.kind) >= 0)) if (!best || l.length > best.label.length) best = p;
    });
    return best;
  }
  function thought(R, text) {
    var B = LVS.Brain;
    if (R.brain) {
      R.brain.thoughts = (R.brain.thoughts || []).concat([{ t: text, at: Date.now() }]).slice(-12);
      R.brain.memory = (R.brain.memory || []).concat(["I had the idea: " + text]).slice(-20);
      try { localStorage.setItem("lvs-brain-" + R.id, JSON.stringify(R.brain)); } catch (e) {}
    }
    if (LVS.Talk && LVS.Talk.shout) try { LVS.Talk.shout(R, "💭 " + text); } catch (e) {}
  }
  function wish(R, skill) {
    skill = String(skill || "").trim().slice(0, 60); if (!skill) return;
    thought(R, "I wish I knew how to " + skill + ".");
    if (!D.wishes.some(function (w) { return w.skill.toLowerCase() === skill.toLowerCase(); })) D.wishes.push({ skill: skill, who: R.first, day: D.day });
    D.wishes = D.wishes.slice(-40); save();
  }
  function doOrder(R, o) {
    var pp = P(); if (!pp || !R || R.played) return false;
    if (ins.on) ins.last = R;
    if (o.gesture) { if (LVS.Gestures) LVS.Gestures.play(R, o.gesture); thought(R, o.say || "I feel like I should " + o.gesture.replace(/_/g, " ") + "."); return true; }
    var a = ACTS[o.key]; if (!a) return false;
    var act = a.act;
    if (kid(R)) { if (a.grownOnly) { if (a.kidAlt) act = a.kidAlt; else { thought(R, "I'm just a kid — I can't " + a.say + "."); return false; } } }
    else if (a.kidOnly) { thought(R, "School's for the children."); return false; }
    if (a.needJob && !R.job) { wish(R, "do a job (I don't have one)"); return false; }
    if (R.ride || R.ctl) { thought(R, "Not now."); return false; }
    R.wantShop = a.shop || null; R.wantPlace = o.place || null;
    if (o.place) act = "errand";
    R.order = { act: act, until: pp.gameNow() + (act === "sleep" ? 480 : 90) };
    try { pp.begin(R, act, false); } catch (e) {}
    thought(R, o.say || ("I think I'll " + (o.place ? "go to " + o.place.label : a.say) + "."));
    return true;
  }
  function ruleOrder(R, text) {
    var t = " " + text.toLowerCase() + " ";
    if (NEVER.test(t) || (kid(R) && NEVER_KID.test(t))) return { refuse: true };
    var g = gestureFor(t); if (g) return { gesture: g };
    var pl = /\b(go to|walk to|head to|visit)\b/.test(t) ? placeFor(t) : null;
    if (pl) return { key: "shop", place: pl };
    for (var k in ACTS) if (ACTS[k].words.test(t)) return { key: k };
    return { wish: text.replace(/^\s*(go and|please|can you|you should|try to)\s+/i, "").trim() };
  }
  function command(R, text) {
    text = String(text || "").trim(); if (!R || !text) return;
    var B = LVS.Brain, rule = ruleOrder(R, text);
    if (rule.refuse) { thought(R, kid(R) ? "No — that's not for kids." : "No. I won't do that."); return; }
    if (!(B && B.on && B.on() && B.ask)) { if (rule.wish) wish(R, rule.wish); else doOrder(R, rule); return; }
    // with an AI mind: they take it as their own thought, and decide
    var keys = Object.keys(ACTS).filter(function (k) { var a = ACTS[k]; return kid(R) ? !a.grownOnly || a.kidAlt : !a.kidOnly; });
    var gest = LVS.Gestures && LVS.Gestures.names ? LVS.Gestures.names().filter(function (k) { return !(LVS.Gestures.PAIRS && LVS.Gestures.PAIRS[k]); }) : [];
    var places = LVS.City.places().filter(function (p) { return p.building && p.kind !== "house" && p.kind !== "flat"; }).map(function (p) { return p.label; });
    var sys = "You are the inner voice of " + R.name + " (" + (kid(R) ? "a child, " + Math.floor(R.age || 9) : Math.floor(R.age || 35)) + ") in a life-simulation game. " +
      "A thought just came into their head. Decide what they do, in character. They can only do things from the lists. " +
      (kid(R) ? "They are a child: nothing romantic, sexual or unsafe, ever; children never undress or bathe here. " : "") +
      "If they can't do it with what's listed, choose action \"wish\" and name the skill they wish they had.";
    var prompt = "The thought: \"" + text + "\"\nActions: " + keys.join(", ") + "\nGestures: " + gest.join(", ") + "\nPlaces they can go: " + places.join(", ") +
      '\nAnswer JSON: {"action": one action or "gesture" or "place" or "wish" or "refuse", "gesture": name if gesture, "place": exact place name if place, "skill": "if wish", "thought": "their own first-person thought, 1 short sentence"}';
    ins.busy = true; render(true);
    B.ask(sys, prompt).then(function (o) {
      ins.busy = false;
      var say = String(o.thought || "").slice(0, 140);
      if (o.action === "refuse") { thought(R, say || "No, I don't think so."); }
      else if (o.action === "wish") wish(R, o.skill || rule.wish || text);
      else if (o.action === "gesture" && gest.indexOf(o.gesture) >= 0) doOrder(R, { gesture: o.gesture, say: say });
      else if (o.action === "place") { var pl = LVS.City.places().filter(function (p) { return p.label === o.place; })[0]; if (pl && pl.building) doOrder(R, { key: "shop", place: pl, say: say }); else doOrder(R, rule.wish ? { key: "home", say: say } : rule); }
      else if (ACTS[o.action] && keys.indexOf(o.action) >= 0) doOrder(R, { key: o.action, say: say });
      else if (rule.wish) wish(R, rule.wish); else doOrder(R, rule);
      render(true);
    }, function () { ins.busy = false; if (rule.wish) wish(R, rule.wish); else doOrder(R, rule); render(true); });
  }
  function setInstructor(on) {
    var p = st.player;
    ins.on = !!on; st.instructor = ins.on;
    if (ins.on) {
      if (p.inVehicle) { toast("Get out of the vehicle first"); ins.on = st.instructor = false; return; }
      ins.sel = null; ins.last = null; unseen();
      if (LVS.Fight && LVS.Fight.calmAll) LVS.Fight.calmAll();        // any fight with you ends: you're not there
      if (p.root) p.root.visible = false;
      toast("🎓 Instructor: you're unseen now. Tap anyone to tell them what to do.", 3200);
    } else {
      var last = ins.last && !ins.last.gone && residentById(ins.last.id) ? ins.last : null;
      if (last) standBy(last, true);
      ins.last = null; unseen();
      if (p.root) p.root.visible = true;
      ins.sel = null; if (LVS.Cast && LVS.Cast.stopWatch) LVS.Cast.stopWatch();
      if (last) toast("🎮 Back in your body, beside " + last.first, 2200);
      if (ins.box) ins.box.style.display = "none";
    }
    render();
  }
  function instructorFrame() {
    if (!ins.on) return;
    var p = st.player;
    if (p.root && p.root.visible) p.root.visible = false;
    unseen();
    if (ins.sel && (ins.sel.gone || !residentById(ins.sel.id))) ins.sel = null;
    if (ins.last && (ins.last.gone || ins.last.played)) ins.last = null;
    // (the camera follows the one you watch: st.focus, js/06c-cast.js. Your unseen self stays put
    //  until you stop instructing, and then comes back beside the last one you told.)
    if (ins.box && ins.box.style.display !== "none" && ins.sel) {
      var el = ins.box.querySelector("[data-doing]"); if (el) el.textContent = ins.sel.doing || "";
    }
  }
  // tap someone: the person nearest the tap on screen
  function pickAt(cx, cy) {
    var pp = P(), cam = st.camera; if (!pp || !cam) return null;
    var v = new THREE.Vector3(), best = null, bd = 46;
    var w = window.innerWidth, h = window.innerHeight;
    pp.residents().forEach(function (R) {
      if (!R.root || !R.root.visible) return;
      v.set(R.x, (R.y || 0) + 1.1, R.z).project(cam);
      if (v.z > 1) return;
      var sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h, d = Math.hypot(sx - cx, sy - cy);
      if (d < bd) { bd = d; best = R; }
    });
    return best;
  }
  function select(R) {
    ins.sel = R;
    if (LVS.Cast && LVS.Cast.watch) LVS.Cast.watch(R);
    showBox();
  }
  function showBox() {
    var R = ins.sel; if (!R) return;
    if (!ins.box) {
      ins.box = document.createElement("div"); ins.box.id = "instr-box";
      ins.box.style.cssText = "position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);transform:translateX(-50%);z-index:2003;width:min(380px,94vw);" +
        "background:rgba(18,16,28,.95);color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:16px;padding:10px;font:12px system-ui;box-sizing:border-box";
      document.body.appendChild(ins.box);
      ins.box.addEventListener("click", function (e) {
        var b = e.target.closest("[data-i]"); if (!b) return;
        var c = b.dataset.i;
        if (c === "close") { ins.box.style.display = "none"; ins.sel = null; if (LVS.Cast) LVS.Cast.stopWatch(); return; }
        if (c === "send") { var inp = ins.box.querySelector("#instr-cmd"); command(ins.sel, inp.value); inp.value = ""; return; }
        if (c === "q") { command(ins.sel, b.dataset.t); return; }
      });
      ins.box.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter" && e.target.id === "instr-cmd") { command(ins.sel, e.target.value); e.target.value = ""; } });
      ins.box.addEventListener("keyup", function (e) { e.stopPropagation(); });
    }
    var n = needs(R), m = acct(R);
    var quick = kid(R) ? ["Go to school", "Play in the park", "Study", "Eat", "Go home", "Wave", "Sleep"] : ["Go to work", "Eat", "Cook", "Go shopping", "Café", "Park", "Visit neighbours", "Go home", "Sleep", "Wave"];
    ins.box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b>🎓 ' + esc(R.name) + ' <span style="opacity:.6;font-weight:400">' + (kid(R) ? "child" : R.role) + ', ' + Math.floor(ageOf(R)) + '</span></b>' +
      '<button type="button" data-i="close" style="background:none;border:none;color:#fff;font-size:16px;cursor:pointer">✕</button></div>' +
      '<div data-doing style="opacity:.75;margin:2px 0 4px">' + esc(R.doing || "") + '</div>' +
      '<div style="opacity:.8;font-size:11px;margin-bottom:5px">🍛 ' + Math.round(n.food) + ' · 💧 ' + Math.round(n.water) + ' · ⚡ ' + Math.round(n.energy) + ' · 💵 ₹' + Math.round(m.cash) + (bankExists() ? ' · 🏦 ₹' + Math.round(m.bank) : '') + '</div>' +
      '<div style="display:flex;gap:5px"><input id="instr-cmd" placeholder="Tell ' + esc(R.first) + ' to… (it becomes their own thought)" style="flex:1;min-width:0;padding:7px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:#24202f;color:#fff;font:12px system-ui">' +
      '<button type="button" data-i="send" style="padding:7px 12px;border-radius:10px;border:none;background:#5ce1ff;color:#111;font:700 12px system-ui;cursor:pointer">' + (ins.busy ? "…" : "Think") + '</button></div>' +
      '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:6px">' + quick.map(function (q) { return '<button type="button" data-i="q" data-t="' + esc(q) + '" style="padding:3px 8px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.06);color:#fff;font:11px system-ui;cursor:pointer">' + esc(q) + '</button>'; }).join("") + '</div>';
    ins.box.style.display = "block";
  }
  function hookTaps() {
    var down = null;
    window.addEventListener("pointerdown", function (e) { down = ins.on && e.target === st.renderer.domElement ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; }, true);
    window.addEventListener("pointerup", function (e) {
      if (!down || !ins.on) return;
      var d = down; down = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || Date.now() - d.t > 600) return;
      var R = pickAt(e.clientX, e.clientY);
      if (R) select(R);
    }, true);
  }

  /* ---------------- 🧩 what's missing ---------------- */
  var WANTED_PLACES = [
    ["bank", /bank/, "Bank — accounts, savings and loans (money is kept as cash until there is one)"],
    ["restaurant", /restaurant|dhaba|hotel/, "Restaurant or dhaba — proper meals out (only the café now)"],
    ["office", /office|it park|tech/, "Offices — desk jobs for the grown-ups who stay home"],
    ["market", /market|mandi|bazaar/, "Market (sabzi mandi) — fresh food and street vendors"],
    ["temple", /temple|mandir/, null],
    ["fire", /fire/, "Fire station"],
    ["gym", /gym/, "Gym or akhara"],
    ["cinema", /cinema|theatre|theater/, "Cinema — evenings out"],
    ["library", /library/, "Library"],
    ["station", /station|railway|bus/, "Bus stop or railway station — getting to work across town"],
    ["wedding", /hall|banquet/, "Wedding hall — for the marriages"]
  ];
  var WANTED_MOVES = [["eat", "eating at a table"], ["drink", "drinking"], ["pay", "paying at a counter"], ["phone", "talking on a phone"], ["sweep", "sweeping"], ["carry", "carrying a bag"], ["type", "typing at a desk"], ["pray", "praying"], ["cradle", "holding a baby"], ["swim", "swimming"]];
  function missing() {
    var names = LVS.City.places().map(function (p) { return (p.label || "") + " " + p.kind; }).join(" ").toLowerCase() + " " + D.jobs.map(function (j) { return j.name; }).join(" ").toLowerCase() +
      " " + (LVS.Islands && LVS.Islands.places ? LVS.Islands.places().map(function (q) { return q.name; }).join(" ").toLowerCase() : "") +
      " " + (LVS.Civic ? LVS.Civic.names().toLowerCase() : "") +          // the town's big buildings (js/03p-civic.js)
      " " + (LVS.WorldStudio && LVS.WorldStudio.items ? LVS.WorldStudio.items().map(function (it) { return (it.name || "") + " " + (it.role || ""); }).join(" ").toLowerCase() : "");
    var b = WANTED_PLACES.filter(function (w) { return w[2] && !w[1].test(names); }).map(function (w) { return w[2]; });
    var G = LVS.Gestures, have = G && G.names ? G.names().join(" ") : "";
    var anim = WANTED_MOVES.filter(function (w) { return have.indexOf(w[0]) < 0; }).map(function (w) { return w[1] + " (make it in 🎥 MoCap → 🤝 Your actions)"; });
    var skills = D.wishes.map(function (w) { return w.skill + " — " + w.who + " wished for it"; });
    if (!D.jobs.length) skills.push("Jobs of your own: 🏢 Jobs → New job");
    return { buildings: b, animations: anim, skills: skills };
  }
  var aiMissing = null, aiBusy = false;
  function askMissing() {
    var B = LVS.Brain; if (!(B && B.on && B.on())) { toast("Turn on 🤖 AI minds (with a key) in 👥 Cast first"); return; }
    var pp = P(), m = missing();
    var summary = "Buildings: " + LVS.City.places().filter(function (p) { return p.kind !== "house" && p.kind !== "flat"; }).map(function (p) { return p.label; }).join(", ") +
      ". Homes: " + LVS.City.places().filter(function (p) { return p.kind === "house" || p.kind === "flat"; }).length + ". Residents: " + (pp ? pp.all().length : 0) +
      ". Jobs: shopkeepers, doctors, teachers, police, auto drivers" + (D.jobs.length ? ", " + D.jobs.map(function (j) { return j.name; }).join(", ") : "") +
      ". Daily life: sleep, bath, cook, eat, school, work, shop, park, visit, temple trips. Gestures: " + (LVS.Gestures ? LVS.Gestures.names().join(", ") : "") +
      ". People wished for: " + (D.wishes.map(function (w) { return w.skill; }).join(", ") || "nothing yet") + ".";
    aiBusy = true; render();
    B.ask("You review a life-simulation game set in a Mumbai neighbourhood and say what is missing for believable daily life. Be specific and practical.",
      "The city now: " + summary + '\nAnswer JSON: {"buildings": ["up to 6"], "skills": ["up to 6 things people should be able to do"], "animations": ["up to 6 body animations"]}')
      .then(function (o) { aiBusy = false; aiMissing = { buildings: (o.buildings || []).map(String), skills: (o.skills || []).map(String), animations: (o.animations || []).map(String) }; render(); },
        function (e) { aiBusy = false; toast("The AI couldn't answer: " + (e && e.message ? e.message : e)); render(); });
  }

  /* ---------------- 🏠 citizens you add (from js/06c-cast.js) ---------------- */
  function addCitizen(o) {
    load();
    var pp = P(); if (!pp) { toast("The families are still on their way"); return null; }
    var age = Math.max(1, Math.min(99, +o.age || 30));
    var role = age < 18 ? "kid" : age >= 60 ? "elder" : "adult";
    var fam = o.famId ? pp.families().filter(function (f) { return f.id === o.famId; })[0] : null;
    if (role === "kid" && !fam) { toast("A child joins a family — pick one to live with"); return null; }
    if (!fam && !pp.freeHomes().length) { toast("No empty home left in the city"); return null; }
    var famRole = !fam || role === "kid" ? null : o.famRole === "spouse" ? null : o.famRole === "parent" && role === "elder" ? null : o.famRole === "child" ? "child" : "relative";
    if (fam && o.famRole === "spouse") {
      var single = fam.members.filter(function (R) { return R.role !== "kid" && !R.famRole; });
      if (role === "kid" || single.length !== 1) { toast("Husband or wife only for a family with one single grown-up"); return null; }
    }
    var spec = { id: "n" + (D.nextId++) + Date.now().toString(36).slice(-4), first: String(o.first || "Guest").slice(0, 20), surname: String(o.surname || (fam ? fam.surname : "Kumar")).slice(0, 20),
      kind: o.kind, role: role, famId: fam ? fam.id : null, famRole: famRole, seed: 9000 + D.nextId * 17 };
    if (!fam) { var newF = { id: "nf" + spec.id, surname: spec.surname, seed: spec.seed }; var F = pp.addFamily(newF); if (!F) { toast("No empty home left"); return null; } newF.home = F.home.id; D.families.push(newF); spec.famId = F.id; }
    D.citizens.push(spec);
    var R = pp.addPerson(spec);
    if (!R) { D.citizens.pop(); return null; }
    D.ages[R.id] = R.age = age;
    if (o.job && role !== "kid") { var J = D.jobs.filter(function (j) { return j.id === o.job; })[0]; if (J) { J.people = (J.people || []).concat([R.id]); applyJobs(true); } }
    logIt("🏠 " + R.name + " moved into " + R.family.home.label);
    save();
    if (LVS.Brain && LVS.Brain.on && LVS.Brain.on() && LVS.Brain.ensure) LVS.Brain.ensure(R).catch(function () {});     // the AI gives them a personality
    return R;
  }

  /* ---------------- the panel ---------------- */
  var BTN = "padding:5px 10px;border-radius:13px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.06);color:#fff;font:600 12px system-ui;cursor:pointer;";
  var INP = "padding:5px 7px;border-radius:8px;border:1px solid rgba(255,255,255,.2);background:#24202f;color:#fff;font:12px system-ui;box-sizing:border-box;";
  var touched = 0, editJob = null;
  function makeButton() {
    if (btn) return;
    btn = document.createElement("button"); btn.id = "btn-society"; btn.type = "button"; btn.textContent = "🏛 Society";
    btn.style.cssText = "background:rgba(27,30,39,0.85);color:#fff;border:1px solid rgba(255,255,255,0.25);border-radius:18px;padding:7px 14px;font:600 13px system-ui;cursor:pointer;";
    btn.onclick = function () { if (panel && panel.style.display !== "none") { panel.style.display = "none"; return; } open(); };
    LVS.State.sideButton(btn, 5);
  }
  function open(t) {
    load();
    if (!panel) {
      panel = document.createElement("div"); panel.id = "society-panel";
      panel.style.cssText = "position:fixed;top:12px;right:12px;width:min(380px,94vw);max-height:calc(100vh - 24px);overflow:auto;z-index:2002;background:rgba(18,16,28,0.95);color:#fff;" +
        "border:1px solid rgba(255,255,255,0.18);border-radius:16px;padding:12px;font:13px system-ui;box-sizing:border-box;";
      document.body.appendChild(panel);
      panel.addEventListener("click", onClick);
      panel.addEventListener("change", onChange);
      ["pointerdown", "wheel", "scroll", "touchstart"].forEach(function (ev) { panel.addEventListener(ev, function () { touched = Date.now(); }, { passive: true }); });
      panel.addEventListener("keydown", function (e) { e.stopPropagation(); });
      panel.addEventListener("keyup", function (e) { e.stopPropagation(); });
    }
    if (t) tab = t;
    panel.style.display = "block";
    render();
  }
  function bar(v, col) { return '<span style="display:inline-block;width:46px;height:6px;border-radius:3px;background:rgba(255,255,255,.12);vertical-align:middle;overflow:hidden"><span style="display:block;height:100%;width:' + Math.round(v) + '%;background:' + col + '"></span></span>'; }
  function render(timed) {
    if (!panel || panel.style.display === "none") return;
    var pp = P(), sc = panel.scrollTop;
    var h = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:15px">🏛 Society</b>' +
      '<button type="button" data-s="close" style="background:none;border:none;color:#fff;font-size:18px;cursor:pointer">✕</button></div>';
    h += '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px">' + [["jobs", "🏢 Jobs"], ["money", "💰 Money & needs"], ["life", "🎂 Life"], ["instr", "🎓 Instructor"], ["miss", "🧩 Missing"]].map(function (t) {
      return '<button type="button" data-s="tab" data-t="' + t[0] + '" style="' + BTN + (tab === t[0] ? "background:#c0567a;border-color:#c0567a;" : "") + '">' + t[1] + '</button>';
    }).join("") + '</div>';
    if (!pp) h += '<div style="opacity:.7">⏳ The families are on their way…</div>';
    else if (tab === "jobs") h += jobsView(pp);
    else if (tab === "money") h += moneyView(pp);
    else if (tab === "life") h += lifeView(pp);
    else if (tab === "instr") h += instrView(pp);
    else h += missView();
    if (timed && h === render.last) return;
    render.last = h; panel.innerHTML = h; panel.scrollTop = sc;
  }
  function jobsView(pp) {
    var h = '<div style="opacity:.7;font-size:11px;margin-bottom:6px">Make a job, give it a building (and a floor), and tag the people who do it. They go there on its hours, work there and are paid for it. Grown-ups only — a child\'s job is school.</div>';
    var builtIn = {}; pp.all().forEach(function (R) { if (R.job && !R.job.custom) builtIn[R.job.kind] = (builtIn[R.job.kind] || 0) + 1; });
    h += '<div style="font-size:11px;opacity:.8;margin-bottom:6px">The city\'s own: ' + Object.keys(builtIn).map(function (k) { return k + " ×" + builtIn[k]; }).join(" · ") + '</div>';
    D.jobs.forEach(function (J) {
      var pl = placeById(J.place);
      h += '<div style="border-top:1px solid rgba(255,255,255,.1);padding:6px 0"><div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><span><b>' + esc(J.icon || "💼") + ' ' + esc(J.name) + '</b> <span style="opacity:.65;font-size:11px">' +
        esc(pl ? pl.label : "no building") + (J.floor ? " · floor " + J.floor : "") + ' · ' + hh(J.hours[0]) + '–' + hh(J.hours[1]) + ' · ₹' + J.wage + '/h · ' + (J.people || []).length + ' people</span></span>' +
        '<span style="white-space:nowrap"><button type="button" data-s="jedit" data-j="' + J.id + '" style="' + BTN + '">✏️</button> <button type="button" data-s="jdel" data-j="' + J.id + '" style="' + BTN + '">🗑</button></span></div>';
      if (editJob === J.id) h += jobForm(pp, J);
      h += '</div>';
    });
    if (editJob === "new") h += '<div style="border-top:1px solid rgba(255,255,255,.1);padding:6px 0">' + jobForm(pp, null) + '</div>';
    else h += '<button type="button" data-s="jnew" style="' + BTN + 'width:100%;margin-top:6px;padding:8px;background:#5ce1ff;color:#111;border:none">➕ New job</button>';
    return h;
  }
  function hh(x) { x = +x; var H = Math.floor(x), M = Math.round((x - H) * 60); return (H < 10 ? "0" : "") + H + ":" + (M < 10 ? "0" : "") + M; }
  function jobForm(pp, J) {
    J = J || { name: "", icon: "💼", place: "", floor: "", hours: [9, 17], wage: 100, people: [] };
    var places = LVS.City.places().filter(function (p) { return p.building; });
    var h = '<div style="background:rgba(255,255,255,.05);border-radius:10px;padding:8px;margin-top:4px">' +
      '<div style="display:flex;gap:4px"><input id="jf-icon" value="' + esc(J.icon) + '" maxlength="2" style="' + INP + 'width:40px"><input id="jf-name" placeholder="Job name (e.g. Bank clerk, Chef)" value="' + esc(J.name) + '" maxlength="30" style="' + INP + 'flex:1"></div>' +
      '<div style="margin-top:5px;font-size:11px">Building <select id="jf-place" style="' + INP + 'max-width:210px">' + places.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (p.id === J.place ? " selected" : "") + '>' + esc(p.label) + ' (' + p.kind + ')</option>';
      }).join("") + '</select> <button type="button" data-s="jhere" style="' + BTN + 'padding:3px 7px">📍 Nearest to me</button></div>' +
      '<div style="margin-top:5px;font-size:11px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">Floor <input id="jf-floor" value="' + esc(J.floor || "") + '" placeholder="G" style="' + INP + 'width:44px">' +
      ' Hours <input id="jf-h0" type="number" step="0.5" min="0" max="23.5" value="' + J.hours[0] + '" style="' + INP + 'width:58px">–<input id="jf-h1" type="number" step="0.5" min="0.5" max="24" value="' + J.hours[1] + '" style="' + INP + 'width:58px">' +
      ' ₹/h <input id="jf-wage" type="number" min="0" max="5000" value="' + J.wage + '" style="' + INP + 'width:64px"></div>' +
      '<div style="margin-top:6px;font-size:11px;opacity:.8">Who does it (grown-ups):</div><div style="max-height:150px;overflow:auto;margin-top:3px">';
    pp.families().forEach(function (f) {
      var ad = f.members.filter(grown); if (!ad.length) return;
      h += '<div style="font-size:11px;opacity:.6;margin-top:3px">' + esc(f.surname) + '</div>' + ad.map(function (R) {
        var on = (J.people || []).indexOf(R.id) >= 0, drv = R.job && R.job.kind === "driver";
        return '<label style="display:inline-flex;gap:3px;align-items:center;margin:1px 8px 1px 0;font-size:12px' + (drv ? ";opacity:.4" : "") + '"><input type="checkbox" data-person="' + R.id + '"' + (on ? " checked" : "") + (drv ? " disabled" : "") + '>' + esc(R.first) +
          (R.job && !(R.job.custom && R.job.custom.id === J.id) ? ' <span style="opacity:.55;font-size:10px">(' + (R.job.custom ? esc(R.job.custom.name) : R.job.kind) + ')</span>' : '') + '</label>';
      }).join("");
    });
    h += '</div><div style="display:flex;gap:6px;margin-top:8px"><button type="button" data-s="jsave" data-j="' + (J.id || "") + '" style="' + BTN + 'flex:1;background:#5ce1ff;color:#111;border:none">💾 Save job</button>' +
      '<button type="button" data-s="jcancel" style="' + BTN + '">Cancel</button></div></div>';
    return h;
  }
  function moneyView(pp) {
    var h = '<div style="opacity:.7;font-size:11px;margin-bottom:6px">Everyone has their own money. ' + (bankExists() ? "🏦 The bank keeps their savings." : "There's no bank yet: savings stay as cash. Make a job called “Bank …” to open one.") +
      ' Hunger 🍛, thirst 💧 and energy ⚡ go down through the day; the pantry 🥫 feeds the family.</div>' +
      '<label style="font-size:12px"><input type="checkbox" data-cfg="needs"' + (D.cfg.needs ? " checked" : "") + '> Needs on</label>';
    var tot = 0; pp.all().forEach(function (R) { var m = acct(R); tot += m.cash + m.bank; });
    h += '<div style="font-size:11px;opacity:.75;margin:4px 0">City wealth ₹' + Math.round(tot).toLocaleString() + '</div>';
    pp.families().forEach(function (f) {
      h += '<div style="border-top:1px solid rgba(255,255,255,.1);padding:4px 0 2px"><b>' + esc(f.surname) + '</b> <span style="opacity:.6;font-size:11px">🥫 ' + pantry(f) + ' meals</span></div>';
      f.members.forEach(function (R) {
        var n = needs(R), m = acct(R);
        h += '<div style="font-size:11px;display:flex;justify-content:space-between;gap:4px;padding:1px 0"><span style="min-width:62px">' + esc(R.first) + '</span><span>🍛' + bar(n.food, "#ffb35c") + ' 💧' + bar(n.water, "#5cc8ff") + ' ⚡' + bar(n.energy, "#a3ff6b") + '</span>' +
          '<span style="min-width:84px;text-align:right">₹' + Math.round(m.cash) + (bankExists() ? ' · 🏦' + Math.round(m.bank) : '') + '</span></div>';
      });
    });
    return h;
  }
  function lifeView(pp) {
    var c = D.cfg;
    var h = '<div style="opacity:.7;font-size:11px;margin-bottom:6px">A year passes every <input data-cfg="yearDays" type="number" min="1" max="365" value="' + c.yearDays + '" style="' + INP + 'width:54px"> game days. ' +
      'Children grow up at 18. Two single grown-ups who aren\'t family and love each other (💞 Relations) may marry. A married couple may have a baby; at 5 the child joins the city.</div>' +
      ['marriages', 'births', 'deaths'].map(function (k) { return '<label style="font-size:12px;margin-right:10px"><input type="checkbox" data-cfg="' + k + '"' + (c[k] ? " checked" : "") + '> ' + { marriages: "💍 Marriages", births: "👶 Births", deaths: "🕯 Elders may pass away" }[k] + '</label>'; }).join("");
    if (D.babies.length) h += '<div style="margin-top:6px;font-size:12px"><b>👶 Little ones at home</b><br>' + D.babies.map(function (b) {
      var f = pp.families().filter(function (x) { return x.id === b.fam; })[0];
      return esc(b.name) + (f ? " " + esc(f.surname) : "") + ' <span style="opacity:.6">· ' + ((pp.clock.day - b.born) / Math.max(1, c.yearDays)).toFixed(1) + ' yrs</span>';
    }).join("<br>") + '</div>';
    h += '<div style="margin-top:8px;font-size:12px"><b>Ages</b></div><div style="font-size:11px;opacity:.85;column-count:2">' + pp.all().map(function (R) { return esc(R.first) + " " + Math.floor(ageOf(R)); }).join("<br>") + '</div>';
    h += '<div style="margin-top:8px;font-size:12px"><b>📜 What happened</b></div><div style="font-size:11px;opacity:.85">' + (D.log.length ? D.log.slice(-15).reverse().map(function (e) { return "Day " + e.day + ": " + esc(e.t); }).join("<br>") : "Nothing yet.") + '</div>';
    return h;
  }
  function instrView(pp) {
    var h = '<div style="opacity:.75;font-size:12px;margin-bottom:8px">No main character: you float about unseen (move as usual), tap anyone in the city and tell them what to do. ' +
      'It comes to them as their own thought' + (LVS.Brain && LVS.Brain.on && LVS.Brain.on() ? " and their 🤖 AI mind decides" : "") + '. If they can\'t do it, they wish they could — see 🧩 Missing. Children are never told anything unsafe: those orders are refused.</div>' +
      '<button type="button" data-s="instr" style="' + BTN + 'width:100%;padding:9px;border:none;background:' + (ins.on ? "#c0567a" : "linear-gradient(90deg,#ff3e8a,#ff8a3d)") + '">' + (ins.on ? "⏹ Stop instructing (back to your character)" : "🎓 Start instructor mode") + '</button>';
    if (ins.on) h += '<div style="margin-top:8px;font-size:12px">Or pick someone: <select data-s2="pick" style="' + INP + '"><option value="">—</option>' + pp.residents().map(function (R) { return '<option value="' + R.id + '"' + (ins.sel === R ? " selected" : "") + '>' + esc(R.name) + '</option>'; }).join("") + '</select></div>';
    return h;
  }
  function missView() {
    var m = missing(), sec = function (t, list) { return '<div style="margin-top:8px"><b>' + t + '</b><div style="font-size:12px;opacity:.88;margin-top:2px">' + (list.length ? list.map(function (x) { return "• " + esc(x); }).join("<br>") : "Nothing — well done.") + '</div></div>'; };
    var h = '<div style="opacity:.7;font-size:11px">From what people wished for and what the city\'s systems need.</div>' + sec("🏗 Buildings", m.buildings) + sec("🧠 Skills", m.skills) + sec("🎞 Animations", m.animations);
    h += '<button type="button" data-s="askai" style="' + BTN + 'width:100%;margin-top:10px;padding:8px">' + (aiBusy ? "⏳ Asking…" : "🤖 Ask the AI what's missing") + '</button>';
    if (aiMissing) h += '<div style="margin-top:6px;border-top:1px solid rgba(255,255,255,.15)"><div style="font-size:11px;opacity:.7;margin-top:4px">The AI says:</div>' + sec("🏗 Buildings", aiMissing.buildings) + sec("🧠 Skills", aiMissing.skills) + sec("🎞 Animations", aiMissing.animations) + '</div>';
    if (D.wishes.length) h += '<button type="button" data-s="clearwish" style="' + BTN + 'margin-top:8px">Clear the wishes</button>';
    return h;
  }
  function onChange(e) {
    var t = e.target;
    if (t.dataset.cfg) { D.cfg[t.dataset.cfg] = t.type === "checkbox" ? t.checked : Math.max(1, Math.min(365, +t.value || 12)); save(); return; }
    if (t.dataset.s2 === "pick") { var R = residentById(t.value); if (R) select(R); }
  }
  function onClick(e) {
    var b = e.target.closest("[data-s]"); if (!b) return;
    var c = b.dataset.s;
    if (c === "close") { panel.style.display = "none"; return; }
    if (c === "tab") { tab = b.dataset.t; editJob = null; render(); return; }
    if (c === "jnew") { editJob = "new"; render(); return; }
    if (c === "jcancel") { editJob = null; render(); return; }
    if (c === "jedit") { editJob = editJob === b.dataset.j ? null : b.dataset.j; render(); return; }
    if (c === "jdel") { if (confirm("Delete this job? Its people go back to what they did before.")) { D.jobs = D.jobs.filter(function (j) { return j.id !== b.dataset.j; }); applyJobs(true); save(); render(); } return; }
    if (c === "jhere") {
      var p = st.player, bl = LVS.City.buildingAt(p.x, p.z), best = null, bd = 1e9;
      LVS.City.places().forEach(function (pl) { if (!pl.building) return; var d = pl.building === bl ? -1 : Math.hypot(pl.x - p.x, pl.z - p.z); if (d < bd) { bd = d; best = pl; } });
      var sel = panel.querySelector("#jf-place"); if (best && sel) { sel.value = best.id; toast("📍 " + best.label); }
      return;
    }
    if (c === "jsave") {
      var q = function (id) { return panel.querySelector(id); }, name = q("#jf-name").value.trim();
      if (!name) { toast("Give the job a name"); return; }
      var J = b.dataset.j ? D.jobs.filter(function (j) { return j.id === b.dataset.j; })[0] : null;
      if (!J) { J = { id: "j" + (D.nextId++) }; D.jobs.push(J); }
      J.name = name; J.icon = q("#jf-icon").value || "💼"; J.place = q("#jf-place").value; J.floor = q("#jf-floor").value.trim();
      var h0 = Math.max(0, Math.min(23.5, +q("#jf-h0").value || 9)), h1 = Math.max(h0 + 0.5, Math.min(24, +q("#jf-h1").value || 17));
      J.hours = [h0, h1]; J.wage = Math.max(0, Math.min(5000, Math.round(+q("#jf-wage").value || 0)));
      J.people = Array.prototype.slice.call(panel.querySelectorAll("input[data-person]")).filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.person; });
      // one job each
      D.jobs.forEach(function (o) { if (o !== J) o.people = (o.people || []).filter(function (id) { return J.people.indexOf(id) < 0; }); });
      applyJobs(true); save(); editJob = null; render();
      toast("💼 " + J.name + ": " + J.people.length + " people"); return;
    }
    if (c === "instr") { setInstructor(!ins.on); return; }
    if (c === "askai") { askMissing(); return; }
    if (c === "clearwish") { D.wishes = []; save(); render(); return; }
  }

  function init(state) {
    if (st) return;
    st = state; load();
    var wait = setInterval(function () { if (!LVS.State || !st.renderer) return; clearInterval(wait); makeButton(); hookTaps(); }, 500);
    window.addEventListener("beforeunload", function () { if (D) save(); });
  }

  return { init: init, update: update, override: override, restore: restore, addCitizen: addCitizen, earn: earn, pay: pay, acct: acct, needs: needs, needsOf: needs, ageOf: ageOf, babies: babies,
    jobs: function () { load(); return D.jobs; }, missing: missing, command: command, setInstructor: setInstructor, instructing: function () { return ins.on; }, select: select,
    open: open, data: function () { return load(); }, save: save, _newDay: newDay, _marry: marry, _growUp: growUp, _tick: tickPerson, bankExists: bankExists };
})();
