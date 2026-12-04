import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
const caminho = (p: string) => fileURLToPath(new URL(p, import.meta.url));
// Prévia isolada: a ação de gerar é simulada; não lê o site, não grava arquivo nem toca no banco.
export default defineConfig({ root: caminho("./"), cacheDir: caminho("../../node_modules/.cache/vite-feed-chatgpt"), optimizeDeps: { entries: ["feed-chatgpt.html"] }, resolve: { alias: [
  { find: /^\.\/actions$/, replacement: caminho("./feed-chatgpt-acoes.ts") },
  { find: "next/navigation", replacement: caminho("./navegacao-simulada.tsx") },
  { find: "next/link", replacement: caminho("./navegacao-simulada.tsx") },
  { find: "@", replacement: caminho("../../src") },
] }, css: { postcss: caminho("../../") }, server: { host: "127.0.0.1", port: 4473, strictPort: true } });
