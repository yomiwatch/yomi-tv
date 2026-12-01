/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import solid from "vite-plugin-solid";
import pkg from "./package.json" with { type: "json" };

/**
 * The packaged Tizen app (`vite build --mode tizen`, see scripts/package-tizen.mjs) loads from file://, where
 * module scripts and `crossorigin` are not safe: one classic script (IIFE, the player chunk inlined), run with
 * `defer` like a module would, and Samsung's webapis.js (screensaver) before it.
 */
function tizenHtml(): Plugin {
  return {
    name: "yomi-tizen-html",
    apply: "build",
    enforce: "post",
    transformIndexHtml(html) {
      return html
        .replace(/<script type="module" crossorigin /g, "<script defer ")
        .replace(/ crossorigin(?=[ >])/g, "")
        .replace("<title>", '<script src="$WEBAPIS/webapis/webapis.js"></script>\n    <title>');
    },
  };
}

export default defineConfig(({ mode }) => {
  const tizen = mode === "tizen";
  return {
    plugins: tizen ? [solid(), tizenHtml()] : [solid()],
    base: "./",
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    build: tizen
      ? {
          outDir: "build/tizen/www",
          emptyOutDir: true,
          // Tizen 6.5 (2022 TVs) runs Chromium 85; older Tizen lacks flexbox gap, which the layout needs.
          target: "chrome85",
          cssTarget: "chrome85",
          assetsInlineLimit: 0,
          modulePreload: false,
          cssCodeSplit: false,
          rollupOptions: {
            output: {
              format: "iife",
              inlineDynamicImports: true,
              // Samsung allows only letters, digits, spaces and "_" in package file names.
              hashCharacters: "hex",
              entryFileNames: "assets/index_[hash].js",
              assetFileNames: "assets/[hash][extname]",
            },
          },
        }
      : {
          target: "es2020",
          assetsInlineLimit: 0,
          modulePreload: { polyfill: false },
        },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: ["./src/test-setup.ts"],
      // Agent worktrees live under .claude/worktrees; never collect their tests.
      exclude: ["**/node_modules/**", "**/dist/**", ".claude/**", "tools/**", "build/**"],
    },
  };
});
