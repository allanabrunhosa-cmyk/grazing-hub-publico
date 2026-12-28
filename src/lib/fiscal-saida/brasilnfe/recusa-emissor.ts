/** Recusa do envio pelo próprio emissor, antes da SEFAZ. Módulo puro: não consulta nem altera nada.
 * A assinatura da resposta sozinha não libera nova emissão; exige também consulta sem localização
 * da nota e numeração do emissor sem número desconhecido (ver confirmarRecusaEnvio em operacional.ts). */
export const CATEGORIAS_RECUSA_EMISSOR = ["CERTIFICADO", "ASSINATURA", "TRANSMISSAO", "ACESSO", "OUTRA"] as const;
export type CategoriaRecusaEmissor = typeof CATEGORIAS_RECUSA_EMISSOR[number];

/** Só a categoria sai daqui; o texto recebido não é conservado. A ordem importa: assinatura digital
 * não é assinatura do serviço, e falha de comunicação nunca prova que a nota deixou de ser enviada. */
export function classificarRecusaEmissor(texto: unknown): CategoriaRecusaEmissor {
  const t = typeof texto === "string" ? texto.slice(0, 5000).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase() : "";
  if (/tempo (?:limite|esgotad|excedid)|time[\s-]?out|timed out|sem resposta|nao respond|conexao|connection|comunicacao|comunicar|indisponiv|unavailable|contingencia|em processamento|duplicidade|\blote\b/.test(t)) return "TRANSMISSAO";
  if (/certificad|assinatura digital|assinar o xml|\bpfx\b/.test(t)) return "CERTIFICADO";
  if (/assinatura|\bfatura|mensalidade|inadimpl|\bplanos?\b|pausad|suspens|(?:pagamento|cobranca) (?:em aberto|pendente|vencid)|falta de pagamento|servico\S* (?:nao |in)(?:esta )?(?:ativ|contratad|habilitad)/.test(t)) return "ASSINATURA";
  if (/\btoken\b|nao autorizad|unauthorized|acesso negado|sem permissao|credencia/.test(t)) return "ACESSO";
  return "OUTRA";
}

/** O envio só ocorre depois do registro de execução (emissao-manual-consumida). Sem ele, nada saiu do HUB. */
export const MOTIVO_ENVIO_NAO_INICIADO = "O envio foi interrompido no HUB antes de chegar ao emissor. Nenhuma nota foi emitida. Emita novamente.";
export const motivoNumeroDeOutraNota = (numero: string, serie: string) =>
  `O emissor não obteve resposta da SEFAZ nesta tentativa, e o número ${numero} da série ${serie} já foi autorizado em outra nota. Esta nota não foi emitida. Emita novamente.`;

type Objeto = Record<string, unknown>;
const objeto = (v: unknown): Objeto => v && typeof v === "object" && !Array.isArray(v) ? v as Objeto : {};

/** Lê o evento de falha do envio. Só aceita o envelope em que o emissor não preencheu ambiente,
 * código SEFAZ, chave, número nem protocolo e informou erro. Falha de comunicação fica de fora. */
export function motivoRecusaAntesDaSefaz(dadosEvento: unknown): string | null {
  const evento = objeto(dadosEvento), r = objeto(evento.recusaEnvio), erro = objeto(r.error);
  if (evento.operacao !== "ENVIAR" || r.retornoPresente !== true || r.ok !== false || r.ambiente !== 0 || r.codigoSefaz !== 0 || r.semIdentidade !== true
    || !["EXIBIDO", "SUPRIMIDO"].includes(String(erro.estado)) || !CATEGORIAS_RECUSA_EMISSOR.includes(r.categoria as CategoriaRecusaEmissor) || r.categoria === "TRANSMISSAO") return null;
  const inicio = "O emissor recusou o envio antes de chegar à SEFAZ. Nenhuma nota foi emitida.";
  const orientacao = {
    ASSINATURA: "Motivo: assinatura ou pagamento do Brasil NFe. Regularize no painel do Brasil NFe e emita novamente.",
    CERTIFICADO: "Motivo: certificado digital. Confira a validade e o arquivo no painel do Brasil NFe e emita novamente.",
    ACESSO: "Motivo: acesso da integração. Confira as credenciais do Brasil NFe em Configurações e emita novamente.",
    OUTRA: "Confira os dados da nota e se a assinatura do Brasil NFe está ativa e emita novamente.",
  }[r.categoria as Exclude<CategoriaRecusaEmissor, "TRANSMISSAO">];
  const texto = erro.estado === "EXIBIDO" && typeof erro.valor === "string" ? ` Resposta do emissor: "${erro.valor.slice(0, 200)}"` : "";
  return `${inicio} ${orientacao}${texto}`;
}

/** Números que o emissor avançou desde o envio. Nulo quando não há prova: contador ausente,
 * menor que o anterior ou com avanço grande demais para conferir documento a documento. */
export function numerosConsumidosDesdeEnvio(antes: unknown, depois: unknown): string[] | null {
  if (typeof antes !== "string" || typeof depois !== "string" || !/^\d{1,9}$/.test(antes) || !/^\d{1,9}$/.test(depois)) return null;
  const inicio = Number(antes), fim = Number(depois);
  return fim < inicio || fim - inicio > 500 ? null : Array.from({ length: fim - inicio }, (_, i) => String(inicio + i));
}
