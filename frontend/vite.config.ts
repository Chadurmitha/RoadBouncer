import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  envDir: "..",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "data/roadbouncer_india_seed.json"],
      manifest: {
        name: "RoadBouncer – India-wide Smart Road Safety & Intelligence",
        short_name: "RoadBouncer",
        description:
          "Detect. Protect. Improve. India-wide driver safety alerts and road-condition intelligence.",
        theme_color: "#0f172a",
        background_color: "#f8fafc",
        display: "standalone",
        orientation: "any",
        start_url: "/",
        icons: [
          {
            src: "/favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        globPatterns: ["**/*.{js,css,html,svg,json}"],
        runtimeCaching: [
          {
            urlPattern: /\/data\/roadbouncer_india_seed\.json$/,
            handler: "CacheFirst",
            options: {
              cacheName: "roadbouncer-india-seed",
              expiration: {
                maxEntries: 5,
                maxAgeSeconds: 60 * 60 * 24 * 14,
              },
            },
          },
        ],
      },
    }),
  ],
});
