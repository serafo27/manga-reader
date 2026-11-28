import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Su GitHub Pages l'app vive sotto /<nome-repo>/: la workflow passa BASE_PATH
const base = process.env.BASE_PATH ?? "/";

export default defineConfig({
  base,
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
        theme_color: "#1B1F3B",
        background_color: "#1B1F3B",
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
        // Le pagine dei capitoli scaricati stanno in una cache separata ("mw-pages"), gestita dall'app
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: "happy-dom",
  },
});
