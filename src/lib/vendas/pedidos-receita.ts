import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { SessaoAtual } from "@/lib/session";
import { ErroPedidoVenda } from "./pedidos-dominio";
import { politicaReceitaPedidos, TIPO_RECEITA_CANCELADA_CONFIGURACAO, TIPO_RECEITA_NAO_GERADA, type ConfiguracaoReceitaPedidos } from "./pedidos-receita-dominio";

type Tx = Prisma.TransactionClient;
type Autor = { userId: string; nome: string };
const json = (valor: unknown) => JSON.parse(JSON.stringify(valor)) as Prisma.InputJsonValue;

/** Lida dentro da transação que criaria os títulos; a trava compartilhada ordena com a troca da chave. */
export async function pedidosGeramReceita(tx: Tx) {
  const linhas = await tx.$queryRaw<{ pedidosLiberacao: unknown }[]>`SELECT "pedidosLiberacao" FROM "ConfiguracaoLoja" WHERE id = 'singleton' FOR SHARE`;
  return politicaReceitaPedidos(linhas[0]?.pedidosLiberacao).gerarReceita;
}

export async function pedidoMarcadoSemReceita(tx: Tx, pedidoId: string) {
  return await tx.historicoFinanceiroPedido.count({ where: { pedidoId, tipo: TIPO_RECEITA_NAO_GERADA } }) > 0;
}

/** Marca auditável e definitiva: religar a chave não gera receita retroativa para este pedido. */
export async function marcarPedidoSemReceita(tx: Tx, pedidoId: string, hashOperacao: string, autor: Autor, detalhes: unknown) {
  const chaveOperacao = `receita-nao-gerada:${pedidoId}`;
  await tx.historicoFinanceiroPedido.upsert({ where: { chaveOperacao }, update: {}, create: { pedidoId, chaveOperacao, hashOperacao, tipo: TIPO_RECEITA_NAO_GERADA, usuarioId: autor.userId, usuarioNome: autor.nome, detalhes: json(detalhes) } });
}

