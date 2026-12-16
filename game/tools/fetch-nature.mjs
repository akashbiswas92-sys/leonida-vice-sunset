/* One-off: fetch the CC0 nature scans from Poly Haven (polyhaven.com) into assets/nature/.
   Textures: 1k JPG colour + OpenGL normal. Models: the 1k glTF, simplified to a game-sized
   triangle count, textures shrunk, packed as one .glb each (the build compresses them further).
   Run from game/: node tools/fetch-nature.mjs */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { weld, simplify, prune, dedup, textureCompress } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import { execFileSync } from "node:child_process";

const OUT = "assets/nature";
const TEX = ["forest_floor", "rock_face_03", "leafy_grass", "damp_beach_sand", "palm_bark", "bark_brown_02", "coast_sand_rocks_02"];
// model: [how much of its triangles to keep, how far the simplified surface may stray]
const MODELS = {};          // e.g. { rock_07: [0.25, 0.004] } (none in use: the rocks, palms and ferns are built in js/03g-islandlife.js)

async function get(url) {
  for (let k = 0; k < 4; k++) {
    try { return execFileSync("curl", ["-sfL", "--max-time", "120", url], { maxBuffer: 1 << 28 }); }   // curl: it goes through the HTTPS proxy
    catch (e) { if (k === 3) throw e; await new Promise((r) => setTimeout(r, 1500 * (k + 1))); }
  }
}
const json = async (url) => JSON.parse((await get(url)).toString());

fs.mkdirSync(OUT, { recursive: true });
for (const id of TEX) {
  const f = await json("https://api.polyhaven.com/files/" + id);
  for (const [key, name] of [["Diffuse", "diff"], ["nor_gl", "nor"]]) {
    const dst = path.join(OUT, id + "_" + name + ".jpg");
    if (fs.existsSync(dst)) continue;
    const buf = await get(f[key]["1k"].jpg.url);
    await sharp(buf).resize(1024, 1024).jpeg({ quality: 82 }).toFile(dst);
    console.log("tex", dst);
  }
}

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [id, [ratio, err]] of Object.entries(MODELS)) {
  const dst = path.join(OUT, id + ".glb");
  if (fs.existsSync(dst)) continue;
  const f = await json("https://api.polyhaven.com/files/" + id);
  const g = f.gltf["1k"].gltf, tmp = path.join(OUT, "_" + id);
  fs.mkdirSync(tmp, { recursive: true });
  const main = path.join(tmp, path.basename(new URL(g.url).pathname));
  fs.writeFileSync(main, await get(g.url));
  for (const [rel, inc] of Object.entries(g.include || {})) {
    const p = path.join(tmp, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, await get(inc.url));
  }
  const doc = await io.read(main);
  const steps = [dedup(), weld()];
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: err }));
  steps.push(prune(), textureCompress({ encoder: sharp, targetFormat: "jpeg", resize: [512, 512], quality: 82 }));
  await doc.transform(...steps);
  fs.writeFileSync(dst, await io.writeBinary(doc));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("model", dst, Math.round(fs.statSync(dst).size / 1024) + " KB");
}
