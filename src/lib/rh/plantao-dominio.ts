// Regras puras do plantão: o quadro do dia dos freelancers. Janela, teto e trava de pago são
// conferidos no servidor com estas funções; a tela só mostra o resultado.
import { falhar, HORA_MINUTO, numeroDoDia, somarDias } from "./datas";

export const JANELA_HORAS = 72, JANELA_EXTRA_HORAS = 24;
export const STATUS_QUADRO = ["RASCUNHO", "CONFIRMADO", "PAGO_PARCIAL", "PAGO"] as const;
export type StatusQuadro = typeof STATUS_QUADRO[number];
export const ROTULO_QUADRO: Record<StatusQuadro, string> = { RASCUNHO: "Rascunho", CONFIRMADO: "Confirmado", PAGO_PARCIAL: "Pago em parte", PAGO: "Pago" };
export type ItemQuadro = { freelancerId: string; funcao: string; entrada: string; saida: string; diariaCentavos: number; incluido: boolean };
type Quadro = { data: string; status: string; janelaExtraAte?: Date | string | null };

/** Fim da janela: 72 h depois do fim do dia, no fuso da empresa (Brasília, sem horário de verão). */
export function fimDaJanela(data: string): Date {
  numeroDoDia(data);
  return new Date(new Date(`${somarDias(data, 1)}T00:00:00-03:00`).getTime() + JANELA_HORAS * 3_600_000);
}

/** Quem pode mexer no quadro: só rascunho, do dia de hoje para trás, dentro da janela (ou da janela extra da reabertura). */
export function podeEditarQuadro(q: Quadro, agora: Date, hoje: string): { ok: boolean; motivo: string } {
  if (q.status === "PAGO" || q.status === "PAGO_PARCIAL") return { ok: false, motivo: "Quadro pago não muda." };
  if (q.status === "CONFIRMADO") return { ok: false, motivo: "Quadro confirmado. Para corrigir, um administrador precisa reabrir." };
  if (q.data > hoje) return { ok: false, motivo: "O quadro é do dia trabalhado: não se lança dia futuro." };
  const extra = q.janelaExtraAte ? new Date(q.janelaExtraAte).getTime() : 0;
  if (agora.getTime() >= fimDaJanela(q.data).getTime() && !(agora.getTime() < extra)) return { ok: false, motivo: `Passaram ${JANELA_HORAS} h do fim do dia. Só com reabertura por um administrador.` };
  return { ok: true, motivo: "" };
}

/** Confere os itens. No rascunho valem formato e teto; para confirmar, cada pessoa incluída precisa de função, entrada, saída e diária. */
export function validarQuadro(itens: ItemQuadro[], opcoes: { confirmar: boolean; tetoCentavos?: number | null }): { totalCentavos: number; incluidos: number; problemas: string[] } {
  const problemas: string[] = [], vistos = new Set<string>();
  let totalCentavos = 0, incluidos = 0;
  if (itens.length > 200) falhar("Quadro grande demais.");
  for (const item of itens) {
    if (vistos.has(item.freelancerId)) falhar("Freelancer repetido no quadro."); vistos.add(item.freelancerId);
    if (!Number.isSafeInteger(item.diariaCentavos) || item.diariaCentavos < 0 || item.diariaCentavos > 10_000_000) falhar("Diária inválida.");
    for (const hora of [item.entrada, item.saida]) if (hora && !HORA_MINUTO.test(hora)) falhar("Hora inválida.");
    if (opcoes.tetoCentavos != null && item.diariaCentavos > opcoes.tetoCentavos) problemas.push(`Diária acima do teto de ${(opcoes.tetoCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`);
    if (!item.incluido) continue;
    incluidos++; totalCentavos += item.diariaCentavos;
    if (opcoes.confirmar && !(item.funcao?.trim() && item.entrada && item.saida && item.diariaCentavos > 0)) problemas.push("Cada pessoa incluída precisa de função, entrada, saída e diária maior que zero.");
  }
  if (opcoes.confirmar && incluidos === 0) problemas.push("Inclua ao menos uma pessoa para confirmar o quadro.");
  return { totalCentavos, incluidos, problemas: [...new Set(problemas)] };
}

/** Reabrir: só administrador, com motivo, nunca quadro pago. Abre uma janela extra de 24 h. */
export function reabrirQuadro(q: Quadro, administrador: boolean, motivo: string, agora: Date) {
  if (!administrador) falhar("Só um administrador reabre o quadro.");
  if (q.status === "PAGO" || q.status === "PAGO_PARCIAL") falhar("Quadro pago não reabre.");
  if (typeof motivo !== "string" || motivo.trim().length < 10) falhar("A reabertura exige motivo com 10 caracteres ou mais.");
  const editavel = q.status === "RASCUNHO" && podeEditarQuadro(q, agora, q.data).ok;
  if (editavel) falhar("Este quadro já está aberto para edição.");
  return { status: "RASCUNHO" as const, janelaExtraAte: new Date(agora.getTime() + JANELA_EXTRA_HORAS * 3_600_000), motivo: motivo.trim() };
}

/** Pagamento: soma ao que já foi pago; nunca passa do total do quadro confirmado. */
export function registrarPagamento(q: { status: string; totalCentavos: number; pagoCentavos: number }, valorCentavos: number) {
  if (!["CONFIRMADO", "PAGO_PARCIAL"].includes(q.status)) falhar(q.status === "PAGO" ? "Este quadro já está pago." : "Confirme o quadro antes de pagar.");
  if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0) falhar("Informe o valor pago.");
  const pago = q.pagoCentavos + valorCentavos;
  if (pago > q.totalCentavos) falhar("O valor passa do total do quadro.");
  return { pagoCentavos: pago, status: (pago === q.totalCentavos ? "PAGO" : "PAGO_PARCIAL") as StatusQuadro };
}
