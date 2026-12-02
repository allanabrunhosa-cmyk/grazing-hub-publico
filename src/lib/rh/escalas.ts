import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { SessaoAtual } from "@/lib/session";
import { auditarRh, exigirNaTransacao, sha256, textoLimpo } from "./comum";
import { colunaDataDeDia, diaDaSemana, diaDeColunaData, diaValido, falhar, hojeCivilRh, HORA_MINUTO, numeroDoDia, textoDoDia } from "./datas";
import { avisosDaEscala, camadaDoDia, creditosDeFeriado, decidirFolga, gerarDias, mesclarEscala, problemaDaRegra, validarPedidoFolga, TIPOS_ESCALA, TIPOS_FOLGA, type CamadaDia, type DiaGerado, type FeriadoEscala, type RegraEscala, type TipoDia, type TipoEscala } from "./escala-motor";

// Serviço de escalas, folgas, banco de horas e feriados. As regras ficam em `escala-motor.ts`;
// aqui ficam leitura, autorização relida na transação, travas, gravação e auditoria.
type Tx = Prisma.TransactionClient;
type Cliente = Tx | typeof prisma;
const MES = /^20\d{2}-(0[1-9]|1[0-2])$/;
const NA_EQUIPE = ["ATIVO", "FERIAS", "AFASTADO", "EM_DESLIGAMENTO"];
const TIPOS_DIA: TipoDia[] = ["TRABALHO", "FOLGA", "DSR", "FERIADO"];
export const TIPOS_FERIADO = ["NACIONAL", "ESTADUAL", "MUNICIPAL", "EMPRESA"] as const;
export const TIPOS_AUSENCIA = ["FERIAS", "AFASTAMENTO"] as const;

export function limitesDoMes(mes: string) {
  if (!MES.test(mes ?? "")) falhar("Mês inválido.");
  const [ano, m] = mes.split("-").map(Number);
  return { de: `${mes}-01`, ate: new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10) };
}
const idLimpo = (valor: unknown) => typeof valor === "string" && /^[a-z0-9]{8,40}$/i.test(valor) ? valor : falhar("Registro inválido.");
const dia = (valor: unknown, nome: string) => diaValido(valor) ? valor : falhar(`${nome}: data inválida.`);
const travarColaborador = async (tx: Tx, id: string) => {
  const linhas = await tx.$queryRaw<{ id: string; nome: string; status: string }[]>`SELECT "id", "nome", "status" FROM "RhColaborador" WHERE "id" = ${id} FOR UPDATE`;
  if (!linhas.length) falhar("Colaborador não encontrado.");
  return linhas[0];
};
const diasDoPeriodo = (inicio: string, fim: string) => Array.from({ length: numeroDoDia(fim) - numeroDoDia(inicio) + 1 }, (_, i) => textoDoDia(numeroDoDia(inicio) + i));

type RegraBanco = { colaboradorId: string; tipo: string; horaEntrada: string | null; horaSaida: string | null; intervaloMin: number | null; folgaFixa: number | null; folgaFixa2: number | null; domingoACada: number | null; ancoraDomingo: Date | null; semanasDomingo: number[]; inicio12x36: string | null; acordo12x36: string | null; vigenteDesde: Date };
const regraDoBanco = (r: RegraBanco): RegraEscala & { vigenteDesde: string } => ({ colaboradorId: r.colaboradorId, tipo: r.tipo as TipoEscala, folgaFixa: r.folgaFixa, folgaFixa2: r.folgaFixa2, domingoACada: r.domingoACada, ancoraDomingo: r.ancoraDomingo ? diaDeColunaData(r.ancoraDomingo) : null, semanasDomingo: r.semanasDomingo, inicio12x36: r.inicio12x36 as "TRABALHO" | "FOLGA" | null, vigenteDesde: diaDeColunaData(r.vigenteDesde), horaEntrada: r.horaEntrada, horaSaida: r.horaSaida });

/** Gera os dias de uma pessoa no período respeitando a regra vigente em cada trecho. */
function gerarPorVigencia(regras: (RegraEscala & { vigenteDesde: string })[], de: string, ate: string, feriados: FeriadoEscala[], cheia: string[]): DiaGerado[] {
  const saida: DiaGerado[] = [];
  regras.forEach((regra, i) => {
    const inicio = regra.vigenteDesde > de ? regra.vigenteDesde : de;
    const proxima = regras[i + 1]?.vigenteDesde;
    const fim = proxima && proxima <= ate ? textoDoDia(numeroDoDia(proxima) - 1) : ate;
    if (inicio <= fim) saida.push(...gerarDias(regra, inicio, fim, feriados, { operacaoCheia: cheia.filter(d => d >= inicio && d <= fim) }));
  });
  return saida;
}

type DiaSalvo = { colaboradorId: string; data: string; tipo: TipoDia; origem: "AUTO" | "MANUAL"; horaEntrada: string | null; horaSaida: string | null; feriado: string | null; nota: string | null; conferir: string | null; versao: number };
async function lerMes(cliente: Cliente, de: string, ate: string) {
  const periodo = { gte: colunaDataDeDia(de), lte: colunaDataDeDia(ate) };
  const colaboradores = await cliente.rhColaborador.findMany({ where: { status: { in: NA_EQUIPE } }, orderBy: { nome: "asc" }, select: { id: true, nome: true, dataAdmissao: true, cargo: { select: { nome: true, setor: true } }, regrasEscala: { orderBy: { vigenteDesde: "asc" } } } });
  // Em sequência: dentro de uma transação a conexão executa uma consulta por vez.
  const feriados = await cliente.rhFeriado.findMany({ where: { data: periodo }, orderBy: { data: "asc" } });
  const salvos = await cliente.rhDiaEscala.findMany({ where: { data: periodo } });
  const ausencias = await cliente.rhAusencia.findMany({ where: { inicio: { lte: periodo.lte }, fim: { gte: periodo.gte } } });
  const pedidos = await cliente.rhPedidoFolga.findMany({ where: { status: { in: ["PENDENTE", "APROVADA"] }, inicio: { lte: periodo.lte }, fim: { gte: periodo.gte } } });
  return {
    colaboradores,
    feriados: feriados.map(f => ({ data: diaDeColunaData(f.data), nome: f.nome, empresaFecha: f.empresaFecha })),
    salvos: salvos.map((d): DiaSalvo => ({ colaboradorId: d.colaboradorId, data: diaDeColunaData(d.data), tipo: d.tipo as TipoDia, origem: d.origem as "AUTO" | "MANUAL", horaEntrada: d.horaEntrada, horaSaida: d.horaSaida, feriado: d.feriado, nota: d.nota, conferir: d.conferir, versao: d.versao })),
    ausencias: ausencias.map(a => ({ colaboradorId: a.colaboradorId, tipo: a.tipo, inicio: diaDeColunaData(a.inicio), fim: diaDeColunaData(a.fim) })),
    pedidos: pedidos.map(p => ({ colaboradorId: p.colaboradorId, status: p.status, inicio: diaDeColunaData(p.inicio), fim: diaDeColunaData(p.fim) })),
  };
}
const cobre = (lista: { colaboradorId: string; inicio: string; fim: string }[], colaboradorId: string, data: string) => lista.some(x => x.colaboradorId === colaboradorId && x.inicio <= data && data <= x.fim);

