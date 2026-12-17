import { Prisma } from "@/generated/prisma/client";
import { calcularTributacao, versoesVigentes } from "./motor";
import type { ClassificacaoFiscal, ContextoFiscal, VersaoFiscalDto } from "./tipos";

export type OpcaoFicha = { id: string; nome: string; preco: string; produtoId: string | null; unidade: string; grupoId: string; grupoTipo: string };
const ID_ITEM = "conferencia-ficha", BASE = "100.00";

/** O que ainda impediria a nota de um produto com ficha salva, pelo mesmo motor da emissão.
 * Usa uma venda fictícia em memória: receita e NCM por sabor dependem do pedido real e ficam
 * fora desta conferência, por isso lista vazia não substitui a prévia do pedido. */
export function listarImpedimentosFicha(produto: { id: string; nome: string; unidade: string }, opcoes: OpcaoFicha[], contexto: Pick<ContextoFiscal, "data" | "modelo" | "ufDestino" | "destinatario">, versoes: VersaoFiscalDto[], catalogo: { id: string; nome: string; unidade: string }[] = []): string[] {
  const vigentes = versoesVigentes(versoes, contexto.data);
  const versao = vigentes.find(v => v.tipo === "CLASSIFICACAO" && v.chave === produto.id), c = versao?.dados as ClassificacaoFiscal | undefined;
  if (!versao || !c || c.tratamento !== "NORMAL" || c.natureza === "SERVICO") return [];
  const ctx: ContextoFiscal = { ...contexto, estabelecimento: "singleton", operacao: "VENDA", ambiente: "PRODUCAO" };
  // Cada NCM possível do produto é conferido; a escolha do cenário pertence ao pedido.
  const ncms = c.configuracaoNcm ? [...new Set([c.ncm, ...c.configuracaoNcm.cenarios.map(s => s.ncm)].filter((n): n is string => !!n))] : [c.ncm];
  const foto = c.fotografiaTecnica ? { principalHash: c.fotografiaTecnica.principalHash, opcaoHashes: [], materiais: { principal: c.fotografiaTecnica.materiais, opcoes: [] } } : undefined;
  const pendencias = new Set<string>();
  const calcular = (ncm: string | null, escolhidas: OpcaoFicha[]) => {
    const simples: ClassificacaoFiscal = { ...c, ncm };
    delete simples.configuracaoNcm; delete simples.receitaFiscalDocumentada;
    const total = escolhidas.reduce((t, o) => t.plus(o.preco), new Prisma.Decimal(BASE)).toFixed(2);
    return calcularTributacao(ctx, [{ id: ID_ITEM, produtoId: produto.id, nome: produto.nome, quantidade: "1", unidade: produto.unidade, total, receitaFotografada: foto,
      escolhas: escolhidas.map(o => ({ opcaoId: o.id, grupoId: o.grupoId, grupoTipo: o.grupoTipo, produtoId: o.produtoId, nome: o.nome, quantidade: "1", quantidadeEscolhida: "1", valor: new Prisma.Decimal(o.preco).toFixed(2), unidade: o.unidade })) }],
    vigentes.map(v => v.id === versao.id ? { ...v, dados: simples } : v), catalogo, foto ? [{ produtoId: produto.id, fotografia: { algoritmo: "grazing.receita-fiscal.v1", ...foto } }] : []).pendencias;
  };
  for (const ncm of ncms) for (const p of calcular(ncm, [])) pendencias.add(p.startsWith(`${produto.nome}: `) ? p.slice(produto.nome.length + 2) : p);
  // Mercadoria configurada depende da receita do pedido; as demais opções são conferidas aqui.
  const conferiveis = opcoes.filter(o => !(vigentes.find(v => v.tipo === "COMPLEMENTO" && v.chave === o.id)?.dados as { escolhas?: unknown[] } | undefined)?.escolhas?.length);
  const prefixo = `${produto.nome} / `;
  if (conferiveis.length) for (const p of calcular(ncms[0] ?? null, conferiveis)) if (p.startsWith(prefixo)) pendencias.add(p.slice(prefixo.length));
  // CEST fora da tabela gera três mensagens do motor para um único problema.
  const cest = [...pendencias].map(p => p.match(/^CEST (\d{7}) não consta da tabela/)?.[1]).find(Boolean);
  const lista = [...pendencias].filter(p => !cest || !p.startsWith("CEST"));
  if (cest) lista.unshift(`O CEST ${cest} ainda não está na tabela fiscal usada na emissão. Peça a inclusão ao administrador do sistema.`);
  return lista;
}
