import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

import { centavosDoPreco, cortarTexto, decodificarEntidades, limparHtml, montarFeedChatgpt, precoFeed, type CatalogoWoo, type ProdutoWoo, type VariacaoWoo } from "@/lib/feeds/chatgpt/mapeamento";
import { validarArquivoFeedChatgpt, validarLinhaFeedChatgpt, validarLinhasFeedChatgpt } from "@/lib/feeds/chatgpt/validacao";
import { configuracaoWooDoAmbiente, lerCatalogoWoo } from "@/lib/feeds/chatgpt/woocommerce";
import { credencialBasicaConfere, credencialFeedDoAmbiente } from "@/lib/feeds/chatgpt/acesso";
import { empacotarFeedChatgpt, precisaGerarFeed, ultimoMarcoAgenda } from "@/lib/feeds/chatgpt/geracao";
import { salvarGeracaoFeedChatgpt, type SituacaoFeedChatgpt } from "@/lib/feeds/chatgpt/armazenamento";
import { middleware } from "@/middleware";

// Catálogo fictício: nomes, preços e URLs inventados (example.test), sem dados reais.
const LOJA = "https://loja.example.test";
const img = (n: string) => ({ src: `${LOJA}/img/${n}.png` });
const simples = (extra: Partial<ProdutoWoo> = {}): ProdutoWoo => ({
  id: 101, name: "Tábua Ficticia &amp; Queijos", type: "simple", status: "publish", permalink: `${LOJA}/produto/tabua/`,
  catalog_visibility: "visible", description: "<p><b>Tábua</b> para 2&nbsp;pessoas.</p><ul><li>Queijos</li><li>Frutas</li></ul>", short_description: "",
  price: "139", regular_price: "139", sale_price: "", on_sale: false, stock_status: "instock", images: [img("a"), img("b")], ...extra,
});
const variavel = (extra: Partial<ProdutoWoo> = {}): ProdutoWoo => ({ ...simples(), id: 200, name: "Mini Bolos Ficticios", type: "variable", permalink: `${LOJA}/produto/bolos/`, price: "45", regular_price: "", ...extra });
const variacao = (id: number, sabor: string, extra: Partial<VariacaoWoo> = {}): VariacaoWoo => ({
  id, status: "publish", permalink: `${LOJA}/produto/bolos/?attribute_pa_sabor=${id}`, description: "", price: "45", regular_price: "45", sale_price: "", on_sale: false,
  stock_status: "instock", image: img(`v${id}`), attributes: [{ name: "Sabor", option: sabor }], ...extra,
});
const catalogo = (produtos: ProdutoWoo[], variacoes: [number, VariacaoWoo[]][] = []): CatalogoWoo => ({ produtos, variacoes: new Map(variacoes) });

describe("limpeza de texto e preço no formato da spec", () => {
  it("tira HTML, decodifica entidades uma única vez e mantém blocos em linhas", () => {
    expect(limparHtml("<p><b>Tábua</b> para 2&nbsp;pessoas.</p><ul><li>Queijos</li><li>Frutas</li></ul><script>x()</script>[vc_row]"))
      .toBe("Tábua para 2 pessoas.\n• Queijos\n• Frutas");
    expect(decodificarEntidades("A &amp;lt; B &#8211; C &#x2014; &desconhecida;")).toBe("A &lt; B – C — &desconhecida;");
  });
  it("converte o preço do Woo em centavos sem ponto flutuante", () => {
    expect(["139", "12.9", "11.20", "0.005", "", "abc", "-5"].map(centavosDoPreco)).toEqual([13900, 1290, 1120, 1, null, null, null]);
    expect(precoFeed(1290)).toBe("12.90 BRL");
    expect(precoFeed(13900)).toBe("139.00 BRL");
  });
  it("corta o título no limite sem partir palavra", () => {
    const longo = "Sanduíche ".repeat(30).trim();
    const cortado = cortarTexto(longo, 150);
    expect([...cortado].length).toBeLessThanOrEqual(150);
    expect(cortado.endsWith("Sanduíche…")).toBe(true);
  });
});

