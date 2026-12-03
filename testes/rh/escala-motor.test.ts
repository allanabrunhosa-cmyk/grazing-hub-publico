import { describe, expect, it } from "vitest";
import { avisosDaEscala, camadaDoDia, creditosDeFeriado, decidirFolga, gerarDias, mesclarEscala, validarPedidoFolga, type RegraEscala } from "@/lib/rh/escala-motor";

// Exemplo do blueprint "Escala e plantão": novembro de 2026, feriados em 02, 15 e 20/11, empresa aberta.
const FERIADOS = [["2026-11-02", "Finados"], ["2026-11-15", "Proclamação da República"], ["2026-11-20", "Consciência Negra"]].map(([data, nome]) => ({ data, nome, empresaFecha: false }));
const ana: RegraEscala = { colaboradorId: "ana", tipo: "6X1", folgaFixa: 1, domingoACada: 3, ancoraDomingo: "2026-11-01", horaEntrada: "15:00", horaSaida: "23:20" };
const mes = (regra: RegraEscala, opcoes = {}) => gerarDias(regra, "2026-11-01", "2026-11-30", FERIADOS, opcoes);
const datas = (dias: { data: string; tipo: string }[], tipo: string) => dias.filter(d => d.tipo === tipo).map(d => d.data.slice(8));

describe("motor de escala", () => {
  it("6x1: folga fixa sempre vale e o domingo do rodízio é descanso a mais", () => {
    const dias = mes(ana);
    expect(datas(dias, "FOLGA")).toEqual(["02", "09", "16", "23", "30"]);
    expect(datas(dias, "DSR")).toEqual(["01", "22"]);
    expect(datas(dias, "TRABALHO")).toHaveLength(23);
    expect(avisosDaEscala(dias)).toEqual([]);
    expect(creditosDeFeriado(dias).map(c => c.feriadoData)).toEqual(["2026-11-15", "2026-11-20"]);
    expect(creditosDeFeriado(dias).every(c => c.status === "PENDENTE_CONFERENCIA")).toBe(true);
  });

  it("avisa 7 dias seguidos e interjornada curta sem bloquear", () => {
    const dias = mes(ana).map(d => d.data === "2026-11-23" ? { ...d, tipo: "TRABALHO" as const, horaEntrada: "15:00", horaSaida: "23:20" } : d);
    expect(avisosDaEscala(dias)).toEqual([expect.objectContaining({ tipo: "DIAS_SEGUIDOS", inicio: "2026-11-23", fim: "2026-11-29", dias: 7 })]);
    const cedo = dias.map(d => d.data === "2026-11-29" ? { ...d, horaEntrada: "08:00" } : d);
    expect(avisosDaEscala(cedo)).toContainEqual(expect.objectContaining({ tipo: "INTERJORNADA", minutos: 520, mensagem: "Só 8 h 40 min entre a saída e a entrada seguinte" }));
  });

  it("operação cheia leva o DSR para o mesmo dia da semana anterior", () => {
    const dias = mes(ana, { operacaoCheia: ["2026-11-22"] });
    expect(dias.find(d => d.data === "2026-11-22")?.tipo).toBe("TRABALHO");
    expect(dias.find(d => d.data === "2026-11-15")?.tipo).toBe("DSR");
  });

  it("6x1 sem âncora não escolhe o domingo e pede conferência", () => {
    const dias = mes({ ...ana, ancoraDomingo: null });
    expect(datas(dias, "DSR")).toEqual([]);
    expect(avisosDaEscala(dias).filter(a => a.tipo === "CONFERIR")).toHaveLength(5);
  });

  it("12x36 alterna desde a vigência do acordo e ignora operação cheia", () => {
    const bruno: RegraEscala = { colaboradorId: "bruno", tipo: "12X36", vigenteDesde: "2026-11-01", inicio12x36: "TRABALHO" };
    const dias = mes(bruno, { operacaoCheia: ["2026-11-02"] });
    expect(datas(dias, "TRABALHO")).toHaveLength(15);
    expect(datas(dias, "TRABALHO").every(d => Number(d) % 2 === 1)).toBe(true);
    expect(() => mes({ ...bruno, vigenteDesde: null })).toThrow(/vigência/);
  });

  it("5x2 exige duas folgas diferentes", () => {
    const carla: RegraEscala = { colaboradorId: "carla", tipo: "5X2", folgaFixa: 6, folgaFixa2: 0 };
    const dias = mes(carla);
    expect(datas(dias, "FOLGA")).toHaveLength(9);
    expect(datas(dias, "TRABALHO")).toHaveLength(21);
    expect(() => mes({ ...carla, folgaFixa2: 6 })).toThrow(/duas folgas/);
  });

  it("empresa fechada no feriado vira FERIADO e interrompe a sequência", () => {
    const dias = gerarDias(ana, "2026-11-01", "2026-11-30", [{ data: "2026-11-20", nome: "Consciência Negra", empresaFecha: true }]);
    expect(dias.find(d => d.data === "2026-11-20")?.tipo).toBe("FERIADO");
    expect(creditosDeFeriado(dias)).toEqual([]);
  });

  it("recusa período acima do limite, datas inexistentes e âncora fora do domingo", () => {
    expect(() => gerarDias(ana, "2026-01-01", "2026-06-30")).toThrow(/Período inválido/);
    expect(() => gerarDias(ana, "2026-02-30", "2026-03-01")).toThrow(/Data inválida/);
    expect(() => mes({ ...ana, ancoraDomingo: "2026-11-02" })).toThrow(/domingo/);
  });

  it("geração preserva ajuste manual e bloqueia férias", () => {
    const gerados = mes(ana).slice(0, 3);
    const r = mesclarEscala([{ colaboradorId: "ana", data: "2026-11-02", origem: "MANUAL" }], gerados, [{ colaboradorId: "ana", data: "2026-11-03" }]);
    expect(r.gravar.map(d => d.data)).toEqual(["2026-11-01"]);
    expect(r.preservados.map(d => d.data)).toEqual(["2026-11-02"]);
    expect(r.bloqueados.map(d => d.data)).toEqual(["2026-11-03"]);
  });

  it("lê o dia em camadas e não confunde dia sem linha com folga", () => {
    expect(camadaDoDia({}).tipo).toBe("SEM_ESCALA");
    expect(camadaDoDia({ dia: { tipo: "TRABALHO" }, folgaAprovada: true }).tipo).toBe("FOLGA");
    expect(camadaDoDia({ dia: { tipo: "TRABALHO" }, folgaAprovada: true, ferias: true }).tipo).toBe("FERIAS");
    expect(camadaDoDia({ dia: { tipo: "TRABALHO" }, folgaPendente: true })).toEqual({ tipo: "TRABALHO", origem: "escala", pendente: true });
  });
});