/** Cálculo único da prévia e da geração: o que seria gravado, o que fica e os avisos. */
async function calcularMes(cliente: Cliente, mes: string, cheiaBruta: unknown) {
  const { de, ate } = limitesDoMes(mes), hoje = hojeCivilRh();
  if (!Array.isArray(cheiaBruta) || cheiaBruta.length > 31) falhar("Dias de operação cheia inválidos.");
  const cheia = [...new Set(cheiaBruta.map(d => dia(d, "Operação cheia")))].sort();
  if (cheia.some(d => d < de || d > ate)) falhar("Operação cheia fora do mês.");
  const base = await lerMes(cliente, de, ate);
  const gravar: DiaGerado[] = [], semRegra: string[] = [], avisos: { colaborador: string; mensagem: string; inicio: string; fim: string }[] = [];
  const creditos: { colaboradorId: string; feriadoData: string; feriadoNome: string }[] = [];
  let preservados = 0, bloqueados = 0, passados = 0;
  for (const pessoa of base.colaboradores) {
    const regras = pessoa.regrasEscala.map(regraDoBanco);
    if (!regras.some(r => r.vigenteDesde <= ate)) { semRegra.push(pessoa.nome); continue; }
    const admissao = pessoa.dataAdmissao ? diaDeColunaData(pessoa.dataAdmissao) : de;
    const gerados = gerarPorVigencia(regras, de, ate, base.feriados, cheia).filter(d => d.data >= admissao);
    const existentes = base.salvos.filter(d => d.colaboradorId === pessoa.id);
    const travas = gerados.filter(d => cobre(base.ausencias, pessoa.id, d.data));
    const mescla = mesclarEscala(existentes, gerados, travas);
    preservados += mescla.preservados.length; bloqueados += mescla.bloqueados.length;
    // Dia que já passou e tem registro não é reescrito: a geração só preenche lacunas no passado.
    const jaSalvo = new Set(existentes.map(d => d.data));
    const novos = mescla.gravar.filter(d => d.data >= hoje || !jaSalvo.has(d.data));
    passados += mescla.gravar.length - novos.length;
    gravar.push(...novos);
    const finais = new Map<string, Pick<DiaGerado, "colaboradorId" | "data" | "tipo" | "conferir" | "feriado"> & { horaEntrada?: string | null; horaSaida?: string | null }>(existentes.map(d => [d.data, { ...d, feriado: d.feriado ?? undefined, conferir: d.conferir ?? undefined }]));
    for (const d of novos) finais.set(d.data, d);
    const efetivos = [...finais.values()].filter(d => !cobre(base.ausencias, pessoa.id, d.data));
    for (const aviso of avisosDaEscala(efetivos)) avisos.push({ colaborador: pessoa.nome, mensagem: aviso.mensagem, inicio: aviso.inicio, fim: aviso.fim });
    creditos.push(...creditosDeFeriado(efetivos as DiaGerado[]).map(({ colaboradorId, feriadoData, feriadoNome }) => ({ colaboradorId, feriadoData, feriadoNome })));
  }
  const ordem = (a: { colaboradorId: string }, b: { colaboradorId: string }, x: string, y: string) => a.colaboradorId.localeCompare(b.colaboradorId) || x.localeCompare(y);
  gravar.sort((a, b) => ordem(a, b, a.data, b.data)); creditos.sort((a, b) => ordem(a, b, a.feriadoData, b.feriadoData));
  const hash = sha256(JSON.stringify({ mes, cheia, gravar: gravar.map(d => [d.colaboradorId, d.data, d.tipo, d.horaEntrada ?? "", d.horaSaida ?? "", d.feriado ?? "", d.nota ?? "", d.conferir ?? ""]), creditos: creditos.map(c => [c.colaboradorId, c.feriadoData]) }));
  return { de, ate, cheia, gravar, creditos, semRegra, avisos, preservados, bloqueados, passados, hash, pessoas: base.colaboradores.map(c => c.id) };
}

export type PreviaEscala = { mes: string; hash: string; pessoas: number; gravar: number; preservados: number; bloqueados: number; passados: number; semRegra: string[]; avisos: { colaborador: string; mensagem: string; inicio: string; fim: string }[]; creditos: number };
/** Prévia sem gravação. O hash amarra a geração ao que o RH viu. */
export async function previaDoMes(mes: string, operacaoCheia: unknown = []): Promise<PreviaEscala> {
  const c = await calcularMes(prisma, mes, operacaoCheia);
  return { mes, hash: c.hash, pessoas: c.pessoas.length - c.semRegra.length, gravar: c.gravar.length, preservados: c.preservados, bloqueados: c.bloqueados, passados: c.passados, semRegra: c.semRegra, avisos: c.avisos, creditos: c.creditos.length };
}

