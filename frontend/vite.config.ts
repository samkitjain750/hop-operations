import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules")) {
            if (id.includes("recharts") || id.includes("d3-")) return "charts";
            if (id.includes("framer-motion")) return "motion";
            if (id.includes("react-dom") || id.includes("react-router")) return "react-vendor";
            return "vendor";
          }
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 3022,
    /** Fail fast if another process is bound to 3022 (avoids “wrong server” / confusing 404s). */
    strictPort: true,
    /** Listen on all local interfaces so `localhost`, `127.0.0.1`, and IPv6 clients all hit Vite. */
    host: true,
    proxy: {
      "/api": {
        target: "http://localhost:3023",
        changeOrigin: true,
        secure: false,
        cookieDomainRewrite: "localhost",
      },
      "/socket.io": { target: "http://localhost:3023", ws: true },
      "/uploads": { target: "http://localhost:3023", changeOrigin: true },
      "/push-sw.js": {
        target: "http://localhost:3023",
        changeOrigin: true,
      },
    },
  },
});