describe("folgas", () => {
  const pedido = { id: "p1", colaboradorId: "ana", tipo: "BANCO_HORAS" as const, inicio: "2026-11-25", fim: "2026-11-25", minutos: 440 };
  it("valida passado, limite de 7 dias e sobreposição", () => {
    expect(validarPedidoFolga(pedido, "2026-11-20").status).toBe("PENDENTE");
    expect(() => validarPedidoFolga(pedido, "2026-11-26")).toThrow(/passado/);
    expect(() => validarPedidoFolga({ ...pedido, fim: "2026-12-02" }, "2026-11-20")).toThrow(/7 dias/);
    expect(() => validarPedidoFolga(pedido, "2026-11-20", [{ ...pedido, id: "p0", status: "APROVADA" }])).toThrow(/Já existe/);
  });
  it("aprovação debita o banco na mesma decisão e ninguém decide a própria folga", () => {
    const aberto = { ...pedido, status: "PENDENTE" };
    expect(decidirFolga(aberto, { acao: "APROVAR" }, {}, { saldoMin: 600 })).toMatchObject({ status: "APROVADA", debitoMinutos: -440, saldoDepois: 160 });
    expect(() => decidirFolga(aberto, { acao: "APROVAR" }, {}, { saldoMin: 100 })).toThrow(/insuficiente/);
    expect(() => decidirFolga(aberto, { acao: "APROVAR" }, { colaboradorId: "ana" }, { saldoMin: 600 })).toThrow(/própria folga/);
    expect(() => decidirFolga(aberto, { acao: "RECUSAR", motivo: "não" }, {})).toThrow(/motivo/);
    expect(decidirFolga({ ...aberto, tipo: "FOLGA_FERIADO" }, { acao: "APROVAR" }, {}).debitoMinutos).toBeNull();
    expect(() => decidirFolga({ ...aberto, status: "APROVADA" }, { acao: "APROVAR" }, {})).toThrow(/já decidido/);
  });
});
