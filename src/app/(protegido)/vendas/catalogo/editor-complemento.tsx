"use client";
import { useState } from "react";
import { CurrencyInput } from "@/components/ui/currency-input";
import type { DadosProdutos } from "@/lib/vendas/consultas";
import type { ProdutoEntrada } from "@/lib/vendas/dominio";
import { ComposicaoProduto } from "../produtos/composicao-produto";
import { FotoCampo } from "../produtos/foto-campo";
import { SelecaoFormulario } from "@/components/ui/select";
import { ROTULO_TIPO_COMPLEMENTO, tipoComplemento } from "@/lib/vendas/tipos-complemento";
import { TipoComplementoBadge } from "./tipo-complemento";
import { salvarProdutoVendaAction } from "../actions";
import { Campo, Texto, EditorVenda } from "../componentes";
import { Tabs, TabsList, TabsTriggerBotao } from "@/components/ui/tabs";
import { DisponibilidadeCadastro } from "./disponibilidade";
import { SeletorFiscal } from "@/components/fiscal/seletor-fiscal";
import { FiscalProdutoUnificado } from "../../financeiro/fiscal/ficha-produto";

export function EditorComplemento({ inicial, dados, fechar, podeCadastrarInsumo, podeVincular = false, podeVerFiscal = false, podeEditarFiscal = false }: { inicial: ProdutoEntrada; dados: DadosProdutos; fechar: () => void; podeCadastrarInsumo: boolean; podeVincular?: boolean; podeVerFiscal?: boolean; podeEditarFiscal?: boolean }) {
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [aba, setAba] = useState("cadastro");
  // A ficha fiscal consulta o servidor: só é montada depois da primeira visita à aba.
  const [fiscalVisitado, setFiscalVisitado] = useState(false);
  const selecionarAba = (id: string) => { setAba(id); if (id === "fiscal") setFiscalVisitado(true); };
  const [d, setD] = useState(() => ({ ...inicial }));
  const pertencentes = d.id ? dados.grupos.filter(g => g.opcoes.some(o => o.produtoId === d.id)) : [];
  const disponiveis = dados.grupos.filter(g => g.ativo && !pertencentes.some(v => v.id === g.id));
  const rotuloCategoria = pertencentes.length ? "Adicionar a outra categoria" : "Categoria";
  // Aba Fiscal: só categoria do tipo Opção guarda NCM do complemento; o restante vem do produto principal.
  const itensOpcao = d.id ? dados.grupos.filter(g => g.tipo === "OPCAO").flatMap(g => g.opcoes.filter(o => o.produtoId === d.id).map(o => ({ grupo: g, opcao: o }))) : [];
  const [ncms, setNcms] = useState<Record<string, string>>(() => Object.fromEntries(itensOpcao.map(i => [i.opcao.id, i.opcao.ncm ?? ""])));
  const destino = d.novoVinculoComplemento ? dados.grupos.find(g => g.id === d.novoVinculoComplemento!.grupoId) : undefined;
  const itemAssumido = d.novoVinculoComplemento?.opcaoId ? destino?.opcoes.find(o => o.id === d.novoVinculoComplemento!.opcaoId) : undefined;
  const ncmAlterados = itensOpcao.filter(i => (ncms[i.opcao.id] || null) !== (i.opcao.ncm ?? null)).map(i => ({ opcaoId: i.opcao.id, ncm: ncms[i.opcao.id] || null }));
  // Com NCM por categoria Opção a aba continua no formulário comercial, que grava esses campos.
  const ncmNoFormulario = itensOpcao.length > 0 || destino?.tipo === "OPCAO";
  const fichaFiscal = podeVerFiscal ? <section className="space-y-4" aria-label="Configuração fiscal do complemento" onKeyDown={e => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
    <div className="space-y-1"><h3 className="text-sm font-semibold">Configuração fiscal do complemento</h3><p className="text-xs text-muted-foreground">Mesma ficha fiscal dos produtos: grupo fiscal, NCM, origem, CFOP, CSOSN, PIS e COFINS. Estes dados são salvos pelo botão Salvar desta seção, separado do cadastro comercial.</p></div>
    {!d.id ? <p className="text-sm text-muted-foreground">Salve o complemento pela aba Cadastro para cadastrar sua configuração fiscal.</p> : fiscalVisitado ? <FiscalProdutoUnificado produtoId={d.id} editar={podeEditarFiscal} /> : null}
  </section> : null;
  const fiscalIndependente = podeVerFiscal && !ncmNoFormulario;
  return <EditorVenda titulo={d.id ? `Editar ${inicial.nome}` : "Novo complemento"} descricao="Defina o padrão. Preço e composição podem ser ajustados em cada categoria ou produto." fechar={fechar} impedido={enviandoFoto} abrirSecao={selecionarAba} salvar={() => salvarProdutoVendaAction({ ...d, ...(ncmAlterados.length ? { ncmOpcoes: ncmAlterados } : {}) })}
    cabecalho={<div className="space-y-5"><div className="space-y-1.5"><Texto nome="Código do produto" maxLength={8} value={d.codigo ?? ""} readOnly placeholder="Gerado ao salvar" /><p className="text-xs text-muted-foreground">Código automático do cadastro. Não muda ao reorganizar categorias.</p></div>
      <Tabs value={aba} onValueChange={selecionarAba}><TabsList variant="buttons"><TabsTriggerBotao value="cadastro">Cadastro</TabsTriggerBotao><TabsTriggerBotao value="fiscal">Fiscal</TabsTriggerBotao><TabsTriggerBotao value="disponibilidade">Disponibilidade</TabsTriggerBotao></TabsList></Tabs></div>}
    exibirIndependente={fiscalIndependente && aba === "fiscal"}
    conteudoIndependente={fiscalIndependente ? <div data-secao="fiscal" className="space-y-4"><p className="text-sm text-muted-foreground">Este complemento não está em categoria do tipo Opção. Em Composição vale o NCM do produto principal; Adicional sai em linha própria com a classificação fiscal do próprio item.</p>{fichaFiscal}</div> : null}>
    <div hidden={aba !== "cadastro"} data-secao="cadastro" className="space-y-4">
    <Texto nome="Nome do complemento *" required maxLength={160} value={d.nome} onChange={e => setD(a => ({ ...a, nome: e.target.value }))} />
    <div className="grid items-start gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <FotoCampo nome="complemento" produtoId={d.id} url={d.fotoUrl} mudar={fotoUrl => setD(a => ({ ...a, fotoUrl }))} aoEnviar={setEnviandoFoto} />
      <div className="min-w-0 space-y-4"><Campo nome="Preço *"><CurrencyInput aria-label="Preço do complemento" required value={d.preco} onValueChange={preco => setD(a => ({ ...a, preco }))} /></Campo>
        <div className="space-y-2"><p className="text-sm font-medium">Categorias do complemento</p>
          {pertencentes.length ? <ul className="space-y-1.5">{pertencentes.map(g => <li key={g.id} className="flex flex-wrap items-center gap-2 text-sm">{g.nome}<TipoComplementoBadge tipo={tipoComplemento(g.tipo)} /></li>)}</ul> : <p className="text-xs text-muted-foreground">O complemento pode ser cadastrado antes de entrar em uma categoria.</p>}
          {itemAssumido && destino ? <p className="text-xs text-muted-foreground">Este cadastro assume o item “{itemAssumido.nome}” que já existe em {destino.nome}. Preço, composição e posição na categoria são mantidos.</p> : null}
          {podeVincular && !itemAssumido && disponiveis.length > 0 && <Campo nome={rotuloCategoria}><SelecaoFormulario aria-label={rotuloCategoria} value={d.novoVinculoComplemento?.grupoId ?? ""} onValueChange={valor => setD(a => ({ ...a, novoVinculoComplemento: valor ? { grupoId: valor, preco: "0", usarPrecoPadrao: true } : null }))}><option value="">{pertencentes.length ? "Não adicionar" : "Sem categoria"}</option>{disponiveis.map(g => <option key={g.id} value={g.id}>{g.nome} · {ROTULO_TIPO_COMPLEMENTO[tipoComplemento(g.tipo)]}</option>)}</SelecaoFormulario></Campo>}
          <p className="text-xs text-muted-foreground">O tipo do complemento é o tipo da categoria. Para retirá-lo de uma categoria, edite a categoria.</p></div>
      </div>
    </div>
    <h3 className="text-sm font-semibold">Composição padrão</h3>
    <p className="text-xs text-muted-foreground">Composição de uma unidade do complemento. Para usar outra porção em um produto, ajuste a escolha dentro da composição desse produto.</p>
    <ComposicaoProduto configurarFicha={false} componentes={d.componentes} insumos={dados.insumos} podeCadastrarInsumo={podeCadastrarInsumo} mudar={componentes => setD(a => ({ ...a, componentes }))} />
    </div>{!fiscalIndependente && <div hidden={aba !== "fiscal"} data-secao="fiscal" className="space-y-4">
      <p className="text-sm text-muted-foreground">Em categoria do tipo Opção, o complemento tem NCM próprio: na nota, o item sai com o nome do produto principal e este NCM. Os demais dados fiscais vêm do produto principal.</p>
      {itensOpcao.map(({ grupo, opcao }) => <Campo key={opcao.id} nome={`NCM em ${grupo.nome}`}><SeletorFiscal nome={`NCM de ${d.nome || "complemento"} em ${grupo.nome}`} valor={ncms[opcao.id] ?? ""} mudar={ncm => setNcms(a => ({ ...a, [opcao.id]: ncm }))} contexto={{ tabela: "ncm" }} /></Campo>)}
      {destino?.tipo === "OPCAO" && <Campo nome={`NCM em ${destino.nome}`}><SeletorFiscal nome={`NCM de ${d.nome || "complemento"} em ${destino.nome}`} valor={d.novoVinculoComplemento?.ncm ?? ""} mudar={ncm => setD(a => a.novoVinculoComplemento ? { ...a, novoVinculoComplemento: { ...a.novoVinculoComplemento, ncm: ncm || null } } : a)} contexto={{ tabela: "ncm" }} /></Campo>}
      {itensOpcao.length || destino?.tipo === "OPCAO" ? <p className="text-xs text-muted-foreground">Alterar o NCM exige a permissão fiscal de aplicar alterações tributárias e NCM. Ao salvar, a classificação dos produtos que usam a categoria é atualizada.</p>
        : <p className="text-sm text-muted-foreground">Este complemento não está em categoria do tipo Opção. Em Composição vale o NCM do produto principal; Adicional sai em linha própria com a classificação fiscal do próprio item.</p>}
      {fichaFiscal && <div className="border-t pt-4">{fichaFiscal}</div>}
    </div>}{aba === "disponibilidade" && <DisponibilidadeCadastro produto={d} dados={dados} />}
  </EditorVenda>;
}
