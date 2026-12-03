import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import configuracao from "./vite.config.mjs";

// Prévia isolada do RH: ações de servidor e chamadas de rede são simuladas; não há banco nem sessão.
export default defineConfig({
  ...configuracao,
  resolve: { alias: [
    { find: /^(\.\.\/)+actions$/, replacement: fileURLToPath(new URL("./rh-acoes.ts", import.meta.url)) },
    ...configuracao.resolve!.alias as { find: string; replacement: string }[],
  ] },
  server: { host: "127.0.0.1", port: 4466, strictPort: true },
});
