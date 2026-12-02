import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { defineConfig, type Plugin } from "vite";

/** Project site: https://lgy8687.github.io/tool-inkboard/ */
const pagesBase = "/tool-inkboard/";

/**
 * GitHub Pages has no rewrite rules. A copy of the built index as 404.html
 * is what Pages serves for any path without a file, so a reload still boots
 * the app instead of the host 404. Asset URLs stay absolute under pagesBase.
 */
function githubPagesSpaFallback(): Plugin {
  let outDir = "";
  return {
    name: "github-pages-spa-fallback",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      copyFileSync(join(outDir, "index.html"), join(outDir, "404.html"));
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Dev server stays at /. Production builds are published under /tool-inkboard/.
  base: mode === "production" ? pagesBase : "/",
  plugins: [react(), tailwindcss(), githubPagesSpaFallback()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4317,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4317,
    strictPort: true,
  },
}));
