import { describe, expect, it } from "vitest";
import { conferirCodigo, corteDeAcesso, documentosDaEntrega, fimDoAviso, gerarCodigo, hashRecibo, podeAlterarAnexo, podeAlterarCondicoes, podeAvancar, prazoPagamento, situacaoPrazo, terminoDoContrato, validarAssinatura, type Processo } from "@/lib/rh/desligamento-dominio";

// Exemplo do blueprint "Rescisão": João Exemplo, sem justa causa, aviso indenizado em 20/11/2026. Dados fictícios.
const sha = (c: string) => c.repeat(64);
const retorno: Processo = {
  id: "dsl-exemplo-1", etapa: "RETORNO_CONTABILIDADE", tipo: "SEM_JUSTA_CAUSA", tipoAviso: "INDENIZADO", dataDesligamento: "2026-11-20",
  pedidoContadorEm: "2026-11-20T11:00:00-03:00", valorLiquidoCentavos: 321845, multaFgtsCentavos: null, chavePix: "chave-pix-ficticia",
  anexos: {
    trct: { nome: "Termo de Rescisão (TRCT)", sha256: "4f48b24935efb8363bca1b8958c65d45bb9facd8e20aa5c95c71356fa8cc2d3b", bytes: 48211 },
    termo_quitacao: { nome: "Termo de Quitação", sha256: "d6291ec4f5910bf473b9a0321a0cb49d4592c6f485abb69e1540797799d2b604", bytes: 31877 },
    extrato_fgts: { nome: "Extrato do FGTS", sha256: "9d34eac354a17a4be3c04227d8fd5ee5821bf850df7fa9985ec1e8e733aa9fac", bytes: 22640 },
  }, entregas: [],
};
const codigos = (r: { bloqueios: { codigo: string }[] }) => r.bloqueios.map(b => b.codigo);

describe("prazo de pagamento", () => {
  it("10 dias corridos a partir do dia seguinte e situações do quadro", () => {
    expect(terminoDoContrato(retorno)).toBe("2026-11-20");
    const prazo = prazoPagamento("2026-11-20");
    expect(prazo).toBe("2026-11-30");
    expect(["2026-11-24", "2026-11-27", "2026-11-30", "2026-12-01"].map(h => situacaoPrazo(prazo, h).situacao)).toEqual(["NO_PRAZO", "URGENTE", "HOJE", "VENCIDO"]);
    expect(situacaoPrazo(null, "2026-11-24").situacao).toBe("SEM_DATA");
  });
  it("aviso trabalhado termina conforme os dias do contador e o prazo pode antecipar", () => {
    const aviso = { tipoAviso: "TRABALHADO", inicioAviso: "2026-10-21", diasAviso: 30 };
    expect(terminoDoContrato(aviso)).toBe("2026-11-19");
    expect(fimDoAviso("2026-10-21", 33)).toBe("2026-11-22");
    expect(prazoPagamento("2026-11-19")).toBe("2026-11-29");
    expect(prazoPagamento("2026-11-19", { dias: 10, diaSemExpediente: "ANTECIPAR" })).toBe("2026-11-27");
    expect(prazoPagamento("2026-11-19", { dias: 10, diaSemExpediente: "ADIAR" })).toBe("2026-11-30");
    expect(prazoPagamento("2026-11-19", { dias: 10 }, "2026-11-25")).toBe("2026-11-25");
    expect(() => fimDoAviso("2026-10-21", 0)).toThrow(/contador/);
    expect(terminoDoContrato({ tipoAviso: "TRABALHADO", inicioAviso: "2026-10-21" })).toBeNull();
  });
  it("dias úteis pulam fim de semana e feriado", () => {
    expect(prazoPagamento("2026-11-19", { dias: 2, contagem: "UTEIS", feriados: ["2026-11-20"] })).toBe("2026-11-24");
  });
});

