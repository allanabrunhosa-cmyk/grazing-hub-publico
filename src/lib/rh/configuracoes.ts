import "server-only";
import { prisma } from "@/lib/prisma";
import type { SessaoAtual } from "@/lib/session";
import { auditarRh, configuracaoRh, exigirNaTransacao, textoLimpo } from "./comum";
import { falhar } from "./datas";

export type ConfiguracaoRh = {
  exigirTituloEleitor: boolean; diasAnonimizar: number; diasRetroativosAdmissao: number; clinicaAso: string; emailContador: string;
  prazoDias: number; prazoContagem: "CORRIDOS" | "UTEIS"; prazoDiaSemExpediente: "MANTER" | "ANTECIPAR" | "ADIAR"; aceitaAusenciaSelfie: boolean; aceitaAusenciaLocal: boolean; tetoDiariaCentavos: number | null;
};
const inteiro = (valor: unknown, minimo: number, maximo: number, nome: string) => Number.isInteger(valor) && (valor as number) >= minimo && (valor as number) <= maximo ? valor as number : falhar(`${nome}: informe um número de ${minimo} a ${maximo}.`);

export async function consultarConfiguracaoRh(): Promise<ConfiguracaoRh> {
  const c = await configuracaoRh(), regra = (c.regraPrazoRescisao ?? {}) as { dias?: number; contagem?: string; diaSemExpediente?: string };
  return { exigirTituloEleitor: c.exigirTituloEleitor, diasAnonimizar: c.diasAnonimizar, diasRetroativosAdmissao: c.diasRetroativosAdmissao, clinicaAso: c.clinicaAso ?? "", emailContador: c.emailContador ?? "",
    prazoDias: Number(regra.dias) || 10, prazoContagem: regra.contagem === "UTEIS" ? "UTEIS" : "CORRIDOS", prazoDiaSemExpediente: regra.diaSemExpediente === "ANTECIPAR" || regra.diaSemExpediente === "ADIAR" ? regra.diaSemExpediente : "MANTER",
    aceitaAusenciaSelfie: c.aceitaAusenciaSelfie, aceitaAusenciaLocal: c.aceitaAusenciaLocal, tetoDiariaCentavos: c.tetoDiariaCentavos };
}

/** Regras ajustáveis do RH. Prazos e documentos são os combinados com o contador; o sistema não decide por ele. */
export async function salvarConfiguracaoRh(sessao: SessaoAtual, e: ConfiguracaoRh) {
  const email = textoLimpo(e.emailContador, 160)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) falhar("E-mail do contador inválido.");
  if (!["CORRIDOS", "UTEIS"].includes(e.prazoContagem) || !["MANTER", "ANTECIPAR", "ADIAR"].includes(e.prazoDiaSemExpediente)) falhar("Regra de prazo inválida.");
  if (e.tetoDiariaCentavos != null && (!Number.isSafeInteger(e.tetoDiariaCentavos) || e.tetoDiariaCentavos <= 0 || e.tetoDiariaCentavos > 10_000_000)) falhar("Teto da diária inválido.");
  const dados = {
    tetoDiariaCentavos: e.tetoDiariaCentavos ?? null, exigirTituloEleitor: e.exigirTituloEleitor === true, diasAnonimizar: inteiro(e.diasAnonimizar, 1, 365, "Dias para anonimizar"), diasRetroativosAdmissao: inteiro(e.diasRetroativosAdmissao, 0, 60, "Dias retroativos"),
    clinicaAso: textoLimpo(e.clinicaAso, 160), emailContador: email, aceitaAusenciaSelfie: e.aceitaAusenciaSelfie === true, aceitaAusenciaLocal: e.aceitaAusenciaLocal === true,
    regraPrazoRescisao: { dias: inteiro(e.prazoDias, 1, 60, "Dias do prazo de pagamento"), contagem: e.prazoContagem, diaSemExpediente: e.prazoDiaSemExpediente },
  };
  return prisma.$transaction(async tx => {
    await exigirNaTransacao(tx, sessao, "rh.configuracoes", "editar");
    const antes = await configuracaoRh(tx);
    await tx.rhConfiguracao.upsert({ where: { id: "singleton" }, update: dados, create: { id: "singleton", ...dados } });
    await auditarRh(tx, sessao, { recurso: "rh.configuracoes", acao: "CONFIGURACAO_RH_SALVA", entidade: "RhConfiguracao", entidadeId: "singleton", resumo: "Configurações do RH atualizadas", categoria: "CRITICA",
      antes: { regraPrazoRescisao: antes.regraPrazoRescisao, exigirTituloEleitor: antes.exigirTituloEleitor, diasAnonimizar: antes.diasAnonimizar, aceitaAusenciaSelfie: antes.aceitaAusenciaSelfie, aceitaAusenciaLocal: antes.aceitaAusenciaLocal },
      depois: { regraPrazoRescisao: dados.regraPrazoRescisao, exigirTituloEleitor: dados.exigirTituloEleitor, diasAnonimizar: dados.diasAnonimizar, aceitaAusenciaSelfie: dados.aceitaAusenciaSelfie, aceitaAusenciaLocal: dados.aceitaAusenciaLocal } });
    return {};
  });
}
