import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
const caminho = (arquivo: string) => fileURLToPath(new URL(arquivo, import.meta.url));
export default defineConfig({
  root: caminho("./"),
  cacheDir: caminho("../../node_modules/.cache/vite-receita-pedidos"),
  optimizeDeps: { entries: [caminho("./receita-pedidos.html")] },
  plugins: [{ name: "receita-pedidos-isolada", enforce: "pre", transform(fonte, id) {
    if (!id.replaceAll("\\", "/").endsWith("/src/app/globals.css")) return;
    return fonte.replace('@import "tailwindcss";', '@import "tailwindcss" source(none);').replace('@import "shadcn/tailwind.css";', '@import "shadcn/tailwind.css";\n@source "../components";\n@source "./(protegido)/configuracoes";\n@source "./(protegido)/vendas/pedidos/pagamento-operacional-pedido.tsx";\n@source "../../testes/visual/receita-pedidos.tsx";');
  } }],
  resolve: { alias: [
    { find: "./actions", replacement: caminho("./receita-pedidos-acoes.ts") },
    { find: "next/navigation", replacement: caminho("./navegacao-simulada.tsx") },
    { find: "@", replacement: caminho("../../src") },
  ] },
  css: { postcss: caminho("../../") },
  server: { host: "127.0.0.1", port: 4291, strictPort: true },
});
