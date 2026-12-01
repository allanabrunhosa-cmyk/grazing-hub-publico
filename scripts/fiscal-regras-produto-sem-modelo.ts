/** Operação única de 01/12/2026, pedida pelo responsável: nove regras tributárias por produto
 * foram gravadas em 27/11/2026 restritas à NFC-e (modelo 65) porque a ficha fiscal abre nesse
 * cenário; a NF-e (55) dos pedidos 104 e 116 ficou sem regra. Cria, pelo serviço oficial de
 * versões fiscais, uma nova versão de cada regra sem a restrição de modelo. CFOP, CSOSN, ICMS,
 * PIS e COFINS ficam idênticos; nada é transmitido. Sem `--aplicar` desfaz tudo ao final (ensaio).
 * Executar: node --conditions=react-server --import tsx scripts/fiscal-regras-produto-sem-modelo.ts <usuarioId> [--aplicar] */
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

const ESPERADAS = 9, PEDIDOS = [104, 116];
const MOTIVO = "Regra do produto passa a valer para NF-e e NFC-e; a restrição ao modelo 65 veio do cenário da tela, não de decisão fiscal. Impostos inalterados.";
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
      const alvos = versoesVigentes(await consultarVersoesFiscais(tx, ["REGRA"]), hojeFiscal()).filter(v => (v.dados as Dados).modelo != null);
      if (alvos.length !== ESPERADAS || alvos.some(v => { const d = v.dados as Dados; return d.modelo !== "65" || typeof d.produtoId !== "string" || v.chave !== `produto-${d.produtoId}-SP-F-65` || d.habilitada === false; }))
        throw new Error(`Regras divergem da auditoria (${alvos.length} com modelo); nada foi alterado.`);
      for (const v of alvos) {
        const { modelo, ...dados } = v.dados as Dados; void modelo;
        const ultima = await tx.versaoEstruturaFiscal.findFirstOrThrow({ where: { tipo: "REGRA", chave: v.chave }, orderBy: { versao: "desc" }, select: { id: true, versao: true } });
        if (ultima.id !== v.id) throw new Error(`A regra ${v.chave} tem versão mais nova pendente; nada foi alterado.`);
        const nova = await salvarVersaoFiscalNaTransacao(tx, { tipo: "REGRA", chave: v.chave, dados, versaoBase: ultima.versao, vigenciaInicio: hojeFiscal(), justificativa: MOTIVO,
          fontes: ["Pedido do responsável em 01/12/2026.", `Versão anterior ${v.id}`], chaveOperacao: `regra-sem-modelo-${v.id}`.slice(0, 60) } as never, sessao);
        const impacto = await analisarImpactoFiscalNaTransacao(tx, nova.id, sessao);
        await ativarVersaoFiscalNaTransacao(tx, nova.id, impacto.hash, randomUUID(), sessao);
        const gravada = await tx.versaoEstruturaFiscal.findUniqueOrThrow({ where: { id: nova.id } });
        if (gravada.status !== "ATIVO" || !isDeepStrictEqual(gravada.dados, dados)) throw new Error(`A regra ${v.chave} mudou além do modelo; nada foi alterado.`);
        const produto = await tx.produtoVenda.findUnique({ where: { id: dados.produtoId as string }, select: { nome: true } });
        relatorio.push({ produto: produto?.nome, versao: `${ultima.versao} → ${gravada.versao}`, cfop: dados.cfop, csosn: dados.csosn });
      }
      const restantes = versoesVigentes(await consultarVersoesFiscais(tx, ["REGRA"]), hojeFiscal()).filter(v => (v.dados as Dados).modelo != null).length;
      if (restantes) throw new Error("Ainda há regra vigente restrita a um modelo; nada foi alterado.");
      for (const numero of PEDIDOS) {
        const p = await tx.pedidoVenda.findFirstOrThrow({ where: { numero }, include: { itens: { where: { vigente: true }, orderBy: { ordem: "asc" } } } });
        const pre = await calcularPreviaPedido(tx, p as never, "55", { consumidorFinal: true, indicadorPresenca: 2 } as never).then(x => x.previa, e => ({ apto: false, pendencias: [e instanceof Error ? e.message : "erro"] }));
        relatorio.push({ pedido: numero, modelo: "55", apto: pre.apto, pendencias: pre.pendencias });
      }
      if (!aplicar) throw new Ensaio();
    }, { timeout: 120000 });
  } catch (e) { if (!(e instanceof Ensaio)) throw e; }
  finally { await bancoPrincipal.$disconnect(); }
  console.log(JSON.stringify({ modo: aplicar ? "APLICADO" : "ENSAIO_DESFEITO", relatorio }, null, 1));
}
void executar().catch(e => { console.error(e instanceof Error ? e.message : "Operação não confirmada."); process.exitCode = 1; });
