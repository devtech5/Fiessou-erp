import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Une nouvelle version attend la fermeture de l'application : jamais de rechargement en pleine vente.
      registerType: "prompt",
      workbox: { globPatterns: ["**/*.{js,css,html,wasm,woff2,png,svg}"], navigateFallbackDenylist: [/^\/api\//] },
      manifest: {
        name: "Fiessou",
        short_name: "Fiessou",
        description: "Votre commerce, même sans Internet",
        lang: "fr",
        display: "standalone",
        background_color: "#0e5e6b",
        theme_color: "#0e5e6b",
        icons: [
          { src: "/icone-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icone-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icone-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@sqlite.org/sqlite-wasm"] },
  server: { proxy: { "/api": "http://localhost:3100" } },
});
