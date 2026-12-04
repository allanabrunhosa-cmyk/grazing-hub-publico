/**
 * Catálogo do WooCommerce → linhas do feed de produtos do ChatGPT (OpenAI Commerce).
 * Spec: https://developers.openai.com/commerce/specs/file-upload/products (lida em 04/12/2026).
 * Funções puras: sem rede, banco ou arquivo, para serem testadas com dados fictícios.
 */

export const MARCA_GRAZING = "Grazing Table & Co.";
export const MOEDA_FEED = "BRL";
export const PAIS_FEED = "BR";
export const LIMITE_TITULO = 150;
export const LIMITE_DESCRICAO = 5000;
const LIMITE_IMAGENS_ADICIONAIS = 10;

export type ImagemWoo = { src?: string | null };
export type AtributoVariacaoWoo = { name?: string | null; option?: string | null };
export type ProdutoWoo = {
  id: number; name: string; type: string; status: string; permalink: string;
  catalog_visibility?: string; description?: string | null; short_description?: string | null;
  price?: string | null; regular_price?: string | null; sale_price?: string | null; on_sale?: boolean;
  stock_status?: string | null; images?: ImagemWoo[] | null;
};
export type VariacaoWoo = {
  id: number; status?: string; permalink?: string | null; description?: string | null;
  price?: string | null; regular_price?: string | null; sale_price?: string | null; on_sale?: boolean;
  stock_status?: string | null; image?: ImagemWoo | null; attributes?: AtributoVariacaoWoo[] | null;
};
export type CatalogoWoo = { produtos: ProdutoWoo[]; variacoes: Map<number, VariacaoWoo[]> };

export const DISPONIBILIDADES = ["in_stock", "out_of_stock", "pre_order", "backorder", "unknown"] as const;
export type Disponibilidade = typeof DISPONIBILIDADES[number];

/** Uma linha do JSONL. A ordem das chaves segue a spec: obrigatórios primeiro. */
export type LinhaFeedChatgpt = {
  item_id: string; title: string; description: string; url: string; brand: string; seller_name: string;
  image_url: string; availability: Disponibilidade; price: string; target_countries: string[]; store_country: string;
  sale_price?: string; additional_image_urls?: string[]; seller_url?: string;
  group_id?: string; listing_has_variations?: true; variant_dict?: Record<string, string>;
};

/** Produto ou variação que não entrou no feed, com o motivo em português para a tela. */
export type ExcluidoFeedChatgpt = { id: string; produtoId: string; nome: string; motivo: string };

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“", rdquo: "”", bdquo: "„", laquo: "«", raquo: "»",
  bull: "•", middot: "·", deg: "°", ordm: "º", ordf: "ª", copy: "©", reg: "®", trade: "™", times: "×",
  aacute: "á", Aacute: "Á", agrave: "à", Agrave: "À", acirc: "â", Acirc: "Â", atilde: "ã", Atilde: "Ã",
  eacute: "é", Eacute: "É", ecirc: "ê", Ecirc: "Ê", iacute: "í", Iacute: "Í", oacute: "ó", Oacute: "Ó",
  ocirc: "ô", Ocirc: "Ô", otilde: "õ", Otilde: "Õ", uacute: "ú", Uacute: "Ú", uuml: "ü", Uuml: "Ü",
  ccedil: "ç", Ccedil: "Ç", ntilde: "ñ", Ntilde: "Ñ",
};

/** Decodifica cada entidade uma única vez (`&amp;lt;` vira `&lt;`, não `<`). Desconhecidas ficam como estão. */
export function decodificarEntidades(texto: string) {
  return texto.replace(/&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,8});/gi, (inteiro, nome: string) => {
    if (nome[0] === "#") {
      const codigo = nome[1] === "x" || nome[1] === "X" ? parseInt(nome.slice(2), 16) : parseInt(nome.slice(1), 10);
      return Number.isInteger(codigo) && codigo > 0 && codigo <= 0x10ffff && !(codigo >= 0xd800 && codigo <= 0xdfff) ? String.fromCodePoint(codigo) : inteiro;
    }
    return ENTIDADES[nome] ?? inteiro;
  });
}

