import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative, so the build runs from any folder: a GitHub Pages project site, a subpath, a zip.
  base: "./",
  build: { target: "es2022" },
  test: { include: ["test/**/*.test.ts"], testTimeout: 60_000 },
});
