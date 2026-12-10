import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: mode === "singlefile" ? [react(), viteSingleFile()] : [react()],
  build: {
    outDir: mode === "singlefile" ? "dist-singlefile" : "dist",
    sourcemap: mode !== "singlefile"
  }
}));
