import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { VitePWA } from "vite-plugin-pwa";

// La versione di package.json, mostrata in fondo alle Impostazioni
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as { version: string };

// Su GitHub Pages l'app vive sotto /<nome-repo>/: la workflow passa BASE_PATH
const base = process.env.BASE_PATH ?? "/";

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "apple-touch-icon-180x180.png", "icon.svg"],
      manifest: {
        name: "Tankōbon",
        short_name: "Tankōbon",
        description: "Il mio reader di manga",
        lang: "it",
        theme_color: "#141518",
        background_color: "#141518",
        display: "standalone",
        orientation: "portrait",
        start_url: base,
        scope: base,
        icons: [
          { src: "pwa-64x64.png", sizes: "64x64", type: "image/png" },
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
        // hls.js serve solo al player dei video, che senza rete non funziona comunque: si scarica quando serve
        globIgnores: ["**/hls*.js"],
        // Le pagine dei capitoli scaricati stanno in una cache separata ("mw-pages"), gestita dall'app
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: "happy-dom",
  },
});
