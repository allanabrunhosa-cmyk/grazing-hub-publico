import { apresentacaoCanalVenda, type CanalConhecido } from "./canais-apresentacao";

export type FormatoNumeroCanal = { tamanho: number; letraInicial: boolean; padrao: RegExp; exemplo: string; descricao: string };

/** Numeração própria de cada canal. Canais fora desta lista usam o número interno do HUB. */
const FORMATOS: Record<CanalConhecido, FormatoNumeroCanal> = {
  site: { tamanho: 5, letraInicial: false, padrao: /^\d{5}$/, exemplo: "12345", descricao: "5 dígitos" },
  ifood: { tamanho: 4, letraInicial: false, padrao: /^\d{4}$/, exemplo: "1234", descricao: "4 dígitos" },
  gf: { tamanho: 4, letraInicial: true, padrao: /^[A-Z]\d{3}$/, exemplo: "A123", descricao: "1 letra e 3 dígitos" },
};

export function formatoNumeroCanal(canal: string | null | undefined): FormatoNumeroCanal | null {
  const { conhecido } = apresentacaoCanalVenda(canal);
  return conhecido ? FORMATOS[conhecido] : null;
}

/** Aceita a digitação parcial válida; null recusa a edição sem extrair números de texto inválido. */
export function edicaoNumeroCanal(valor: string, formato: FormatoNumeroCanal): string | null {
  const texto = valor.trim().toUpperCase();
  if (texto.length > formato.tamanho) return null;
  return (formato.letraInicial ? /^(?:[A-Z]\d*)?$/ : /^\d*$/).test(texto) ? texto : null;
}

/** Mensagem de pendência do número no canal, ou null quando está correto. */
export function pendenciaNumeroCanal(canal: string | null | undefined, numero: string | null | undefined, obrigatorio: boolean): string | null {
  const formato = formatoNumeroCanal(canal), nome = apresentacaoCanalVenda(canal).nome;
  if (!formato) return numero ? "Este canal de venda não usa número próprio de pedido." : null;
  if (!numero) return obrigatorio ? `Informe o número do pedido no canal ${nome}: ${formato.descricao}.` : null;
  return formato.padrao.test(numero) ? null : `O número do pedido no canal ${nome} deve ter ${formato.descricao}.`;
}

/** Número mostrado às pessoas: o do canal de venda ou, sem ele, o interno do HUB. */
export function numeroPedido(pedido: { numero: number | string; numeroCanal?: string | null }): number | string {
  return pedido.numeroCanal || pedido.numero;
}