describe("montagem do feed", () => {
  it("produto simples vira uma linha com os campos obrigatórios", () => {
    const { linhas, excluidos } = montarFeedChatgpt(catalogo([simples()]), { lojaUrl: LOJA });
    expect(excluidos).toEqual([]);
    expect(linhas).toEqual([{
      item_id: "101", title: "Tábua Ficticia & Queijos", description: "Tábua para 2 pessoas.\n• Queijos\n• Frutas", url: `${LOJA}/produto/tabua/`,
      brand: "Grazing Table & Co.", seller_name: "Grazing Table & Co.", image_url: `${LOJA}/img/a.png`, availability: "in_stock", price: "139.00 BRL",
      target_countries: ["BR"], store_country: "BR", additional_image_urls: [`${LOJA}/img/b.png`], seller_url: `${LOJA}/`,
    }]);
    expect(Object.keys(linhas[0]).slice(0, 9)).toEqual(["item_id", "title", "description", "url", "brand", "seller_name", "image_url", "availability", "price"]);
  });
  it("produto variável vira uma linha por variação, ligada ao pai", () => {
    const { linhas, excluidos } = montarFeedChatgpt(catalogo([variavel()], [[200, [variacao(201, "Chocolate"), variacao(202, "Cenoura", { price: "39.9", regular_price: "39.9", image: null })]]]));
    expect(excluidos).toEqual([]);
    expect(linhas.map(l => [l.item_id, l.group_id, l.title, l.price, l.variant_dict, l.listing_has_variations, l.image_url])).toEqual([
      ["201", "200", "Mini Bolos Ficticios — Chocolate", "45.00 BRL", { Sabor: "Chocolate" }, true, `${LOJA}/img/v201.png`],
      ["202", "200", "Mini Bolos Ficticios — Cenoura", "39.90 BRL", { Sabor: "Cenoura" }, true, `${LOJA}/img/a.png`],
    ]);
    expect(linhas[0].description).toBe("Tábua para 2 pessoas.\n• Queijos\n• Frutas");
    expect(linhas[0].url).toContain("attribute_pa_sabor=201");
  });
  it("não repete fotos da galeria nem a foto principal nas adicionais", () => {
    const { linhas } = montarFeedChatgpt(catalogo([simples({ images: [img("a"), img("b"), img("b"), img("a")] })]));
    expect([linhas[0].image_url, linhas[0].additional_image_urls]).toEqual([`${LOJA}/img/a.png`, [`${LOJA}/img/b.png`]]);
  });
  it("promoção vigente vira sale_price menor que price", () => {
    const { linhas } = montarFeedChatgpt(catalogo([simples({ price: "99", sale_price: "99", on_sale: true })]));
    expect([linhas[0].price, linhas[0].sale_price]).toEqual(["139.00 BRL", "99.00 BRL"]);
    expect(montarFeedChatgpt(catalogo([simples({ sale_price: "99", on_sale: false })])).linhas[0].sale_price).toBeUndefined();
  });
  it("devolve cada item de fora com o motivo", () => {
    const { linhas, excluidos } = montarFeedChatgpt(catalogo([
      simples({ id: 1, images: [] }), simples({ id: 2, price: "0", regular_price: "0" }), simples({ id: 3, description: "", short_description: "" }),
      simples({ id: 4, catalog_visibility: "hidden" }), simples({ id: 5, type: "grouped" }), simples({ id: 6, status: "draft" }),
      simples({ id: 7, description: "", short_description: "<p>Resumo curto</p>" }),
      variavel({ id: 8 }), variavel({ id: 9 }),
    ], [[8, []], [9, [variacao(91, "A", { status: "private" }), variacao(92, ""), variacao(93, "B", { price: "" }), variacao(94, "C"), variacao(95, "C")]]]));
    expect(excluidos.map(e => [e.id, e.motivo])).toEqual([
      ["1", "Sem imagem no site"], ["2", "Sem preço maior que zero no site"], ["3", "Sem descrição no site"],
      ["4", "Oculto no catálogo do site"], ["5", "Tipo de produto não enviado ao feed (grouped)"], ["6", "Não está publicado no site"],
      ["8", "Produto com variações, mas sem nenhuma variação cadastrada"],
      ["91", "Variação desativada no site"], ["92", "Variação sem opção definida (\"qualquer\")"], ["93", "Sem preço maior que zero no site"],
      ["95", "Combinação de opções repetida em outra variação"],
    ]);
    expect(linhas.map(l => l.item_id)).toEqual(["7", "94"]);
    expect(linhas[0].description).toBe("Resumo curto");
  });
});