async function administrador(tx: Tx, sessao: SessaoAtual): Promise<Autor & { administrador: boolean }> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('gestao-acessos'))`;
  const usuario = await tx.usuario.findUnique({ where: { id: sessao.userId }, select: { id: true, nome: true, ativo: true, excluidoEm: true, sessaoVersao: true, perfilAcesso: { select: { sistema: true } } } });
  if (!usuario?.ativo || usuario.excluidoEm || usuario.sessaoVersao !== (sessao.versao ?? 0)) throw new ErroPedidoVenda("Sua sessão foi encerrada.");
  return { userId: usuario.id, nome: usuario.nome, administrador: usuario.perfilAcesso?.sistema === "ADMINISTRADOR" };
}

/** Receitas pendentes de pedidos, separando as protegidas por cartão capturado ou boleto emitido. */
async function receitasPendentes(tx: Tx) {
  const titulos = await tx.lancamentoFinanceiro.findMany({ where: { pedidoVendaId: { not: null }, tipo: "RECEITA", status: "PENDENTE" }, select: { id: true, pedidoVendaId: true, pedidoParcelaRaiz: true, valor: true }, orderBy: { id: "asc" } });
  if (!titulos.length) return { cancelaveis: [], preservadas: 0 };
  const externos = await tx.pagamentoExternoPedido.findMany({ where: { pedidoId: { in: [...new Set(titulos.map(t => t.pedidoVendaId!))] }, status: { in: ["CAPTURADO", "EMITIDO"] } }, select: { pedidoId: true, titulo: { select: { pedidoParcelaRaiz: true } } } });
  const protegidas = new Set(externos.map(e => `${e.pedidoId}|${e.titulo.pedidoParcelaRaiz}`));
  const cancelaveis = titulos.filter(t => !protegidas.has(`${t.pedidoVendaId}|${t.pedidoParcelaRaiz}`));
  return { cancelaveis, preservadas: titulos.length - cancelaveis.length };
}

export async function consultarReceitaPedidos(sessao: SessaoAtual): Promise<ConfiguracaoReceitaPedidos> {
  return prisma.$transaction(async tx => {
    const autor = await administrador(tx, sessao);
    const loja = await tx.configuracaoLoja.findUnique({ where: { id: "singleton" }, select: { pedidosLiberacao: true } });
    const { cancelaveis, preservadas } = await receitasPendentes(tx);
    return { ...politicaReceitaPedidos(loja?.pedidosLiberacao), podeAlterar: autor.administrador, preservadas,
      pendentes: { quantidade: cancelaveis.length, total: cancelaveis.reduce((s, t) => s.plus(t.valor), new Prisma.Decimal(0)).toFixed(2) } };
  });
}

/**
 * Troca a chave. Só Administrador; idempotente pela chave da operação; auditada em
 * HistoricoCadastroVenda. Ao desligar, `cancelarPendentes` cancela as receitas
 * pendentes de pedidos ainda não cobradas externamente — baixas nunca são tocadas.
 */
export async function salvarReceitaPedidos(gerarReceita: unknown, cancelarPendentes: unknown, versaoAtual: unknown, operacao: unknown, sessao: SessaoAtual) {
  if (typeof gerarReceita !== "boolean" || typeof cancelarPendentes !== "boolean" || typeof versaoAtual !== "number" || !Number.isSafeInteger(versaoAtual) || versaoAtual < 0) throw new ErroPedidoVenda("Configuração ou versão inválida.");
  if (typeof operacao !== "string" || !/^[a-zA-Z0-9_-]{8,100}$/.test(operacao)) throw new ErroPedidoVenda("Chave de operação inválida.");
  if (gerarReceita && cancelarPendentes) throw new ErroPedidoVenda("O cancelamento de receitas pendentes só acompanha o desligamento.");
  const resumo = createHash("sha256").update(JSON.stringify({ gerarReceita, cancelarPendentes, versao: versaoAtual })).digest("hex");
  return prisma.$transaction(async tx => {
    const autor = await administrador(tx, sessao);
    if (!autor.administrador) throw new ErroPedidoVenda("Somente o Administrador pode alterar se pedidos geram receita.");
    const idEvento = `pedidos-receita:${operacao}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${idEvento}))`;
    const repetido = await tx.historicoCadastroVenda.findUnique({ where: { id: idEvento } });
    if (repetido) {
      const depois = repetido.depois as { hash: string; gerarReceita: boolean; versao: number; canceladas: number; totalCancelado: string };
      if (repetido.usuarioId !== autor.userId || depois.hash !== resumo) throw new ErroPedidoVenda("Esta chave já foi usada com outros dados.");
      return { gerarReceita: depois.gerarReceita, versao: depois.versao, canceladas: depois.canceladas, totalCancelado: depois.totalCancelado };
    }
    await tx.configuracaoLoja.upsert({ where: { id: "singleton" }, create: { id: "singleton" }, update: {} });
    await tx.$queryRaw`SELECT id FROM "ConfiguracaoLoja" WHERE id = 'singleton' FOR UPDATE`;
    const loja = await tx.configuracaoLoja.findUnique({ where: { id: "singleton" }, select: { pedidosLiberacao: true } });
    const salvo = loja?.pedidosLiberacao;
    if (salvo != null && (typeof salvo !== "object" || Array.isArray(salvo))) throw new ErroPedidoVenda("A configuração de Pedidos está inválida. Confira antes de alterar.");
    const antes = politicaReceitaPedidos(salvo);
    if (antes.versao !== versaoAtual) throw new ErroPedidoVenda("A configuração foi alterada em outra tela. Reabra antes de salvar.");
    if (antes.gerarReceita === gerarReceita && !cancelarPendentes) throw new ErroPedidoVenda("Nenhuma alteração para salvar.");
    const cancelados: { id: string; pedidoId: string; valor: string }[] = [];
    if (cancelarPendentes) {
      const { cancelaveis } = await receitasPendentes(tx);
      if (cancelaveis.length) {
        await tx.$queryRaw`SELECT id FROM "LancamentoFinanceiro" WHERE id IN (${Prisma.join(cancelaveis.map(t => t.id))}) ORDER BY id FOR UPDATE`;
        const alterados = await tx.lancamentoFinanceiro.updateMany({ where: { id: { in: cancelaveis.map(t => t.id) }, tipo: "RECEITA", status: "PENDENTE" }, data: { status: "CANCELADO" } });
        if (alterados.count !== cancelaveis.length) throw new ErroPedidoVenda("As receitas pendentes mudaram durante a operação. Reabra antes de salvar.");
        for (const t of cancelaveis) cancelados.push({ id: t.id, pedidoId: t.pedidoVendaId!, valor: t.valor.toFixed(2) });
        for (const pedidoId of new Set(cancelados.map(c => c.pedidoId))) {
          const doPedido = cancelados.filter(c => c.pedidoId === pedidoId);
          await tx.historicoFinanceiroPedido.create({ data: { pedidoId, chaveOperacao: `receita-config:${operacao}:${pedidoId}`, hashOperacao: resumo, tipo: TIPO_RECEITA_CANCELADA_CONFIGURACAO, usuarioId: autor.userId, usuarioNome: autor.nome,
            detalhes: json({ motivo: "Pedidos deixaram de gerar receita no financeiro.", titulos: doPedido.map(c => ({ id: c.id, valor: c.valor })) }) } });
        }
      }
    }
    const versao = versaoAtual + 1;
    const configuracao = json({ ...(salvo as object | null ?? { versao: 1, ativa: false, locais: [] }), gerarReceita, versaoGerarReceita: versao });
    await tx.configuracaoLoja.update({ where: { id: "singleton" }, data: { pedidosLiberacao: configuracao } });
    const totalCancelado = cancelados.reduce((s, c) => s.plus(c.valor), new Prisma.Decimal(0)).toFixed(2);
    const depois = { gerarReceita, versao, canceladas: cancelados.length, totalCancelado };
    await tx.historicoCadastroVenda.create({ data: { id: idEvento, entidade: "PEDIDOS_RECEITA", registroId: "singleton", usuarioId: autor.userId, usuarioNome: autor.nome, antes: json(antes), depois: json({ ...depois, hash: resumo, titulosCancelados: cancelados }) } });
    return depois;
  }, { timeout: 30000 });
}
