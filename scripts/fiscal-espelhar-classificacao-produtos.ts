/** Operação única de 04/12/2026, pedida pelo responsável: doze produtos criados pelo conector
 * estavam sem a classificação fiscal usada na emissão. Decisões dele, aplicadas aqui:
 *  - quatro produtos de Natal: fiscal igual ao da "Grazing para 2 Vegetariana" (NCM 21069090);
 *  - Cracker de Natal: NCM 19059020, demais dados do próprio cadastro (revenda);
 *  - seis kits do canal Giuliana Flores: tudo igual à "Grazing para 2" (uma linha, não kit);
 *  - Moulin de Gassac Figaro Rose 750ml: igual ao Carmen Insigne Carménère 750ml.
 * Usa o serviço oficial da ficha fiscal (`salvarFiscalSimples`) e alinha o cadastro comercial.
 * Nada é transmitido. O serviço abre a própria transação, então não há ensaio: sem `--aplicar`
 * só confere e relata o que seria gravado.
 * Executar: node --conditions=react-server --import tsx scripts/fiscal-espelhar-classificacao-produtos.ts <usuarioId> [--aplicar] */
import { randomUUID } from "node:crypto";

const VEGETARIANA_2 = "89c855d9-0fac-48b7-b152-6d9cd963e338", GRAZING_2 = "5488f871-7874-4441-9b7a-47a4048c95c6", CARMEN_750 = "54c12110-00e6-4988-b808-47858ec4f221";
const ALVOS: { codigo: string; referencia?: string; ncm?: string }[] = [
  ...["P1600001", "P1600002", "P1600003", "P1600004"].map(codigo => ({ codigo, referencia: VEGETARIANA_2 })),
  { codigo: "P1600005", ncm: "19059020" },
  ...["P1500002", "P1500003", "P1500005", "P1500007", "P1500010", "P1500011"].map(codigo => ({ codigo, referencia: GRAZING_2 })),
  { codigo: "P0900013", referencia: CARMEN_750 },
];
type Dados = Record<string, unknown>;

