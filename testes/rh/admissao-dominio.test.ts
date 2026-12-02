import { describe, expect, it } from "vitest";
import { camposFaltantesDoEnvio, cpfValido, mascararCpf, pendenciasDaJornada, pendenciasParaConcluir, podeIr, problemaDoArquivo, problemasDaAbertura, sanitizarRascunho, tipoDoArquivo, validadeDoLink, validarLink, MENSAGEM_LINK_RECUSADO, type AdmissaoParaConcluir, type Jornada } from "@/lib/rh/admissao-dominio";

// Exemplo do blueprint "Admissão por link" com dados fictícios (CPF de teste com dígito verificador válido).
const CPF = "529.982.247-25";
const jornada: Jornada = { tipoEscala: "6X1", entrada: "07:00", saida: "15:20", intervaloMin: 60, cargaSemanal: 44, horasMensais: "220:00", folgas: [1], fonteConfirmacao: "Chefe de cozinha", confirmadaEm: "2026-11-17", confirmadaParaData: "2026-12-01" };
const assinatura = { assinadoEm: "2026-11-26", hash: "a".repeat(64), revisaoAssinada: 1, revisaoAtual: 1 };
const maria: AdmissaoParaConcluir = {
  status: "DOCS_RECEBIDOS", preenchidoEm: "2026-11-18T20:15:00-03:00", nome: "Maria Exemplo", cargo: "Auxiliar de cozinha", dataAdmissao: "2026-12-01", jornada,
  dados: { cpf: CPF, dataNascimento: "1995-04-10", primeiroEmprego: true, tipoIdentidade: "CNH", identidade: { numero: "123", categoria: "B" }, tituloEleitor: { numero: "1", zona: "2", secao: "3" },
    endereco: { cep: "01000-000", rua: "Rua A", numero: "10" }, banco: { pixTipo: "CPF", pixChave: CPF }, emergencia: { nome: "José Exemplo", telefone: "11999990000" } },
  documentos: { cnh: 1, ctps: 1, comprovante: 1, tituloEleitor: 1 },
  aso: { arquivoPresente: true, hashConfere: true, apto: true, dataExame: "2026-11-25" }, contrato: assinatura, regulamento: null, exigeRegulamento: true, setor: "Cozinha",
};

describe("link da admissão", () => {
  const agora = new Date("2026-11-17T10:00:00-03:00"), expiraEm = validadeDoLink(agora);
  const link = { finalidade: "PREENCHER_ADMISSAO", expiraEm };
  const pendente = { status: "PENDENTE" as const };
  it("vale 7 dias exatos: 09:59 abre, 10:00 recusa", () => {
    expect(validarLink(link, pendente, new Date("2026-11-24T09:59:00-03:00"))).toEqual({ ok: true });
    expect(validarLink(link, pendente, new Date("2026-11-24T10:00:00-03:00"))).toMatchObject({ ok: false, motivo: "VENCIDO", mensagem: MENSAGEM_LINK_RECUSADO });
  });
  it("recusa com a mesma mensagem para revogado, usado, cancelada e já enviada", () => {
    for (const [l, a, motivo] of [
      [{ ...link, revogadoEm: agora }, pendente, "REVOGADO"], [{ ...link, usadoEm: agora }, pendente, "JA_USADO"],
      [link, { status: "CANCELADO" }, "CANCELADA"], [link, { status: "DOCS_RECEBIDOS" }, "JA_ENVIADO"],
      [{ ...link, finalidade: "OUTRA" }, pendente, "FINALIDADE_ERRADA"], [null, pendente, "NAO_ENCONTRADO"],
    ] as const) expect(validarLink(l, a as never, agora)).toEqual({ ok: false, motivo, mensagem: MENSAGEM_LINK_RECUSADO });
  });
  it("rascunho aceita só a lista fechada e limita texto e dependentes", () => {
    const { aceitos, ignorados } = sanitizarRascunho({ cpf: CPF, salarioCentavos: 999999, status: "CONCLUIDO", cargoId: "x", endereco: { rua: "R".repeat(900), admin: { a: 1 } }, dependentes: Array.from({ length: 30 }, () => ({ nome: "Filho" })), tipoIdentidade: "PASSAPORTE" });
    expect(ignorados.sort()).toEqual(["cargoId", "salarioCentavos", "status"]);
    expect(aceitos.endereco?.rua).toHaveLength(500);
    expect(aceitos.endereco).not.toHaveProperty("admin");
    expect(aceitos.dependentes).toHaveLength(20);
    expect(aceitos.tipoIdentidade).toBeUndefined();
  });
});

