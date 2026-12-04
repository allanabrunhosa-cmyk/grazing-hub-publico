import { gunzipSync } from "node:zlib";
import { DISPONIBILIDADES, LIMITE_DESCRICAO, LIMITE_TITULO, MOEDA_FEED } from "./mapeamento";

/**
 * Conferência das linhas contra a spec de produtos da OpenAI (lida em 04/12/2026):
 * obrigatórios presentes, formatos de preço/URL/país, regras de variação e unicidade.
 * Independe do montador: confere o arquivo como o ChatGPT o lerá.
 */

const OBRIGATORIOS = ["item_id", "title", "description", "url", "brand", "seller_name", "image_url", "availability", "price"] as const;
const PRECO = /^(?:0|[1-9]\d*)\.\d{2} ([A-Z]{3})$/;
const PAIS = /^[A-Z]{2}$/;
const MARCADORES_VAZIOS = new Set(["null", "undefined", "n/a", "na", "none", "unknown", "-"]);

function urlValida(valor: unknown) {
  if (typeof valor !== "string" || !valor.trim()) return false;
  try { const u = new URL(valor); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; }
}

function centavos(valor: string) {
  const [reais, resto] = valor.split(" ")[0].split(".");
  return Number(reais) * 100 + Number(resto);
}

/** Problemas de uma linha; lista vazia = linha dentro da spec. */
export function validarLinhaFeedChatgpt(linha: unknown): string[] {
  if (!linha || typeof linha !== "object" || Array.isArray(linha)) return ["linha não é um objeto JSON"];
  const l = linha as Record<string, unknown>;
  const erros: string[] = [];
  for (const campo of OBRIGATORIOS) {
    const valor = l[campo];
    if (typeof valor !== "string" || !valor.trim()) { erros.push(`${campo} ausente ou vazio`); continue; }
    if (campo !== "availability" && MARCADORES_VAZIOS.has(valor.trim().toLowerCase())) erros.push(`${campo} com marcador de vazio ("${valor}")`);
  }
  for (const [campo, valor] of Object.entries(l)) if (valor === null) erros.push(`${campo} é null (omitir o campo)`);
  if (typeof l.title === "string" && [...l.title].length > LIMITE_TITULO) erros.push(`title acima de ${LIMITE_TITULO} caracteres`);
  if (typeof l.description === "string") {
    if ([...l.description].length > LIMITE_DESCRICAO) erros.push(`description acima de ${LIMITE_DESCRICAO} caracteres`);
    if (/<\/?[a-z][^>]*>/i.test(l.description)) erros.push("description com HTML (precisa ser texto puro)");
  }
  for (const campo of ["url", "image_url"] as const) if (typeof l[campo] === "string" && l[campo] && !urlValida(l[campo])) erros.push(`${campo} não é URL absoluta http(s)`);
  if (l.seller_url !== undefined && !urlValida(l.seller_url)) erros.push("seller_url não é URL absoluta http(s)");
  if (typeof l.availability === "string" && l.availability && !(DISPONIBILIDADES as readonly string[]).includes(l.availability)) erros.push(`availability fora dos valores aceitos (${l.availability})`);

  const preco = typeof l.price === "string" ? PRECO.exec(l.price) : null;
  if (typeof l.price === "string" && l.price && !preco) erros.push(`price fora do formato "79.90 ${MOEDA_FEED}" (${l.price})`);
  else if (preco && preco[1] !== MOEDA_FEED) erros.push(`price em moeda diferente de ${MOEDA_FEED}`);
  else if (preco && centavos(l.price as string) <= 0) erros.push("price precisa ser maior que zero");
  if (l.sale_price !== undefined) {
    const promocao = typeof l.sale_price === "string" ? PRECO.exec(l.sale_price) : null;
    if (!promocao) erros.push("sale_price fora do formato de preço");
    else if (preco && promocao[1] !== preco[1]) erros.push("sale_price em moeda diferente de price");
    else if (preco && !(centavos(l.sale_price as string) > 0 && centavos(l.sale_price as string) < centavos(l.price as string))) erros.push("sale_price precisa ser maior que zero e menor que price");
  }

  if (!Array.isArray(l.target_countries) || !l.target_countries.length || l.target_countries.some(p => typeof p !== "string" || !PAIS.test(p))) erros.push("target_countries precisa ser lista de códigos ISO 3166-1 alfa-2 em maiúsculas");
  if (typeof l.store_country !== "string" || !PAIS.test(l.store_country)) erros.push("store_country precisa ser código ISO 3166-1 alfa-2 em maiúsculas");
  if (l.additional_image_urls !== undefined && (!Array.isArray(l.additional_image_urls) || l.additional_image_urls.some(u => !urlValida(u)))) erros.push("additional_image_urls precisa ser lista de URLs http(s)");

  if (l.listing_has_variations !== undefined && typeof l.listing_has_variations !== "boolean") erros.push("listing_has_variations precisa ser booleano");
  if (l.listing_has_variations === true) {
    if (typeof l.group_id !== "string" || !l.group_id.trim()) erros.push("group_id obrigatório em variação");
    else if (l.group_id === l.item_id) erros.push("group_id precisa ser diferente de item_id");
    const d = l.variant_dict;
    if (!d || typeof d !== "object" || Array.isArray(d) || !Object.keys(d).length) erros.push("variant_dict obrigatório em variação");
    else if (Object.entries(d).some(([k, v]) => !k.trim() || typeof v !== "string" || !v.trim())) erros.push("variant_dict com chave ou valor vazio");
  } else if (l.variant_dict !== undefined) erros.push("variant_dict exige listing_has_variations=true");
  return erros;
}

