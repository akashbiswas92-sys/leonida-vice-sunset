/* MODULE 6: AMBIENT PEDESTRIANS — realism pass: rounded torsos, heads with hair,
   articulated legs with a walk cycle, cast shadows. Shared geometries, low poly. */
LVS.Pedestrians = (function () {
  function build(scene, st) {
    st.peds = [];
    var torsoGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.62, 8);
    var headGeo = new THREE.SphereGeometry(0.13, 10, 8);
    var hairGeo = new THREE.SphereGeometry(0.135, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    var legGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.78, 6);
    var armGeo = new THREE.CylinderGeometry(0.04, 0.035, 0.58, 6);

    var skinMats = [0xf1c29b, 0xc98e63, 0x8d5a3b, 0xf4d4b8].map(function (c) {
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
    });
    var hairMats = [0x201418, 0x3a2416, 0x58361c, 0x11131c].map(function (c) {
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 });
    });
    var topMats = [0xd84f85, 0x3bb9d6, 0xdeae45, 0x7fcf3f, 0xa368d8, 0xf0ede4].map(function (c) {
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 });
    });
    var legMats = [0x2a2d3f, 0x5a6475, 0xcbbf9f, 0x403048].map(function (c) {
      return new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
    });

    for (var i = 0; i < 12; i++) {
      var g = new THREE.Group();
      var skin = skinMats[i % skinMats.length];
      var legMat = legMats[i % legMats.length];

      var torso = new THREE.Mesh(torsoGeo, topMats[i % topMats.length]);
      torso.position.y = 1.12; torso.castShadow = true; g.add(torso);

      var head = new THREE.Mesh(headGeo, skin);
      head.position.y = 1.58; head.castShadow = true; g.add(head);
      var hair = new THREE.Mesh(hairGeo, hairMats[i % hairMats.length]);
      hair.position.y = 1.60; g.add(hair);

      var legL = new THREE.Mesh(legGeo, legMat);
      legL.position.set(0.085, 0.41, 0); legL.castShadow = true; g.add(legL);
      var legR = new THREE.Mesh(legGeo, legMat);
      legR.position.set(-0.085, 0.41, 0); legR.castShadow = true; g.add(legR);

      var armL = new THREE.Mesh(armGeo, skin);
      armL.position.set(0.23, 1.12, 0); g.add(armL);
      var armR = new THREE.Mesh(armGeo, skin);
      armR.position.set(-0.23, 1.12, 0); g.add(armR);

      var side = i % 2 === 0 ? -12.2 : 12.2;
      var dir = i % 2 === 0 ? 1 : -1;
      g.position.set(side, 0.22, -130 + i * 24);
      g.rotation.y = dir > 0 ? 0 : Math.PI;
      scene.add(g);
      st.peds.push({
        mesh: g, dir: dir, spd: 1.4 + (i % 3) * 0.4,
        legL: legL, legR: legR, armL: armL, armR: armR,
        phase: i * 1.7
      });
    }
  }

  function update(dt, st) {
    for (var i = 0; i < st.peds.length; i++) {
      var p = st.peds[i];
      p.mesh.position.z += p.dir * p.spd * dt;
      if (p.mesh.position.z > 160) p.mesh.position.z = -160;
      if (p.mesh.position.z < -160) p.mesh.position.z = 160;
      // walk cycle: swing legs/arms from the hip/shoulder, light bob
      var s = Math.sin(st.elapsed * p.spd * 4.2 + p.phase) * 0.45;
      p.legL.rotation.x = s; p.legR.rotation.x = -s;
      p.legL.position.z = Math.sin(s) * 0.12; p.legR.position.z = -Math.sin(s) * 0.12;
      p.armL.rotation.x = -s * 0.7; p.armR.rotation.x = s * 0.7;
      p.mesh.position.y = 0.22 + Math.abs(Math.cos(st.elapsed * p.spd * 4.2 + p.phase)) * 0.025;
    }
  }

  return { build: build, update: update };
})();