/** Grava o mês conferido na prévia. Repetir com o mesmo resultado não muda nada. */
export async function gerarMes(sessao: SessaoAtual, entrada: { mes: string; operacaoCheia: unknown; hash: string }) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.escalas", "editar");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"rh-escala-" + entrada.mes}))`;
    const c = await calcularMes(tx, entrada.mes, entrada.operacaoCheia);
    if (c.hash !== entrada.hash) falhar("A escala mudou desde a prévia. Confira a prévia de novo antes de gerar.");
    if (!c.gravar.length && !c.creditos.length) return { gravados: 0, creditos: 0 };
    const porPessoa = new Map<string, DiaGerado[]>();
    for (const d of c.gravar) porPessoa.set(d.colaboradorId, [...(porPessoa.get(d.colaboradorId) ?? []), d]);
    for (const [colaboradorId, dias] of porPessoa) await tx.rhDiaEscala.deleteMany({ where: { colaboradorId, origem: "AUTO", data: { in: dias.map(d => colunaDataDeDia(d.data)) } } });
    await tx.rhDiaEscala.createMany({ data: c.gravar.map(d => ({ colaboradorId: d.colaboradorId, data: colunaDataDeDia(d.data), tipo: d.tipo, origem: "AUTO", horaEntrada: d.horaEntrada ?? null, horaSaida: d.horaSaida ?? null, feriado: d.feriado ?? null, nota: d.nota ?? null, conferir: d.conferir ?? null, atualizadoPorId: sessao.userId })) });
    const criados = await sincronizarCreditos(tx, c.pessoas, c.de, c.ate, c.creditos);
    await auditarRh(tx, sessao, { recurso: "rh.escalas", acao: "ESCALA_GERADA", entidade: "RhDiaEscala", entidadeId: entrada.mes, resumo: `Escala de ${entrada.mes.split("-").reverse().join("/")} gerada: ${c.gravar.length} dias, ${c.preservados} ajustes manuais preservados`, depois: { dias: c.gravar.length, preservados: c.preservados, bloqueados: c.bloqueados, operacaoCheia: c.cheia, creditos: criados } });
    return { gravados: c.gravar.length, creditos: criados };
  }, { timeout: 30_000 });
}

/** Crédito de feriado acompanha a escala enquanto o RH não conferiu; depois de conferido, só o RH muda. */
async function sincronizarCreditos(tx: Tx, colaboradores: string[], de: string, ate: string, devidos: { colaboradorId: string; feriadoData: string; feriadoNome: string }[]) {
  const chave = (c: { colaboradorId: string; feriadoData: string }) => `${c.colaboradorId}|${c.feriadoData}`, esperado = new Set(devidos.map(chave));
  const atuais = await tx.rhCreditoFeriado.findMany({ where: { colaboradorId: { in: colaboradores }, feriadoData: { gte: colunaDataDeDia(de), lte: colunaDataDeDia(ate) } } });
  const existentes = new Map(atuais.map(c => [chave({ colaboradorId: c.colaboradorId, feriadoData: diaDeColunaData(c.feriadoData) }), c]));
  const sobrando = atuais.filter(c => c.status === "PENDENTE_CONFERENCIA" && !esperado.has(chave({ colaboradorId: c.colaboradorId, feriadoData: diaDeColunaData(c.feriadoData) })));
  if (sobrando.length) await tx.rhCreditoFeriado.updateMany({ where: { id: { in: sobrando.map(c => c.id) } }, data: { status: "CANCELADO" } });
  const voltar = devidos.map(d => existentes.get(chave(d))).filter(c => c && c.status === "CANCELADO" && !c.conferidoPorId).map(c => c!.id);
  if (voltar.length) await tx.rhCreditoFeriado.updateMany({ where: { id: { in: voltar } }, data: { status: "PENDENTE_CONFERENCIA" } });
  const novos = devidos.filter(d => !existentes.has(chave(d)));
  if (novos.length) await tx.rhCreditoFeriado.createMany({ data: novos.map(d => ({ colaboradorId: d.colaboradorId, feriadoData: colunaDataDeDia(d.feriadoData), feriadoNome: d.feriadoNome })) });
  return novos.length + voltar.length;
}

