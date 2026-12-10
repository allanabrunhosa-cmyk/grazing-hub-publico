/** Operação única de 09/12/2026, pedida pelo responsável: complementos do tipo Opção seguem as
 * mesmas regras. (1) Os itens de "Quantidade de pães de queijo", que não tinham cadastro
 * próprio, ganham cadastro de complemento com a foto do produto principal; identidade, preço,
 * composição e ordem do item na categoria são mantidos. (2) Toda Opção sem NCM recebe o NCM
 * vigente da classificação fiscal do único produto que usa a categoria, de modo que o
 * tratamento fiscal atual não muda. Usa os serviços oficiais do cadastro.
 * Sem `--aplicar` desfaz tudo ao final (ensaio).
 * Executar: node --conditions=react-server --import tsx scripts/complementos-opcao-cadastro-ncm.ts <usuarioId> [--aplicar] */
import type { ClassificacaoFiscal } from "../src/lib/tributacao/tipos";
import type { SessaoAtual } from "../src/lib/session";

const GRUPOS = ["bd7f812d-0a79-4b7f-b1aa-0f7721e63988", "ca1f01c4-4af9-485e-8013-1aa0892856b7", "c2fc1c35-e2d7-48f6-8a1a-69231337996e"];
const GRUPO_COM_ITENS_SEM_CADASTRO = "ca1f01c4-4af9-485e-8013-1aa0892856b7";
class Ensaio extends Error {}

