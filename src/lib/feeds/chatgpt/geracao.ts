import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { montarFeedChatgpt, type CatalogoWoo } from "./mapeamento";
import { validarArquivoFeedChatgpt } from "./validacao";
import { configuracaoWooDoAmbiente, ErroLeituraWoo, lerCatalogoWoo } from "./woocommerce";
import { lerSituacaoFeedChatgpt, pastaFeedChatgpt, registrarFalhaFeedChatgpt, salvarGeracaoFeedChatgpt, type GeracaoFeedChatgpt, type OrigemGeracao, type SituacaoFeedChatgpt } from "./armazenamento";

export type ResultadoGeracaoFeed = { ok: true; geracao: GeracaoFeedChatgpt } | { ok: false; erro: string };

/** Monta o .jsonl.gz em memória e o confere lendo de volta, como o ChatGPT fará. */
export function empacotarFeedChatgpt(catalogo: CatalogoWoo, lojaUrl?: string) {
  const { linhas, excluidos } = montarFeedChatgpt(catalogo, { lojaUrl });
  const jsonl = linhas.map(l => JSON.stringify(l)).join("\n") + (linhas.length ? "\n" : "");
  const gz = gzipSync(Buffer.from(jsonl, "utf8"), { level: 9 });
  const conferencia = validarArquivoFeedChatgpt(gz);
  return { linhas, excluidos, gz, conferencia };
}

async function executar(origem: OrigemGeracao, autor: string | null, pasta: string): Promise<ResultadoGeracaoFeed> {
  const inicio = Date.now();
  const falhar = async (erro: string): Promise<ResultadoGeracaoFeed> => {
    await registrarFalhaFeedChatgpt({ em: new Date().toISOString(), origem, autor, ok: false, erro }, pasta).catch(() => undefined);
    return { ok: false, erro };
  };
  const cfg = configuracaoWooDoAmbiente();
  if (!cfg) return falhar("WooCommerce não configurado no servidor do HUB (WOOCOMMERCE_URL em https, WOOCOMMERCE_CONSUMER_KEY e WOOCOMMERCE_CONSUMER_SECRET).");
  let catalogo: CatalogoWoo;
  try { catalogo = await lerCatalogoWoo(cfg); }
  catch (erro) { return falhar(erro instanceof ErroLeituraWoo ? erro.message : "Falha inesperada ao ler o catálogo do site."); }
  const { linhas, excluidos, gz, conferencia } = empacotarFeedChatgpt(catalogo, new URL(cfg.url).origin);
  if (!linhas.length) return falhar("Nenhum produto do site passou nos critérios. O arquivo anterior foi mantido.");
  if (conferencia.problemas.length) {
    const primeiro = conferencia.problemas[0];
    return falhar(`O arquivo gerado não passou na conferência da spec (linha ${primeiro.linha}: ${primeiro.erros.join("; ")}). O arquivo anterior foi mantido.`);
  }
  const geracao: GeracaoFeedChatgpt = {
    geradoEm: new Date().toISOString(), origem, autor,
    incluidos: linhas.length,
    produtosSimples: linhas.filter(l => !l.listing_has_variations).length,
    variacoes: linhas.filter(l => l.listing_has_variations).length,
    grupos: new Set(linhas.map(l => l.group_id).filter(Boolean)).size,
    excluidos, bytes: gz.length, sha256: createHash("sha256").update(gz).digest("hex"),
    duracaoMs: Date.now() - inicio,
    amostra: linhas.slice(0, 3).map(l => JSON.stringify(l)),
  };
  try { await salvarGeracaoFeedChatgpt(gz, geracao, pasta); }
  catch { return falhar("Não foi possível gravar o arquivo do feed no servidor."); }
  return { ok: true, geracao };
}

type EstadoGlobal = { emAndamento?: Promise<ResultadoGeracaoFeed>; agendaIniciada?: boolean };
/** Compartilhado entre os pacotes do Next no mesmo processo (rota, ação e instrumentation). */
const estado = ((globalThis as { __grazingFeedChatgpt?: EstadoGlobal }).__grazingFeedChatgpt ??= {});

/** Idempotente: pedidos simultâneos (botão, agenda, primeira leitura) aguardam a mesma geração. */
export function gerarFeedChatgpt(origem: OrigemGeracao, autor: string | null = null, pasta = pastaFeedChatgpt()) {
  estado.emAndamento ??= executar(origem, autor, pasta).finally(() => { estado.emAndamento = undefined; });
  return estado.emAndamento;
}

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
/** São Paulo sem horário de verão desde 2019: UTC−3 fixo. */
const FUSO_SP_MS = -3 * HORA_MS;
export const HORA_AGENDA_SP = 5;

/** Último marco diário (05:00 em São Paulo) já alcançado em `agora`. */
export function ultimoMarcoAgenda(agora: Date) {
  const local = agora.getTime() + FUSO_SP_MS;
  let marcoLocal = Math.floor(local / DIA_MS) * DIA_MS + HORA_AGENDA_SP * HORA_MS;
  if (marcoLocal > local) marcoLocal -= DIA_MS;
  return new Date(marcoLocal - FUSO_SP_MS);
}

/**
 * Gera quando não há arquivo bom desde o último marco das 5h. Depois de uma falha,
 * espera uma hora antes de tentar de novo, para não insistir num site que recusa a leitura.
 */
export function precisaGerarFeed(situacao: SituacaoFeedChatgpt | null, agora: Date) {
  const tentativa = situacao?.ultimaTentativa;
  if (tentativa && !tentativa.ok && agora.getTime() - Date.parse(tentativa.em) < HORA_MS) return false;
  const ultima = situacao?.ultimaGeracao;
  if (!ultima) return true;
  return Date.parse(ultima.geradoEm) < ultimoMarcoAgenda(agora).getTime();
}

/** Agenda diária dentro do próprio servidor do HUB: confere a cada 15 min, gera uma vez por dia após as 5h. */
export function iniciarAgendaFeedChatgpt() {
  if (estado.agendaIniciada) return;
  estado.agendaIniciada = true;
  if (!configuracaoWooDoAmbiente()) { console.info("Feed ChatGPT: agenda desligada (WooCommerce não configurado)."); return; }
  const conferir = async () => {
    try {
      if (!precisaGerarFeed(await lerSituacaoFeedChatgpt(), new Date())) return;
      const r = await gerarFeedChatgpt("agenda");
      if (r.ok) console.info(`Feed ChatGPT: gerado pela agenda com ${r.geracao.incluidos} itens.`);
      else console.warn(`Feed ChatGPT: geração da agenda falhou: ${r.erro}`);
    } catch { console.warn("Feed ChatGPT: falha inesperada na agenda."); }
  };
  setTimeout(conferir, 60_000).unref();
  setInterval(conferir, 15 * 60_000).unref();
}