export type RegraResumo = { tipo: TipoEscala; horaEntrada: string; horaSaida: string; intervaloMin: number | null; folgaFixa: number | null; folgaFixa2: number | null; domingoACada: number | null; ancoraDomingo: string; inicio12x36: string; acordo12x36: string; vigenteDesde: string };
export type CelulaEscala = { data: string; tipo: CamadaDia["tipo"]; camada: CamadaDia["origem"]; pendente: boolean; manual: boolean; horaEntrada: string; horaSaida: string; nota: string; conferir: string };
export type EscalaMes = {
  mes: string; hoje: string; dias: { data: string; semana: number; feriado: string; empresaFecha: boolean }[];
  pessoas: { id: string; nome: string; cargo: string; setor: string; regra: RegraResumo | null; celulas: CelulaEscala[] }[];
  avisos: { colaborador: string; mensagem: string; inicio: string; fim: string }[]; gerado: boolean;
};
/** Grade do mês em camadas: férias, afastamento, folga aprovada e, por último, o dia da escala. */
export async function consultarEscala(mes: string): Promise<EscalaMes> {
  const { de, ate } = limitesDoMes(mes), base = await lerMes(prisma, de, ate), datas = diasDoPeriodo(de, ate);
  const feriado = new Map(base.feriados.map(f => [f.data, f]));
  const avisos: EscalaMes["avisos"] = [];
  const pessoas = base.colaboradores.map(pessoa => {
    const salvos = new Map(base.salvos.filter(d => d.colaboradorId === pessoa.id).map(d => [d.data, d]));
    const regras = pessoa.regrasEscala, bruta = regras.findLast(r => diaDeColunaData(r.vigenteDesde) <= ate) ?? regras[0];
    const efetivos = [...salvos.values()].filter(d => !cobre(base.ausencias, pessoa.id, d.data)).map(d => ({ ...d, conferir: d.conferir ?? undefined }));
    for (const aviso of avisosDaEscala(efetivos)) avisos.push({ colaborador: pessoa.nome, mensagem: aviso.mensagem, inicio: aviso.inicio, fim: aviso.fim });
    return {
      id: pessoa.id, nome: pessoa.nome, cargo: pessoa.cargo?.nome ?? "", setor: pessoa.cargo?.setor ?? "Sem setor",
      regra: bruta ? { tipo: bruta.tipo as TipoEscala, horaEntrada: bruta.horaEntrada ?? "", horaSaida: bruta.horaSaida ?? "", intervaloMin: bruta.intervaloMin, folgaFixa: bruta.folgaFixa, folgaFixa2: bruta.folgaFixa2, domingoACada: bruta.domingoACada, ancoraDomingo: bruta.ancoraDomingo ? diaDeColunaData(bruta.ancoraDomingo) : "", inicio12x36: bruta.inicio12x36 ?? "", acordo12x36: bruta.acordo12x36 ?? "", vigenteDesde: diaDeColunaData(bruta.vigenteDesde) } : null,
      celulas: datas.map((data): CelulaEscala => {
        const salvo = salvos.get(data), ausencia = base.ausencias.find(a => a.colaboradorId === pessoa.id && a.inicio <= data && data <= a.fim);
        const camada = camadaDoDia({ dia: salvo, ferias: ausencia?.tipo === "FERIAS", afastado: ausencia?.tipo === "AFASTAMENTO",
          folgaAprovada: base.pedidos.some(p => p.colaboradorId === pessoa.id && p.status === "APROVADA" && p.inicio <= data && data <= p.fim),
          folgaPendente: base.pedidos.some(p => p.colaboradorId === pessoa.id && p.status === "PENDENTE" && p.inicio <= data && data <= p.fim) });
        return { data, tipo: camada.tipo, camada: camada.origem, pendente: camada.pendente, manual: salvo?.origem === "MANUAL", horaEntrada: salvo?.horaEntrada ?? "", horaSaida: salvo?.horaSaida ?? "", nota: salvo?.nota ?? "", conferir: salvo?.conferir ?? "" };
      }),
    };
  });
  return { mes, hoje: hojeCivilRh(), dias: datas.map(data => ({ data, semana: diaDaSemana(data), feriado: feriado.get(data)?.nome ?? "", empresaFecha: feriado.get(data)?.empresaFecha ?? false })), pessoas, avisos, gerado: base.salvos.length > 0 };
}

export type EntradaRegra = { colaboradorId: string; tipo: string; horaEntrada: string; horaSaida: string; intervaloMin: number | null; folgaFixa: number | null; folgaFixa2: number | null; domingoACada: number | null; ancoraDomingo: string; inicio12x36: string; acordo12x36: string; vigenteDesde: string };
/** Regra por pessoa, com data de vigência. Uma nova vigência não apaga a anterior. */
export async function salvarRegraEscala(sessao: SessaoAtual, entrada: EntradaRegra) {
  const colaboradorId = idLimpo(entrada.colaboradorId), vigenteDesde = dia(entrada.vigenteDesde, "Vigência");
  if (!(TIPOS_ESCALA as readonly string[]).includes(entrada.tipo)) falhar("Tipo de escala inválido.");
  const tipo = entrada.tipo as TipoEscala, inteiro = (v: unknown) => v == null || v === "" ? null : Number.isInteger(Number(v)) ? Number(v) : falhar("Número inválido.");
  for (const hora of [entrada.horaEntrada, entrada.horaSaida]) if (hora && !HORA_MINUTO.test(hora)) falhar("Hora inválida.");
  const intervaloMin = inteiro(entrada.intervaloMin);
  if (intervaloMin != null && (intervaloMin < 0 || intervaloMin > 240)) falhar("Intervalo entre 0 e 240 minutos.");
  const acordo = textoLimpo(entrada.acordo12x36, 160);
  if (tipo === "12X36" && !acordo) falhar("Informe o acordo ou a convenção que autoriza o 12x36.");
  const dados = {
    tipo, horaEntrada: entrada.horaEntrada || null, horaSaida: entrada.horaSaida || null, intervaloMin,
    folgaFixa: tipo === "12X36" ? null : inteiro(entrada.folgaFixa), folgaFixa2: tipo === "5X2" ? inteiro(entrada.folgaFixa2) : null,
    domingoACada: tipo === "6X1" ? inteiro(entrada.domingoACada) : null, ancoraDomingo: tipo === "6X1" && entrada.ancoraDomingo ? colunaDataDeDia(dia(entrada.ancoraDomingo, "Domingo de referência")) : null,
    inicio12x36: tipo === "12X36" ? entrada.inicio12x36 || null : null, acordo12x36: tipo === "12X36" ? acordo : null,
  };
  const problema = problemaDaRegra({ colaboradorId, ...dados, tipo, ancoraDomingo: dados.ancoraDomingo ? diaDeColunaData(dados.ancoraDomingo) : null, inicio12x36: dados.inicio12x36 as "TRABALHO" | "FOLGA" | null, vigenteDesde });
  if (problema) falhar(problema);
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.escalas", "editar");
    const pessoa = await travarColaborador(tx, colaboradorId);
    if (pessoa.status === "DESLIGADO") falhar("Colaborador desligado não recebe escala.");
    const chave = { colaboradorId_vigenteDesde: { colaboradorId, vigenteDesde: colunaDataDeDia(vigenteDesde) } };
    const regra = await tx.rhRegraEscala.upsert({ where: chave, update: dados, create: { ...dados, colaboradorId, vigenteDesde: colunaDataDeDia(vigenteDesde), criadoPorId: sessao.userId } });
    await auditarRh(tx, sessao, { recurso: "rh.escalas", acao: "REGRA_ESCALA_SALVA", entidade: "RhRegraEscala", entidadeId: regra.id, resumo: `Regra ${tipo.toLowerCase()} de ${pessoa.nome} a partir de ${vigenteDesde.split("-").reverse().join("/")}`, depois: { tipo, vigenteDesde } });
    return { id: regra.id };
  });
}

