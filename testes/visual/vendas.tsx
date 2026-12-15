import React from "react";
import { CanaisVenda } from "@/app/(protegido)/vendas/canais/canais-client";
import { createRoot } from "react-dom/client";
import { ProdutosVenda } from "@/app/(protegido)/vendas/produtos/produtos-client";
import { CatalogoVenda } from "@/app/(protegido)/vendas/catalogo/catalogo-client";
import { ClientesVenda } from "@/app/(protegido)/vendas/clientes/clientes-client";
import { GruposFiscais } from "@/app/(protegido)/vendas/fiscal/grupos-fiscais-client";
import { ImportacaoCatalogo } from "@/app/(protegido)/vendas/importacao/importacao-client";
import { FormasPagamentoVenda } from "@/app/(protegido)/vendas/formas-pagamento/formas-pagamento-client";
import type { FormaPagamentoVendaEntrada } from "@/lib/vendas/formas-pagamento";
import { ProvedorAcesso } from "@/components/layout/acesso-contexto";
import { Sidebar } from "@/components/layout/sidebar";
import { CabecalhoConteudo } from "@/components/layout/cabecalho-conteudo";
import { ThemeProvider } from "@/components/theme-provider";
import type { DadosProdutos } from "@/lib/vendas/consultas";
import "@/app/globals.css";
const base: DadosProdutos["produtos"][number] = { tipoEmbalagemId: null, slotsEntrega: null, id: "p1", versao: 1, classificacao: "PRINCIPAL", classificacoes: ["PRINCIPAL"], tempoPreparoMinutos: 12, nome: "Tábua Grazing para 1", especificacao: "Composição padrão", descricao: "Tábua de frios com queijos e charcutaria.", tipo: "PADRAO" as const, codigo: "P001", unidade: "UN", fotoUrl: null, observacoes: "Conferir a montagem.", modoPreparo: "Organizar os ingredientes na embalagem.", ativo: true, categorias: ["c1"], grupos: [{ grupoId: "g1", usarPadrao: true, opcoesExcluidas: [], minimo: 0, maximo: null }], preco: "129", componentes: [{ insumoId: "i1", observacaoPorcao: "3 fatias", unidade: "KG", quantidade: "0.1", exibirFicha: true }, { insumoId: "i2", observacaoPorcao: null, unidade: "UN", quantidade: "1", exibirFicha: false }], fiscalRevisado: false, fiscal: {}, grupoFiscalId: null };
const categorias: DadosProdutos["categorias"] = [{ id: "c1", versao: 1, nome: "Grazings Mais Queridas", ordem: 0, ativo: true, produtos: [{ produtoId: "p1", ordem: 0 }] }, { id: "c2", versao: 1, nome: "Monte a sua Grazing", ordem: 1, ativo: true, produtos: [{ produtoId: "p2", ordem: 0 }] }];
const grupos: DadosProdutos["grupos"] = [{ id: "g1", versao: 1, nome: "Extras", tipo: "EXTRAS" as const, categoriaId: null, minimo: 0, maximo: null, repetir: true, ativo: true, produtos: ["p1", "p2"], opcoes: ["Brie 100g", "Copa 100g", "Caviar de Mostarda"].map((nome,i) => ({ id: `o${i}`, grupoId: "g1", nome, preco: "29", quantidade: "1", produtoId: null, ativo: true, ordem: i })) }];
grupos.push({ id: "g2", versao: 1, nome: "Queijos da montagem", tipo: "COMPOSICAO", categoriaId: null, minimo: 1, maximo: 1, repetir: false, ativo: true, produtos: ["p2"], opcoes: [{ id: "queijo-incluido", grupoId: "g2", nome: "Porção de queijo brie", preco: "0", quantidade: "1", produtoId: "p3", ativo: true, ordem: 0 }] });
for (let n = 3; n <= 25; n++) grupos.push({...grupos[1],id:`g${n}`,nome:`Grupo complementar ${n}`,produtos:[]});
const dados: DadosProdutos = { tiposEmbalagem: [], categorias, categoriasGrupos: [], gruposFiscais: [], grupos, produtos: [base, { ...base, id: "p2", codigo: "P002", tipo: "PERSONALIZADO", nome: "Monte sua Tábua de Frios Grazing para 1", especificacao: "Escolhas personalizadas", categorias: ["c2"], componentes: [], grupos: [{ grupoId: "g2", usarPadrao: true, opcoesExcluidas: [], minimo: 1, maximo: 1 }, ...base.grupos] }, { ...base, id: "p3", nome: "Porção de queijo brie", classificacao: "COMPLEMENTO", classificacoes: ["COMPLEMENTO"], preco: "29", grupos: [], codigo: "P003" }], insumos: [{ id: "i1", tipo: "INSUMO", nome: "Queijo brie", categoriaNome: "Queijos", especificacao: null, unidade: "KG", custo: 90, ativo: true }, { id: "i2", tipo: "INSUMO", nome: "Saco para embalar a tábua", categoriaNome: "Embalagens", especificacao: null, unidade: "UN", custo: 1.25, ativo: true }] };
if (new URLSearchParams(location.search).has("cardapio")) {
  dados.categorias.push({ id: "c3", nome: "Complementos da montagem", escopo: "COMPLEMENTO", cor: "verde", versao: 1, ativo: true, ordem: 2, produtos: [{ produtoId: "p3", ordem: 0 }, { produtoId: "p4", ordem: 1 }] });
  dados.produtos[2].categorias = ["c3"];
  dados.produtos[2].especificacao = "Uma porção de 100g";
  dados.produtos[2].fotoUrl = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="#ebdfca"/><circle cx="80" cy="80" r="64" fill="#ffffff"/><path d="M42 108L65 42L121 95Z" fill="#edd38c"/><circle cx="77" cy="76" r="6" fill="#d6b04e"/><circle cx="85" cy="99" r="5" fill="#d6b04e"/></svg>');
  dados.produtos[2].preco = "25";
  dados.produtos.push({ ...dados.produtos[2], id: "p4", nome: "Complemento com composição pendente", codigo: "P004", fotoUrl: null, componentes: [], categorias: ["c3"] });
}
grupos.push({ id: "charcutarias-teste", versao: 1, nome: "Charcutarias", tipo: "COMPOSICAO", categoriaId: null, minimo: 2, maximo: 2, repetir: false, ativo: true, produtos: ["p2"], opcoes: ["Copa", "Lombo canadense", "Mortadela", "Pastrami", "Presunto cru", "Salame"].map((nome, ordem) => ({ id: `charcutaria-${ordem}`, grupoId: "charcutarias-teste", nome, preco: "0", quantidade: "1", produtoId: null, ativo: true, ordem })) });
dados.produtos[1].grupos.unshift({ grupoId: "charcutarias-teste", usarPadrao: true, opcoesExcluidas: [], minimo: 2, maximo: 2 });
const formas: FormaPagamentoVendaEntrada[] = [
  { id: "credito", versao: 1, nome: "Cartão de crédito", tipo: "CARTAO_CREDITO", taxaPercentual: "2.49", taxaFixa: "0.49", prazoDias: 32, inicioPrazo: "PAGAMENTO", contagemPrazo: "CORRIDOS", vencimentoFlexivel: false, permiteParcelamento: true, maximoParcelas: 21, faixasTaxa: [], observacoes: null, ativo: true },
  { id: "boleto", versao: 1, nome: "Boleto bancário", tipo: "BOLETO", taxaPercentual: "0", taxaFixa: "1.79", prazoDias: 1, inicioPrazo: "PAGAMENTO", contagemPrazo: "UTEIS", vencimentoFlexivel: false, permiteParcelamento: false, maximoParcelas: 1, faixasTaxa: [], observacoes: null, ativo: true },
  { id: "pix", versao: 1, nome: "Pix dinâmico", tipo: "PIX", taxaPercentual: "0", taxaFixa: "0.75", prazoDias: 0, inicioPrazo: "PAGAMENTO", contagemPrazo: "CORRIDOS", vencimentoFlexivel: false, permiteParcelamento: false, maximoParcelas: 1, faixasTaxa: [], observacoes: null, ativo: true },
];
if (new URLSearchParams(location.search).has("codigos")) {
  dados.produtos.forEach((produto, indice) => { produto.codigo = `${indice < 2 ? "P01" : "C02"}${String(indice + 1).padStart(5, "0")}`; });
}
if (new URLSearchParams(location.search).has("receita")) {
  // Produto pronto dentro da receita de outro produto (cesta que acompanha a Grazing).
  dados.produtos.push({ ...base, id: "p5", codigo: "P005", nome: "Cesta de Pães e Crackers", especificacao: null, grupos: [], preco: "219" }, { ...base, id: "p6", codigo: "P006", nome: "Kit de geleias artesanais com nome comercial bem comprido para conferir a quebra", especificacao: null, grupos: [], preco: "59" });
  dados.produtos[0].produtosReceita = [{ produtoId: "p5", quantidade: "1" }];
}
if (new URLSearchParams(location.search).has("cardapio")) {
  // Lista única de Complementos: Grupo › Categoria (com tipo) › Complemento.
  dados.categoriasGrupos = ["Montagem", "Upsell", "Opções"].map((nome, ordem) => ({ id: `gc${ordem + 1}`, nome, ordem, ativo: true, versao: 1 }));
  dados.grupos = dados.grupos.filter(g => !g.nome.startsWith("Grupo complementar"));
  const grupoDe: Record<string, string> = { g1: "gc2", g2: "gc1", "charcutarias-teste": "gc1" };
  for (const g of dados.grupos) g.categoriaId = grupoDe[g.id] ?? null;
  dados.produtos.push({ ...base, id: "p7", codigo: "P007", nome: "Vinho tinto da casa 750 ml", especificacao: "Garrafa", grupos: [], componentes: [], preco: "89" });
  dados.grupos.push({ id: "bebidas", versao: 1, nome: "Bebidas", tipo: "COMPLEMENTAR", categoriaId: "gc2", minimo: 0, maximo: null, repetir: true, ativo: true, produtos: ["p1"], opcoes: [{ id: "bebida-vinho", grupoId: "bebidas", nome: "Vinho tinto da casa 750 ml", preco: "79", quantidade: "1", produtoId: "p7", ativo: true, ordem: 0 }] });
  dados.grupos.push({ id: "sabor-suco", versao: 1, nome: "Sabor do suco", tipo: "OPCAO", categoriaId: "gc3", minimo: 1, maximo: 1, repetir: false, ativo: true, produtos: [], opcoes: ["Laranja", "Uva integral"].map((nome, ordem) => ({ id: `suco-${ordem}`, grupoId: "sabor-suco", nome, preco: "0", quantidade: "1", produtoId: null, ativo: ordem === 0, ordem, ncm: "20091200" })) });
  // Cadastro próprio inativo, mas ativo na categoria: continua listado nela, como no editor de produto.
  dados.produtos.push({ ...base, id: "p8", codigo: "P008", nome: "Maracujá", especificacao: null, classificacao: "COMPLEMENTO", classificacoes: ["COMPLEMENTO"], ativo: false, grupos: [], componentes: [], preco: "0" });
  dados.grupos.at(-1)!.opcoes.push({ id: "suco-maracuja", grupoId: "sabor-suco", nome: "Maracujá", preco: "0", quantidade: "1", produtoId: "p8", ativo: true, ordem: 2 });
}
const secao = new URLSearchParams(location.search).get("secao");
createRoot(document.getElementById("root")!).render(<ThemeProvider attribute="class" defaultTheme="light"><ProvedorAcesso acesso={{ admin: true, permissoes: {}, excecoes: {} }}><div className="estrutura-sistema"><Sidebar /><div className="painel-sistema"><CabecalhoConteudo sessao={{ nome: "Prévia isolada", email: "teste@example.invalid", admin: true }} /><main className="conteudo-sistema">{secao === "formas" ? <FormasPagamentoVenda formas={formas} adicionar editar /> : secao === "canais" ? <CanaisVenda canais={[{id:"site",nome:"SITE",versao:1,categoriaReceitaId:"receita-site",categoriaReceita:{nome:"Receitas de vendas / Receita Site"}},{id:"ifood",nome:"IFOOD",versao:1,categoriaReceitaId:"receita-ifood",categoriaReceita:{nome:"Receitas de vendas / Receita iFood"}},{id:"gf",nome:"GIULIANA FLORES",versao:1,categoriaReceitaId:null,categoriaReceita:null}]} categorias={[{id:"receita-site",nome:"Receitas de vendas / Receita Site",grupo:"RECEITA_BRUTA"},{id:"receita-ifood",nome:"Receitas de vendas / Receita iFood",grupo:"RECEITA_BRUTA"}]} editar /> : secao === "importacao" ? <ImportacaoCatalogo aplicar /> : secao === "catalogo" ? <CatalogoVenda dados={dados} adicionar editar adicionarComplemento editarComplemento podeVerFiscal podeEditarFiscal /> : secao === "clientes" ? <ClientesVenda clientes={[{ id: "cli", versao: 1, nome: "Cliente de demonstração", tipo: "PF", documento: null, email: "teste@example.invalid", telefone: null, contato: null, observacoes: null, enderecos: [], ativo: true }]} total={1} pagina={1} busca="" situacao="ativos" adicionar editar /> : secao === "fiscal" ? <GruposFiscais grupos={[{id:"gf1",nome:"Produção",versao:1,fiscal:{ncm:"04069020",cfop:"5101"},ativo:true,produtos:[{id:"p1"}]}]} editar /> : <ProdutosVenda dados={dados} adicionar editar adicionarCatalogo editarCatalogo podeVerFiscal podeEditarFiscal />}</main></div></div></ProvedorAcesso></ThemeProvider>);
