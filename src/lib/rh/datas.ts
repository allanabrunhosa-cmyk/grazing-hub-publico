// Datas do RH são dia civil da empresa (AAAA-MM-DD). A conta usa UTC apenas para somar dias;
// o dia de "hoje" sempre vem do fuso da empresa, nunca do fuso do servidor.
export const FUSO_RH = "America/Sao_Paulo";
const DIA_MS = 86_400_000;
export const DIA_CIVIL = /^\d{4}-\d{2}-\d{2}$/;
export const HORA_MINUTO = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ErroRh extends Error {}
export function falhar(mensagem: string): never { throw new ErroRh(mensagem); }

export function hojeCivilRh(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO_RH, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

/** Número de dias desde a época; recusa datas inexistentes como 2026-02-30. */
export function numeroDoDia(dia: string): number {
  const n = DIA_CIVIL.test(dia ?? "") ? Date.parse(`${dia}T00:00:00Z`) / DIA_MS : NaN;
  if (!Number.isInteger(n) || textoDoDia(n) !== dia) falhar(`Data inválida: ${dia}`);
  return n;
}
export function textoDoDia(numero: number): string { return new Date(numero * DIA_MS).toISOString().slice(0, 10); }
export function diaValido(dia: unknown): dia is string {
  if (typeof dia !== "string" || !DIA_CIVIL.test(dia)) return false;
  const t = Date.parse(`${dia}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === dia;
}
export function somarDias(dia: string, quantidade: number): string { return textoDoDia(numeroDoDia(dia) + quantidade); }
export function diasEntre(de: string, ate: string): number { return numeroDoDia(ate) - numeroDoDia(de); }
/** 0 = domingo ... 6 = sábado. */
export function diaDaSemana(dia: string | number): number {
  return new Date((typeof dia === "number" ? dia : numeroDoDia(dia)) * DIA_MS).getUTCDay();
}
export function minutosDaHora(hora: string): number {
  if (!HORA_MINUTO.test(hora ?? "")) falhar(`Hora inválida: ${hora}`);
  return Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
}
/** Colunas DATE do Prisma chegam como meia-noite UTC: o dia civil é a parte da data em UTC. */
export function diaDeColunaData(valor: Date): string { return valor.toISOString().slice(0, 10); }
export function colunaDataDeDia(dia: string): Date { numeroDoDia(dia); return new Date(`${dia}T00:00:00Z`); }
export function formatarDiaBr(dia: string | null | undefined): string { return dia && DIA_CIVIL.test(dia) ? dia.split("-").reverse().join("/") : ""; }
export const NOMES_DIA_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;