export type EntradaAjuste = { colaboradorId: string; data: string; tipo: string; horaEntrada: string; horaSaida: string; nota: string; automatico?: boolean };
/** Ajuste manual de um dia: vence a geração automática. `automatico` devolve o dia à regra. */
export async function ajustarDia(sessao: SessaoAtual, entrada: EntradaAjuste) {
  const colaboradorId = idLimpo(entrada.colaboradorId), data = dia(entrada.data, "Dia");
  const coluna = colunaDataDeDia(data), chave = { colaboradorId_data: { colaboradorId, data: coluna } };
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.escalas", "editar");
    const pessoa = await travarColaborador(tx, colaboradorId);
    if (pessoa.status === "DESLIGADO") falhar("Colaborador desligado não recebe escala.");
    const feriado = await tx.rhFeriado.findUnique({ where: { data: coluna } });
    const ausencia = await tx.rhAusencia.findFirst({ where: { colaboradorId, inicio: { lte: coluna }, fim: { gte: coluna } }, select: { tipo: true } });
    const antes = await tx.rhDiaEscala.findUnique({ where: chave });
    let tipoFinal: TipoDia | null;
    if (entrada.automatico) {
      const regras = (await tx.rhRegraEscala.findMany({ where: { colaboradorId }, orderBy: { vigenteDesde: "asc" } })).map(regraDoBanco);
      const gerado = ausencia ? undefined : gerarPorVigencia(regras, data, data, feriado ? [{ data, nome: feriado.nome, empresaFecha: feriado.empresaFecha }] : [], [])[0];
      await tx.rhDiaEscala.deleteMany({ where: { colaboradorId, data: coluna } });
      if (gerado) await tx.rhDiaEscala.create({ data: { colaboradorId, data: coluna, tipo: gerado.tipo, origem: "AUTO", horaEntrada: gerado.horaEntrada ?? null, horaSaida: gerado.horaSaida ?? null, feriado: gerado.feriado ?? null, conferir: gerado.conferir ?? null, atualizadoPorId: sessao.userId, versao: (antes?.versao ?? 0) + 1 } });
      tipoFinal = gerado?.tipo ?? null;
    } else {
      if (!TIPOS_DIA.includes(entrada.tipo as TipoDia)) falhar("Tipo de dia inválido.");
      const tipo = entrada.tipo as TipoDia, nota = textoLimpo(entrada.nota, 240);
      if (!nota || nota.length < 5) falhar("Explique o motivo do ajuste (pelo menos 5 caracteres).");
      if (tipo === "TRABALHO" && ausencia) falhar("Em férias ou afastamento não há turno. Ajuste a ausência antes.");
      const comHora = tipo === "TRABALHO" && (entrada.horaEntrada || entrada.horaSaida);
      if (comHora && !(HORA_MINUTO.test(entrada.horaEntrada) && HORA_MINUTO.test(entrada.horaSaida))) falhar("Informe entrada e saída.");
      const dados = { tipo, origem: "MANUAL", horaEntrada: comHora ? entrada.horaEntrada : null, horaSaida: comHora ? entrada.horaSaida : null, feriado: feriado?.nome ?? null, nota, conferir: null, atualizadoPorId: sessao.userId };
      await tx.rhDiaEscala.upsert({ where: chave, update: { ...dados, versao: { increment: 1 } }, create: { ...dados, colaboradorId, data: coluna } });
      tipoFinal = tipo;
    }
    await sincronizarCreditos(tx, [colaboradorId], data, data, feriado && tipoFinal === "TRABALHO" ? [{ colaboradorId, feriadoData: data, feriadoNome: feriado.nome }] : []);
    await auditarRh(tx, sessao, { recurso: "rh.escalas", acao: entrada.automatico ? "DIA_ESCALA_AUTOMATICO" : "DIA_ESCALA_AJUSTADO", entidade: "RhDiaEscala", entidadeId: `${colaboradorId}:${data}`, resumo: `Escala de ${pessoa.nome} em ${data.split("-").reverse().join("/")}: ${entrada.automatico ? "voltou à regra" : tipoFinal}`, antes: antes ? { tipo: antes.tipo, origem: antes.origem } : null, depois: { tipo: tipoFinal } });
    return { tipo: tipoFinal };
  });
}

// ---------- Feriados, ausências, pedidos de folga, banco de horas e créditos ----------

export type EntradaFeriado = { id?: string; data: string; nome: string; tipo: string; empresaFecha: boolean };
export async function salvarFeriado(sessao: SessaoAtual, entrada: EntradaFeriado) {
  const data = dia(entrada.data, "Feriado"), nome = textoLimpo(entrada.nome, 80) ?? falhar("Informe o nome do feriado.");
  if (!(TIPOS_FERIADO as readonly string[]).includes(entrada.tipo)) falhar("Tipo de feriado inválido.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "editar");
    const repetido = await tx.rhFeriado.findFirst({ where: { data: colunaDataDeDia(data), ...(entrada.id ? { id: { not: idLimpo(entrada.id) } } : {}) }, select: { id: true } });
    if (repetido) falhar("Já existe feriado nesta data.");
    const dados = { data: colunaDataDeDia(data), nome, tipo: entrada.tipo, empresaFecha: entrada.empresaFecha === true };
    const feriado = entrada.id ? await tx.rhFeriado.update({ where: { id: idLimpo(entrada.id) }, data: dados }) : await tx.rhFeriado.create({ data: { ...dados, criadoPorId: sessao.userId } });
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: entrada.id ? "FERIADO_ATUALIZADO" : "FERIADO_CRIADO", entidade: "RhFeriado", entidadeId: feriado.id, resumo: `Feriado ${nome} em ${data.split("-").reverse().join("/")}${dados.empresaFecha ? " (empresa fecha)" : ""}` });
    return { id: feriado.id };
  });
}
export async function removerFeriado(sessao: SessaoAtual, id: string) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "editar");
    const feriado = await tx.rhFeriado.findUnique({ where: { id: idLimpo(id) } });
    if (!feriado) falhar("Feriado não encontrado.");
    if (await tx.rhCreditoFeriado.count({ where: { feriadoData: feriado.data, status: { in: ["DISPONIVEL", "RESERVADO", "COMPENSADO"] } } })) falhar("Há crédito conferido deste feriado. Ele não pode mais ser removido.");
    await tx.rhCreditoFeriado.updateMany({ where: { feriadoData: feriado.data, status: "PENDENTE_CONFERENCIA" }, data: { status: "CANCELADO" } });
    await tx.rhFeriado.delete({ where: { id: feriado.id } });
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: "FERIADO_REMOVIDO", entidade: "RhFeriado", entidadeId: feriado.id, resumo: `Feriado removido: ${feriado.nome} em ${diaDeColunaData(feriado.data).split("-").reverse().join("/")}`, categoria: "CRITICA" });
    return {};
  });
}

