// Único motor de escala do RH: prévia, geração, grade e avisos usam estas funções.
// Regras trabalhistas (DSR, 12x36 por acordo, interjornada) são avisos e registros;
// quem decide é o RH com o contador e a convenção coletiva.
import { diaDaSemana, falhar, minutosDaHora, numeroDoDia, textoDoDia } from "./datas";

export const PADROES_ESCALA = { folgaFixa6x1: 1, domingoACada: 3, maxDiasSeguidos: 6, interjornadaMin: 660, maxDiasGeracao: 90 } as const;
export const TIPOS_ESCALA = ["6X1", "5X2", "12X36"] as const;
export type TipoEscala = typeof TIPOS_ESCALA[number];
export type TipoDia = "TRABALHO" | "FOLGA" | "DSR" | "FERIADO";

export type RegraEscala = {
  colaboradorId: string; tipo: TipoEscala;
  folgaFixa?: number | null; folgaFixa2?: number | null;
  domingoACada?: number | null; ancoraDomingo?: string | null; semanasDomingo?: number[] | null;
  inicio12x36?: "TRABALHO" | "FOLGA" | null; vigenteDesde?: string | null;
  horaEntrada?: string | null; horaSaida?: string | null;
};
export type FeriadoEscala = { data: string; nome: string; empresaFecha: boolean };
export type DiaGerado = {
  colaboradorId: string; data: string; tipo: TipoDia; origem: "AUTO" | "MANUAL";
  feriado?: string; conferir?: string; nota?: string; horaEntrada?: string; horaSaida?: string;
};

const diaSemanaValido = (d: unknown): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6;

/** Valida a regra sem gerar dias; devolve a mensagem do problema ou null. */
export function problemaDaRegra(regra: RegraEscala): string | null {
  try { gerarDias(regra, regra.vigenteDesde ?? "2026-01-01", regra.vigenteDesde ?? "2026-01-01"); return null; }
  catch (erro) { return erro instanceof Error ? erro.message : "Regra de escala inválida."; }
}

/** Gera os dias de uma pessoa entre `de` e `ate`, inclusive. */
export function gerarDias(regra: RegraEscala, de: string, ate: string, feriados: FeriadoEscala[] = [], opcoes: { operacaoCheia?: string[] } = {}): DiaGerado[] {
  const a = numeroDoDia(de), b = numeroDoDia(ate);
  if (b < a || b - a + 1 > PADROES_ESCALA.maxDiasGeracao) falhar(`Período inválido (de 1 a ${PADROES_ESCALA.maxDiasGeracao} dias).`);
  const { tipo } = regra;
  if (!TIPOS_ESCALA.includes(tipo)) falhar("Tipo de escala inválido.");
  const vigencia = regra.vigenteDesde ? numeroDoDia(regra.vigenteDesde) : null;
  if (tipo === "12X36" && (vigencia === null || !["TRABALHO", "FOLGA"].includes(regra.inicio12x36 ?? ""))) falhar("A escala 12x36 precisa da data de vigência do acordo e do início do ciclo.");
  if (tipo === "5X2" && !(diaSemanaValido(regra.folgaFixa) && diaSemanaValido(regra.folgaFixa2) && regra.folgaFixa !== regra.folgaFixa2)) falhar("O 5x2 precisa de duas folgas em dias diferentes da semana.");
  const folgaFixa = regra.folgaFixa ?? PADROES_ESCALA.folgaFixa6x1;
  if (tipo === "6X1" && !diaSemanaValido(folgaFixa)) falhar("Folga fixa inválida.");
  const cada = regra.domingoACada ?? PADROES_ESCALA.domingoACada;
  if (!Number.isInteger(cada) || cada < 0) falhar("Rodízio de domingo inválido.");
  const ancora = regra.ancoraDomingo ? numeroDoDia(regra.ancoraDomingo) : null;
  if (ancora !== null && diaDaSemana(ancora) !== 0) falhar("A âncora do rodízio precisa ser um domingo.");
  if ((regra.horaEntrada || regra.horaSaida) && !(regra.horaEntrada && regra.horaSaida)) falhar("Informe entrada e saída.");
  if (regra.horaEntrada) { minutosDaHora(regra.horaEntrada); minutosDaHora(regra.horaSaida!); }
  const porData = new Map(feriados.map(f => [f.data, f]));
  const dias: DiaGerado[] = [];
  // Antes da vigência vale a regra anterior: este motor não inventa dias para ela.
  for (let n = Math.max(a, vigencia ?? a); n <= b; n++) {
    const data = textoDoDia(n), semana = diaDaSemana(n);
    const dia: DiaGerado = { colaboradorId: regra.colaboradorId, data, tipo: "TRABALHO", origem: "AUTO" };
    if (tipo === "12X36") dia.tipo = ((n - vigencia!) % 2 === 0) === (regra.inicio12x36 === "TRABALHO") ? "TRABALHO" : "FOLGA";
    else if (tipo === "5X2") { if (semana === regra.folgaFixa || semana === regra.folgaFixa2) dia.tipo = "FOLGA"; }
    else if (semana === folgaFixa) dia.tipo = "FOLGA"; // 6x1: a folga fixa da semana vale sempre
    else if (semana === 0) dia.tipo = domingoDoRodizio(regra, n, cada, ancora, dia); // o domingo do rodízio é descanso a mais
    const feriado = porData.get(data);
    if (feriado) { dia.feriado = feriado.nome; if (feriado.empresaFecha && dia.tipo === "TRABALHO") dia.tipo = "FERIADO"; }
    dias.push(dia);
  }
  if (tipo !== "12X36" && opcoes.operacaoCheia?.length) remanejar(dias, new Set(opcoes.operacaoCheia)); // 12x36 fica de fora para não quebrar as 36 h
  for (const dia of dias) if (dia.tipo === "TRABALHO" && regra.horaEntrada) { dia.horaEntrada = regra.horaEntrada; dia.horaSaida = regra.horaSaida!; }
  return dias;
}

