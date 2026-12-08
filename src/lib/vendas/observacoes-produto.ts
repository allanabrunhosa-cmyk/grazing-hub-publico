/**
 * Observações operacionais do produto: aparecem sob a foto da ficha técnica, em até
 * três linhas da coluna de 106 mm em 9,5 pt: cerca de 45 caracteres na primeira,
 * que divide o espaço com o rótulo, e 60 nas demais.
 */
export const LIMITE_OBSERVACOES_PRODUTO = 160;
export const LINHAS_OBSERVACOES_PRODUTO = 3;

/** Aplica o limite durante digitação e colagem: quebras além da terceira linha viram espaço. */
export function limitarObservacoesProduto(valor: string) {
  const linhas = valor.replace(/\r\n?/g, "\n").split("\n");
  const texto = linhas.length <= LINHAS_OBSERVACOES_PRODUTO ? linhas.join("\n")
    : [...linhas.slice(0, LINHAS_OBSERVACOES_PRODUTO - 1), linhas.slice(LINHAS_OBSERVACOES_PRODUTO - 1).join(" ")].join("\n");
  return texto.slice(0, LIMITE_OBSERVACOES_PRODUTO);
}

const normalizar = (valor: string | null | undefined) => (valor ?? "").replace(/\r\n?/g, "\n").trim();

/**
 * Mensagem de erro para o servidor; nulo quando o texto respeita o limite ou não mudou.
 * Cadastros anteriores ao limite continuam salvando enquanto as observações não forem editadas.
 */
export function erroObservacoesProduto(valor: string | null, anterior?: string | null) {
  if (!valor || normalizar(valor) === normalizar(anterior)) return null;
  if (valor.length > LIMITE_OBSERVACOES_PRODUTO) return `Observações: utilize até ${LIMITE_OBSERVACOES_PRODUTO} caracteres.`;
  if (valor.split(/\r\n?|\n/).length > LINHAS_OBSERVACOES_PRODUTO) return `Observações: utilize até ${LINHAS_OBSERVACOES_PRODUTO} linhas.`;
  return null;
}

/** Texto impresso na ficha; cadastros antigos mais longos são encurtados só na impressão. */
export function observacoesDaFicha(valor: string | null | undefined) {
  return limitarObservacoesProduto((valor ?? "").trim()).trim() || null;
}