describe("conferência contra a spec", () => {
  const boa = () => montarFeedChatgpt(catalogo([simples()]), { lojaUrl: LOJA }).linhas[0] as unknown as Record<string, unknown>;
  it("aceita a linha montada e aponta cada campo fora do formato", () => {
    expect(validarLinhaFeedChatgpt(boa())).toEqual([]);
    const ruim = { ...boa(), title: "", price: "139,00 BRL", availability: "disponivel", url: "/produto", target_countries: ["br"], description: "<p>x</p>", sale_price: "200.00 BRL" };
    expect(validarLinhaFeedChatgpt(ruim)).toEqual([
      "title ausente ou vazio", "description com HTML (precisa ser texto puro)", "url não é URL absoluta http(s)",
      "availability fora dos valores aceitos (disponivel)", "price fora do formato \"79.90 BRL\" (139,00 BRL)",
      "target_countries precisa ser lista de códigos ISO 3166-1 alfa-2 em maiúsculas",
    ]);
    expect(validarLinhaFeedChatgpt({ ...boa(), price: "10.00 USD" })).toContain("price em moeda diferente de BRL");
    expect(validarLinhaFeedChatgpt({ ...boa(), sale_price: "200.00 BRL" })).toContain("sale_price precisa ser maior que zero e menor que price");
    expect(validarLinhaFeedChatgpt({ ...boa(), brand: null })).toEqual(["brand ausente ou vazio", "brand é null (omitir o campo)"]);
  });
  it("exige grupo e variant_dict coerentes nas variações e item_id único", () => {
    const v = { ...boa(), item_id: "201", group_id: "200", listing_has_variations: true, variant_dict: { Sabor: "A" } };
    expect(validarLinhaFeedChatgpt({ ...v, group_id: "201" })).toContain("group_id precisa ser diferente de item_id");
    expect(validarLinhaFeedChatgpt({ ...v, variant_dict: { Sabor: "" } })).toContain("variant_dict com chave ou valor vazio");
    expect(validarLinhaFeedChatgpt({ ...boa(), variant_dict: { Sabor: "A" } })).toContain("variant_dict exige listing_has_variations=true");
    const problemas = validarLinhasFeedChatgpt([v, { ...v, item_id: "202" }, { ...v, item_id: "203", variant_dict: { Tamanho: "P" } }, { ...boa(), item_id: "201" }]);
    expect(problemas.map(p => [p.linha, p.erros])).toEqual([
      [2, ["combinação de variant_dict repetida no grupo"]],
      [3, ["variant_dict com opções diferentes das outras variações do grupo"]],
      [4, ["item_id repetido (também na linha 1)"]],
    ]);
  });
  it("lê o .jsonl.gz de volta: UTF-8, um objeto por linha", () => {
    const { gz, conferencia, linhas } = empacotarFeedChatgpt(catalogo([simples(), variavel()], [[200, [variacao(201, "Chocolate")]]]), LOJA);
    expect(conferencia).toEqual({ linhas: 2, problemas: [] });
    const texto = gunzipSync(gz).toString("utf8");
    expect(texto.endsWith("}\n")).toBe(true);
    expect(texto.split("\n").filter(Boolean).map(l => JSON.parse(l))).toEqual(linhas);
    expect(validarArquivoFeedChatgpt(gzipSync("{\"item_id\":\"1\"}\nnão é json\n")).problemas.map(p => p.linha)).toEqual([1, 2]);
    expect(validarArquivoFeedChatgpt(Buffer.from("sem gzip")).problemas[0].erros).toEqual(["arquivo não é gzip com texto UTF-8 válido"]);
  });
});