export type EntradaAusencia = { colaboradorId: string; tipo: string; inicio: string; fim: string; observacao: string };
/** Férias e afastamentos recusam turno no período; a escala gerada antes fica guardada por baixo. */
export async function registrarAusencia(sessao: SessaoAtual, entrada: EntradaAusencia) {
  const colaboradorId = idLimpo(entrada.colaboradorId), inicio = dia(entrada.inicio, "Início"), fim = dia(entrada.fim, "Fim"), observacao = textoLimpo(entrada.observacao, 240);
  if (!(TIPOS_AUSENCIA as readonly string[]).includes(entrada.tipo)) falhar("Tipo de ausência inválido.");
  if (fim < inicio) falhar("Período inválido.");
  if (numeroDoDia(fim) - numeroDoDia(inicio) + 1 > (entrada.tipo === "FERIAS" ? 30 : 730)) falhar(entrada.tipo === "FERIAS" ? "Férias de no máximo 30 dias por período." : "Afastamento de no máximo 2 anos por registro.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "adicionar");
    const pessoa = await travarColaborador(tx, colaboradorId);
    if (pessoa.status === "DESLIGADO") falhar("Colaborador desligado.");
    if (await tx.rhAusencia.count({ where: { colaboradorId, inicio: { lte: colunaDataDeDia(fim) }, fim: { gte: colunaDataDeDia(inicio) } } })) falhar("Já existe férias ou afastamento nesse período.");
    const ausencia = await tx.rhAusencia.create({ data: { colaboradorId, tipo: entrada.tipo, inicio: colunaDataDeDia(inicio), fim: colunaDataDeDia(fim), observacao, criadoPorId: sessao.userId } });
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: "AUSENCIA_REGISTRADA", entidade: "RhAusencia", entidadeId: ausencia.id, resumo: `${entrada.tipo === "FERIAS" ? "Férias" : "Afastamento"} de ${pessoa.nome}: ${inicio.split("-").reverse().join("/")} a ${fim.split("-").reverse().join("/")}` });
    return { id: ausencia.id };
  });
}
export async function removerAusencia(sessao: SessaoAtual, id: string) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "editar");
    const ausencia = await tx.rhAusencia.findUnique({ where: { id: idLimpo(id) }, include: { colaborador: { select: { nome: true } } } });
    if (!ausencia) falhar("Registro não encontrado.");
    await tx.rhAusencia.delete({ where: { id: ausencia.id } });
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: "AUSENCIA_REMOVIDA", entidade: "RhAusencia", entidadeId: ausencia.id, resumo: `${ausencia.tipo === "FERIAS" ? "Férias" : "Afastamento"} de ${ausencia.colaborador.nome} removido`, categoria: "CRITICA", antes: { inicio: diaDeColunaData(ausencia.inicio), fim: diaDeColunaData(ausencia.fim) } });
    return {};
  });
}

const saldoDoBanco = async (tx: Cliente, colaboradorId: string) => (await tx.rhBancoHorasLancamento.aggregate({ where: { colaboradorId }, _sum: { minutos: true } }))._sum.minutos ?? 0;

export type EntradaPedidoFolga = { colaboradorId: string; tipo: string; inicio: string; fim: string; minutos: number | null; creditoFeriadoId: string; observacao: string };
/** Pedido de folga: do banco de horas (debita na aprovação) ou de crédito de feriado conferido (reserva o crédito). */
export async function registrarPedidoFolga(sessao: SessaoAtual, entrada: EntradaPedidoFolga) {
  const colaboradorId = idLimpo(entrada.colaboradorId), inicio = dia(entrada.inicio, "Início"), observacao = textoLimpo(entrada.observacao, 240);
  if (!(TIPOS_FOLGA as readonly string[]).includes(entrada.tipo)) falhar("Tipo de folga inválido.");
  const tipo = entrada.tipo as typeof TIPOS_FOLGA[number], fim = tipo === "FOLGA_FERIADO" ? inicio : dia(entrada.fim, "Fim");
  if (tipo === "BANCO_HORAS" && entrada.minutos != null && entrada.minutos > 7 * 24 * 60) falhar("Minutos acima do período.");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "adicionar");
    const pessoa = await travarColaborador(tx, colaboradorId);
    if (!["ATIVO", "FERIAS", "AFASTADO"].includes(pessoa.status)) falhar("Só colaborador na equipe pede folga.");
    const outros = (await tx.rhPedidoFolga.findMany({ where: { colaboradorId, status: { in: ["PENDENTE", "APROVADA"] } } })).map(p => ({ id: p.id, colaboradorId, tipo: p.tipo as typeof tipo, inicio: diaDeColunaData(p.inicio), fim: diaDeColunaData(p.fim), status: p.status }));
    validarPedidoFolga({ colaboradorId, tipo, inicio, fim, minutos: tipo === "BANCO_HORAS" ? entrada.minutos : null }, hojeCivilRh(), outros);
    if (await tx.rhAusencia.count({ where: { colaboradorId, inicio: { lte: colunaDataDeDia(fim) }, fim: { gte: colunaDataDeDia(inicio) } } })) falhar("O período cai em férias ou afastamento.");
    let creditoFeriadoId: string | null = null;
    if (tipo === "FOLGA_FERIADO") {
      const reservado = await tx.rhCreditoFeriado.updateMany({ where: { id: idLimpo(entrada.creditoFeriadoId), colaboradorId, status: "DISPONIVEL" }, data: { status: "RESERVADO" } });
      if (reservado.count !== 1) falhar("Escolha um crédito de feriado disponível deste colaborador.");
      creditoFeriadoId = entrada.creditoFeriadoId;
    }
    const pedido = await tx.rhPedidoFolga.create({ data: { colaboradorId, tipo, inicio: colunaDataDeDia(inicio), fim: colunaDataDeDia(fim), minutos: tipo === "BANCO_HORAS" ? entrada.minutos : null, observacao, creditoFeriadoId, criadoPorId: sessao.userId } });
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: "FOLGA_PEDIDA", entidade: "RhPedidoFolga", entidadeId: pedido.id, resumo: `Pedido de folga de ${pessoa.nome}: ${inicio.split("-").reverse().join("/")}${fim !== inicio ? ` a ${fim.split("-").reverse().join("/")}` : ""}` });
    return { id: pedido.id };
  });
}

