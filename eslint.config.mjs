import Module from "node:module";
import { defineConfig, globalIgnores } from "eslint/config";

// O projeto compila com TypeScript 7, que ainda não expõe a API JavaScript do
// compilador. O typescript-eslint (via eslint-config-next) depende dessa API e
// recusa a versão 7, então o lint a recebe do alias `typescript-6`.
// Remover quando o typescript-eslint aceitar a versão instalada em `typescript`.
const resolverOriginal = Module._resolveFilename;
Module._resolveFilename = function (pedido, ...resto) {
  const redirecionado =
    pedido === "typescript" || pedido.startsWith("typescript/")
      ? pedido.replace(/^typescript/, "typescript-6")
      : pedido;
  return resolverOriginal.call(this, redirecionado, ...resto);
};

// Importação dinâmica: precisa ocorrer depois do redirecionamento acima.
const { default: nextVitals } = await import("eslint-config-next/core-web-vitals");
const { default: nextTs } = await import("eslint-config-next/typescript");

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Auditorias privadas, provas externas e caches locais não são código publicado.
    ".tmp/**",
    ".tmp-*",
    // Arquivos minificados de terceiros são distribuídos sem edição no projeto.
    "public/browser-print/*.min.js",
  ]),
]);

export default eslintConfig;