describe("leitura paginada do WooCommerce", () => {
  const cfg = { url: LOJA, chave: "ck_ficticia", segredo: "cs_ficticio" };
  const json = (corpo: unknown, paginas: number) => new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json", "x-wp-totalpages": String(paginas) } });
  it("percorre todas as páginas de produtos e de variações, só publicados", async () => {
    const chamadas: string[] = [];
    const busca = vi.fn(async (entrada: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(entrada));
      chamadas.push(`${url.pathname}?${url.searchParams}`);
      expect(new Headers(init?.headers).get("authorization")).toBe(`Basic ${Buffer.from("ck_ficticia:cs_ficticio").toString("base64")}`);
      if (url.pathname.endsWith("/products")) return json(url.searchParams.get("page") === "1" ? [simples()] : [variavel()], 2);
      return json([variacao(201, "Chocolate")], 1);
    }) as unknown as typeof fetch;
    const r = await lerCatalogoWoo(cfg, busca);
    expect(r.produtos.map(p => p.id)).toEqual([101, 200]);
    expect(r.variacoes.get(200)?.map(v => v.id)).toEqual([201]);
    expect(chamadas).toEqual([
      "/wp-json/wc/v3/products?per_page=100&page=1&status=publish", "/wp-json/wc/v3/products?per_page=100&page=2&status=publish",
      "/wp-json/wc/v3/products/200/variations?per_page=100&page=1",
    ]);
  });
  it("explica a recusa do site sem expor a chave", async () => {
    const busca = vi.fn(async () => new Response("<html>Bot Verification</html>", { status: 403, headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    const erro = await lerCatalogoWoo(cfg, busca).then(() => new Error("deveria falhar"), (e: Error) => e);
    expect(erro.message).toContain("HTTP 403");
    expect(erro.message).not.toContain("ck_ficticia");
  });
  it("só aceita configuração completa e em https", () => {
    expect(configuracaoWooDoAmbiente({ WOOCOMMERCE_URL: "https://loja.example.test/", WOOCOMMERCE_CONSUMER_KEY: "a", WOOCOMMERCE_CONSUMER_SECRET: "b" })).toEqual({ url: LOJA, chave: "a", segredo: "b" });
    expect(configuracaoWooDoAmbiente({ WOOCOMMERCE_URL: "http://loja.example.test", WOOCOMMERCE_CONSUMER_KEY: "a", WOOCOMMERCE_CONSUMER_SECRET: "b" })).toBeNull();
    expect(configuracaoWooDoAmbiente({ WOOCOMMERCE_URL: LOJA, WOOCOMMERCE_CONSUMER_KEY: "a" })).toBeNull();
  });
});

describe("agenda diária às 5h de São Paulo", () => {
  const situacao = (geradoEm: string | null, falha?: string): SituacaoFeedChatgpt => ({
    versao: 1,
    ultimaGeracao: geradoEm ? { geradoEm, origem: "agenda", autor: null, incluidos: 1, produtosSimples: 1, variacoes: 0, grupos: 0, excluidos: [], bytes: 1, sha256: "x", duracaoMs: 1, amostra: [] } : null,
    ultimaTentativa: falha ? { em: falha, origem: "agenda", autor: null, ok: false, erro: "falhou" } : null,
  });
  it("calcula o último marco das 5h (08:00 UTC)", () => {
    expect(ultimoMarcoAgenda(new Date("2026-12-04T07:59:00Z")).toISOString()).toBe("2026-12-03T08:00:00.000Z");
    expect(ultimoMarcoAgenda(new Date("2026-12-04T08:00:00Z")).toISOString()).toBe("2026-12-04T08:00:00.000Z");
    expect(ultimoMarcoAgenda(new Date("2026-12-05T02:30:00Z")).toISOString()).toBe("2026-12-04T08:00:00.000Z");
  });
  it("gera sem arquivo, uma vez por dia, e espera 1 h depois de falha", () => {
    expect(precisaGerarFeed(null, new Date("2026-12-04T12:00:00Z"))).toBe(true);
    expect(precisaGerarFeed(situacao("2026-12-04T08:05:00Z"), new Date("2026-12-04T20:00:00Z"))).toBe(false);
    expect(precisaGerarFeed(situacao("2026-12-04T07:00:00Z"), new Date("2026-12-04T08:10:00Z"))).toBe(true);
    expect(precisaGerarFeed(situacao("2026-12-03T09:00:00Z", "2026-12-04T08:30:00Z"), new Date("2026-12-04T09:00:00Z"))).toBe(false);
    expect(precisaGerarFeed(situacao("2026-12-03T09:00:00Z", "2026-12-04T08:30:00Z"), new Date("2026-12-04T09:31:00Z"))).toBe(true);
  });
});

describe("endereço protegido por Basic Auth", () => {
  const SENHA = "senha-ficticia-longa-para-teste-0123456789";
  const basico = (u: string, s: string) => `Basic ${Buffer.from(`${u}:${s}`).toString("base64")}`;
  let pasta: string;
  beforeEach(async () => {
    pasta = await mkdtemp(path.join(os.tmpdir(), "feed-chatgpt-teste-"));
    vi.stubEnv("FEED_CHATGPT_DIR", pasta);
    vi.stubEnv("FEED_CHATGPT_USUARIO", "chatgpt");
    vi.stubEnv("FEED_CHATGPT_SENHA", SENHA);
    vi.stubEnv("WOOCOMMERCE_URL", "");
  });
  afterEach(async () => { vi.unstubAllEnvs(); await rm(pasta, { recursive: true, force: true }); });

  it("confere usuário e senha e recusa senha curta na configuração", () => {
    const esperado = { usuario: "chatgpt", senha: SENHA };
    expect(credencialBasicaConfere(basico("chatgpt", SENHA), esperado)).toBe(true);
    expect(credencialBasicaConfere(basico("chatgpt", "errada"), esperado)).toBe(false);
    expect(credencialBasicaConfere(basico("outro", SENHA), esperado)).toBe(false);
    expect(credencialBasicaConfere(`Bearer ${SENHA}`, esperado)).toBe(false);
    expect(credencialBasicaConfere(null, esperado)).toBe(false);
    expect(credencialFeedDoAmbiente({ FEED_CHATGPT_USUARIO: "chatgpt", FEED_CHATGPT_SENHA: "curta" })).toBeNull();
  });
  it("serve o arquivo só com a credencial certa, com ETag e 304", async () => {
    const { GET, HEAD } = await import("@/app/feeds/chatgpt/products.jsonl.gz/route");
    const url = "https://grazinghub.com.br/feeds/chatgpt/products.jsonl.gz";
    expect((await GET(new Request(url))).status).toBe(401);
    expect((await GET(new Request(url))).headers.get("www-authenticate")).toContain("Basic");
    expect((await GET(new Request(url, { headers: { authorization: basico("chatgpt", "errada") } }))).status).toBe(401);
    // Sem arquivo e sem Woo configurado: a primeira leitura tenta gerar e responde 503, sem abrir nada.
    expect((await GET(new Request(url, { headers: { authorization: basico("chatgpt", SENHA) } }))).status).toBe(503);

    const { gz, linhas } = empacotarFeedChatgpt(catalogo([simples()]), LOJA);
    await salvarGeracaoFeedChatgpt(gz, { geradoEm: "2026-12-04T08:00:00.000Z", origem: "agenda", autor: null, incluidos: linhas.length, produtosSimples: 1, variacoes: 0, grupos: 0, excluidos: [], bytes: gz.length, sha256: "x", duracaoMs: 1, amostra: [] }, pasta);
    const ok = await GET(new Request(url, { headers: { authorization: basico("chatgpt", SENHA) } }));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/gzip");
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(Buffer.from(await ok.arrayBuffer()).equals(gz)).toBe(true);
    const etag = ok.headers.get("etag")!;
    expect((await GET(new Request(url, { headers: { authorization: basico("chatgpt", SENHA), "if-none-match": etag } }))).status).toBe(304);
    const cabeca = await HEAD(new Request(url, { headers: { authorization: basico("chatgpt", SENHA) } }));
    expect([cabeca.status, cabeca.headers.get("content-length"), await cabeca.text()]).toEqual([200, String(gz.length), ""]);
  });
  it("sem usuário e senha configurados o endereço não existe (404)", async () => {
    vi.stubEnv("FEED_CHATGPT_SENHA", "");
    const { GET } = await import("@/app/feeds/chatgpt/products.jsonl.gz/route");
    expect((await GET(new Request("https://grazinghub.com.br/feeds/chatgpt/products.jsonl.gz", { headers: { authorization: basico("chatgpt", "") } }))).status).toBe(404);
  });
  it("middleware deixa o feed passar sem sessão só no host do HUB e só para leitura", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "chave-exclusiva-para-testes-sem-conta-real");
    const pedido = (host: string, method = "GET") => new NextRequest(`https://${host}/feeds/chatgpt/products.jsonl.gz`, { method, headers: { host } });
    const livre = await middleware(pedido("grazinghub.com.br"));
    expect(livre.headers.get("x-middleware-next")).toBe("1");
    expect(livre.headers.get("cache-control")).toBe("no-store");
    expect((await middleware(pedido("grazinghub.com.br", "POST"))).status).toBe(405);
    expect((await middleware(pedido("pedidos.grazinghub.com.br"))).status).toBe(404);
    const outraRota = await middleware(new NextRequest("https://grazinghub.com.br/feeds/chatgpt/outro.gz", { headers: { host: "grazinghub.com.br" } }));
    expect(outraRota.status).toBe(307);
  });
});