async function pedidoTravado(tx: Tx, id: string, versao: number) {
  const pedido = await tx.rhPedidoFolga.findUnique({ where: { id: idLimpo(id) }, include: { colaborador: { select: { nome: true } } } });
  if (!pedido) falhar("Pedido não encontrado.");
  await travarColaborador(tx, pedido.colaboradorId);
  const atual = await tx.rhPedidoFolga.findUniqueOrThrow({ where: { id: pedido.id } });
  if (atual.versao !== versao) falhar("Este pedido mudou em outra aba. Recarregue antes de decidir.");
  return { ...atual, nome: pedido.colaborador.nome };
}

/** Aprovar debita o banco de horas na mesma gravação; ninguém decide a própria folga. */
export async function decidirPedidoFolga(sessao: SessaoAtual, entrada: { id: string; versao: number; acao: "APROVAR" | "RECUSAR"; motivo?: string }) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "editar");
    const pedido = await pedidoTravado(tx, entrada.id, entrada.versao);
    const proprio = await tx.rhColaborador.findUnique({ where: { usuarioId: sessao.userId }, select: { id: true } });
    const saldoMin = await saldoDoBanco(tx, pedido.colaboradorId);
    const decisao = decidirFolga({ id: pedido.id, colaboradorId: pedido.colaboradorId, tipo: pedido.tipo as typeof TIPOS_FOLGA[number], inicio: diaDeColunaData(pedido.inicio), fim: diaDeColunaData(pedido.fim), minutos: pedido.minutos, status: pedido.status }, { acao: entrada.acao, motivo: entrada.motivo }, { colaboradorId: proprio?.id }, { saldoMin });
    await tx.rhPedidoFolga.update({ where: { id: pedido.id }, data: { status: decisao.status, motivoRecusa: decisao.motivoRecusa ? textoLimpo(decisao.motivoRecusa, 240) : null, decididoPorId: sessao.userId, decididoEm: new Date(), versao: { increment: 1 } } });
    if (decisao.debitoMinutos) await tx.rhBancoHorasLancamento.create({ data: { colaboradorId: pedido.colaboradorId, minutos: decisao.debitoMinutos, motivo: `Folga aprovada de ${diaDeColunaData(pedido.inicio).split("-").reverse().join("/")}`, pedidoFolgaId: pedido.id, criadoPorId: sessao.userId } });
    if (pedido.creditoFeriadoId) await tx.rhCreditoFeriado.update({ where: { id: pedido.creditoFeriadoId }, data: { status: decisao.status === "APROVADA" ? "COMPENSADO" : "DISPONIVEL" } });
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: decisao.status === "APROVADA" ? "FOLGA_APROVADA" : "FOLGA_RECUSADA", entidade: "RhPedidoFolga", entidadeId: pedido.id, resumo: `Folga de ${pedido.nome} ${decisao.status === "APROVADA" ? "aprovada" : "recusada"}`, depois: { debitoMinutos: decisao.debitoMinutos, saldoDepois: decisao.saldoDepois } });
    return { status: decisao.status, saldoDepois: decisao.saldoDepois };
  });
}

/** Cancela pedido pendente ou folga aprovada que ainda não começou; devolve o débito e o crédito. */
export async function cancelarPedidoFolga(sessao: SessaoAtual, id: string, versao: number) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "editar");
    const pedido = await pedidoTravado(tx, id, versao);
    if (!["PENDENTE", "APROVADA"].includes(pedido.status)) falhar("Pedido já encerrado.");
    if (pedido.status === "APROVADA" && diaDeColunaData(pedido.inicio) < hojeCivilRh()) falhar("Folga já iniciada não pode ser cancelada.");
    await tx.rhPedidoFolga.update({ where: { id: pedido.id }, data: { status: "CANCELADA", versao: { increment: 1 } } });
    const debito = await tx.rhBancoHorasLancamento.findUnique({ where: { pedidoFolgaId: pedido.id } });
    if (debito) await tx.rhBancoHorasLancamento.create({ data: { colaboradorId: pedido.colaboradorId, minutos: -debito.minutos, motivo: `Estorno da folga cancelada de ${diaDeColunaData(pedido.inicio).split("-").reverse().join("/")}`, criadoPorId: sessao.userId } });
    if (pedido.creditoFeriadoId) await tx.rhCreditoFeriado.update({ where: { id: pedido.creditoFeriadoId }, data: { status: "DISPONIVEL" } });
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: "FOLGA_CANCELADA", entidade: "RhPedidoFolga", entidadeId: pedido.id, resumo: `Folga de ${pedido.nome} cancelada`, categoria: "CRITICA", antes: { status: pedido.status }, depois: { estornoMinutos: debito ? -debito.minutos : null } });
    return {};
  });
}

/** Lançamento manual no banco de horas: crédito (positivo) ou débito (negativo), sempre com motivo. */
export async function lancarBancoHoras(sessao: SessaoAtual, entrada: { colaboradorId: string; minutos: number; motivo: string }) {
  const colaboradorId = idLimpo(entrada.colaboradorId), motivo = textoLimpo(entrada.motivo, 240);
  if (!Number.isSafeInteger(entrada.minutos) || entrada.minutos === 0 || Math.abs(entrada.minutos) > 60_000) falhar("Informe as horas do lançamento.");
  if (!motivo || motivo.length < 8) falhar("Explique o lançamento (pelo menos 8 caracteres).");
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "editar");
    const pessoa = await travarColaborador(tx, colaboradorId);
    const lancamento = await tx.rhBancoHorasLancamento.create({ data: { colaboradorId, minutos: entrada.minutos, motivo, criadoPorId: sessao.userId } });
    const saldo = await saldoDoBanco(tx, colaboradorId);
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: "BANCO_HORAS_LANCADO", entidade: "RhBancoHorasLancamento", entidadeId: lancamento.id, resumo: `Banco de horas de ${pessoa.nome}: ${entrada.minutos > 0 ? "+" : ""}${entrada.minutos} min`, depois: { saldo } });
    return { saldo };
  });
}

