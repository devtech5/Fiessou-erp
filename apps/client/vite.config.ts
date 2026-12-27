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
        id: "/",
        name: "Fiessou",
        short_name: "Fiessou",
        description: "Votre entreprise ou votre commerce, même sans Internet",
        categories: ["business", "productivity"],
        lang: "fr",
        display: "standalone",
        background_color: "#0e5e6b",
        theme_color: "#0e5e6b",
        // Sans l'accès voulu, l'adresse mène à l'accueil.
        shortcuts: [
          { name: "Nouvelle vente", url: "/#vendre", icons: [{ src: "/icone-192.png", sizes: "192x192" }] },
          { name: "Bon de caisse", url: "/#demandes-nouvelle", icons: [{ src: "/icone-192.png", sizes: "192x192" }] },
        ],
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