function domingoDoRodizio(regra: RegraEscala, n: number, cada: number, ancora: number | null, dia: DiaGerado): TipoDia {
  if (Array.isArray(regra.semanasDomingo) && regra.semanasDomingo.length) return regra.semanasDomingo.includes(Math.ceil(Number(textoDoDia(n).slice(8)) / 7)) ? "DSR" : "TRABALHO";
  if (cada === 0) return "TRABALHO";
  if (ancora === null) { dia.conferir = "Rodízio de domingo sem âncora: o sistema não escolhe o domingo."; return "TRABALHO"; }
  const semanas = (n - ancora) / 7;
  return ((semanas % cada) + cada) % cada === 0 ? "DSR" : "TRABALHO";
}

// Operação cheia: ninguém folga. A folga vai para o mesmo dia da semana numa semana anterior (até 28 dias),
// senão para o dia de trabalho anterior mais próximo (até 6), senão é adiada (até 6). Se nada couber, o RH confere.
const TENTATIVAS = [-7, -14, -21, -28, -1, -2, -3, -4, -5, -6, 1, 2, 3, 4, 5, 6];
function remanejar(dias: DiaGerado[], cheia: Set<string>) {
  const porData = new Map(dias.map(d => [d.data, d]));
  for (const dia of dias) {
    if (!cheia.has(dia.data) || !["FOLGA", "DSR"].includes(dia.tipo)) continue;
    const n = numeroDoDia(dia.data);
    const alvo = TENTATIVAS.map(k => porData.get(textoDoDia(n + k))).find(x => x && x.tipo === "TRABALHO" && !cheia.has(x.data));
    if (alvo) { alvo.tipo = dia.tipo; alvo.nota = `Folga trazida de ${dia.data} (operação cheia).`; }
    else dia.conferir = "A folga não coube perto do dia de operação cheia; o RH confere.";
    dia.tipo = "TRABALHO"; dia.nota = alvo ? `Operação cheia: folga levada para ${alvo.data}.` : "Operação cheia.";
  }
}

export type AvisoEscala = { tipo: "DIAS_SEGUIDOS" | "INTERJORNADA" | "CONFERIR"; colaboradorId: string; inicio: string; fim: string; mensagem: string; dias?: number; minutos?: number };
type DiaParaAviso = Pick<DiaGerado, "colaboradorId" | "data" | "tipo" | "conferir"> & { horaEntrada?: string | null; horaSaida?: string | null };

