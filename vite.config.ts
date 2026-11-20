import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  plugins: [react(), cloudflare()],
  // フォントの小片を CSS に埋め込まない(CSS が巨大になるため)
  build: { assetsInlineLimit: 0 },
});
