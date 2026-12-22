"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MultiselecaoCombobox } from "@/components/multiselecao-combobox";
import { classificacaoComercial } from "@/lib/vendas/classificacao";
import { DisponibilidadeGrupo } from "./disponibilidade";
import { Input } from "@/components/ui/input";
import { SelecaoFormulario } from "@/components/ui/select";
import { Tabs, TabsList, TabsTriggerBotao, TabsContent } from "@/components/ui/tabs";
import { ComposicaoProduto } from "../produtos/composicao-produto";
import { ListaComplementos } from "./lista-complementos";
import { LinhaComplemento } from "./linha-complemento";
import { composicaoDaOpcao, precoPadraoComplemento } from "@/lib/vendas/complementos";
import type { CategoriaEntrada, GrupoEntrada, ProdutoEntrada } from "@/lib/vendas/dominio";
import type { DadosProdutos, DadosCatalogo } from "@/lib/vendas/consultas";
import { salvarCategoriaVendaAction, salvarCategoriaGrupoVendaAction, salvarGrupoVendaAction } from "../actions";
import { ListaOrdenavel } from "../lista-ordenavel";
import { toast } from "sonner";
import { SeletorFiscal } from "@/components/fiscal/seletor-fiscal";
import { AJUDA_TIPO_COMPLEMENTO, tipoComplemento } from "@/lib/vendas/tipos-complemento";
import { Campo, Texto, Check, EditorVenda } from "../componentes";