/** Trabalho em feriado vira crédito só depois que o RH confere. */
export async function conferirCreditoFeriado(sessao: SessaoAtual, id: string, aceitar: boolean) {
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.folgas", "editar");
    const mudou = await tx.rhCreditoFeriado.updateMany({ where: { id: idLimpo(id), status: "PENDENTE_CONFERENCIA" }, data: { status: aceitar ? "DISPONIVEL" : "CANCELADO", conferidoPorId: sessao.userId } });
    if (mudou.count !== 1) falhar("Este crédito já foi conferido.");
    const credito = await tx.rhCreditoFeriado.findUniqueOrThrow({ where: { id }, include: { colaborador: { select: { nome: true } } } });
    await auditarRh(tx, sessao, { recurso: "rh.folgas", acao: aceitar ? "CREDITO_FERIADO_CONFIRMADO" : "CREDITO_FERIADO_RECUSADO", entidade: "RhCreditoFeriado", entidadeId: id, resumo: `Crédito de ${credito.feriadoNome} de ${credito.colaborador.nome} ${aceitar ? "confirmado" : "recusado"}` });
    return {};
  });
}

export type PainelFolgas = {
  hoje: string; colaboradores: { id: string; nome: string; saldoMin: number }[];
  pedidos: { id: string; versao: number; colaboradorId: string; colaborador: string; tipo: string; inicio: string; fim: string; minutos: number | null; status: string; observacao: string; motivoRecusa: string; feriado: string }[];
  ausencias: { id: string; colaborador: string; tipo: string; inicio: string; fim: string; observacao: string }[];
  lancamentos: { id: string; colaborador: string; minutos: number; motivo: string; em: string }[];
  creditos: { id: string; colaboradorId: string; colaborador: string; feriadoData: string; feriadoNome: string; status: string }[];
  feriados: { id: string; data: string; nome: string; tipo: string; empresaFecha: boolean }[];
};
export async function consultarFolgas(): Promise<PainelFolgas> {
  const hoje = hojeCivilRh(), corte = colunaDataDeDia(textoDoDia(numeroDoDia(hoje) - 90)), nome = { select: { nome: true } };
  const [colaboradores, saldos, pedidos, ausencias, lancamentos, creditos, feriados] = await Promise.all([
    prisma.rhColaborador.findMany({ where: { status: { in: NA_EQUIPE } }, orderBy: { nome: "asc" }, select: { id: true, nome: true } }),
    prisma.rhBancoHorasLancamento.groupBy({ by: ["colaboradorId"], _sum: { minutos: true } }),
    prisma.rhPedidoFolga.findMany({ where: { OR: [{ status: "PENDENTE" }, { fim: { gte: corte } }] }, orderBy: [{ inicio: "desc" }], take: 200, include: { colaborador: nome } }),
    prisma.rhAusencia.findMany({ where: { fim: { gte: corte } }, orderBy: { inicio: "desc" }, take: 200, include: { colaborador: nome } }),
    prisma.rhBancoHorasLancamento.findMany({ orderBy: { createdAt: "desc" }, take: 100, include: { colaborador: nome } }),
    prisma.rhCreditoFeriado.findMany({ where: { status: { not: "CANCELADO" } }, orderBy: { feriadoData: "desc" }, take: 200, include: { colaborador: nome } }),
    prisma.rhFeriado.findMany({ where: { data: { gte: colunaDataDeDia(`${hoje.slice(0, 4)}-01-01`) } }, orderBy: { data: "asc" } }),
  ]);
  const feriadoDoCredito = new Map(creditos.map(c => [c.id, c.feriadoNome]));
  return {
    hoje, colaboradores: colaboradores.map(c => ({ ...c, saldoMin: saldos.find(s => s.colaboradorId === c.id)?._sum.minutos ?? 0 })),
    pedidos: pedidos.map(p => ({ id: p.id, versao: p.versao, colaboradorId: p.colaboradorId, colaborador: p.colaborador.nome, tipo: p.tipo, inicio: diaDeColunaData(p.inicio), fim: diaDeColunaData(p.fim), minutos: p.minutos, status: p.status, observacao: p.observacao ?? "", motivoRecusa: p.motivoRecusa ?? "", feriado: p.creditoFeriadoId ? feriadoDoCredito.get(p.creditoFeriadoId) ?? "" : "" })),
    ausencias: ausencias.map(a => ({ id: a.id, colaborador: a.colaborador.nome, tipo: a.tipo, inicio: diaDeColunaData(a.inicio), fim: diaDeColunaData(a.fim), observacao: a.observacao ?? "" })),
    lancamentos: lancamentos.map(l => ({ id: l.id, colaborador: l.colaborador.nome, minutos: l.minutos, motivo: l.motivo, em: l.createdAt.toISOString() })),
    creditos: creditos.map(c => ({ id: c.id, colaboradorId: c.colaboradorId, colaborador: c.colaborador.nome, feriadoData: diaDeColunaData(c.feriadoData), feriadoNome: c.feriadoNome, status: c.status })),
    feriados: feriados.map(f => ({ id: f.id, data: diaDeColunaData(f.data), nome: f.nome, tipo: f.tipo, empresaFecha: f.empresaFecha })),
  };
}

/** Pendências da visão geral: só contagens. */
export async function resumoEscalas() {
  const [pedidos, creditos] = await Promise.all([prisma.rhPedidoFolga.count({ where: { status: "PENDENTE" } }), prisma.rhCreditoFeriado.count({ where: { status: "PENDENTE_CONFERENCIA" } })]);
  return { pedidos, creditos };
}