/** HTML da descrição do WordPress → texto puro com quebras de linha entre blocos. */
export function limparHtml(html: string | null | undefined) {
  if (!html) return "";
  const texto = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|iframe|template)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|h[1-6]|li|ul|ol|tr|table|section|article|blockquote)\s*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    // Shortcodes do WordPress ([vc_row], [/caption]…) não são texto do produto.
    .replace(/\[\/?[a-z_][a-z0-9_-]*(?:\s[^\]]*)?\]/gi, " ");
  return decodificarEntidades(texto)
    .replace(/[   ]/g, " ")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​﻿]/g, "")
    .split(/\r?\n/)
    .map(linha => linha.replace(/[ \t]+/g, " ").trim())
    .filter(linha => linha && linha !== "•")
    .join("\n");
}

/** Texto de uma linha só (título, nomes de atributos). */
export function textoSimples(valor: string | null | undefined) {
  return limparHtml(valor).replace(/\s*\n\s*/g, " ").trim();
}

/** Corta no limite sem partir palavra, terminando em reticências. */
export function cortarTexto(texto: string, limite: number) {
  if ([...texto].length <= limite) return texto;
  const caracteres = [...texto].slice(0, limite - 1).join("");
  const espaco = caracteres.lastIndexOf(" ");
  return `${(espaco > limite * 0.6 ? caracteres.slice(0, espaco) : caracteres).replace(/[\s,;:.–—-]+$/u, "")}…`;
}

/** Preço do Woo ("139", "12.9", "11.20") em centavos inteiros; null quando vazio ou inválido. */
export function centavosDoPreco(valor: string | null | undefined): number | null {
  const texto = (valor ?? "").trim();
  const partes = /^(\d{1,9})(?:\.(\d+))?$/.exec(texto);
  if (!partes) return null;
  const fracao = (partes[2] ?? "").padEnd(3, "0");
  // BRL tem duas casas: arredonda metade para cima a partir da terceira casa, sem ponto flutuante.
  return Number(partes[1]) * 100 + Number(fracao.slice(0, 2)) + (Number(fracao[2]) >= 5 ? 1 : 0);
}

/** Formato da spec: unidade principal, ponto decimal, duas casas, espaço e moeda ISO 4217. */
export function precoFeed(centavos: number, moeda = MOEDA_FEED) {
  return `${Math.floor(centavos / 100)}.${String(centavos % 100).padStart(2, "0")} ${moeda}`;
}

export function disponibilidadeDoWoo(status: string | null | undefined): Disponibilidade {
  return status === "instock" ? "in_stock" : status === "outofstock" ? "out_of_stock" : status === "onbackorder" ? "backorder" : "unknown";
}