/** Avisos de UMA pessoa. Não bloqueiam: 7+ dias seguidos de trabalho, interjornada menor que 11 h e dias a conferir. */
export function avisosDaEscala(dias: DiaParaAviso[], opcoes: { maxDiasSeguidos?: number; interjornadaMin?: number } = {}): AvisoEscala[] {
  const max = opcoes.maxDiasSeguidos ?? PADROES_ESCALA.maxDiasSeguidos, inter = opcoes.interjornadaMin ?? PADROES_ESCALA.interjornadaMin;
  const ordenados = [...dias].sort((x, y) => x.data.localeCompare(y.data)), saida: AvisoEscala[] = [];
  let sequencia: DiaParaAviso[] = [];
  const fechar = () => {
    if (sequencia.length > max) saida.push({ tipo: "DIAS_SEGUIDOS", colaboradorId: sequencia[0].colaboradorId, inicio: sequencia[0].data, fim: sequencia.at(-1)!.data, dias: sequencia.length, mensagem: `${sequencia.length} dias seguidos de trabalho` });
    sequencia = [];
  };
  ordenados.forEach((dia, i) => {
    const anterior = ordenados[i - 1], colado = !!anterior && numeroDoDia(dia.data) - numeroDoDia(anterior.data) === 1;
    if (!colado || dia.tipo !== "TRABALHO") fechar();
    if (dia.tipo === "TRABALHO") sequencia.push(dia);
    if (colado && anterior.tipo === "TRABALHO" && dia.tipo === "TRABALHO" && anterior.horaEntrada && anterior.horaSaida && dia.horaEntrada) {
      let saidaAnterior = minutosDaHora(anterior.horaSaida);
      if (saidaAnterior <= minutosDaHora(anterior.horaEntrada)) saidaAnterior += 1440; // saiu depois da meia-noite
      const descanso = 1440 + minutosDaHora(dia.horaEntrada) - saidaAnterior;
      if (descanso < inter) saida.push({ tipo: "INTERJORNADA", colaboradorId: dia.colaboradorId, inicio: anterior.data, fim: dia.data, minutos: descanso, mensagem: `Só ${Math.floor(descanso / 60)} h ${descanso % 60} min entre a saída e a entrada seguinte` });
    }
    if (dia.conferir) saida.push({ tipo: "CONFERIR", colaboradorId: dia.colaboradorId, inicio: dia.data, fim: dia.data, mensagem: dia.conferir });
  });
  fechar();
  return saida;
}

/** Quem trabalha em feriado com a empresa aberta ganha crédito pendente de conferência, nunca saldo automático. */
export const creditosDeFeriado = (dias: DiaGerado[]) => dias.filter(d => d.feriado && d.tipo === "TRABALHO")
  .map(d => ({ colaboradorId: d.colaboradorId, feriadoData: d.data, feriadoNome: d.feriado!, status: "PENDENTE_CONFERENCIA" as const }));

type ChaveDia = { colaboradorId: string; data: string };
/** Ajuste manual vence a geração automática; férias e afastamentos recusam turno. */
export function mesclarEscala<E extends ChaveDia & { origem: string }>(existentes: E[], gerados: DiaGerado[], bloqueios: ChaveDia[] = []) {
  const chave = (d: ChaveDia) => `${d.colaboradorId}|${d.data}`;
  const atual = new Map(existentes.map(d => [chave(d), d])), travado = new Set(bloqueios.map(chave));
  const resultado = { gravar: [] as DiaGerado[], preservados: [] as E[], bloqueados: [] as DiaGerado[] };
  for (const gerado of gerados) {
    if (travado.has(chave(gerado))) resultado.bloqueados.push(gerado);
    else if (atual.get(chave(gerado))?.origem === "MANUAL") resultado.preservados.push(atual.get(chave(gerado))!);
    else resultado.gravar.push({ ...gerado, origem: "AUTO" });
  }
  return resultado;
}

