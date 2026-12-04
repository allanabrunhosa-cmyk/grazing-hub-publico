/** Operação única de 04/12/2026, pedida pelo responsável: cinco produtos do canal Giuliana Flores
 * foram cadastrados pelo conector em 02/12/2026 com os dados fiscais apenas no cadastro comercial
 * (`ProdutoVenda.fiscal`), sem a classificação da estrutura fiscal usada na emissão; o pedido 142
 * acusou "classificação individual ausente". Aplica, pelo serviço oficial da ficha fiscal
 * (`salvarFiscalSimples`), exatamente os valores já gravados no cadastro de cada produto: NCM,
 * origem, GTIN, CFOP, CSOSN, PIS e COFINS. Não escolhe NCM nem imposto; nada é transmitido.
 * O serviço abre a própria transação, então não há ensaio: sem `--aplicar` só confere e relata.
 * Executar: node --conditions=react-server --import tsx scripts/fiscal-classificacao-produtos-giuliana.ts <usuarioId> [--aplicar] */
import { randomUUID } from "node:crypto";

const PRODUTOS = ["cmx6jwfm2004n2dll15mqxchl", "cmx6jt1mo000p2dllj0huklip", "cmx6jusj2002l2dllcoae8g8f", "cmx6jvfw5003g2dllrwks3x7u", "cmx6jw3it00492dllvmgcufcz"];
const ESPERADO = { ncm: "21069090", origem: "0", ean: "SEM GTIN", cfop: "5101", csosn: "102", pis: "49", cofins: "49" } as Record<string, string>;
const GRUPO = "fiscal-grupo-gf01", PEDIDO = 142;

async function executar() {
  const [usuarioId, modo] = process.argv.slice(2), aplicar = modo === "--aplicar";
  if (!usuarioId || !process.env.DATABASE_URL) throw new Error("Informe o usuário administrador e a conexão explícita do alvo.");
  const { bancoPrincipal } = await import("../src/lib/prisma");
  const { salvarFiscalSimples } = await import("../src/lib/tributacao/edicao-simples");
  const { calcularPreviaPedido } = await import("../src/lib/tributacao/pedidos");
  const relatorio: unknown[] = [];
  try {
    const u = await bancoPrincipal.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: { id: true, nome: true, ativo: true, sessaoVersao: true, perfilAcesso: { select: { sistema: true } } } });
    if (!u.ativo || u.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new Error("Administrador ativo é obrigatório.");
    const sessao = { userId: u.id, nome: u.nome, versao: u.sessaoVersao } as never;
    const perfil = await bancoPrincipal.versaoEstruturaFiscal.findFirstOrThrow({ where: { tipo: "PERFIL", chave: "singleton", status: "ATIVO" }, orderBy: { versao: "desc" } });
    const uf = (perfil.dados as { uf: string }).uf;
    const alvos = [];
    for (const id of PRODUTOS) {
      const p = await bancoPrincipal.produtoVenda.findUniqueOrThrow({ where: { id } }), f = p.fiscal as Record<string, string>;
      const classes = await bancoPrincipal.versaoEstruturaFiscal.count({ where: { OR: [{ tipo: "CLASSIFICACAO", chave: id }, { tipo: "REGRA", dados: { path: ["produtoId"], equals: id } }] } });
      if (!p.ativo || p.grupoFiscalId !== GRUPO || classes || Object.entries(ESPERADO).some(([k, v]) => f[k] !== v) || f.cest || f.cstIcms) throw new Error(`Produto ${id} diverge da auditoria; nada foi alterado.`);
      alvos.push({ p, f });
    }
    for (const { p, f } of alvos) {
      if (aplicar) await salvarFiscalSimples({ produtoId: p.id, classificacaoId: null, regraId: null, contexto: { modelo: "65", ufDestino: uf, destinatario: "CONSUMIDOR_FINAL" }, grupoFiscalId: GRUPO, herdarOrigemGrupo: false, chaveOperacao: randomUUID(),
        fiscal: { ncm: f.ncm, origem: f.origem, cest: "", ean: f.ean, unidadeTributavel: f.unidadeTributavel || p.unidade, natureza: "PREPARADO", cfop: f.cfop, csosn: f.csosn, cstIcms: "", pis: f.pis, cofins: f.cofins } }, sessao);
      const vs = await bancoPrincipal.versaoEstruturaFiscal.findMany({ where: { status: "ATIVO", OR: [{ tipo: "CLASSIFICACAO", chave: p.id }, { tipo: "REGRA", dados: { path: ["produtoId"], equals: p.id } }] }, select: { tipo: true, dados: true } });
      const c = vs.find(v => v.tipo === "CLASSIFICACAO")?.dados as Record<string, unknown> | undefined, r = vs.find(v => v.tipo === "REGRA")?.dados as Record<string, unknown> | undefined;
      relatorio.push({ produto: p.nome, unidade: f.unidadeTributavel || p.unidade, classificacao: c ? { ncm: c.ncm, origem: c.origem, gtin: c.gtin, natureza: c.natureza, estado: c.estado } : null, regra: r ? { cfop: r.cfop, csosn: r.csosn, modelo: r.modelo ?? null } : null });
    }
    const pedido = await bancoPrincipal.pedidoVenda.findFirstOrThrow({ where: { numero: PEDIDO }, include: { itens: { where: { vigente: true }, orderBy: { ordem: "asc" } } } });
    const pre = await bancoPrincipal.$transaction(tx => calcularPreviaPedido(tx, pedido as never, "55", { consumidorFinal: true, indicadorPresenca: 2 } as never)).then(x => x.previa, e => ({ apto: false, pendencias: [e instanceof Error ? e.message : "erro"] }));
    relatorio.push({ pedido: PEDIDO, modelo: "55", presencaSimulada: 2, apto: pre.apto, pendencias: pre.pendencias });
  } finally { await bancoPrincipal.$disconnect(); }
  console.log(JSON.stringify({ modo: aplicar ? "APLICADO" : "SOMENTE_CONFERENCIA", relatorio }, null, 1));
}
void executar().catch(e => { console.error(e instanceof Error ? e.message : "Operação não confirmada."); process.exitCode = 1; });
