/* Leonida: Vice Sunset — the elevated corridor over the seafront road.
   Like the metro viaducts over Indian city roads: a pale concrete deck (a
   U-girder with parapet walls) on hammerhead piers standing in the road's
   centre divider, about ten metres up, so buses and trucks pass under it.
   The divider kerbs are painted in the black-and-yellow stripes of every
   Indian road median, and the deck carries a line of lamps.
   The piers are solid (colliders); the deck itself is out of reach.
   Builds itself once the city road is in (js/03-world.js). */
"use strict";
window.LVS = window.LVS || {};
LVS.Flyover = (function () {
  var built = false;
  var Y = 10.2, DW = 9.2, Z0 = -190, Z1 = 190;          // deck soffit height, deck width, ends

  function stripes(w, h, n, a, b) {
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var g = c.getContext("2d");
    for (var i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect(i * w / n, 0, w / n + 1, h); }
    // a little road grime along the bottom
    var gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, "rgba(40,36,30,0)"); gr.addColorStop(1, "rgba(40,36,30,0.45)");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  }

  function build(st) {
    if (built) return; built = true;
    var scene = st.scene, PH = LVS.Physics, refs = st.worldRefs || {};
    var g = new THREE.Group(); g.name = "flyover";
    var conc = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.85 });
    var tl = new THREE.TextureLoader();
    tl.load("assets/world/concrete_diff.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); t.colorSpace = THREE.SRGBColorSpace; conc.map = t; conc.color.set(0xeeeae2); conc.needsUpdate = true; });
    tl.load("assets/world/concrete_nor.jpg", function (t) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); conc.normalMap = t; conc.needsUpdate = true; });
    var L = Z1 - Z0, zc = (Z0 + Z1) / 2;
    // the deck: a slab with an underside, two parapet walls, a drip edge
    var slab = new THREE.Mesh(new THREE.BoxGeometry(DW, 1.1, L), conc); slab.position.set(0, Y + 0.55, zc); slab.castShadow = true; slab.receiveShadow = true; g.add(slab);
    [-1, 1].forEach(function (sd) {
      var wall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.5, L), conc); wall.position.set(sd * (DW / 2 - 0.17), Y + 1.85, zc); wall.castShadow = true; g.add(wall);
      var lip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, L), conc); lip.position.set(sd * (DW / 2 + 0.05), Y + 0.05, zc); g.add(lip);
      // the girder's sloping belly
      var belly = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.7, L), conc); belly.position.set(sd * 2.1, Y - 0.3, zc); belly.rotation.z = sd * 0.28; g.add(belly);
    });
    // piers: in the divider between the street lights and the crossings (every 20 m: z ≡ 10 or 30 mod 40)
    var colGeo = new THREE.BoxGeometry(1.25, 1, 1.6), capGeo = new THREE.CylinderGeometry(1, 1, 1, 4, 1);
    for (var z = -170; z <= 170; z += 20) {
      var col = new THREE.Mesh(colGeo, conc); col.scale.y = Y - 1.6; col.position.set(0, (Y - 1.6) / 2, z); col.castShadow = true; col.receiveShadow = true; g.add(col);
      // the hammerhead: wide at the top, tapering into the column
      var cap = new THREE.Mesh(capGeo, conc); cap.scale.set(DW * 0.55, 1.7, 1.25); cap.rotation.y = Math.PI / 4; cap.position.set(0, Y - 0.85, z);
      g.add(cap);
      var head = new THREE.Mesh(new THREE.BoxGeometry(DW - 1.2, 0.9, 1.9), conc); head.position.set(0, Y - 0.45, z); head.castShadow = true; g.add(head);
      PH.addBox(0, z, 1.4, 1.8);
    }
    // lamps along the deck's edge, light falling on the road below at night
    var poleMat = new THREE.MeshStandardMaterial({ color: 0x8c9096, roughness: 0.5, metalness: 0.5 });
    var lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffd68a, emissiveIntensity: 0.9 });
    for (var lz = Z0 + 20; lz < Z1; lz += 40) {
      [-1, 1].forEach(function (sd) {
        var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4, 6), poleMat); pole.position.set(sd * (DW / 2 - 0.17), Y + 4.6, lz); g.add(pole);
        var lamp = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.3), lampMat); lamp.position.set(sd * (DW / 2 - 0.6), Y + 6.55, lz); g.add(lamp);
      });
    }
    scene.add(g);
    // the centre divider painted in black-and-yellow stripes
    if (refs.divMat) {
      refs.divMat.map = stripes(256, 32, 8, "#f2c21b", "#1d1d1f"); refs.divMat.map.repeat.set(1, 1);
      refs.divMat.color.set(0xffffff); refs.divMat.needsUpdate = true;
    }
  }

  (function boot() {
    var st = LVS.State && LVS.State.state;
    if (st && st.scene && st.worldRefs && st.worldRefs.road && LVS.Physics) { try { build(st); } catch (e) { if (window.console) console.warn("Flyover:", e.message); } return; }
    setTimeout(boot, 700);
  })();

  return { build: build, height: function () { return Y; } };
})();