describe("pendências", () => {
  it("CNH dispensa foto do RG e do CPF; RG antigo pede os dois", () => {
    expect(camposFaltantesDoEnvio(maria.dados, maria.documentos)).toEqual([]);
    const rg = camposFaltantesDoEnvio({ ...maria.dados, tipoIdentidade: "RG_ANTIGO" }, maria.documentos).map(p => p.chave);
    expect(rg).toEqual(["identidade", "fotoCpf"]);
  });
  it("falta só o regulamento do setor e conclui depois de assinado", () => {
    expect(pendenciasParaConcluir(maria, "2026-11-27")).toEqual([{ chave: "regulamento", texto: "Regulamento do setor (Cozinha) assinado" }]);
    expect(pendenciasParaConcluir({ ...maria, regulamento: assinatura }, "2026-11-27")).toEqual([]);
    expect(pendenciasParaConcluir({ ...maria, exigeRegulamento: false }, "2026-11-27")).toEqual([]);
  });
  it("ASO: exame no dia da admissão passa; inapto nunca é dispensado; dispensa só de administrador cobre a falta", () => {
    const completa = { ...maria, regulamento: assinatura };
    const chaves = (a: AdmissaoParaConcluir, hoje = "2026-12-01") => pendenciasParaConcluir(a, hoje).map(p => p.chave);
    expect(chaves({ ...completa, aso: { ...maria.aso!, dataExame: "2026-12-01" } })).toEqual([]);
    expect(chaves({ ...completa, aso: { ...maria.aso!, dataExame: "2026-12-02" } }, "2026-12-03")).toEqual(["aso"]);
    expect(chaves({ ...completa, aso: { ...maria.aso!, apto: false }, dispensaAso: { autorAdministrador: true, motivo: "Clínica fechada na semana" } })).toEqual(["aso"]);
    expect(chaves({ ...completa, aso: { ...maria.aso!, hashConfere: false } })).toEqual(["aso"]);
    expect(chaves({ ...completa, aso: { ...maria.aso!, dataValidade: "2026-11-30" } })).toEqual(["aso"]);
    expect(chaves({ ...completa, aso: null })).toEqual(["aso"]);
    expect(chaves({ ...completa, aso: null, dispensaAso: { autorAdministrador: false, motivo: "Clínica fechada na semana" } })).toEqual(["aso"]);
    expect(chaves({ ...completa, aso: null, dispensaAso: { autorAdministrador: true, motivo: "Clínica fechada na semana" } })).toEqual([]);
    expect(chaves({ ...completa, aso: null, dispensaAso: { autorAdministrador: true, motivo: "Clínica fechada na semana", revogadaEm: new Date() } })).toEqual(["aso"]);
  });
  it("contrato assinado em revisão anterior e mudança da data de admissão bloqueiam", () => {
    const completa = { ...maria, regulamento: assinatura };
    expect(pendenciasParaConcluir({ ...completa, contrato: { ...assinatura, revisaoAtual: 2 } }, "2026-11-27").map(p => p.chave)).toEqual(["contrato"]);
    expect(pendenciasParaConcluir({ ...completa, dataAdmissao: "2026-12-02" }, "2026-11-27").map(p => p.chave)).toEqual(["escala"]);
    expect(pendenciasParaConcluir({ ...completa, status: "PENDENTE", preenchidoEm: null }, "2026-11-27").map(p => p.chave)).toEqual(["envio"]);
    expect(pendenciasParaConcluir({ ...completa, status: "CANCELADO" }, "2026-11-27")).toEqual([{ chave: "status", texto: "Admissão cancelada" }]);
  });
  it("jornada nunca presumida", () => {
    expect(pendenciasDaJornada(null)).toEqual(["jornada não informada"]);
    expect(pendenciasDaJornada(jornada)).toEqual([]);
    expect(pendenciasDaJornada({ ...jornada, tipoEscala: "12X36", folgas: [] })).toEqual(["plantão de 12 horas"]);
    expect(pendenciasDaJornada({ ...jornada, tipoEscala: "5X2", folgas: [6, 6] })).toEqual(["duas folgas fixas"]);
    expect(pendenciasDaJornada({ ...jornada, intervaloMin: 600, cargaSemanal: 61, horasMensais: "220", fonteConfirmacao: "" })).toEqual(["intervalo", "carga semanal", "horas mensais", "confirmação do RH"]);
  });
});

