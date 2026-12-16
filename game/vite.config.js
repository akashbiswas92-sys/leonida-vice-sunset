import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";
import { compressAssets } from "./tools/compress-assets.mjs";

/* The models, textures and the service worker are fetched by path at run
   time ("assets/…", "sw.js"), so they are copied into the build; the .glb
   models are compressed on the way (meshopt geometry, WebP textures). */
function copyStatic() {
  return {
    name: "lvs-copy-static",
    apply: "build",
    async closeBundle() {
      const out = path.resolve("dist");
      fs.cpSync(path.resolve("assets"), path.join(out, "assets"), { recursive: true });
      fs.copyFileSync(path.resolve("sw.js"), path.join(out, "sw.js"));
      if (!process.env.LVS_NO_COMPRESS) await compressAssets(path.join(out, "assets"));   // smaller models (tools/compress-assets.mjs)
    },
  };
}

export default defineConfig({
  base: "./",                       // works under /leonida-vice-sunset/ on GitHub Pages
  publicDir: false,
  build: { outDir: "dist", assetsDir: "bundle", emptyOutDir: true, sourcemap: true, chunkSizeWarningLimit: 4000 },
  server: { port: 8123 },
  plugins: [copyStatic()],
});
