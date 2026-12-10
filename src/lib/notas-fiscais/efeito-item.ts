// Efeito de cada item de NF-e recebida no HUB, decidido no aceite.
//
// A natureza da operação e o CFOP só SUGEREM o efeito; quem decide é a pessoa que aceita
// a nota (decisão de 10/12/2026). Três efeitos:
// - COMPRA: estoque ou uso e consumo, com despesa nas parcelas.
// - SEM_COBRANCA: entra no estoque a custo zero e não gera despesa (bonificação, brinde, amostra).
// - SEM_EFEITO: não entra no estoque nem gera despesa (remessa, garantia, conserto, comodato,
//   demonstração, devolução). O item fica registrado como ignorado.
export type EfeitoItemNota = "COMPRA" | "SEM_COBRANCA" | "SEM_EFEITO";

export const ROTULO_EFEITO_ITEM: Record<EfeitoItemNota, string> = {
  COMPRA: "Compra",
  SEM_COBRANCA: "Sem cobrança",
  SEM_EFEITO: "Sem efeito",
};

// Últimos três dígitos do CFOP (a operação), válidos para qualquer primeiro dígito.
// 910 bonificação/doação/brinde · 911 amostra grátis.
const OPERACOES_SEM_COBRANCA = new Set(["910", "911"]);
// 201–209/410–413 devoluções · 901–909 industrialização, depósito e comodato · 912–914 demonstração
// e exposição · 915/916 conserto · 917–919 consignação · 920/921 vasilhame · 923–925 conta e ordem ·
// 949 outras saídas (simples remessa, garantia, troca).
const OPERACOES_SEM_EFEITO = new Set([
  "201", "202", "203", "204", "205", "206", "207", "208", "209", "410", "411", "412", "413",
  "901", "902", "903", "904", "905", "906", "907", "908", "909",
  "912", "913", "914", "915", "916", "917", "918", "919", "920", "921", "923", "924", "925", "949",
]);

export function sugerirEfeitoItem(cfop: string | null | undefined): EfeitoItemNota {
  const digitos = typeof cfop === "string" ? cfop.replace(/\D/g, "") : "";
  if (digitos.length !== 4) return "COMPRA";
  const operacao = digitos.slice(1);
  if (OPERACOES_SEM_COBRANCA.has(operacao)) return "SEM_COBRANCA";
  if (OPERACOES_SEM_EFEITO.has(operacao)) return "SEM_EFEITO";
  return "COMPRA";
}

type AcaoItem = { acao: string; destino?: string; semCobranca?: boolean; valorTotal?: number };

export function itemSemCobranca(acao: AcaoItem): boolean {
  return acao.acao === "CONCILIAR" && acao.destino === "ESTOQUE" && acao.semCobranca === true;
}

// Valor que o item leva para o estoque e para as parcelas: zero quando não há cobrança.
// O valor informado continua sendo o do XML, para a conferência de custos da nota.
export function valorCobradoItem(acao: AcaoItem): number {
  if (acao.acao !== "CONCILIAR" || itemSemCobranca(acao)) return 0;
  return acao.valorTotal ?? 0;
}

export function geraDespesa(acao: AcaoItem): boolean {
  return acao.acao === "CONCILIAR" && !itemSemCobranca(acao);
}
