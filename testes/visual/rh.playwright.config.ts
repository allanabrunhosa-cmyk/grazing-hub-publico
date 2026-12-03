import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";
import base from "./playwright.config";
const raiz = resolve(__dirname, "../..");
// GRAZING_CANAL_NAVEGADOR=msedge permite rodar em máquina sem o Chromium do Playwright; o CI usa o padrão.
const canal = process.env.GRAZING_CANAL_NAVEGADOR;
export default defineConfig({
  ...base, testMatch: ["rh.spec.ts"],
  outputDir: resolve(raiz, ".tmp/rh/contratos"),
  reporter: [["list"], ["json", { outputFile: resolve(raiz, ".tmp/rh/contratos.json") }]],
  use: { ...base.use, baseURL: "http://127.0.0.1:4466", ...(canal ? { channel: canal } : {}) },
  webServer: {
    command: `"${process.execPath}" "${resolve(raiz, "node_modules/vite/bin/vite.js")}" --config testes/visual/rh.vite.config.mts`,
    cwd: raiz, url: "http://127.0.0.1:4466/rh.html", reuseExistingServer: false,
    timeout: 90000, stdout: "ignore", stderr: "pipe",
  },
});