async function executar() {
  const [usuarioId, modo] = process.argv.slice(2), aplicar = modo === "--aplicar";
  if (!usuarioId || !process.env.DATABASE_URL) throw new Error("Informe o usuário administrador e a conexão explícita do alvo.");
  const { bancoPrincipal } = await import("../src/lib/prisma");
  const { salvarFiscalSimples } = await import("../src/lib/tributacao/edicao-simples");
  const { salvarFiscalProduto } = await import("../src/lib/vendas/persistencia");
  const relatorio: unknown[] = [];
  try {
    const u = await bancoPrincipal.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: { id: true, nome: true, ativo: true, sessaoVersao: true, perfilAcesso: { select: { sistema: true } } } });
    if (!u.ativo || u.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new Error("Administrador ativo é obrigatório.");
    const sessao = { userId: u.id, nome: u.nome, versao: u.sessaoVersao } as never;
    const perfil = await bancoPrincipal.versaoEstruturaFiscal.findFirstOrThrow({ where: { tipo: "PERFIL", chave: "singleton", status: "ATIVO" }, orderBy: { versao: "desc" } });
    const uf = (perfil.dados as { uf: string }).uf;
    const vigentes = async (produtoId: string) => {
      const c = await bancoPrincipal.versaoEstruturaFiscal.findFirst({ where: { tipo: "CLASSIFICACAO", chave: produtoId, status: "ATIVO" }, orderBy: { versao: "desc" } });
      const regras = await bancoPrincipal.versaoEstruturaFiscal.findMany({ where: { tipo: "REGRA", status: "ATIVO", dados: { path: ["produtoId"], equals: produtoId } }, orderBy: { versao: "desc" } });
      const chaves = new Set(regras.map(r => r.chave));
      return { c: c?.dados as Dados | undefined, r: chaves.size === 1 ? regras[0].dados as Dados : undefined, regras: chaves.size };
    };
    const planos = [];
    for (const alvo of ALVOS) {
      const p = await bancoPrincipal.produtoVenda.findUniqueOrThrow({ where: { codigo: alvo.codigo } }), f = p.fiscal as Record<string, string>;
      const atual = await vigentes(p.id);
      if (!p.ativo || atual.c || atual.regras) throw new Error(`Produto ${alvo.codigo} diverge da auditoria; nada foi alterado.`);
      let campos: Record<string, string>, grupoFiscalId: string, origemDados: string;
      if (alvo.referencia) {
        const ref = await bancoPrincipal.produtoVenda.findUniqueOrThrow({ where: { id: alvo.referencia } }), { c, r } = await vigentes(ref.id);
        const semDestaque = (t: unknown) => (t as Dados | undefined)?.modalidade === "SEM_DESTAQUE";
        if (!ref.ativo || !ref.grupoFiscalId || !c || !r || c.tratamento && c.tratamento !== "NORMAL" || c.estado !== "CONFIRMADO" || c.cest || c.fci || c.configuracaoNcm || typeof c.ncm !== "string" || typeof c.origem !== "string" || c.gtin !== "SEM GTIN"
          || r.habilitada === false || r.st !== "NAO_APLICAVEL" || r.ipi || r.cest || r.modelo || !semDestaque(r.icms) || !semDestaque(r.pis) || !semDestaque(r.cofins)) throw new Error(`A referência de ${alvo.codigo} não é um produto simples sem destaque; nada foi alterado.`);
        campos = { ncm: alvo.ncm ?? c.ncm, origem: c.origem, cest: "", ean: "SEM GTIN", unidadeTributavel: c.unidade as string, natureza: c.natureza as string, cfop: r.cfop as string, csosn: r.csosn as string, cstIcms: "", pis: (r.pis as Dados).cst as string, cofins: (r.cofins as Dados).cst as string };
        grupoFiscalId = p.grupoFiscalId ?? ref.grupoFiscalId; origemDados = `igual a ${ref.nome}`;
      } else {
        if (!p.grupoFiscalId || !alvo.ncm || f.origem !== "0" || f.ean !== "SEM GTIN" || f.cfop !== "5102" || f.csosn !== "102" || f.pis !== "99" || f.cofins !== "99" || f.cest || f.cstIcms) throw new Error(`Cadastro de ${alvo.codigo} diverge da auditoria; nada foi alterado.`);
        campos = { ncm: alvo.ncm, origem: f.origem, cest: "", ean: f.ean, unidadeTributavel: f.unidadeTributavel || p.unidade, natureza: "REVENDA", cfop: f.cfop, csosn: f.csosn, cstIcms: "", pis: f.pis, cofins: f.cofins };
        grupoFiscalId = p.grupoFiscalId; origemDados = "cadastro do próprio produto, com o NCM informado pelo responsável";
      }
      if (!/^\d{8}$/.test(campos.ncm) || !["PREPARADO", "REVENDA", "FRACIONADO"].includes(campos.natureza) || !campos.cfop || !campos.csosn || !campos.unidadeTributavel) throw new Error(`Dados incompletos para ${alvo.codigo}; nada foi alterado.`);
      planos.push({ p, f, campos, grupoFiscalId, origemDados });
    }
    for (const { p, f, campos, grupoFiscalId, origemDados } of planos) {
      let cadastro = "não alterado (conferência)";
      if (aplicar) {
        await salvarFiscalSimples({ produtoId: p.id, classificacaoId: null, regraId: null, contexto: { modelo: "65", ufDestino: uf, destinatario: "CONSUMIDOR_FINAL" }, grupoFiscalId, herdarOrigemGrupo: false, chaveOperacao: randomUUID(), fiscal: campos }, sessao);
        const { natureza, ...comerciais } = campos; void natureza;
        const observacoes = `Em 04/12/2026, a pedido do responsável, fiscal ${origemDados}. Classificação de emissão aplicada na estrutura fiscal.`;
        cadastro = await salvarFiscalProduto(p.id, p.versao, { ...f, ...comerciais, observacoes }, false, { userId: u.id, nome: u.nome } as never, grupoFiscalId).then(() => "alinhado", e => `não alinhado: ${e instanceof Error ? e.message : "erro"}`);
      }
      const depois = await vigentes(p.id);
      relatorio.push({ produto: `${p.codigo} ${p.nome}`, fonte: origemDados, aGravar: { ncm: campos.ncm, origem: campos.origem, natureza: campos.natureza, cfop: campos.cfop, csosn: campos.csosn, pis: campos.pis, cofins: campos.cofins, grupoFiscalId },
        gravado: depois.c ? { ncm: depois.c.ncm, origem: depois.c.origem, natureza: depois.c.natureza, estado: depois.c.estado, cfop: depois.r?.cfop, csosn: depois.r?.csosn, pis: (depois.r?.pis as Dados | undefined)?.cst, modelo: depois.r?.modelo ?? null } : null, cadastro });
    }
    const restantes = await bancoPrincipal.$queryRaw<{ codigo: string }[]>`SELECT pr.codigo FROM "ProdutoVenda" pr WHERE pr.ativo AND NOT EXISTS (SELECT 1 FROM "VersaoEstruturaFiscal" v WHERE v.tipo='CLASSIFICACAO' AND v.chave=pr.id AND v.status='ATIVO')`;
    relatorio.push({ produtosAtivosSemClassificacao: restantes.map(r => r.codigo) });
  } finally { await bancoPrincipal.$disconnect(); }
  console.log(JSON.stringify({ modo: aplicar ? "APLICADO" : "SOMENTE_CONFERENCIA", relatorio }));
}
void executar().catch(e => { console.error(e instanceof Error ? e.message : "Operação não confirmada."); process.exitCode = 1; });
