import type { CatalogoWoo, ProdutoWoo, VariacaoWoo } from "./mapeamento";

/** Variáveis do servidor (process.env ou fixture de teste). */
type Ambiente = Record<string, string | undefined>;

/**
 * Leitura do catálogo publicado pela API REST do WooCommerce (wc/v3), só leitura.
 * Credenciais por variáveis de ambiente do servidor; nunca entram em mensagens ou logs.
 */

export type ConfiguracaoWoo = { url: string; chave: string; segredo: string };

export class ErroLeituraWoo extends Error {}

const POR_PAGINA = 100;
const LIMITE_PAGINAS = 50;
const TEMPO_LIMITE_MS = 30_000;

/** Lê WOOCOMMERCE_URL, WOOCOMMERCE_CONSUMER_KEY e WOOCOMMERCE_CONSUMER_SECRET. Null se faltar algo. */
export function configuracaoWooDoAmbiente(ambiente: Ambiente = process.env): ConfiguracaoWoo | null {
  const url = ambiente.WOOCOMMERCE_URL?.trim().replace(/\/+$/, "");
  const chave = ambiente.WOOCOMMERCE_CONSUMER_KEY?.trim();
  const segredo = ambiente.WOOCOMMERCE_CONSUMER_SECRET?.trim();
  if (!url || !chave || !segredo) return null;
  try { if (new URL(url).protocol !== "https:") return null; } catch { return null; }
  return { url, chave, segredo };
}

type Busca = typeof fetch;
const espera = (ms: number) => new Promise(r => setTimeout(r, ms));

function mensagemDoStatus(status: number) {
  if (status === 401) return "O site recusou a chave do WooCommerce (HTTP 401). Confira a chave e o segredo configurados no HUB.";
  if (status === 403) return "O site recusou a leitura (HTTP 403). Pode ser a verificação de robôs da hospedagem: confira se o IP do servidor do HUB está liberado no site.";
  if (status === 404) return "A API do WooCommerce não foi encontrada (HTTP 404). Confira o endereço do site configurado no HUB.";
  if (status === 429) return "O site limitou as leituras (HTTP 429). A próxima tentativa acontece sozinha.";
  return `O site respondeu com erro (HTTP ${status}).`;
}

async function lerPagina<T>(cfg: ConfiguracaoWoo, caminho: string, pagina: number, busca: Busca): Promise<{ itens: T[]; totalPaginas: number | null }> {
  const endereco = new URL(`${cfg.url}/wp-json/wc/v3/${caminho}`);
  endereco.searchParams.set("per_page", String(POR_PAGINA));
  endereco.searchParams.set("page", String(pagina));
  if (caminho === "products") endereco.searchParams.set("status", "publish");
  const autorizacao = `Basic ${Buffer.from(`${cfg.chave}:${cfg.segredo}`).toString("base64")}`;
  let ultimoErro = "Não foi possível ler o site.";
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    let resposta: Response;
    try {
      resposta = await busca(endereco, { headers: { Authorization: autorizacao, Accept: "application/json", "User-Agent": "GrazingHUB-FeedChatGPT/1.0" }, signal: AbortSignal.timeout(TEMPO_LIMITE_MS), cache: "no-store" });
    } catch {
      ultimoErro = "Sem resposta do site (rede ou tempo esgotado).";
      if (tentativa < 2) { await espera(2_000); continue; }
      throw new ErroLeituraWoo(ultimoErro);
    }
    if (resposta.ok) {
      if (!(resposta.headers.get("content-type") ?? "").includes("json")) throw new ErroLeituraWoo("O site respondeu sem JSON (possível página de verificação de robôs).");
      const corpo: unknown = await resposta.json().catch(() => null);
      if (!Array.isArray(corpo)) throw new ErroLeituraWoo("Resposta inesperada da API do WooCommerce.");
      const total = Number(resposta.headers.get("x-wp-totalpages"));
      return { itens: corpo as T[], totalPaginas: Number.isInteger(total) && total >= 0 ? total : null };
    }
    ultimoErro = mensagemDoStatus(resposta.status);
    await resposta.body?.cancel().catch(() => undefined);
    if ((resposta.status >= 500 || resposta.status === 429) && tentativa < 2) { await espera(3_000); continue; }
    throw new ErroLeituraWoo(ultimoErro);
  }
  throw new ErroLeituraWoo(ultimoErro);
}

/** Percorre todas as páginas: para no total informado pelo Woo ou na primeira página incompleta. */
async function lerTudo<T>(cfg: ConfiguracaoWoo, caminho: string, busca: Busca) {
  const itens: T[] = [];
  for (let pagina = 1; pagina <= LIMITE_PAGINAS; pagina++) {
    const r = await lerPagina<T>(cfg, caminho, pagina, busca);
    itens.push(...r.itens);
    if (r.totalPaginas !== null ? pagina >= r.totalPaginas : r.itens.length < POR_PAGINA) return itens;
  }
  throw new ErroLeituraWoo(`Catálogo com mais de ${LIMITE_PAGINAS} páginas; leitura interrompida por segurança.`);
}

/** Produtos publicados e, para cada produto variável, todas as suas variações. Leitura sequencial, sem rajadas. */
export async function lerCatalogoWoo(cfg: ConfiguracaoWoo, busca: Busca = fetch): Promise<CatalogoWoo> {
  const produtos = await lerTudo<ProdutoWoo>(cfg, "products", busca);
  const variacoes = new Map<number, VariacaoWoo[]>();
  for (const produto of produtos) {
    if (produto.type !== "variable" || produto.status !== "publish") continue;
    variacoes.set(produto.id, await lerTudo<VariacaoWoo>(cfg, `products/${produto.id}/variations`, busca));
  }
  return { produtos, variacoes };
}