export type ProblemaFeed = { linha: number; itemId: string | null; erros: string[] };

/** Confere o conjunto: cada linha, item_id único e variações coerentes dentro de cada grupo. */
export function validarLinhasFeedChatgpt(linhas: unknown[]): ProblemaFeed[] {
  const problemas: ProblemaFeed[] = [];
  const ids = new Map<string, number>();
  const grupos = new Map<string, { chaves: string; combinacoes: Set<string> }>();
  linhas.forEach((linha, indice) => {
    const erros = validarLinhaFeedChatgpt(linha);
    const l = (linha && typeof linha === "object" ? linha : {}) as Record<string, unknown>;
    const itemId = typeof l.item_id === "string" ? l.item_id : null;
    if (itemId) {
      if (ids.has(itemId)) erros.push(`item_id repetido (também na linha ${ids.get(itemId)})`);
      else ids.set(itemId, indice + 1);
    }
    if (l.listing_has_variations === true && typeof l.group_id === "string" && l.variant_dict && typeof l.variant_dict === "object") {
      const chaves = JSON.stringify(Object.keys(l.variant_dict).sort());
      const combinacao = JSON.stringify(Object.entries(l.variant_dict).sort(([a], [b]) => a.localeCompare(b)));
      const grupo = grupos.get(l.group_id) ?? { chaves, combinacoes: new Set<string>() };
      if (grupo.chaves !== chaves) erros.push("variant_dict com opções diferentes das outras variações do grupo");
      if (grupo.combinacoes.has(combinacao)) erros.push("combinação de variant_dict repetida no grupo");
      grupo.combinacoes.add(combinacao);
      grupos.set(l.group_id, grupo);
    }
    if (erros.length) problemas.push({ linha: indice + 1, itemId, erros });
  });
  for (const grupo of grupos.keys()) if (ids.has(grupo)) problemas.push({ linha: ids.get(grupo)!, itemId: grupo, erros: ["group_id coincide com o item_id de outra linha"] });
  return problemas;
}

/** Lê o .jsonl.gz como o ChatGPT lerá: descompacta, exige UTF-8 válido e um objeto JSON por linha. */
export function validarArquivoFeedChatgpt(gz: Buffer) {
  let texto: string;
  try { texto = new TextDecoder("utf-8", { fatal: true }).decode(gunzipSync(gz)); }
  catch { return { linhas: 0, problemas: [{ linha: 0, itemId: null, erros: ["arquivo não é gzip com texto UTF-8 válido"] }] as ProblemaFeed[] }; }
  if (texto.charCodeAt(0) === 0xfeff) return { linhas: 0, problemas: [{ linha: 1, itemId: null, erros: ["arquivo começa com BOM"] }] as ProblemaFeed[] };
  const brutas = texto.split("\n");
  if (brutas.at(-1) === "") brutas.pop();
  const objetos: unknown[] = [];
  const problemas: ProblemaFeed[] = [];
  brutas.forEach((bruta, i) => {
    try { objetos.push(JSON.parse(bruta)); }
    catch { problemas.push({ linha: i + 1, itemId: null, erros: ["linha não é JSON válido"] }); objetos.push(null); }
  });
  const daSpec = validarLinhasFeedChatgpt(objetos).filter(p => !problemas.some(q => q.linha === p.linha));
  return { linhas: brutas.length, problemas: [...problemas, ...daSpec].sort((a, b) => a.linha - b.linha) };
}
