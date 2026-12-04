import React from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/components/theme-provider";
import { FeedChatgpt } from "@/app/(protegido)/vendas/canais/chatgpt/feed-chatgpt-client";
import type { SituacaoFeedChatgpt } from "@/lib/feeds/chatgpt/armazenamento";
import "@/app/globals.css";

// Dados fictícios: loja e produtos inventados (example.test), sem catálogo real.
const parametros = new URLSearchParams(location.search);
const estado = parametros.get("estado") ?? "normal";
const linha = (id: number, titulo: string) => JSON.stringify({ item_id: String(id), title: titulo, description: "Descrição fictícia em texto puro.", url: `https://loja.example.test/produto/${id}/`, brand: "Grazing Table & Co.", seller_name: "Grazing Table & Co.", image_url: `https://loja.example.test/img/${id}.png`, availability: "in_stock", price: "139.00 BRL", target_countries: ["BR"], store_country: "BR" });
const excluidos = estado === "longo"
  ? Array.from({ length: 8 }, (_, i) => ({ id: String(900 + i), produtoId: "900", nome: `Sanduíches fictícios no mini brioche - 20 un — Sabor de nome bem comprido número ${i + 1} / Outro sabor de nome também comprido`, motivo: i % 2 ? "Variação sem opção definida (\"qualquer\")" : "Combinação de opções repetida em outra variação" }))
  : estado === "sem-fora" ? [] : [{ id: "301", produtoId: "301", nome: "Cartão fictício", motivo: "Sem descrição no site" }, { id: "402", produtoId: "400", nome: "Bolo fictício — Cenoura", motivo: "Sem preço maior que zero no site" }];
const geracao = { geradoEm: "2026-12-04T08:01:00.000Z", origem: "agenda" as const, autor: null, incluidos: 105, produtosSimples: 33, variacoes: 72, grupos: 17, excluidos, bytes: 15974, sha256: "0".repeat(64), duracaoMs: 10450, amostra: [linha(101, "Tábua fictícia para 2"), linha(201, "Bolo fictício — Chocolate"), linha(202, "Bolo fictício — Cenoura")] };
const situacao: SituacaoFeedChatgpt | null = estado === "vazio" || estado === "sem-config" ? null : {
  versao: 1, ultimaGeracao: geracao,
  ultimaTentativa: estado === "falha" ? { em: "2026-12-04T15:20:00.000Z", origem: "manual", autor: "Pessoa Fictícia", ok: false, erro: "O site recusou a leitura (HTTP 403). Pode ser a verificação de robôs da hospedagem: confira se o IP do servidor do HUB está liberado no site." } : { em: geracao.geradoEm, origem: "agenda", autor: null, ok: true },
};
const semConfig = estado === "sem-config";
createRoot(document.getElementById("root")!).render(<ThemeProvider attribute="class" defaultTheme={parametros.get("tema") === "escuro" ? "dark" : "light"}><div className="mx-auto max-w-6xl p-4 sm:p-6">
  <FeedChatgpt situacao={situacao} editar={!parametros.has("leitura")} endereco="https://hub.example.test/feeds/chatgpt/products.jsonl.gz" wooConfigurado={!semConfig} protegido={!semConfig} />
</div></ThemeProvider>);