describe("travas de etapa", () => {
  it("encerrar o vínculo devolve o que falta e libera com tudo", () => {
    expect(codigos(podeAvancar(retorno, "AGUARDANDO_PAGAMENTO"))).toEqual(["COMUNICADO", "MULTA_FGTS", "GUIA_FGTS"]);
    const completo: Processo = { ...retorno, multaFgtsCentavos: 115200, anexos: { ...retorno.anexos, comunicado: { sha256: sha("9") }, guia_fgts: { sha256: sha("3") } } };
    expect(podeAvancar(completo, "AGUARDANDO_PAGAMENTO").ok).toBe(true);
    const aguardando: Processo = { ...completo, etapa: "AGUARDANDO_PAGAMENTO" };
    expect(codigos(podeAvancar(aguardando, "CONCLUIDO"))).toEqual(["COMPROVANTE_PAGAMENTO", "COMPROVANTE_GUIA_FGTS"]);
    expect(codigos(podeAvancar(aguardando, "CANCELADO", { motivo: "Motivo suficiente" }))).toEqual(["VINCULO_ENCERRADO"]);
    expect(podeAvancar(aguardando, "RETORNO_CONTABILIDADE", { motivo: "TRCT veio com erro" }).ok).toBe(true);
    expect(codigos(podeAvancar(aguardando, "RETORNO_CONTABILIDADE"))).toEqual(["MOTIVO"]);
  });
  it("não pula nem volta etapa, e exige o documento do tipo", () => {
    const inicial: Processo = { etapa: "DADOS_INICIAIS", tipo: "PEDIDO_DEMISSAO", tipoAviso: "DISPENSADO", dataDesligamento: "2026-11-20", anexos: {} };
    expect(codigos(podeAvancar(inicial, "AGUARDANDO_CONTABILIDADE"))).toEqual(["CARTA_DEMISSAO"]);
    expect(codigos(podeAvancar(inicial, "RETORNO_CONTABILIDADE"))).toEqual(["PULO_DE_ETAPA"]);
    expect(codigos(podeAvancar(retorno, "DADOS_INICIAIS"))).toEqual(["VOLTA_NAO_PERMITIDA"]);
    expect(codigos(podeAvancar({ ...inicial, etapa: "AGUARDANDO_CONTABILIDADE" }, "RETORNO_CONTABILIDADE"))).toEqual(["PEDIDO_CONTADOR"]);
    expect(codigos(podeAvancar({ ...inicial, etapa: "CANCELADO" }, "AGUARDANDO_CONTABILIDADE"))).toEqual(["PROCESSO_CANCELADO"]);
    expect(codigos(podeAvancar({ etapa: "DADOS_INICIAIS", tipo: "COM_JUSTA_CAUSA", tipoAviso: "NAO_APLICA", dataDesligamento: "2026-11-20", anexos: {} }, "AGUARDANDO_CONTABILIDADE")))
      .toEqual(["PROVAS_FALTA_GRAVE", "JUSTA_CAUSA_ALINEA", "JUSTA_CAUSA_DATA_FATO", "JUSTA_CAUSA_DESCRICAO"]);
    expect(codigos(podeAvancar({ etapa: "DADOS_INICIAIS", tipo: "SEM_JUSTA_CAUSA", tipoAviso: "TRABALHADO", anexos: {} }, "AGUARDANDO_CONTABILIDADE"))).toEqual(["INICIO_AVISO", "DIAS_AVISO"]);
  });
  it("anexo trava depois da etapa dona e arquivo de recibo assinado não sai", () => {
    expect(codigos(podeAlterarAnexo({ ...retorno, etapa: "AGUARDANDO_PAGAMENTO" }, "trct"))).toEqual(["ETAPA_PASSOU"]);
    expect(podeAlterarAnexo(retorno, "trct").ok).toBe(true);
    expect(codigos(podeAlterarAnexo({ ...retorno, entregas: [{ assinadoEm: new Date(), documentos: [{ sha256: retorno.anexos.trct!.sha256 }] }] }, "trct"))).toEqual(["EM_RECIBO_ASSINADO"]);
    expect(codigos(podeAlterarAnexo({ ...retorno, etapa: "CONCLUIDO" }, "comprovante_pagamento", "ENVIAR"))).toEqual(["PROCESSO_FECHADO"]);
  });
  it("condições não mudam depois de documentos emitidos", () => {
    expect(podeAlterarCondicoes(retorno)).toEqual({ ok: false, motivos: ["trct", "termo_quitacao", "valor_liquido"] });
    expect(podeAlterarCondicoes({ etapa: "DADOS_INICIAIS", anexos: {} }).ok).toBe(true);
  });
  it("exceção de acesso tem limite e motivo", () => {
    expect(corteDeAcesso("2026-11-20", null)).toEqual({ imediato: true });
    expect(corteDeAcesso("2026-11-20", { ate: "2026-12-05", motivo: "Passagem de serviço" })).toMatchObject({ imediato: false, revogarApos: "2026-12-05" });
    expect(() => corteDeAcesso("2026-11-20", { ate: "2027-02-01", motivo: "Passagem de serviço" })).toThrow(/60 dias/);
    expect(() => corteDeAcesso("2026-11-20", { ate: "2026-11-25", motivo: "curto" })).toThrow(/motivo/);
  });
});

