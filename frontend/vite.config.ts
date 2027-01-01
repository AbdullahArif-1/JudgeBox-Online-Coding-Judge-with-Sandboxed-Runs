import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: "judgebox-live-entry",
      transformIndexHtml: {
        order: "pre",
        handler: (html) =>
          mode !== "prototype"
            ? html.replace("/src/main.tsx", "/src/live.tsx")
            : html,
      },
    },
  ],
  build: { chunkSizeWarningLimit: 2500 },
}));