describe("abertura e arquivos", () => {
  const entrada = { nome: "Maria Exemplo", celular: "(11) 99999-0000", email: "maria@example.com", salarioCentavos: 190000, tipoContrato: "EXPERIENCIA_45_45", dataAdmissao: "2026-12-01", jornada };
  it("abre com jornada confirmada e recusa dados inválidos", () => {
    expect(problemasDaAbertura(entrada, "2026-11-17", false)).toEqual([]);
    expect(problemasDaAbertura({ ...entrada, nome: "Maria", celular: "123", cpf: "111.111.111-11", salarioCentavos: 0 }, "2026-11-17", false)).toHaveLength(4);
    expect(problemasDaAbertura({ ...entrada, jornada: { ...jornada, confirmadaParaData: "2026-11-30" } }, "2026-11-17", false)).toEqual(["A jornada precisa ser confirmada para a data de admissão."]);
    expect(problemasDaAbertura({ ...entrada, dataAdmissao: "2027-03-01", jornada: { ...jornada, confirmadaParaData: "2027-03-01" } }, "2026-11-17", true)).toEqual(["A data de admissão pode ser até 60 dias no futuro."]);
  });
  it("data retroativa só por administrador, em janela curta", () => {
    const retro = (data: string) => ({ ...entrada, dataAdmissao: data, jornada: { ...jornada, confirmadaParaData: data } });
    expect(problemasDaAbertura(retro("2026-11-10"), "2026-11-17", false)).toHaveLength(1);
    expect(problemasDaAbertura(retro("2026-11-10"), "2026-11-17", true)).toEqual([]);
    expect(problemasDaAbertura(retro("2026-10-01"), "2026-11-17", true)).toHaveLength(1);
  });
  it("valida CPF pelo dígito verificador e mascara", () => {
    expect(cpfValido(CPF)).toBe(true);
    expect(cpfValido("529.982.247-26")).toBe(false);
    expect(cpfValido("000.000.000-00")).toBe(false);
    expect(mascararCpf(CPF)).toBe("***.***.247-**");
  });
  it("confere o arquivo pelos bytes e recusa SVG, HTML e PDF grande", () => {
    const de = (texto: string, tamanho = 64) => { const b = new Uint8Array(tamanho); b.set(Buffer.from(texto, "latin1")); return b; };
    expect(tipoDoArquivo(de("\xff\xd8\xff\xe0"))?.mime).toBe("image/jpeg");
    expect(tipoDoArquivo(de("\x89PNG\r\n\x1a\n"))?.mime).toBe("image/png");
    expect(tipoDoArquivo(de("RIFF\0\0\0\0WEBP"))?.mime).toBe("image/webp");
    expect(tipoDoArquivo(de("%PDF-1.7"))?.mime).toBe("application/pdf");
    expect(problemaDoArquivo(de("<svg xmlns='http://www.w3.org/2000/svg'>"))).toMatch(/foto/);
    expect(problemaDoArquivo(de("<!doctype html>"))).toMatch(/foto/);
    expect(problemaDoArquivo(de("%PDF-1.7", 5 * 1024 * 1024 + 1))).toBe("PDF de até 5 MB.");
    expect(problemaDoArquivo(de("%PDF-1.7"))).toBeNull();
  });
  it("status finais não avançam", () => {
    expect(podeIr("PENDENTE", "DOCS_RECEBIDOS")).toBe(true);
    expect(podeIr("PENDENTE", "CONCLUIDO")).toBe(false);
    expect(podeIr("CONCLUIDO", "CANCELADO")).toBe(false);
    expect(podeIr("CANCELADO", "PENDENTE")).toBe(false);
  });
});
