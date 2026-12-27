import { defineConfig } from "vite";

export default defineConfig({
  // Relative addresses, so that the app works in any folder of any static host.
  base: "./",
  build: {
    target: "es2023",
    // The page uses new CSS such as light-dark(). Keep it as it is written.
    cssTarget: "esnext",
    // The example has a file of its own, which the page gets later.
    chunkSizeWarningLimit: 3000,
  },
});