export function CatalogoVenda({ dados, adicionar, editar, adicionarComplemento = false, editarComplemento = false, podeCadastrarInsumo = false, podeVerFiscal = false, podeEditarFiscal = false }: { dados: DadosProdutos; adicionar: boolean; editar: boolean; adicionarComplemento?: boolean; editarComplemento?: boolean; podeCadastrarInsumo?: boolean; podeVerFiscal?: boolean; podeEditarFiscal?: boolean }) {
  return <ListaComplementos dados={dados} adicionar={adicionar} editar={editar} adicionarComplemento={adicionarComplemento} editarComplemento={editarComplemento} podeCadastrarInsumo={podeCadastrarInsumo} podeVerFiscal={podeVerFiscal} podeEditarFiscal={podeEditarFiscal} />;
}
export function EditorCategoriaGrupo({ inicial, fechar, aoSalvar }: { inicial: CategoriaEntrada; fechar: () => void; aoSalvar?: (categoria: DadosCatalogo["categoriasGrupos"][number]) => void }) {
  const [d, setD] = useState(inicial);
  return <EditorVenda titulo={d.id ? "Editar grupo de categorias" : "Novo grupo de categorias"} descricao="Reúne categorias de complementos, como Montagem, Upsell e Opções." fechar={fechar} salvar={async () => { const r = await salvarCategoriaGrupoVendaAction(d); if (r.registro) aoSalvar?.(r.registro); return r; }}><Texto nome="Nome *" required maxLength={120} value={d.nome} onChange={e => setD({ ...d,nome:e.target.value })} /><Check checked={d.ativo} onChange={e => setD({ ...d,ativo:e.target.checked })}>Grupo ativo</Check></EditorVenda>;
}
export function EditorCategoria({ inicial, fechar, aoSalvar }: { inicial: CategoriaEntrada; fechar: () => void; aoSalvar?: (categoria: DadosCatalogo["categorias"][number]) => void }) {
  const [d, setD] = useState(inicial);
  return <EditorVenda titulo={d.id ? "Editar categoria" : "Nova categoria"} descricao="Categorias expostas no cardápio do site." fechar={fechar} salvar={async () => { const r = await salvarCategoriaVendaAction(d); if (r.registro) aoSalvar?.(r.registro); return r; }}><Texto nome="Nome *" required maxLength={120} value={d.nome} onChange={e => setD({ ...d, nome: e.target.value })} />
    <Check checked={d.ativo} onChange={e => setD({ ...d, ativo: e.target.checked })}>Categoria ativa</Check></EditorVenda>;
}
export function EditorGrupo({ inicial, produtos, insumos = [], afetados, categoriasGrupos = [], podeCriarCategoria = false, fechar, aoSalvar }: { inicial: GrupoEntrada; produtos: DadosCatalogo["produtos"] | DadosProdutos["produtos"]; insumos?: DadosProdutos["insumos"]; afetados: number; categoriasGrupos?: DadosCatalogo["categoriasGrupos"]; podeCriarCategoria?: boolean; fechar: () => void; aoSalvar?: (grupo: DadosCatalogo["grupos"][number]) => void }) {
  const [d, setD] = useState(() => ({ ...inicial, opcoes: inicial.opcoes.map(o => ({ ...o, chaveTela: o.id || crypto.randomUUID() })) }));
  const [aba, setAba] = useState("cadastro");
  const [categoriaRapida, setCategoriaRapida] = useState(false);
  const [categoriasLocais, setCategoriasLocais] = useState<DadosCatalogo["categoriasGrupos"]>([]);
  const todasCategorias = [...new Map([...categoriasGrupos, ...categoriasLocais].map(c => [c.id,c])).values()];
  const extras = d.tipo === "EXTRAS";
  const opcao = (i: number, valores: Partial<GrupoEntrada["opcoes"][number]>) => setD({ ...d, opcoes: d.opcoes.map((o, n) => n === i ? { ...o, ...valores } : o) });
  return <EditorVenda titulo={d.id ? `Editar ${inicial.nome}` : "Nova categoria de complementos"} descricao={`Categoria compartilhada: alterações afetam ${afetados} produto(s) vinculado(s).`} fechar={fechar} abrirSecao={setAba} salvar={async () => { const r = await salvarGrupoVendaAction(d); if (r.registro) aoSalvar?.(r.registro); if (r.aviso) toast.warning(r.aviso, { duration: 20000 }); return r; }}>
    <Tabs value={aba} onValueChange={setAba}><TabsList variant="buttons"><TabsTriggerBotao value="cadastro">Cadastro</TabsTriggerBotao><TabsTriggerBotao value="disponibilidade">Disponibilidade</TabsTriggerBotao></TabsList>
    <TabsContent value="cadastro" keepMounted data-secao="cadastro" className="space-y-4">
    <Campo nome="Tipo *"><SelecaoFormulario aria-label="Tipo *" disabled={inicial.tipo === "EXTRAS"} value={d.tipo} onValueChange={valor => setD({ ...d, tipo: valor as GrupoEntrada["tipo"], ...(valor === "OPCAO" ? { repetir: false } : {}) })}><option value="COMPOSICAO">Composição · escolhe mais de 1 item</option><option value="OPCAO">Opção · define o NCM da nota</option><option value="COMPLEMENTAR">Adicional · produto ou item a mais</option>{extras && <option value="EXTRAS">Adicional · Extras, sem limite</option>}</SelecaoFormulario></Campo>
    <p className="text-xs text-muted-foreground">{AJUDA_TIPO_COMPLEMENTO[tipoComplemento(d.tipo)]} Todos os complementos da categoria têm este tipo.</p>
    <Texto nome="Nome *" required maxLength={120} value={d.nome} onChange={e => setD({ ...d, nome: e.target.value })} />
    <Campo nome="Grupo"><SelecaoFormulario aria-label="Grupo"  value={d.categoriaId ?? ""} onValueChange={valor => setD({ ...d,categoriaId:valor || null })}><option value="">Sem grupo</option>{todasCategorias.filter(c => c.ativo || c.id === d.categoriaId).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelecaoFormulario></Campo>
    {podeCriarCategoria && <Button variant="outline" size="sm" onClick={() => setCategoriaRapida(true)}><Plus className="size-3" />Criar grupo de categorias</Button>}
    {extras ? <p className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm text-primary">Extras é sempre opcional, permite repetir e não tem limite máximo.</p> : <Check checked={d.repetir} onChange={e => setD({ ...d, repetir: e.target.checked })}>Permitir repetir o mesmo complemento</Check>}
    {d.tipo === "OPCAO" && <p className="text-xs text-muted-foreground">A quantidade de escolhas é definida em cada produto. Sem máximo informado, vale uma escolha.</p>}
    <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Complementos da categoria ({d.opcoes.length})</h2><Button variant="outline" size="sm" data-dialogo-altera onClick={() => setD({ ...d, opcoes: [{ id: "", chaveTela: crypto.randomUUID(), nome: "", preco: "0", produtoId: null, quantidade: "1", ativo: true }, ...d.opcoes] })}><Plus className="size-3" />Adicionar complemento</Button></div>
      <MultiselecaoCombobox ariaLabel="Produtos e complementos da categoria" placeholder="Buscar produtos ou complementos cadastrados..." mostrarChips={false} opcoes={produtos.filter(p => (p.ativo && !p.grupos.some(v => v.grupoId === d.id)) || d.opcoes.some(o => o.produtoId === p.id)).map(p => ({ id: p.id, nome: p.nome, grupo: classificacaoComercial(p) === "PRINCIPAL" ? "Produtos" : "Complementos", descricao: p.ativo ? null : "Inativo" }))} selecionadosIds={[...new Set(d.opcoes.flatMap(o => o.produtoId ? [o.produtoId] : []))]} aoMudar={ids => setD(a => ({ ...a, opcoes: [...a.opcoes.filter(o => !o.produtoId || ids.includes(o.produtoId)), ...ids.filter(id => !a.opcoes.some(o => o.produtoId === id)).map(id => { const p = produtos.find(p => p.id === id)!; return { id: "", chaveTela: crypto.randomUUID(), nome: p.nome, preco: p.preco, produtoId: p.id, quantidade: "1", ativo: true, composicao: null, usarPrecoPadrao: true }; })] }))} />
      <p className="text-xs text-muted-foreground">Os complementos escolhidos herdam o preço e a composição do cadastro. Arraste para definir a disposição no produto.</p>
      <ListaOrdenavel itens={d.opcoes} chave={o => o.chaveTela} nome={o => o.nome || "Novo complemento"} mudar={opcoes => setD({ ...d,opcoes })}>{(o,i,alca) => <LinhaComplemento nome={o.nome || `Complemento ${i + 1}`} alca={alca} abertoInicial={!o.id} preco={o.usarPrecoPadrao && produtos.some(p => p.id === o.produtoId && "preco" in p) ? precoPadraoComplemento(produtos.find(p => p.id === o.produtoId)! as ProdutoEntrada) : o.preco} ativo={o.ativo} alterarPreco={preco => opcao(i, { preco, usarPrecoPadrao: false })} alterarAtivo={ativo => opcao(i, { ativo })} remover={() => setD({ ...d, opcoes: d.opcoes.filter((_, n) => n !== i) })}>
        {o.produtoId && <p className="text-xs text-muted-foreground">Cadastro: {produtos.find(p => p.id === o.produtoId)?.nome ?? "Indisponível"}. A composição abaixo vale somente para esta categoria.</p>}
        {d.tipo === "OPCAO" && <div className="space-y-1.5"><Campo nome="NCM do item"><SeletorFiscal nome={`NCM de ${o.nome || `item ${i + 1}`}`} valor={o.ncm ?? ""} mudar={ncm => opcao(i, { ncm: ncm || null })} contexto={{ tabela: "ncm" }} /></Campo><p className="text-xs text-muted-foreground">Na nota, este item sai com o nome do produto e este NCM. Com mais de uma opção no mesmo produto, vale o NCM da primeira escolhida. Alterar exige a permissão fiscal de aplicar alterações tributárias e NCM.</p></div>}
        <Campo nome="Nome do complemento"><Input aria-label={`Nome do complemento ${i + 1}`} autoFocus={!o.id && !o.produtoId && i === 0} required maxLength={160} placeholder="Nome do complemento" value={o.nome} onChange={e => opcao(i, { nome: e.target.value })} /></Campo>
        <ComposicaoProduto configurarFicha={false} podeCadastrarInsumo={false} insumos={insumos} componentes={composicaoDaOpcao(o, produtos.filter(p => "componentes" in p) as ProdutoEntrada[])} mudar={composicao => opcao(i, { composicao, quantidade: "1" })} />
        {o.composicao != null && <Button variant="outline" size="sm" onClick={() => opcao(i, { composicao: null, quantidade: "1" })}>Usar composição padrão</Button>}
        {o.produtoId && !o.usarPrecoPadrao && <Button variant="outline" size="sm" onClick={() => opcao(i, { usarPrecoPadrao: true })}>Usar preço do cadastro</Button>}
      </LinhaComplemento>}</ListaOrdenavel>
    </div><p className="text-xs text-muted-foreground">Mínimo e máximo são definidos dentro de cada produto. Preço zero permite uma escolha grátis. Alterar a composição aqui afeta apenas esta categoria. Retirar um complemento o inativa e preserva o histórico.</p>
    </TabsContent><TabsContent value="disponibilidade"><DisponibilidadeGrupo grupo={d} produtos={produtos} /></TabsContent></Tabs>
    {categoriaRapida && <EditorCategoriaGrupo inicial={{ id: "", versao: 0, nome: "", ativo: true }} fechar={() => setCategoriaRapida(false)} aoSalvar={c => { setCategoriasLocais(a => [...a.filter(v => v.id !== c.id),c]); setD(a => ({ ...a, categoriaId: c.id })); }} />}
  </EditorVenda>;
}