function urlAbsoluta(valor: string | null | undefined) {
  const texto = (valor ?? "").trim();
  if (!texto) return null;
  try {
    const url = new URL(texto);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch { return null; }
}

type Precos = { price: string; sale_price?: string } | { erro: string };
function precosDoItem(item: { price?: string | null; regular_price?: string | null; sale_price?: string | null; on_sale?: boolean }): Precos {
  const atual = centavosDoPreco(item.price);
  if (atual === null || atual <= 0) return { erro: "Sem preço maior que zero no site" };
  const regular = centavosDoPreco(item.regular_price);
  const cheio = regular !== null && regular > 0 ? regular : atual;
  const promocao = centavosDoPreco(item.sale_price);
  // `on_sale` já considera o agendamento da promoção no Woo.
  return item.on_sale && promocao !== null && promocao > 0 && promocao < cheio
    ? { price: precoFeed(cheio), sale_price: precoFeed(promocao) }
    : { price: precoFeed(cheio) };
}

const nomeDoProduto = (p: ProdutoWoo) => textoSimples(p.name) || `Produto ${p.id}`;

/**
 * Monta as linhas do feed. Produto simples = uma linha; produto variável = uma linha por variação,
 * ligada ao pai por `group_id` (spec: Variants). Tudo o que fica de fora volta com o motivo.
 */
export function montarFeedChatgpt(catalogo: CatalogoWoo, opcoes: { lojaUrl?: string } = {}) {
  const linhas: LinhaFeedChatgpt[] = [];
  const excluidos: ExcluidoFeedChatgpt[] = [];
  const sellerUrl = urlAbsoluta(opcoes.lojaUrl) ?? undefined;
  const fora = (id: number, produto: ProdutoWoo, motivo: string, nome = nomeDoProduto(produto)) =>
    excluidos.push({ id: String(id), produtoId: String(produto.id), nome, motivo });

  for (const produto of catalogo.produtos) {
    const nome = nomeDoProduto(produto);
    if (produto.status !== "publish") { fora(produto.id, produto, "Não está publicado no site"); continue; }
    if (produto.catalog_visibility === "hidden") { fora(produto.id, produto, "Oculto no catálogo do site"); continue; }
    if (produto.type !== "simple" && produto.type !== "variable") { fora(produto.id, produto, `Tipo de produto não enviado ao feed (${produto.type})`); continue; }
    // A galeria do site pode repetir a mesma foto; o feed leva cada URL uma vez.
    const imagens = [...new Set((produto.images ?? []).map(i => urlAbsoluta(i?.src)).filter((u): u is string => !!u))];
    const url = urlAbsoluta(produto.permalink);
    if (!url) { fora(produto.id, produto, "Sem link público do produto"); continue; }
    const descricaoPai = cortarTexto(limparHtml(produto.description) || limparHtml(produto.short_description), LIMITE_DESCRICAO);
    const base = { brand: MARCA_GRAZING, seller_name: MARCA_GRAZING };

    if (produto.type === "simple") {
      const precos = precosDoItem(produto);
      if ("erro" in precos) { fora(produto.id, produto, precos.erro); continue; }
      if (!imagens.length) { fora(produto.id, produto, "Sem imagem no site"); continue; }
      if (!descricaoPai) { fora(produto.id, produto, "Sem descrição no site"); continue; }
      linhas.push({
        item_id: String(produto.id), title: cortarTexto(nome, LIMITE_TITULO), description: descricaoPai, url, ...base,
        image_url: imagens[0], availability: disponibilidadeDoWoo(produto.stock_status), price: precos.price,
        target_countries: [PAIS_FEED], store_country: PAIS_FEED,
        ...(precos.sale_price ? { sale_price: precos.sale_price } : {}),
        ...(imagens.length > 1 ? { additional_image_urls: imagens.slice(1, 1 + LIMITE_IMAGENS_ADICIONAIS) } : {}),
        ...(sellerUrl ? { seller_url: sellerUrl } : {}),
      });
      continue;
    }

    const variacoes = catalogo.variacoes.get(produto.id) ?? [];
    if (!variacoes.length) { fora(produto.id, produto, "Produto com variações, mas sem nenhuma variação cadastrada"); continue; }
    // Variação recusada já volta com o próprio motivo; o pai não vira linha.
    const combinacoes = new Set<string>();
    for (const variacao of variacoes) {
      const opcoes = (variacao.attributes ?? []).map(a => [textoSimples(a.name), textoSimples(a.option)] as const);
      const rotulo = opcoes.map(([, valor]) => valor).filter(Boolean).join(" / ");
      const nomeVariacao = rotulo ? `${nome} — ${rotulo}` : `${nome} — variação ${variacao.id}`;
      const sair = (motivo: string) => fora(variacao.id, produto, motivo, nomeVariacao);
      if (variacao.status && variacao.status !== "publish") { sair("Variação desativada no site"); continue; }
      if (!opcoes.length || opcoes.some(([chave, valor]) => !chave || !valor)) { sair("Variação sem opção definida (\"qualquer\")"); continue; }
      const precos = precosDoItem(variacao);
      if ("erro" in precos) { sair(precos.erro); continue; }
      const imagem = urlAbsoluta(variacao.image?.src) ?? imagens[0];
      if (!imagem) { sair("Sem imagem no site"); continue; }
      const descricao = cortarTexto(limparHtml(variacao.description), LIMITE_DESCRICAO) || descricaoPai;
      if (!descricao) { sair("Sem descrição no site"); continue; }
      const combinacao = JSON.stringify(opcoes);
      if (combinacoes.has(combinacao)) { sair("Combinação de opções repetida em outra variação"); continue; }
      combinacoes.add(combinacao);
      const adicionais = imagens.filter(u => u !== imagem).slice(0, LIMITE_IMAGENS_ADICIONAIS);
      linhas.push({
        item_id: String(variacao.id), title: cortarTexto(nomeVariacao, LIMITE_TITULO), description: descricao,
        url: urlAbsoluta(variacao.permalink) ?? url, ...base, image_url: imagem,
        availability: disponibilidadeDoWoo(variacao.stock_status), price: precos.price,
        target_countries: [PAIS_FEED], store_country: PAIS_FEED,
        ...(precos.sale_price ? { sale_price: precos.sale_price } : {}),
        ...(adicionais.length ? { additional_image_urls: adicionais } : {}),
        ...(sellerUrl ? { seller_url: sellerUrl } : {}),
        group_id: String(produto.id), listing_has_variations: true, variant_dict: Object.fromEntries(opcoes),
      });
    }
  }
  return { linhas, excluidos };
}
