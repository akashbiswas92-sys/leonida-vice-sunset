/* MODULE 3n: THE FERRY — a paid crossing between the city and the islands.

   - The user's rust ferry model (assets/world/ferry.glb), scaled to a 38 m
     double-ended ferry, crosses the bay along z = -275, 40 m north of the sea
     link: from Sagar Ferry Ghat (a pier off the north end of the seafront road)
     to Navadweep Ferry Pier (a pier with a ramp up the island's shore). It
     waits 30 s at each pier, then sails (speeding up, slowing down, rolling a
     little in the swell, with a wake).
   - You walk aboard over the ramp (₹40) or drive aboard (₹120 with a car).
     On deck you walk about the two open decks and between them through the
     saloon; jump at the rail and you go over the side, into the sea
     (js/03o-swim.js). At the other pier you walk or drive off.
   - Residents on an outing sometimes go by ferry (js/06d-population.js):
     they walk to the ghat, queue on the pier, walk aboard and stand at the
     rail, then walk off on the island and on to where they were going.
     Traffic cars drive aboard and off too, so you see the ferry carry them.
   - The piers are ground you walk and drive on (LVS.Islands.ground/stand ask
     pierY here). */
window.LVS = window.LVS || {};

LVS.Ferry = (function () {
  var st = null, scene = null;
  var Z = -275, S = 20, WL = -0.40, HALF = 19, DECK = 2.4, PW = 4.2;
  var CP = { x0: 50, x1: 92 };                       // city pier: land end, head
  var IP = { x0: 347, x1: 393, h: 9, ok: false };    // island pier: head, land end (measured off the island)
  var FARE = 40, CAR_FARE = 120, DOCK = 30, SPEED = 6.5;
  var F = { x: 0, y: 0, state: "dock", side: "c", wait: DOCK, prog: 0, T: 40, from: 0, to: 0, speed: 0, t: 0 };
  var root = null, model = null, loading = false, wake = null, ramps = [], piers = null;
  var riders = [];        // residents aboard: { R, spot, stage }
  var queue = [];         // residents waiting at the city pier
  var deco = [];          // traffic cars carried across
  var toastT = 0, _v = null;

  function smooth01(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * t * (t * (t * 6 - 15) + 10); }
  function dEase(t) { t = Math.max(0, Math.min(1, t)); return 30 * t * t * (t - 1) * (t - 1); }
  function toast(t, ms) { if (window.showToast) window.showToast(t, ms || 3000); }
  function dockX(side) { return side === "c" ? CP.x1 + HALF : IP.x0 - HALF; }
  function place(side) { return side === "c" ? "Sagar Ferry Ghat" : "Navadweep Ferry Pier"; }
  function cash(d) {
    st.cash += d;
    var cp = LVS.State.$("cash-pill"); if (cp) cp.textContent = "$" + st.cash.toLocaleString();
  }

  /* ---------------- the piers ---------------- */
  function measure() {
    if (IP.ok || !LVS.Islands || !LVS.Islands.ready || !LVS.Islands.ready()) return;
    var I = LVS.Islands;
    for (var x = 330; x < 430; x += 0.5) {
      var h = I.islandY(x, Z);
      if (h !== null && h >= 5) { IP.x1 = x + 1.5; IP.h = I.islandY(IP.x1, Z) || h; break; }
    }
    IP.x0 = IP.x1 - 46; IP.ok = true;
    if (F.state === "dock" && F.side === "i") F.x = dockX("i");
    buildPiers();
  }
  function pierY(x, z) {
    if (Math.abs(z - Z) > PW) return null;
    if (x >= CP.x0 && x <= CP.x1) return x < CP.x0 + 12 ? DECK * smooth01((x - CP.x0) / 12) : DECK;
    if (IP.ok && x >= IP.x0 && x <= IP.x1) return x > IP.x1 - 26 ? DECK + (IP.h - DECK) * smooth01((x - (IP.x1 - 26)) / 26) : DECK;
    return null;
  }
  function plankTex() {
    var c = document.createElement("canvas"); c.width = 128; c.height = 256;
    var g = c.getContext("2d");
    for (var i = 0; i < 8; i++) {
      var v = 96 + ((i * 37) % 40);
      g.fillStyle = "rgb(" + v + "," + Math.round(v * 0.72) + "," + Math.round(v * 0.5) + ")"; g.fillRect(0, i * 32, 128, 31);
      g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, i * 32 + 31, 128, 1);
    }
    var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function signTex(lines) {
    var c = document.createElement("canvas"); c.width = 512; c.height = 192;
    var g = c.getContext("2d");
    g.fillStyle = "#0d3b66"; g.fillRect(0, 0, 512, 192); g.strokeStyle = "#f4d35e"; g.lineWidth = 8; g.strokeRect(6, 6, 500, 180);
    g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "bold 52px sans-serif"; g.fillText(lines[0], 256, 78);
    g.font = "32px sans-serif"; g.fillStyle = "#f4d35e"; g.fillText(lines[1], 256, 140);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function buildPier(x0, x1, h0, h1, landAtEnd, name) {
    // x0..x1: the deck; the ramp runs over the 12–26 m at the land end, from DECK to the land's height
    var g = new THREE.Group(), tex = plankTex();
    var mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
    var pile = new THREE.MeshStandardMaterial({ color: 0x3b2f25, roughness: 0.95 });
    var N = 24, prev = null;
    for (var i = 0; i < N; i++) {
      var xa = x0 + (x1 - x0) * i / N, xb = x0 + (x1 - x0) * (i + 1) / N;
      var ya = pierY(xa + 0.01, Z), yb = pierY(xb - 0.01, Z);
      var len = Math.hypot(xb - xa, yb - ya);
      var tm = tex.clone(); tm.needsUpdate = true; tm.repeat.set(1, len / 4);
      var seg = new THREE.Mesh(new THREE.BoxGeometry(len, 0.35, PW * 2), new THREE.MeshStandardMaterial({ map: tm, roughness: 0.9 }));
      seg.position.set((xa + xb) / 2, (ya + yb) / 2 - 0.175, Z);
      seg.rotation.z = Math.atan2(yb - ya, xb - xa);
      seg.receiveShadow = true; seg.castShadow = true; g.add(seg);
      prev = seg;
    }
    // piles under the deck, both sides, every 6 m, standing in the sea bed
    var pg = new THREE.CylinderGeometry(0.22, 0.26, 1, 8), cnt = Math.ceil((x1 - x0) / 6) * 2;
    var im = new THREE.InstancedMesh(pg, pile, cnt), m4 = new THREE.Matrix4(), k = 0;
    for (var px = x0 + 1; px < x1 && k < cnt - 1; px += 6) {
      var top = pierY(px, Z) - 0.3, bot = -4, hh = top - bot;
      [-PW + 0.3, PW - 0.3].forEach(function (dz) { m4.compose(new THREE.Vector3(px, bot + hh / 2, Z + dz), new THREE.Quaternion(), new THREE.Vector3(1, hh, 1)); im.setMatrixAt(k++, m4); });
    }
    im.count = k; g.add(im);
    // bollards and a lamp at the head
    var bm = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 });
    var headX = landAtEnd ? x0 : x1;
    [-PW + 0.5, PW - 0.5].forEach(function (dz) {
      var b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.6, 10), bm);
      b.position.set(headX + (landAtEnd ? 1 : -1), DECK + 0.3, Z + dz); g.add(b);
    });
    // the ticket booth and sign, at the land end
    var landX = landAtEnd ? x1 : x0, landY = landAtEnd ? h1 : h0, side = landAtEnd ? -1 : 1;
    var booth = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.6, 2.2), new THREE.MeshStandardMaterial({ color: 0xe9e3d0, roughness: 0.8 }));
    booth.position.set(landX + side * 3, landY + 1.3, Z - PW - 1.6); booth.castShadow = true; g.add(booth);
    var roof = new THREE.Mesh(new THREE.BoxGeometry(3, 0.2, 2.8), new THREE.MeshStandardMaterial({ color: 0xb23a2a, roughness: 0.7 }));
    roof.position.set(booth.position.x, landY + 2.7, booth.position.z); g.add(roof);
    var sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.5), new THREE.MeshBasicMaterial({ map: signTex(["⛴ " + name, "Ferry ₹" + FARE + " · car ₹" + CAR_FARE]), side: THREE.DoubleSide }));
    sign.position.set(landX + side * 3, landY + 3.8, Z - PW - 1.6); sign.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2; g.add(sign);
    if (LVS.Physics && LVS.Physics.addBox) LVS.Physics.addBox(booth.position.x, booth.position.z, 2.4, 2.2);
    scene.add(g);
    return g;
  }
  function buildPiers() {
    if (!scene) return;
    if (!piers) piers = { c: buildPier(CP.x0, CP.x1, 0, DECK, false, "Sagar Ferry Ghat") };
    if (IP.ok && !piers.i) piers.i = buildPier(IP.x0, IP.x1, DECK, IP.h, true, "Navadweep Ferry Pier");
    // the spur road from the seafront road to the ghat
    if (!piers.road) {
      var rt = LVS.Islands && LVS.Islands.roadTexture ? LVS.Islands.roadTexture() : null;
      var rm = new THREE.MeshStandardMaterial({ color: rt ? 0xffffff : 0x55575a, map: rt, roughness: 0.94 });
      var a = new THREE.Mesh(new THREE.PlaneGeometry(55, 9), rm); a.rotation.x = -Math.PI / 2; a.position.set(23, 0.006, Z); a.receiveShadow = true; scene.add(a);
      var b = new THREE.Mesh(new THREE.PlaneGeometry(9, 20), rm); b.rotation.x = -Math.PI / 2; b.position.set(0, 0.005, -265); b.receiveShadow = true; scene.add(b);
      piers.road = [a, b];
    }
  }

  /* ---------------- the ferry itself ---------------- */
  function wantModel() {
    if (model || loading || !st) return;
    var p = st.player, px = p.inVehicle ? p.inVehicle.mesh.position.x : p.x, pz = p.inVehicle ? p.inVehicle.mesh.position.z : p.z;
    if (Math.hypot(px - F.x, pz - Z) > 480 && !p.ferry) return;
    loading = true;
    new THREE.GLTFLoader().load("assets/world/ferry.glb", function (gl) {
      model = gl.scene;
      model.scale.setScalar(S); model.position.y = -WL * S;
      model.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; cutDoorways(o); } });
      root.add(model);
      buildGates(); buildSkipper(); buildGlass();
    }, null, function (e) { loading = false; if (window.console) console.warn("Ferry: model failed", e && e.message); });
  }
  /* 🚪 the end doors. The model is one solid mesh, end walls and all: the middle of each end wall
     (where the ramp is) is cut out of it in its shader, and a gate hinged at the deck's edge stands
     in that gap. At a pier the gate on that side lowers outwards onto the pier as the ramp; before
     she sails it swings back up and shuts. Cars and people only cross it while it's down. */
  var uInv = { value: new THREE.Matrix4() }, gates = [], GATE_H = 2.1;
  /* 🪟 the wheelhouse windows (measured off the model, in the ferry's own frame): three across the
     front, two down each side. Their painted panes are cut out and real glass put in, so you see
     the skipper at the wheel, and out from inside. Each: [x0, x1, y0, y1, z0, z1] of the pane; the
     front ones stand in the plane x = 4.62, the sides follow their slightly slanted walls. */
  var WIN_FRONT = [[1.32, 2.28], [-0.28, 0.68], [-1.88, -0.89]], WIN_Y = [9.64, 10.54];
  var WIN_PZ = [[2.32, 3.18], [3.69, 4.31]], WIN_NZ = [[2.5, 3.18], [3.66, 4.38]];
  function zPZ(x) { return 3.12 - (x - 2.7) * 0.092; }
  function zNZ(x) { return -2.66 + (x - 2.9) * 0.14; }
  function windowCuts() {
    var c = [], v = function (n) { return n.toFixed(3); }, box = function (a, b) { c.push("  if (all(greaterThan(vFerryL, vec3(" + a.map(v).join(", ") + "))) && all(lessThan(vFerryL, vec3(" + b.map(v).join(", ") + ")))) discard;"); };
    WIN_FRONT.forEach(function (w) { box([4.4, WIN_Y[0], w[0]], [4.8, WIN_Y[1], w[1]]); });
    WIN_PZ.forEach(function (w) { box([w[0], WIN_Y[0] - 0.05, 2.8], [w[1], WIN_Y[1], 3.35]); });
    WIN_NZ.forEach(function (w) { box([w[0], WIN_Y[0], -2.9], [w[1], WIN_Y[1] + 0.05, -2.3]); });
    return c.join("\n");
  }
  function buildGlass() {
    var mat = new THREE.MeshStandardMaterial({ color: 0xa9d3de, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 0.8 });
    var pos = [], idx = [];
    function quad(a, b, c, d) { var n = pos.length / 3; pos.push.apply(pos, a.concat(b, c, d)); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); }
    var y0 = WIN_Y[0] - 0.02, y1 = WIN_Y[1] + 0.02;
    WIN_FRONT.forEach(function (w) { quad([4.62, y0, w[0] - 0.02], [4.62, y0, w[1] + 0.02], [4.62, y1, w[1] + 0.02], [4.62, y1, w[0] - 0.02]); });
    WIN_PZ.forEach(function (w) { var a = w[0] - 0.02, b = w[1] + 0.02; quad([a, y0, zPZ(a)], [b, y0, zPZ(b)], [b, y1, zPZ(b)], [a, y1, zPZ(a)]); });
    WIN_NZ.forEach(function (w) { var a = w[0] - 0.02, b = w[1] + 0.02; quad([a, y0, zNZ(a)], [b, y0, zNZ(b)], [b, y1, zNZ(b)], [a, y1, zNZ(a)]); });
    var g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    var m = new THREE.Mesh(g, mat); m.name = "ferry-glass"; m.renderOrder = 3; m.userData.noEdit = true;
    root.add(m);
  }
  function cutDoorways(mesh) {
    var m = mesh.material = mesh.material.clone();
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uFerryInv = uInv;
      sh.vertexShader = "uniform mat4 uFerryInv;\nvarying vec3 vFerryL;\n" + sh.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\n  vFerryL = (uFerryInv * modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = "varying vec3 vFerryL;\n" + sh.fragmentShader.replace("void main() {",
        "void main() {\n  if (abs(vFerryL.x) > 17.3 && abs(vFerryL.z) < 2.95 && vFerryL.y > 2.42 && vFerryL.y < 4.6) discard;\n" + windowCuts());
    };
    m.customProgramCacheKey = function () { return "ferry-doorways-windows"; };
    m.needsUpdate = true;
  }
  function buildGates() {
    var mat = new THREE.MeshStandardMaterial({ color: 0x45403b, roughness: 0.75, metalness: 0.35 }), stripe = new THREE.MeshStandardMaterial({ color: 0xd8a326, roughness: 0.6 });
    [-1, 1].forEach(function (s) {
      var piv = new THREE.Group(); piv.position.set(s * 18.75, 2.3, 0); root.add(piv);
      var leaf = new THREE.Mesh(new THREE.BoxGeometry(0.14, GATE_H, 5.9), mat); leaf.position.y = GATE_H / 2; leaf.castShadow = true; piv.add(leaf);
      for (var k = -2; k <= 2; k++) { var rib = new THREE.Mesh(new THREE.BoxGeometry(0.2, GATE_H, 0.08), mat); rib.position.set(-s * 0.06, GATE_H / 2, k * 1.4); piv.add(rib); }
      var top = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 5.9), stripe); top.position.y = GATE_H - 0.08; piv.add(top);
      gates.push({ piv: piv, s: s, open: 0 });
    });
  }
  // the gate on that end: 0 shut, 1 down on the pier
  function gateOpen(side) { var s = side === "c" ? -1 : 1; for (var i = 0; i < gates.length; i++) if (gates[i].s === s) return gates[i].open; return 1; }
  function stepGates(dt) {
    gates.forEach(function (g) {
      var want = F.state === "dock" && F.wait > 2.5 && (g.s < 0 ? F.side === "c" : F.side === "i") ? 1 : 0;
      g.open += Math.max(-dt * 0.7, Math.min(dt * 0.7, want - g.open));
      g.piv.rotation.z = -g.s * (Math.PI / 2) * ease(g.open) * 1.02;          // swings out and down onto the pier
    });
  }
  /* ⚓ the skipper, at the wheel up in the wheelhouse, and two ways up: a ladder on the saloon's
     city end and the stairs at its island end. Walk into either and you climb it on your own. */
  var TOPH = 5.05, WHEEL = { lx: 2.4, lz: 0 }, skipper = null, wheelM = null;
  var TOP_RECTS = [[-9.2, 5.2, -5.6, 5.4]], HOUSE = [-5, 4, -5, 3];
  var LADDERS = [{ foot: [-10.7, -5.3], top: [-8.3, -5.0], name: "ladder" }, { foot: [8.6, 5.6], top: [4.4, 5.0], name: "stairs" }];
  function levelH(P) { if (!P.lv) return 0; return TOPH + (P.lx > HOUSE[0] && P.lx < HOUSE[1] && P.lz > HOUSE[2] && P.lz < HOUSE[3] ? 0.55 : 0); }
  function onTop(lx, lz) { for (var i = 0; i < TOP_RECTS.length; i++) { var r = TOP_RECTS[i]; if (lx >= r[0] && lx <= r[1] && lz >= r[2] && lz <= r[3]) return true; } return false; }
  function buildSkipper() {
    var g = new THREE.Group(), spin = new THREE.Group(), wm = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.6 });
    g.add(spin); g.userData.spin = spin;
    var rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 24), wm); spin.add(rim);
    for (var k = 0; k < 8; k++) { var sp = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.92, 5), wm); sp.rotation.z = k * Math.PI / 8; spin.add(sp); }
    var post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.0, 0.22), new THREE.MeshStandardMaterial({ color: 0x34302c, roughness: 0.8 })); post.position.set(0.18, -0.55, 0); g.add(post);
    g.rotation.y = Math.PI / 2; g.position.set(WHEEL.lx + 0.75, 2.4 + TOPH + 0.55 + 1.05, WHEEL.lz); root.add(g); wheelM = g;
    try {
      var h = LVS.Pedestrians && LVS.Pedestrians.cloneHero && LVS.Pedestrians.cloneHero();
      if (h && h.root) {
        skipper = h; h.root.name = "ferry-skipper"; root.add(h.root);
        if (h.actions && h.actions.idle) { h.actions.idle.play(); h.current = "idle"; }
        placeSkipper(false);
      }
    } catch (e) { skipper = null; }
  }
  function placeSkipper(aside) {
    if (!skipper) return;
    var y = 2.4 + TOPH + 0.55;
    if (aside) { skipper.root.position.set(0.4, y, -2.3); skipper.root.rotation.set(0, 0.4, 0); }       // shoved aside, glaring at you
    else { skipper.root.position.set(WHEEL.lx, y, WHEEL.lz); skipper.root.rotation.set(0, Math.PI / 2, 0); }   // at the wheel, looking ahead
  }
  // the pose of a climb (arms reaching up in turn, knees lifting)
  var CLIMB = null;
  function climbClip() {
    if (CLIMB) return CLIMB;
    var fr = [];
    for (var k = 0; k <= 8; k++) {
      var a = k / 8 * Math.PI * 2, s1 = Math.sin(a);
      fr.push({ uArmLX: -2.5 + 0.55 * s1, uArmRX: -2.5 - 0.55 * s1, uArmLZ: 0.2, uArmRZ: -0.2, fArmLX: -0.55 - 0.3 * Math.max(0, -s1), fArmRX: -0.55 - 0.3 * Math.max(0, s1),
        thLX: -0.2 - 0.85 * Math.max(0, s1), thRX: -0.2 - 0.85 * Math.max(0, -s1), shLX: 0.25 + 1.1 * Math.max(0, s1), shRX: 0.25 + 1.1 * Math.max(0, -s1), headPitch: -0.2 });
    }
    CLIMB = { pose: { frames: fr, duration: 1.1, loop: true } };
    return CLIMB;
  }

  function makeWake() {
    var c = document.createElement("canvas"); c.width = 64; c.height = 256;
    var g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, "rgba(255,255,255,0.85)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
    for (var i = 0; i < 260; i++) { g.fillStyle = "rgba(255,255,255," + (Math.random() * 0.5) + ")"; g.fillRect(Math.random() * 64, Math.random() * 256, 2, 4); }
    var t = new THREE.CanvasTexture(c);
    var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0 }));
    m.rotation.x = -Math.PI / 2; m.renderOrder = 2;
    return m;
  }

  // a point on the deck (lx along the ferry, h above the deck, lz across) in the world
  function toWorld(lx, h, lz) {
    if (!_v) _v = new THREE.Vector3();
    _v.set(lx, DECK + h, lz);
    return root ? _v.applyMatrix4(root.matrixWorld) : _v.set(F.x + lx, F.y + DECK + h, Z + lz);
  }
  // where you may walk on deck: the two open decks, the saloon between them, the ramps at the ends
  var RECTS = [[-17.6, -9.4, -6.3, 6.3], [-9.4, 6.4, -1.4, 1.4], [6.4, 17.6, -6.3, 6.3], [-19, -17.6, -2.8, 2.8], [17.6, 19, -2.8, 2.8]];
  function onDeck(lx, lz) { for (var i = 0; i < RECTS.length; i++) { var r = RECTS[i]; if (lx >= r[0] && lx <= r[1] && lz >= r[2] && lz <= r[3]) return true; } return false; }
  function clampDeck(ox, oz, nx, nz) {
    if (onDeck(nx, nz)) return { x: nx, z: nz, hit: false };
    if (onDeck(nx, oz)) return { x: nx, z: oz, hit: true };
    if (onDeck(ox, nz)) return { x: ox, z: nz, hit: true };
    return { x: ox, z: oz, hit: true };
  }
  function hull(x, z) { return Math.abs(x - F.x) < HALF + 0.4 && Math.abs(z - Z) < 8.3; }
  function docked(side) { return F.state === "dock" && (!side || F.side === side); }

  /* ---------------- you aboard ---------------- */
  // you walked off the pier head: step aboard if she's in (else the sea takes you, js/03o-swim.js)
  function board(st0, p, tx, tz) {
    if (!docked() || p.ferry) return false;
    if (gates.length && gateOpen(F.side) < 0.85) return false;           // the end door isn't down yet
    var lx = tx - F.x, lz = tz - Z;
    if (Math.abs(lx) > HALF + 0.6 || Math.abs(lz) > 3) return false;
    if ((F.side === "c" && lx > 0) || (F.side === "i" && lx < 0)) return false;
    if (st.cash < FARE) { if (st.elapsed > toastT) { toastT = st.elapsed + 4; toast("⛴ The ferry is ₹" + FARE + " — you haven't enough money"); } return true; }
    cash(-FARE);
    p.ferry = { lx: Math.max(-HALF, Math.min(HALF, lx)), lz: lz, h: 0, lv: 0 };
    p.onGround = true; p.vy = 0;
    toast("⛴ Ticket ₹" + FARE + " — welcome aboard. The ferry leaves for " + place(F.side === "c" ? "i" : "c") + " in " + Math.max(1, Math.round(F.wait)) + " s");
    if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("ferry", "{you} bought a ferry ticket and went aboard at " + place(F.side), tx, tz, { r: 20 });
    return true;
  }
  // ⚓ taking the helm (the 🚗 button on deck, js/04-vehicles.js): you shove the skipper aside and sail
  // her yourself, to and fro along the crossing. Let go beside a pier and she ties up there; out on
  // the water the skipper takes over again and finishes the crossing.
  // 🎫 standing at the end of the pier she's tied up at, with her end door down: where to step aboard
  function boardSpot(x, z) {
    if (!docked() || !root || (gates.length && gateOpen(F.side) < 0.85) || Math.abs(z - Z) > 3.2) return null;
    if (F.side === "c" && x > CP.x1 - 12 && x < CP.x1 + 0.6) return { x: F.x - HALF + 0.4, z: Math.max(Z - 2.5, Math.min(Z + 2.5, z)) };
    if (F.side === "i" && x < IP.x0 + 12 && x > IP.x0 - 0.6) return { x: F.x + HALF - 0.4, z: Math.max(Z - 2.5, Math.min(Z + 2.5, z)) };
    return null;
  }
  function helmLabel() {
    var bc = st && LVS.State.$("btn-car"); if (!bc) return;
    var P = st.player.ferry, atWheel = P && P.lv && !P.climb && Math.hypot(P.lx - WHEEL.lx, P.lz - WHEEL.lz) < 2.8;
    var t = !P ? null : F.state === "helm" ? "⚓ LEAVE HELM" : atWheel ? "⚓ TAKE HELM" : "⚓ HELM (upstairs)";
    if (t && bc.textContent !== t) bc.textContent = t;
  }
  function helm(st0) {
    var p = st.player; if (!p.ferry || p.inVehicle) return false;
    if (F.state !== "helm") {
      var P0 = p.ferry;
      if (P0.climb || !P0.lv || Math.hypot(P0.lx - WHEEL.lx, P0.lz - WHEEL.lz) > 2.8) {
        toast("⚓ The wheel is up in the wheelhouse, with the skipper: climb the ladder (city end of the saloon) or the stairs (island end), then ⚓ by the wheel", 4200);
        return true;
      }
      P0.lx = WHEEL.lx; P0.lz = WHEEL.lz; placeSkipper(true);
      F.state = "helm"; F.speed = F.speed || 0; F.throttle = 0;
      F.ahead = Math.abs(F.x - dockX("c")) < Math.abs(F.x - dockX("i")) ? 1 : -1;      // ⛽ GAS takes her towards the far shore
      st.wanted = Math.max(st.wanted || 0, 1);
      toast("⚓ You shove the skipper aside and take the wheel — ⛽ GAS sails for the far shore, 🛑 BRAKE slows her and goes astern. ⚓ again to let go");
      if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("ferry", "{you} shoved the skipper aside and took the ferry's wheel", F.x, Z, { r: 40 });
      helmLabel(); return true;
    }
    var side = Math.abs(F.x - dockX("c")) < 4 ? "c" : Math.abs(F.x - dockX("i")) < 4 ? "i" : null;
    placeSkipper(false); p.ferry.lx = WHEEL.lx - 1.2; p.ferry.lz = 1.4;
    if (side && Math.abs(F.speed) < 2) { F.dest = side; F.to = dockX(side); arrive(); toast("⚓ You bring her alongside " + place(side) + " and let the skipper have the wheel"); }
    else {
      var to = Math.abs(F.speed) > 0.5 ? (F.speed > 0 ? "i" : "c") : (Math.abs(F.x - dockX("c")) < Math.abs(F.x - dockX("i")) ? "c" : "i");
      F.state = "sail"; F.from = F.x; F.to = dockX(to); F.dest = to; F.prog = 0; F.T = Math.abs(F.to - F.from) / SPEED + 6;
      toast("⚓ The skipper takes the wheel back, glaring, and heads for " + place(to));
    }
    helmLabel(); return true;
  }
  function disembark(p) {
    p.climbing = false;
    var side = F.side, x = side === "c" ? CP.x1 - 0.8 : IP.x0 + 0.8;
    p.ferry = null; p.x = x; p.z = Math.max(Z - 2.5, Math.min(Z + 2.5, p.z)); p.y = pierY(x, p.z) || DECK; p.vy = 0; p.onGround = true;
    var bc = LVS.State.$("btn-car"); if (bc) bc.textContent = "🚗 ENTER VEHICLE";
    toast("⛴ " + place(side));
  }
  // in js/12-main.js updatePlayer, while you're on deck: moves you; returns true
  function walk(st0, p, dt, ix, iz, mag, spd) {
    var P = p.ferry;
    helmLabel();
    if (F.state === "helm") {                                     // ⚓ at the wheel: the stick sails her along the crossing
      // ⛽ GAS: ahead (towards the far shore); 🛑 BRAKE: slow her, then astern
      var A = F.ahead || 1, gas = st.gas || st.keys.KeyW || st.keys.ArrowUp, brk = st.brake || st.keys.KeyS || st.keys.ArrowDown;
      F.throttle = gas ? A : brk ? (Math.abs(F.speed) > 0.4 ? -Math.sign(F.speed) : -A * 0.5) : 0;
      var hw = toWorld(P.lx, levelH(P), P.lz); p.x = hw.x; p.y = hw.y; p.z = hw.z; p.yaw = F.speed >= 0 ? Math.PI / 2 : -Math.PI / 2;
      return true;
    }
    // 🪜 on a ladder (or the stairs): up or down on your own
    if (P.climb) {
      var C = P.climb, L = C.L; C.t += dt / (L.name === "ladder" ? 2.2 : 1.7);
      var f = Math.min(1, C.t), u = C.dir > 0 ? f : 1 - f;
      P.lx = L.foot[0] + (L.top[0] - L.foot[0]) * u; P.lz = L.foot[1] + (L.top[1] - L.foot[1]) * u; P.h = 0;
      p.yaw = Math.atan2(L.top[0] - L.foot[0], L.top[1] - L.foot[1]) + (L.name === "ladder" || C.dir > 0 ? 0 : Math.PI);
      var cw = toWorld(P.lx, TOPH * u, P.lz); p.x = cw.x; p.y = cw.y; p.z = cw.z; p.vy = 0; p.onGround = true;
      if (f >= 1) { P.lv = C.dir > 0 ? 1 : 0; P.climb = null; p.climbing = false; }
      return true;
    }
    if (mag > 0.08 && spd > 0) {
      var yaw = Math.atan2(ix, iz) + st.camYaw; p.yaw = yaw;
      var nx = P.lx + Math.sin(yaw) * spd * dt, nz = P.lz + Math.cos(yaw) * spd * dt;
      // walked into a ladder's foot (or, up top, its head): climb it
      for (var li = 0; li < LADDERS.length && !P.climb; li++) {
        var Ld = LADDERS[li], a = P.lv ? Ld.top : Ld.foot, b = P.lv ? Ld.foot : Ld.top, dl = Math.hypot(P.lx - a[0], P.lz - a[1]);
        var tx0 = b[0] - a[0], tz0 = b[1] - a[1], tl = Math.hypot(tx0, tz0) || 1;
        if (dl < 0.95 && (Math.sin(yaw) * tx0 + Math.cos(yaw) * tz0) / tl > 0.2 && P.h <= 0.01) { P.climb = { L: Ld, t: 0, dir: P.lv ? -1 : 1 }; p.climbing = true; }
      }
      if (P.climb) return walk(st0, p, 0, 0, 0, 0, 0);
      if (!P.lv && docked() && Math.abs(nz) < 2.8 && gateOpen(F.side) > 0.85 && ((F.side === "c" && nx < -HALF + 0.05) || (F.side === "i" && nx > HALF - 0.05))) { disembark(p); return true; }
      var c = P.lv ? (onTop(nx, nz) ? { x: nx, z: nz, hit: false } : onTop(nx, P.lz) ? { x: nx, z: P.lz, hit: true } : onTop(P.lx, nz) ? { x: P.lx, z: nz, hit: true } : { x: P.lx, z: P.lz, hit: true }) : clampDeck(P.lx, P.lz, nx, nz);
      P.lx = c.x; P.lz = c.z;
      // a shut end door: you can't walk through it
      if (!P.lv && Math.abs(P.lx) > 18.5 && gateOpen(P.lx < 0 ? "c" : "i") < 0.85) { P.lx = P.lx < 0 ? -18.5 : 18.5; c.hit = true; }
      P.push = c.hit ? { x: Math.sin(yaw), z: Math.cos(yaw) } : null;
    } else P.push = null;
    if (!p.onGround || p.vy > 0) {
      P.h += p.vy * dt; p.vy -= 18 * dt;
      // a jump against the rail takes you over the side
      if (!P.lv && P.push && P.h > 0.45 && (Math.abs(P.lz) > 6 || Math.abs(P.lx) > 17.4)) {
        var out = toWorld(P.lx + P.push.x * 2.4, P.h, P.lz + P.push.z * 2.4);
        p.ferry = null; p.x = out.x; p.z = out.z; p.y = out.y; p.onGround = false;
        if (LVS.Brain && LVS.Brain.note) LVS.Brain.note("ferry", "{you} jumped over the ferry's rail into the sea", p.x, p.z, { r: 30 });
        return true;
      }
      if (P.h <= 0) { P.h = 0; p.vy = 0; p.onGround = true; }
    }
    var w = toWorld(P.lx, P.h + levelH(P), P.lz); p.x = w.x; p.y = w.y; p.z = w.z;
    return true;
  }
  // 🚪 out of your car while it's aboard
  function stepOut(st0, car) {
    var o = car.onFerry, p = st.player;
    p.ferry = { lx: o.lx, lz: o.lz + (o.lz > 0 ? -2.3 : 2.3), h: 0 };
    var c = clampDeck(o.lx, 0, p.ferry.lx, p.ferry.lz); p.ferry.lx = c.x; p.ferry.lz = c.z;
    var w = toWorld(p.ferry.lx, 0, p.ferry.lz); p.x = w.x; p.y = w.y; p.z = w.z; p.vy = 0; p.onGround = true;
    if (p.root) p.root.visible = !st.instructor;
  }

  /* ---------------- cars aboard ---------------- */
  var SLOTS = [{ lx: -13.5, lz: -3.1 }, { lx: -13.5, lz: 3.1 }, { lx: 12, lz: -3.1 }, { lx: 12, lz: 3.1 }];
  function slotFree(side) {
    // board at one end: fill that end's deck first
    var order = side === "c" ? [0, 1, 2, 3] : [2, 3, 0, 1];
    for (var i = 0; i < order.length; i++) {
      var k = order[i], used = deco.some(function (d) { return d.slot === k && d.stage !== "gone"; }) || st.cars.some(function (c) { return c.onFerry && c.onFerry.slot === k; });
      if (!used) return k;
    }
    return -1;
  }
  function carYaw() { return F.side === "c" ? Math.PI / 2 : -Math.PI / 2; }   // facing the far pier
  function boardCar(c) {
    var k = slotFree(F.side); if (k < 0) { if (st.elapsed > toastT) { toastT = st.elapsed + 4; toast("⛴ The car deck is full — wait for the next crossing"); } return; }
    if (st.cash < CAR_FARE) { if (st.elapsed > toastT) { toastT = st.elapsed + 4; toast("⛴ A car is ₹" + CAR_FARE + " on the ferry — you haven't enough money"); } c.speed = Math.min(c.speed, 0); return; }
    cash(-CAR_FARE);
    var m = c.mesh.position;
    c.onFerry = { slot: k, lx: SLOTS[k].lx, lz: SLOTS[k].lz, yaw: carYaw(), k: 0, sx: m.x, sy: m.y, sz: m.z, syaw: c.yaw };
    c.speed = 0;
    toast("⛴ ₹" + CAR_FARE + " — drive aboard. You can stay in the car or get out and walk the deck");
  }
  function placeCar(c, dt) {
    var o = c.onFerry, w = toWorld(o.lx, 0, o.lz), m = c.mesh.position;
    if (o.k < 1) {      // driving aboard
      o.k = Math.min(1, o.k + dt / 3); var e = smooth01(o.k);
      m.set(o.sx + (w.x - o.sx) * e, o.sy + (w.y - o.sy) * e, o.sz + (w.z - o.sz) * e);
      var dy = o.yaw - o.syaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); c.yaw = o.syaw + dy * e;
    } else { m.set(w.x, w.y, w.z); c.yaw = o.yaw; }
    c.mesh.rotation.set(0, c.yaw, 0);
    if (st.player.inVehicle === c) { st.player.x = m.x; st.player.z = m.z; st.player.yaw = c.yaw; }
  }
  function releaseCars() {
    st.cars.forEach(function (c) {
      if (!c.onFerry) return;
      var x = F.side === "c" ? CP.x1 - 6 : IP.x0 + 6, yaw = F.side === "c" ? -Math.PI / 2 : Math.PI / 2;
      c.onFerry = null; c.speed = 0; c.yaw = yaw;
      c.mesh.position.set(x, pierY(x, Z), Z + (c === st.player.inVehicle ? 0 : 2)); c.mesh.rotation.set(0, yaw, 0);
      if (st.player.inVehicle === c) { st.player.x = c.mesh.position.x; st.player.z = c.mesh.position.z; toast("⛴ " + place(F.side) + " — drive off"); }
    });
  }
  // traffic cars carried across (copies of the road's cars, so the ferry is seen carrying them)
  var templates = null;
  function decoTemplates() {
    if (templates) return templates;
    templates = st.cars.filter(function (c) { return !c.auto && !c.isPlayer && !c.enterable && c.mesh && c.mesh.children.length; }).slice(0, 4).map(function (c) { return c.mesh; });
    if (!templates.length) templates = st.cars.filter(function (c) { return c.mesh && !c.auto; }).slice(0, 3).map(function (c) { return c.mesh; });
    return templates;
  }
  function near(d) { var p = st.player; return Math.hypot(p.x - F.x, p.z - Z) < d; }
  function spawnDeco() {
    if (!near(500)) return;
    var T = decoTemplates(); if (!T.length) return;
    var n = 1 + Math.floor(Math.random() * 2);
    for (var i = 0; i < n; i++) {
      var k = slotFree(F.side); if (k < 0) return;
      var m = T[(Math.random() * T.length) | 0].clone(true);
      m.position.set(0, -50, 0); scene.add(m);
      var landX = F.side === "c" ? CP.x0 - 6 - i * 9 : IP.x1 + 6 + i * 9, headX = F.side === "c" ? CP.x1 : IP.x0;
      var w = toWorld(SLOTS[k].lx, 0, SLOTS[k].lz);
      deco.push({ mesh: m, slot: k, stage: "on", yaw: carYaw(), path: [{ x: landX, z: Z + SLOTS[k].lz * 0.4 }, { x: headX, z: Z + SLOTS[k].lz * 0.4 }, { x: w.x, z: w.z }], delay: i * 2.5 });
    }
  }
  function decoOff() {
    var headX = F.side === "c" ? CP.x1 : IP.x0, landX = F.side === "c" ? CP.x0 - 30 : IP.x1 + 30;
    deco.forEach(function (d) {
      if (d.stage !== "aboard") return;
      var gw = toWorld((F.side === "c" ? -HALF : HALF), 0, SLOTS[d.slot].lz * 0.4);
      d.stage = "off"; d.delay = (d.slot % 2) * 2; d.path = [{ x: gw.x, z: gw.z }, { x: headX, z: gw.z }, { x: landX, z: gw.z }];
    });
  }
  function groundAt(x, z) {
    if (hull(x, z) && Math.abs(x - F.x) <= HALF) return toWorld(0, 0, 0).y;
    var py = pierY(x, z); if (py !== null) return py;
    return LVS.Physics.groundY(x, z);
  }
  function stepDeco(dt) {
    deco = deco.filter(function (d) {
      var m = d.mesh;
      if (d.stage === "aboard") {
        var w = toWorld(SLOTS[d.slot].lx, 0, SLOTS[d.slot].lz); m.position.set(w.x, w.y, w.z); m.rotation.set(0, d.yaw, 0);
        return true;
      }
      if (d.delay > 0) { d.delay -= dt; if (d.stage === "on") return true; }
      var t = d.path[0];
      if (!t) {
        if (d.stage === "on") { d.stage = "aboard"; return true; }
        scene.remove(m); return false;
      }
      var dx = t.x - m.position.x, dz = t.z - m.position.z, dl = Math.hypot(dx, dz);
      if (m.position.y < -40) { m.position.set(t.x, groundAt(t.x, t.z), t.z); d.path.shift(); return true; }
      if (dl < 0.4) { d.path.shift(); return true; }
      var sp = Math.min(dl, 5 * dt);
      m.position.x += dx / dl * sp; m.position.z += dz / dl * sp; m.position.y = groundAt(m.position.x, m.position.z);
      m.rotation.set(0, Math.atan2(dx, dz), 0);
      return true;
    });
  }

  /* ---------------- residents aboard ---------------- */
  var SPOTS = [[-16.2, -5.6], [-16.2, 5.6], [-13, -5.6], [-13, 5.6], [-10.4, -5.6], [-10.4, 5.6], [8, -5.6], [8, 5.6], [11, -5.6], [11, 5.6], [14.5, -5.6], [14.5, 5.6]];
  function queueSpot(k) { return { x: CP.x1 - 3 - Math.floor(k / 2) * 1.3, z: Z + (k % 2 ? 1.7 : -1.7) }; }
  function enqueue(R) { if (queue.indexOf(R) < 0) queue.push(R); return queueSpot(queue.indexOf(R)); }
  function unqueue(R) { queue = queue.filter(function (q) { return q !== R; }); riders = riders.filter(function (r) { if (r.R === R) { R.ride = null; return false; } return true; }); }
  function freeSpot() { for (var k = 0; k < SPOTS.length; k++) if (!riders.some(function (r) { return r.spot === k; })) return k; return -1; }
  function boardResidents() {
    queue = queue.filter(function (R) {
      if (!R.trip || R.trip.stage !== "ferryWait" || R.played) return false;
      if (R.state !== "stay") return true;
      var k = freeSpot(); if (k < 0) return true;
      var gw = toWorld(-HALF + 0.5, 0, 0), w = toWorld(SPOTS[k][0], 0, SPOTS[k][1]);
      R.ride = { ferry: true, where: "on the ferry to Navadweep, at the rail" };
      R.trip.stage = "ferryRide"; R.doing = "on the ferry to Navadweep";
      R.path = [{ x: CP.x1 - 0.5, z: Z }, { x: gw.x, z: gw.z }, { x: w.x, z: w.z }]; R.state = "walk"; R.then = { act: R.act }; R.stuck = 0;
      riders.push({ R: R, spot: k, stage: "on" });
      return false;
    });
  }
  function stepResidents(dt) {
    riders = riders.filter(function (r) {
      var R = r.R;
      if (!R.ride || !R.ride.ferry || R.played) { R.ride = null; return false; }
      if (r.stage === "on" || r.stage === "off") {
        R.rideY = groundAt(R.x, R.z);
        if (r.stage === "off" && R.state === "stay") {        // on the island
          R.ride = null; R.state = "stay";
          if (R.trip && LVS.Population && LVS.Population.tripThere) { R.trip.stage = "there"; LVS.Population.tripThere(R); }
          else if (LVS.Population) LVS.Population.resume(R);
          return false;
        }
        if (r.stage === "on" && (R.state === "stay" || F.state !== "dock")) { r.stage = "aboard"; R.state = "ride"; R.path = []; }
        return true;
      }
      // standing at the rail, looking out to sea
      var w = toWorld(SPOTS[r.spot][0], 0, SPOTS[r.spot][1]);
      R.x = w.x; R.z = w.z; R.rideY = w.y; R.state = "ride"; R.pose = null; R.seatH = 0; R.vx = R.vz = 0;
      R.face = SPOTS[r.spot][1] > 0 ? 0 : Math.PI;
      return true;
    });
  }
  function residentsOff() {
    if (F.side !== "i") return;
    riders.forEach(function (r) {
      if (r.stage !== "aboard") return;
      var R = r.R, gw = toWorld(HALF - 0.5, 0, 0);
      r.stage = "off"; R.state = "walk"; R.then = { act: R.act }; R.stuck = 0;
      R.path = [{ x: gw.x, z: Z + (r.spot % 2 ? 1 : -1) }, { x: IP.x0 + 1, z: Z + (r.spot % 2 ? 1 : -1) }, { x: IP.x1 + 3 + (r.spot % 3), z: Z + (r.spot % 2 ? 1.5 : -1.5) }];
    });
  }
  // now and then someone sets out for the islands by ferry, so it's seldom empty
  function nudge() {
    var P = LVS.Population; if (!P || !P.ready || !P.ready()) return;
    var want = 1 + Math.floor(Math.random() * 2);
    P.residents().filter(function (R) {
      return R.role === "adult" && R.root && !R.ride && !R.trip && !R.ctl && !R.talk && !R.bathing && !R.undressed && !R.gest && R.state === "stay" &&
        ["tv", "idle", "park", "visit"].indexOf(R.act) >= 0;
    }).slice(0, 40).sort(function () { return Math.random() - 0.5; }).slice(0, want).forEach(function (R) {
      R.ferryNext = true; try { P.begin(R, "outing", false); } catch (e) {}
    });
  }

  /* ---------------- the crossing ---------------- */
  function depart() {
    var to = F.side === "c" ? "i" : "c";
    F.state = "sail"; F.from = F.x; F.to = dockX(to); F.dest = to; F.prog = 0; F.T = Math.abs(F.to - F.from) / SPEED + 10;
    if (near(160) && LVS.Audio && LVS.Audio.horn) LVS.Audio.horn();
    if (st.player.ferry || (st.player.inVehicle && st.player.inVehicle.onFerry)) toast("⛴ All aboard — sailing for " + place(to) + " (about " + Math.round(F.T) + " s)");
  }
  function arrive() {
    F.state = "dock"; F.side = F.dest; F.x = F.to; F.wait = DOCK;
    root.position.x = F.x; root.updateMatrixWorld(true);        // the ramps and slots, where she's tied up now
    releaseCars(); decoOff(); residentsOff();
    if (st.player.ferry) toast("⛴ " + place(F.side) + " — walk off over the ramp");
    if (F.side === "i") nudge();
    spawnDeco();
  }

  function update(dt) {
    if (!st || !root) return;
    measure();
    F.t += dt;
    if (F.state === "dock") {
      F.wait -= dt; F.speed = 0;
      if (F.side === "c") boardResidents();
      if (F.wait <= 0) depart();
    } else if (F.state === "helm") {
      if (!st.player.ferry) { F.state = "sail"; F.from = F.x; F.dest = F.speed >= 0 ? "i" : "c"; F.to = dockX(F.dest); F.prog = 0; F.T = Math.abs(F.to - F.from) / SPEED + 6; }   // you went over the side
      F.speed += ((F.throttle || 0) * 8 - F.speed) * Math.min(1, dt * 0.6);       // a heavy boat: slow to answer
      F.x += F.speed * dt;
      var lo = dockX("c"), hi = dockX("i");
      if (F.x < lo) { F.x = lo; F.speed = 0; F.ahead = 1; } else if (F.x > hi) { F.x = hi; F.speed = 0; F.ahead = -1; }   // at a dock: the other shore is ahead now
    } else {
      F.prog += dt / F.T;
      F.x = F.from + (F.to - F.from) * ease(F.prog);
      F.speed = (F.to - F.from) * dEase(F.prog) / F.T;
      if (F.prog >= 1) arrive();
    }
    // the swell: heave, roll and pitch (less at the pier, against the fenders)
    var calm = F.state === "dock" ? 0.35 : 1;
    F.y = Math.sin(F.t * 0.9) * 0.08 * calm;
    root.position.set(F.x, F.y, Z);
    root.rotation.set(Math.sin(F.t * 0.63) * 0.02 * calm, 0, Math.sin(F.t * 0.47 + 1) * 0.007 * calm);
    root.updateMatrixWorld(true);
    uInv.value.copy(root.matrixWorld).invert();
    wantModel();
    stepGates(dt);
    if (skipper && skipper.mixer) skipper.mixer.update(dt);
    if (!st.player.ferry) st.player.climbing = false;
    if (wheelM) wheelM.userData.spin.rotation.z = F.state === "helm" ? (F.throttle || 0) * -0.8 : Math.sin(F.t * 0.4) * 0.15;     // the wheel turns a little
    // the wake behind her, longer the faster she goes
    if (wake) {
      var sp = Math.abs(F.speed), dir = F.speed >= 0 ? 1 : -1, L = 6 + sp * 7;
      wake.material.opacity = Math.min(0.75, sp / 6);
      wake.visible = sp > 0.2;
      wake.scale.set(L, 14, 1); wake.position.set(F.x - dir * (HALF + L / 2 - 2), 0.06, Z);
      wake.rotation.z = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    }
    var p = st.player;
    if (p.inVehicle && p.ferry) p.ferry = null;
    if (!p.ferry && !p.inVehicle) { var bc = LVS.State.$("btn-car"); if (bc && bc.textContent.indexOf("⚓") === 0) bc.textContent = "🚗 ENTER VEHICLE"; }
    // your car aboard, or driving up to the ramp while she's in
    st.cars.forEach(function (c) { if (c.onFerry) placeCar(c, dt); });
    var car = p.inVehicle;
    if (car && !car.onFerry && docked() && (!gates.length || gateOpen(F.side) > 0.85)) {
      var m = car.mesh.position;
      if (Math.abs(m.z - Z) < PW && ((F.side === "c" && m.x > CP.x1 - 7 && m.x <= CP.x1 + 1) || (F.side === "i" && m.x < IP.x0 + 7 && m.x >= IP.x0 - 1))) boardCar(car);
    }
    stepDeco(dt);
    stepResidents(dt);
  }

  function init(st0) {
    st = st0; scene = st.scene;
    F.x = dockX("c"); F.side = "c"; F.state = "dock"; F.wait = DOCK;
    root = new THREE.Group(); root.name = "ferry"; scene.add(root);
    wake = makeWake(); scene.add(wake);
    buildPiers();
  }

  return {
    init: init, update: update, pierY: pierY, climbClip: climbClip, gateOpen: gateOpen, boardSpot: boardSpot, hull: hull, board: board, walk: walk, stepOut: stepOut, helm: helm, atHelm: function () { return F.state === "helm"; },
    enqueue: enqueue, unqueue: unqueue, ready: function () { return !!root; },
    state: function () { return { x: F.x, z: Z, state: F.state, side: F.side, wait: F.wait, prog: F.prog, speed: F.speed, model: !!model, riders: riders.length, queue: queue.length, deco: deco.length, island: IP }; },
    // the ghat on the city side, for people walking there (js/06d-population.js)
    ghat: function () { return { x: CP.x0 - 6, z: Z }; },
    FARE: FARE, CAR_FARE: CAR_FARE, Z: Z,
    _f: F, _depart: depart
  };
})();
