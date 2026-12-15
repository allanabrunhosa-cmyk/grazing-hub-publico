/** Operação única de 15/12/2026, pedida pelo responsável: cinco regras tributárias de hortifrúti
 * (Morango (100g), Tomate cereja, Tomate Cereja (80g), Uva (100g) e a regra do grupo GF05) foram
 * gravadas em outubro com CSOSN 900. Em NF-e para destinatário não contribuinte a SEFAZ recusa
 * esse código (rejeição 600) e o pedido 194 ficou sem nota. Cria, pelo serviço oficial de versões
 * fiscais, uma nova versão de cada regra com CSOSN 102. CFOP, ICMS, PIS, COFINS e a segregação da
 * receita ficam idênticos; nada é transmitido. Sem `--aplicar` desfaz tudo ao final (ensaio).
 * Executar: node --conditions=react-server --import tsx scripts/fiscal-csosn-hortifruti-102.ts <usuarioId> [--aplicar] */
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

const CHAVES = [
  "P261016-6f7727ae-8fd5-4b20-a68e-890d90b3bdfc",
  "P261016-I-cmtswk7zl00db8gn0sh6o1ce4",
  "SN2026-SP-FINAL-57dea613-7715-48f5-9f42-d51b953a46f6",
  "SN2026-SP-FINAL-608b073f-7254-4436-a14e-6ec8da7bc5dd",
  "SN2026-SP-FINAL-bb852e17-5e2e-4006-8d3b-9042fcabca53",
];
const PEDIDO = 194, ANTES = "900", DEPOIS = "102";
const MOTIVO = "CSOSN 900 é recusado pela SEFAZ em NF-e para não contribuinte (rejeição 600). O responsável definiu CSOSN 102 para as regras de hortifrúti; demais impostos inalterados.";
class Ensaio extends Error {}
type Dados = Record<string, unknown>;

async function executar() {
  const [usuarioId, modo] = process.argv.slice(2), aplicar = modo === "--aplicar";
  if (!usuarioId || !process.env.DATABASE_URL) throw new Error("Informe o usuário administrador e a conexão explícita do alvo.");
  const { bancoPrincipal } = await import("../src/lib/prisma");
  const { salvarVersaoFiscalNaTransacao, analisarImpactoFiscalNaTransacao, ativarVersaoFiscalNaTransacao, consultarVersoesFiscais } = await import("../src/lib/tributacao/servico");
  const { versoesVigentes } = await import("../src/lib/tributacao/vigencia");
  const { hojeFiscal } = await import("../src/lib/tributacao/validacao");
  const { calcularPreviaPedido } = await import("../src/lib/tributacao/pedidos");
  const relatorio: unknown[] = [];
  try {
    await bancoPrincipal.$transaction(async tx => {
      const u = await tx.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: { id: true, nome: true, ativo: true, sessaoVersao: true, perfilAcesso: { select: { sistema: true } } } });
      if (!u.ativo || u.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new Error("Administrador ativo é obrigatório.");
      const sessao = { userId: u.id, nome: u.nome, versao: u.sessaoVersao } as never;
      const vigentes = versoesVigentes(await consultarVersoesFiscais(tx, ["REGRA"]), hojeFiscal());
      const foraDaLista = vigentes.filter(v => (v.dados as Dados).csosn === ANTES && !CHAVES.includes(v.chave));
      if (foraDaLista.length) throw new Error(`Há regra vigente com CSOSN ${ANTES} fora da auditoria (${foraDaLista.map(v => v.chave).join(", ")}); nada foi alterado.`);
      for (const chave of CHAVES) {
        const v = vigentes.find(x => x.chave === chave);
        if (!v || (v.dados as Dados).csosn !== ANTES) throw new Error(`A regra ${chave} diverge da auditoria; nada foi alterado.`);
        const ultima = await tx.versaoEstruturaFiscal.findFirstOrThrow({ where: { tipo: "REGRA", chave }, orderBy: { versao: "desc" }, select: { id: true, versao: true } });
        if (ultima.id !== v.id) throw new Error(`A regra ${chave} tem versão mais nova pendente; nada foi alterado.`);
        const dados: Dados = { ...(v.dados as Dados), csosn: DEPOIS };
        const nova = await salvarVersaoFiscalNaTransacao(tx, { tipo: "REGRA", chave, dados, versaoBase: ultima.versao, vigenciaInicio: hojeFiscal(), justificativa: MOTIVO,
          fontes: ["Pedido do responsável em 15/12/2026.", `Versão anterior ${v.id}`], chaveOperacao: `csosn-102-${v.id}`.slice(0, 60) } as never, sessao);
        const impacto = await analisarImpactoFiscalNaTransacao(tx, nova.id, sessao);
        await ativarVersaoFiscalNaTransacao(tx, nova.id, impacto.hash, randomUUID(), sessao);
        const gravada = await tx.versaoEstruturaFiscal.findUniqueOrThrow({ where: { id: nova.id } });
        const { csosn, ...resto } = gravada.dados as Dados, { csosn: anterior, ...restoAnterior } = v.dados as Dados; void anterior;
        if (gravada.status !== "ATIVO" || csosn !== DEPOIS || !isDeepStrictEqual(resto, restoAnterior)) throw new Error(`A regra ${chave} mudou além do CSOSN; nada foi alterado.`);
        const produtoId = typeof dados.produtoId === "string" ? dados.produtoId : null;
        const produto = produtoId ? await tx.produtoVenda.findUnique({ where: { id: produtoId }, select: { nome: true } }) : null;
        relatorio.push({ regra: produto?.nome ?? `grupo ${String(dados.grupo)}`, versao: `${ultima.versao} → ${gravada.versao}`, cfop: dados.cfop, csosn: `${ANTES} → ${csosn}` });
      }
      const restantes = versoesVigentes(await consultarVersoesFiscais(tx, ["REGRA"]), hojeFiscal()).filter(v => (v.dados as Dados).csosn === ANTES).length;
      if (restantes) throw new Error(`Ainda há regra vigente com CSOSN ${ANTES}; nada foi alterado.`);
      const p = await tx.pedidoVenda.findFirstOrThrow({ where: { numero: PEDIDO }, include: { itens: { where: { vigente: true }, orderBy: { ordem: "asc" } } } });
      const pre = await calcularPreviaPedido(tx, p as never, "55", { consumidorFinal: true, indicadorPresenca: 2 } as never).then(x => x.previa, e => ({ apto: false, pendencias: [e instanceof Error ? e.message : "erro"] }));
      relatorio.push({ pedido: PEDIDO, modelo: "55", apto: pre.apto, pendencias: pre.pendencias });
      if (!aplicar) throw new Ensaio();
    }, { timeout: 120000 });
  } catch (e) { if (!(e instanceof Ensaio)) throw e; }
  finally { await bancoPrincipal.$disconnect(); }
  console.log(JSON.stringify({ modo: aplicar ? "APLICADO" : "ENSAIO_DESFEITO", relatorio }, null, 1));
}
void executar().catch(e => { console.error(e instanceof Error ? e.message : "Operação não confirmada."); process.exitCode = 1; });
