import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

const raiz = resolve(__dirname, "../..");
const evidencia = resolve(raiz, ".tmp/cancelar-orcamento/visual");
if (process.argv.some(a => a.startsWith("-u") || a.startsWith("--update") || a === "--ignore-snapshots")) throw new Error("Esta suíte registra evidências consultivas; não atualiza referências.");
export default defineConfig({
  testDir: __dirname,
  testMatch: "cancelar-orcamento.spec.ts",
  workers: 1,
  retries: 0,
  timeout: 45_000,
  outputDir: resolve(evidencia, "resultados"),
  reporter: [["list"], ["json", { outputFile: resolve(evidencia, "resultados.json") }]],
  use: { browserName: "chromium", ...(process.env.GRAZING_VISUAL_NAVEGADOR_LOCAL ? { channel: process.env.GRAZING_VISUAL_NAVEGADOR_LOCAL } : {}), baseURL: "http://127.0.0.1:4245", locale: "pt-BR", timezoneId: "America/Sao_Paulo", deviceScaleFactor: 1, actionTimeout: 8_000, reducedMotion: "reduce", serviceWorkers: "block", trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [320, 390, 768, 1440].flatMap(largura => ["claro", "escuro"].map(tema => ({ name: `orcamento-${largura}-${tema}`, metadata: { largura, tema }, use: { viewport: { width: largura, height: 900 }, colorScheme: tema === "escuro" ? "dark" as const : "light" as const } }))),
  webServer: { command: `"${process.execPath}" node_modules/vite/bin/vite.js --config testes/visual/gestor.vite.config.mts`, cwd: raiz, url: "http://127.0.0.1:4245/gestor.html", reuseExistingServer: true, timeout: 90_000, stdout: "ignore", stderr: "pipe" },
});
