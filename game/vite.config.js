import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";

/* The models, textures and the service worker are fetched by path at run
   time ("assets/…", "sw.js"), so they are copied into the build as they are. */
function copyStatic() {
  return {
    name: "lvs-copy-static",
    apply: "build",
    closeBundle() {
      const out = path.resolve("dist");
      fs.cpSync(path.resolve("assets"), path.join(out, "assets"), { recursive: true });
      fs.copyFileSync(path.resolve("sw.js"), path.join(out, "sw.js"));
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