async function executar() {
  const [usuarioId, modo] = process.argv.slice(2), aplicar = modo === "--aplicar";
  if (!usuarioId || !process.env.DATABASE_URL) throw new Error("Informe o usuário administrador e a conexão explícita do alvo.");
  const { bancoPrincipal } = await import("../src/lib/prisma");
  const { salvarGrupoNaTransacao, salvarProduto } = await import("../src/lib/vendas/persistencia");
  const { calcularPreviaPedido } = await import("../src/lib/tributacao/pedidos");
  const { configuracaoAceitaOpcao, sincronizarNcmDoComplementoOpcao } = await import("../src/lib/tributacao/ncm-opcao");
  const relatorio: unknown[] = []; let sessao: SessaoAtual | undefined;
  try {
    await bancoPrincipal.$transaction(async tx => {
      const u = await tx.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: { id: true, nome: true, sessaoVersao: true, ativo: true, perfilAcesso: { select: { sistema: true } } } });
      if (!u.ativo || u.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new Error("Administrador ativo é obrigatório.");
      sessao = { userId: u.id, nome: u.nome, versao: u.sessaoVersao, admin: true } as unknown as SessaoAtual;
      const autor = { userId: u.id, nome: u.nome };
      for (const grupoId of GRUPOS) {
        const ler = () => tx.grupoComplementoVenda.findUniqueOrThrow({ where: { id: grupoId }, include: { opcoes: { orderBy: [{ ordem: "asc" }, { id: "asc" }] }, produtos: { include: { produto: { select: { nome: true, fotoUrl: true } } } } } });
        const g = await ler();
        if (g.tipo !== "OPCAO" || g.produtos.length !== 1) throw new Error(`Categoria ${g.nome} diverge da auditoria; nada foi alterado.`);
        const v = g.produtos[0], produtoId = v.produtoId;
        const base = await tx.versaoEstruturaFiscal.findFirstOrThrow({ where: { tipo: "CLASSIFICACAO", chave: produtoId }, orderBy: { versao: "desc" } });
        const d = base.dados as unknown as ClassificacaoFiscal & { ncm?: string | null };
        const ncm = d.ncm ?? null;
        if (base.status !== "ATIVO" || d.tratamento !== "NORMAL" || !ncm || !/^[0-9]{8}$/.test(ncm) || !configuracaoAceitaOpcao(d.configuracaoNcm, g.id, g.opcoes.map(o => ({ ativo: o.ativo, ncm: o.ncm ?? ncm })))) throw new Error(`Classificação de ${v.produto.nome} diverge da auditoria; nada foi alterado.`);
        const previas = async () => {
          const pedidos = await tx.pedidoVenda.findMany({ where: { status: "CONFIRMADO", itens: { some: { vigente: true, produtoId } } }, orderBy: { createdAt: "desc" }, take: 2, include: { itens: { where: { vigente: true }, orderBy: { ordem: "asc" } } } });
          const saida = [];
          for (const p of pedidos) {
            try { const { previa } = await calcularPreviaPedido(tx, p as never); saida.push({ pedido: p.numero, linhas: previa.linhas.filter(l => l.produtoId === produtoId).map(l => `${l.nome} | ${(l as unknown as { ncm?: string }).ncm} | ${l.valor}`), pendencias: previa.pendencias.filter(x => x.includes(v.produto.nome)).length }); }
            catch (e) { saida.push({ pedido: p.numero, erro: e instanceof Error ? e.message : "falha" }); }
          }
          return saida;
        };
        const antes = await previas(); const criados: string[] = [];
        if (g.id === GRUPO_COM_ITENS_SEM_CADASTRO) for (const o of g.opcoes.filter(o => !o.produtoId)) {
          const composicao = (Array.isArray(o.composicao) ? o.composicao : []) as Record<string, unknown>[];
          const id = await salvarProduto({ id: "", versao: 0, nome: o.nome, especificacao: null, descricao: null, tipo: "PADRAO", classificacao: "COMPLEMENTO", classificacoes: ["COMPLEMENTO"], tempoPreparoMinutos: null, codigo: null, unidade: "UN", fotoUrl: v.produto.fotoUrl, observacoes: null, modoPreparo: null, ativo: true, categorias: [], grupos: [], preco: o.preco.toString(), componentes: composicao,
            novoVinculoComplemento: { grupoId: g.id, opcaoId: o.id, preco: o.preco.toString(), usarPrecoPadrao: false, ncm: o.ncm ?? ncm } }, autor, undefined, tx);
          criados.push(`${o.nome} → cadastro ${id}`);
        }
        const m = await ler();
        if (m.opcoes.some(o => !o.ncm)) await salvarGrupoNaTransacao(tx, { id: m.id, versao: m.versao, nome: m.nome, tipo: m.tipo, categoriaId: m.categoriaId, minimo: m.minimo, maximo: m.maximo, repetir: m.repetir, ativo: m.ativo,
          opcoes: m.opcoes.map(o => ({ id: o.id, nome: o.nome, preco: o.preco.toString(), produtoId: o.produtoId, quantidade: o.quantidade.toString(), ativo: o.ativo, usarPrecoPadrao: o.usarPrecoPadrao, ncm: o.ncm ?? ncm })) }, autor);
        const f = await ler();
        const iguais = g.opcoes.every(o => { const n = f.opcoes.find(x => x.id === o.id); return !!n && n.nome === o.nome && n.ativo === o.ativo && n.preco.equals(o.preco) && n.usarPrecoPadrao === o.usarPrecoPadrao && (o.produtoId ? n.produtoId === o.produtoId : !!n.produtoId) && JSON.stringify(n.composicao) === JSON.stringify(o.composicao) && n.ordem === o.ordem && n.ncm === (o.ncm ?? ncm); });
        if (!iguais || f.opcoes.length !== g.opcoes.length) throw new Error(`Itens de ${g.nome} mudaram além do cadastro próprio e do NCM; nada foi alterado.`);
        relatorio.push({ categoria: g.nome, produto: v.produto.nome, ncmDoProduto: ncm, cadastrosCriados: criados, itens: f.opcoes.map(o => `${o.nome}: ${g.opcoes.find(x => x.id === o.id)?.ncm ?? "sem NCM"} → ${o.ncm}`), previasAntes: antes });
      }
      if (!aplicar) throw new Ensaio();
    }, { timeout: 120000 });
    if (aplicar) for (const grupoId of GRUPOS) relatorio.push({ sincronizacao: grupoId, ...(await sincronizarNcmDoComplementoOpcao(grupoId, sessao!)) });
  } catch (e) { if (!(e instanceof Ensaio)) throw e; }
  finally { await bancoPrincipal.$disconnect(); }
  console.log(JSON.stringify({ modo: aplicar ? "APLICADO" : "ENSAIO_DESFEITO", relatorio }, null, 1));
}
void executar().catch(e => { console.error(e instanceof Error ? e.message : "Operação não confirmada."); process.exitCode = 1; });