describe("entrega e recibo", () => {
  const documentos = documentosDaEntrega(retorno, ["trct", "termo_quitacao", "extrato_fgts"]);
  const evidencias = {
    entregaId: "ent-exemplo-1", nome: "João Exemplo", cpf: "000.000.000-00", assinadoEm: "2026-11-25T19:40:00-03:00",
    textoAceite: "Confirmo que recebi os documentos listados neste recibo. A confirmação se refere à entrega dos arquivos e preserva meu direito de questionar valores ou informações.",
    metodo: "CPF_CODIGO_WHATSAPP", verificadoEm: "2026-11-25T19:31:00-03:00", ip: "203.0.113.10", dispositivo: "Navegador de celular (exemplo)",
    local: null, localAusencia: "negada", selfieSha256: "677f4cee8c7787f8c3f8ab4f3795b53f288b61fafb050e1b62b9ef4f4e94b403", termoLidoEm: "2026-11-25T19:36:00-03:00",
  };
  it("o TRCT sempre vai no link", () => {
    expect(() => documentosDaEntrega(retorno, ["termo_quitacao"])).toThrow(/TRCT/);
    expect(() => documentosDaEntrega(retorno, ["trct", "guia_fgts"])).toThrow(/ausente/);
  });
  it("hash do recibo confere com o exemplo, ignora a ordem e muda com um byte", () => {
    const esperado = "ba06e7b8da78dd563fd23aca58f2ec37e82b333544b7308ee07074415a922ae3";
    expect(hashRecibo(documentos, evidencias)).toBe(esperado);
    expect(hashRecibo([...documentos].reverse(), Object.fromEntries(Object.entries(evidencias).reverse()))).toBe(esperado);
    expect(hashRecibo(documentos.map(d => d.chave === "trct" ? { ...d, sha256: sha("0") } : d), evidencias)).not.toBe(esperado);
    expect(() => hashRecibo(documentos, { ...evidencias, termoLidoEm: "" })).toThrow(/termoLidoEm/);
  });
  it("confirmação exige código, leitura, aceite e evidências ou ausência aceita", () => {
    const entrega = { expiraEm: "2026-12-08T10:00:00-03:00", verificadoEm: "2026-11-25T19:31:00-03:00", sessaoExpiraEm: "2026-11-25T20:31:00-03:00" };
    const agora = new Date("2026-11-25T19:40:00-03:00");
    const envio = { aceite: true, rolouAteOFim: true, selfieSha256: evidencias.selfieSha256, local: null, ausencias: { local: "negada" } };
    expect(validarAssinatura(entrega, envio, agora).ok).toBe(true);
    expect(codigos(validarAssinatura(entrega, envio, agora, { aceitaAusencia: { selfie: true, local: false } }))).toEqual(["LOCALIZACAO"]);
    expect(codigos(validarAssinatura({ ...entrega, verificadoEm: null }, { aceite: false }, agora))).toEqual(["CODIGO", "ACEITE", "LEITURA", "SELFIE", "LOCALIZACAO"]);
    expect(codigos(validarAssinatura({ ...entrega, assinadoEm: agora }, envio, new Date("2026-12-09T10:00:00-03:00")))).toEqual(["LINK_EXPIRADO", "JA_CONFIRMADO", "CODIGO"]);
  });
  it("código de 6 dígitos vale 15 minutos e 5 tentativas", () => {
    const agora = new Date("2026-11-25T19:30:00-03:00");
    const { codigo, registro } = gerarCodigo("ent-1", agora);
    expect(codigo).toMatch(/^\d{6}$/);
    expect(conferirCodigo("ent-1", registro, codigo, agora)).toMatchObject({ ok: true, tentativas: 1 });
    expect(conferirCodigo("ent-2", registro, codigo, agora).ok).toBe(false);
    expect(conferirCodigo("ent-1", registro, "abc", agora).motivo).toBe("CODIGO_INVALIDO");
    expect(conferirCodigo("ent-1", registro, codigo, new Date(agora.getTime() + 15 * 60_000)).motivo).toBe("CODIGO_EXPIRADO");
    expect(conferirCodigo("ent-1", { ...registro, tentativas: 5 }, codigo, agora).motivo).toBe("TENTATIVAS");
    expect(conferirCodigo("ent-1", null, codigo, agora).motivo).toBe("SEM_CODIGO");
  });
});