export type CamadaDia = { tipo: TipoDia | "FERIAS" | "AFASTADO" | "SEM_ESCALA"; origem: "ferias" | "afastamento" | "pedido" | "escala" | null; pendente: boolean };
/** Leitura em camadas, da mais forte para a mais fraca: férias, afastamento, folga aprovada, dia da escala. */
export function camadaDoDia(entrada: { dia?: { tipo: TipoDia } | null; folgaAprovada?: boolean; afastado?: boolean; ferias?: boolean; folgaPendente?: boolean }): CamadaDia {
  const pendente = !!entrada.folgaPendente;
  if (entrada.ferias) return { tipo: "FERIAS", origem: "ferias", pendente };
  if (entrada.afastado) return { tipo: "AFASTADO", origem: "afastamento", pendente };
  if (entrada.folgaAprovada) return { tipo: "FOLGA", origem: "pedido", pendente };
  if (entrada.dia) return { tipo: entrada.dia.tipo, origem: "escala", pendente };
  return { tipo: "SEM_ESCALA", origem: null, pendente };
}

export const TIPOS_FOLGA = ["BANCO_HORAS", "FOLGA_FERIADO"] as const;
export type PedidoFolga = { id?: string; colaboradorId: string; tipo: typeof TIPOS_FOLGA[number]; inicio: string; fim: string; minutos?: number | null; status?: string };
const ABERTOS = ["PENDENTE", "APROVADA"];

/** Folga nunca no passado, no máximo 7 dias (mais é férias) e sem sobrepor pedido aberto ou aprovado. */
export function validarPedidoFolga(pedido: PedidoFolga, hoje: string, outros: PedidoFolga[] = []): PedidoFolga & { status: "PENDENTE" } {
  const inicio = numeroDoDia(pedido.inicio), fim = numeroDoDia(pedido.fim);
  if (fim < inicio) falhar("Período inválido.");
  if (inicio < numeroDoDia(hoje)) falhar("A folga não pode ser no passado.");
  if (!TIPOS_FOLGA.includes(pedido.tipo)) falhar("Tipo de folga inválido.");
  if (pedido.tipo === "BANCO_HORAS") {
    if (fim - inicio + 1 > 7) falhar("No máximo 7 dias; para mais, registre férias.");
    if (!Number.isSafeInteger(pedido.minutos) || pedido.minutos! <= 0) falhar("Informe os minutos a debitar do banco de horas.");
  }
  if (outros.some(o => o.id !== pedido.id && o.colaboradorId === pedido.colaboradorId && ABERTOS.includes(o.status ?? "") && numeroDoDia(o.inicio) <= fim && inicio <= numeroDoDia(o.fim))) falhar("Já existe folga nesse período.");
  return { ...pedido, status: "PENDENTE" };
}

/**
 * Decisão da folga. Ninguém decide a própria folga; recusar pede motivo.
 * Na aprovação da folga do banco de horas, o débito sai na mesma gravação.
 */
export function decidirFolga(pedido: PedidoFolga & { id: string; status: string }, decisao: { acao: "APROVAR" | "RECUSAR"; motivo?: string }, ator: { colaboradorId?: string | null }, banco: { saldoMin?: number; permitirNegativo?: boolean } = {}) {
  if (ator.colaboradorId && ator.colaboradorId === pedido.colaboradorId) falhar("Ninguém decide a própria folga.");
  if (pedido.status !== "PENDENTE") falhar("Pedido já decidido.");
  if (decisao.acao === "RECUSAR") {
    if (typeof decisao.motivo !== "string" || decisao.motivo.trim().length < 8) falhar("A recusa precisa de motivo (pelo menos 8 caracteres).");
    return { status: "RECUSADA" as const, motivoRecusa: decisao.motivo.trim(), debitoMinutos: null, saldoDepois: null };
  }
  if (decisao.acao !== "APROVAR") falhar("Decisão inválida.");
  if (pedido.tipo === "FOLGA_FERIADO") return { status: "APROVADA" as const, motivoRecusa: null, debitoMinutos: null, saldoDepois: null };
  if (!Number.isSafeInteger(pedido.minutos) || pedido.minutos! <= 0) falhar("Minutos da folga inválidos.");
  const saldo = banco.saldoMin ?? 0;
  if (!banco.permitirNegativo && saldo < pedido.minutos!) falhar("Saldo do banco de horas insuficiente.");
  return { status: "APROVADA" as const, motivoRecusa: null, debitoMinutos: -pedido.minutos!, saldoDepois: saldo - pedido.minutos! };
}
