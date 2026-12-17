import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: { navigateFallbackDenylist: [/^\/api\//, /^\/health$/], runtimeCaching: [] },
      includeAssets: ["icon-192.png", "icon-512.png"],
      manifest: {
        name: "La Profumoteca Sync",
        short_name: "LP Sync",
        description: "Shopify → Klara Buchhaltungsabgleich",
        theme_color: "#064e3b",
        background_color: "#ecfdf5",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "icon-192.png",
            sizes: "192x192",
            type: "image/png"
          },
          {
            src: "icon-512.png",
            sizes: "512x512",
            type: "image/png"
          }
        ]
      }
    })
  ]
});
