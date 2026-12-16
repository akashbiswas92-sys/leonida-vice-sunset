/* One-off: the vegetation models (palms, woodland, tropical trees, grasses, sod) made light enough to
   plant by the thousand. These low-poly models have texture seams nearly everywhere, so cutting
   their triangles while keeping UVs is impossible, and cutting them anyway tears the texture. Instead
   each vertex takes its colour from the texture (COLOR_0), vertices at the same spot are joined, and
   the mesh is simplified with that colour as a guide. No textures left: small files, and the plants
   keep their low-poly look. Each output has a near mesh ("near") and, for the trees, a far one ("far").
   Run from game/: node tools/prepare-veg.mjs <dir with palm.glb, coconut.glb, ...>
   Output: assets/veg/<name>.glb */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const SRC = process.argv[2];
const OUT = "assets/veg";
// name: [near triangles, far triangles]
const TARGET = { palm: [3000, 450], coconut: [3200, 500], woodland: [5200, 1000], tropical: [4600, 900], meadow: [1400, 0], grass: [900, 0], sod: [300, 0] };

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(OUT, { recursive: true });
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

async function texel(tex) {
  const { data, info } = await sharp(Buffer.from(tex.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return (u, v) => {
    u -= Math.floor(u); v -= Math.floor(v);
    const x = Math.min(info.width - 1, Math.floor(u * info.width)), y = Math.min(info.height - 1, Math.floor(v * info.height)), o = (y * info.width + x) * 3;
    return [lin(data[o] / 255), lin(data[o + 1] / 255), lin(data[o + 2] / 255)];
  };
}
function cut(idx, pos, col, tris) {
  const want = Math.min(idx.length, tris * 3);
  if (want >= idx.length) return idx;
  let best = idx;
  for (const err of [0.03, 0.08, 0.2, 0.5]) {
    const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, col, 3, [0.6, 0.6, 0.6], null, want, err);
    best = out;
    if (out.length <= want * 1.15) break;
  }
  return best;
}

for (const [name, [nearT, farT]] of Object.entries(TARGET)) {
  const doc = await io.read(path.join(SRC, name + ".glb"));
  const root = doc.getRoot(), scene = root.listScenes()[0], buf = root.listBuffers()[0];
  const nearMesh = doc.createMesh("near"), farMesh = farT ? doc.createMesh("far") : null;
  const srcNodes = []; scene.traverse((n) => { if (n.getMesh()) srcNodes.push(n); });
  const total = srcNodes.reduce((s, n) => s + n.getMesh().listPrimitives().reduce((a, p) => a + p.getIndices().getCount() / 3, 0), 0);
  const out = doc.createMaterial(name).setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.85).setMetallicFactor(0).setDoubleSided(true);
  for (const node of srcNodes) {
    const M = node.getWorldMatrix();
    for (const p of node.getMesh().listPrimitives()) {
      const mat = p.getMaterial(), bt = mat && mat.getBaseColorTexture(), f = mat ? mat.getBaseColorFactor() : [1, 1, 1, 1];
      const sample = bt ? await texel(bt) : null;
      const P = p.getAttribute("POSITION").getArray(), UVa = p.getAttribute("TEXCOORD_0"), UV = UVa ? UVa.getArray() : null, I = p.getIndices().getArray();
      // join vertices at the same spot (in the scene's frame), averaging their colours
      const key = new Map(), pos = [], acc = [], remap = new Uint32Array(P.length / 3);
      for (let i = 0; i < P.length / 3; i++) {
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        const wx = M[0] * x + M[4] * y + M[8] * z + M[12], wy = M[1] * x + M[5] * y + M[9] * z + M[13], wz = M[2] * x + M[6] * y + M[10] * z + M[14];
        const k = Math.round(wx * 2e4) + "," + Math.round(wy * 2e4) + "," + Math.round(wz * 2e4);
        let j = key.get(k);
        if (j === undefined) { j = pos.length / 3; key.set(k, j); pos.push(wx, wy, wz); acc.push(0, 0, 0, 0); }
        const c = sample && UV ? sample(UV[i * 2], UV[i * 2 + 1]) : [1, 1, 1];
        acc[j * 4] += c[0]; acc[j * 4 + 1] += c[1]; acc[j * 4 + 2] += c[2]; acc[j * 4 + 3]++;
        remap[i] = j;
      }
      const n = pos.length / 3, col = new Float32Array(n * 3);
      for (let j = 0; j < n; j++) for (let c = 0; c < 3; c++) col[j * 3 + c] = acc[j * 4 + c] / acc[j * 4 + 3] * f[c];
      const idx = new Uint32Array(I.length); for (let i = 0; i < I.length; i++) idx[i] = remap[I[i]];
      const posA = new Float32Array(pos), share = (I.length / 3) / total;
      const pa = doc.createAccessor().setType("VEC3").setArray(posA).setBuffer(buf), ca = doc.createAccessor().setType("VEC3").setArray(col).setBuffer(buf);
      const add = (mesh, tris) => {
        const ni = cut(idx, posA, col, Math.max(24, Math.round(tris * share)));
        mesh.addPrimitive(doc.createPrimitive().setAttribute("POSITION", pa).setAttribute("COLOR_0", ca)
          .setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(ni)).setBuffer(buf)).setMaterial(out));
        return ni.length / 3;
      };
      const a = add(nearMesh, nearT), b = farMesh ? add(farMesh, farT) : 0;
      console.log(name, Math.round(I.length / 3), "tris,", n, "joined verts ->", a, b ? "/ far " + b : "");
    }
  }
  scene.listChildren().forEach((c) => scene.removeChild(c));
  root.listNodes().forEach((nd) => nd.dispose());
  scene.addChild(doc.createNode("near").setMesh(nearMesh));
  if (farMesh) scene.addChild(doc.createNode("far").setMesh(farMesh));
  root.listMeshes().forEach((m) => { if (m !== nearMesh && m !== farMesh) m.dispose(); });
  root.listMaterials().forEach((m) => { if (m !== out) m.dispose(); });
  root.listTextures().forEach((t) => t.dispose());
  await doc.transform(prune());
  const dst = path.join(OUT, name + ".glb");
  fs.writeFileSync(dst, await io.writeBinary(doc));
  console.log("wrote", dst, Math.round(fs.statSync(dst).size / 1024) + " KB");
}
