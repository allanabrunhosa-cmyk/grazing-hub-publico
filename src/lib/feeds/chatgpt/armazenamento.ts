import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ExcluidoFeedChatgpt } from "./mapeamento";

/** Variáveis do servidor (process.env ou fixture de teste). */
type Ambiente = Record<string, string | undefined>;

/**
 * O feed é um arquivo derivado do site: fica no disco do servidor, sem banco nem migration.
 * Uma publicação nova começa sem arquivo e a geração refaz tudo em segundos (agenda e primeira leitura do feed).
 */

export const NOME_ARQUIVO_FEED = "products.jsonl.gz";
const NOME_SITUACAO = "situacao.json";

export type OrigemGeracao = "agenda" | "manual" | "primeira-leitura";

export type GeracaoFeedChatgpt = {
  geradoEm: string; origem: OrigemGeracao; autor: string | null;
  incluidos: number; produtosSimples: number; variacoes: number; grupos: number;
  excluidos: ExcluidoFeedChatgpt[]; bytes: number; sha256: string; duracaoMs: number;
  /** Três primeiras linhas do arquivo, para conferência na tela. */
  amostra: string[];
};
export type TentativaFeedChatgpt = { em: string; origem: OrigemGeracao; autor: string | null; ok: boolean; erro?: string };
export type SituacaoFeedChatgpt = { versao: 1; ultimaGeracao: GeracaoFeedChatgpt | null; ultimaTentativa: TentativaFeedChatgpt | null };

export function pastaFeedChatgpt(ambiente: Ambiente = process.env) {
  const configurada = ambiente.FEED_CHATGPT_DIR?.trim();
  return configurada && path.isAbsolute(configurada) ? configurada : path.join(os.tmpdir(), "grazing-hub-feeds", "chatgpt");
}

async function gravarAtomico(destino: string, conteudo: Buffer | string) {
  await mkdir(path.dirname(destino), { recursive: true, mode: 0o700 });
  const temporario = `${destino}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporario, conteudo, { mode: 0o600 });
  await rename(temporario, destino);
}

export async function lerSituacaoFeedChatgpt(pasta = pastaFeedChatgpt()): Promise<SituacaoFeedChatgpt | null> {
  try {
    const dados = JSON.parse(await readFile(path.join(pasta, NOME_SITUACAO), "utf8")) as SituacaoFeedChatgpt;
    return dados?.versao === 1 ? dados : null;
  } catch { return null; }
}

export async function lerArquivoFeedChatgpt(pasta = pastaFeedChatgpt()): Promise<Buffer | null> {
  try { return await readFile(path.join(pasta, NOME_ARQUIVO_FEED)); } catch { return null; }
}

/** Arquivo primeiro, situação depois: a situação nunca aponta para um arquivo que ainda não existe. */
export async function salvarGeracaoFeedChatgpt(gz: Buffer, geracao: GeracaoFeedChatgpt, pasta = pastaFeedChatgpt()) {
  await gravarAtomico(path.join(pasta, NOME_ARQUIVO_FEED), gz);
  const situacao: SituacaoFeedChatgpt = { versao: 1, ultimaGeracao: geracao, ultimaTentativa: { em: geracao.geradoEm, origem: geracao.origem, autor: geracao.autor, ok: true } };
  await gravarAtomico(path.join(pasta, NOME_SITUACAO), JSON.stringify(situacao));
  return situacao;
}

/** Falha não apaga o arquivo anterior: o ChatGPT continua lendo a última versão boa. */
export async function registrarFalhaFeedChatgpt(tentativa: TentativaFeedChatgpt, pasta = pastaFeedChatgpt()) {
  const anterior = await lerSituacaoFeedChatgpt(pasta);
  const situacao: SituacaoFeedChatgpt = { versao: 1, ultimaGeracao: anterior?.ultimaGeracao ?? null, ultimaTentativa: tentativa };
  await gravarAtomico(path.join(pasta, NOME_SITUACAO), JSON.stringify(situacao));
  return situacao;
}
