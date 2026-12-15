"use client";
import { useState } from "react";
import { ChevronRight, Folder, Package, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SelecaoFormulario } from "@/components/ui/select";
import { CampoBusca } from "@/components/campo-busca";
import { FiltroOpcoesContadas } from "@/components/filtro-opcoes-contadas";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import type { DadosProdutos } from "@/lib/vendas/consultas";
import type { CategoriaEntrada, GrupoEntrada, ProdutoEntrada } from "@/lib/vendas/dominio";
import { ehComplemento } from "@/lib/vendas/complementos";
import { ORDEM_TIPO_COMPLEMENTO, ROTULO_TIPO_COMPLEMENTO, ehEscolhaInterna, tipoComplemento, type TipoComplemento } from "@/lib/vendas/tipos-complemento";
import { CabecalhoVendas, Situacao, Vazio } from "../componentes";
import { BotaoExcluirVenda } from "../botao-excluir";
import { StatusCadastroVenda } from "../status-cadastro";
import { ESTILO_TABELA_CATALOGO, LinhaProduto } from "../produtos/produtos-client";
import { EditorCategoriaGrupo, EditorGrupo } from "./catalogo-client";
import { EditorComplemento } from "./editor-complemento";
import { IconeTipoComplemento, TipoComplementoBadge } from "./tipo-complemento";

type Categoria = DadosProdutos["grupos"][number];
type Produto = DadosProdutos["produtos"][number];
/** `ativo` é a situação na categoria, a mesma que o produto enxerga; `inativo` inclui também o cadastro próprio desligado. */
type Linha = { chave: string; nome: string; ativo: boolean; inativo: boolean; texto: string; opcao?: Categoria["opcoes"][number]; produto?: Produto };

const moeda = (n: number | string) => Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const complementoNovo = (): ProdutoEntrada => ({ id: "", versao: 0, nome: "", especificacao: null, descricao: null, tipo: "PADRAO", classificacao: "COMPLEMENTO", classificacoes: ["COMPLEMENTO"], tempoPreparoMinutos: null, codigo: null, unidade: "UN", fotoUrl: null, observacoes: null, modoPreparo: null, ativo: true, categorias: [], grupos: [], preco: "0", componentes: [] });

/** Lista única de complementos: Grupo › Categoria › Complemento. Cada grupo é um cartão; as categorias
 * ficam dentro dele, recolhíveis, com os complementos recuados. O tipo pertence à categoria e aparece
 * no título dela, por isso cada categoria reúne complementos de um único tipo. */
export function ListaComplementos({ dados, adicionar, editar, adicionarComplemento, editarComplemento, podeCadastrarInsumo, podeVerFiscal = false, podeEditarFiscal = false }: {
  dados: DadosProdutos; adicionar: boolean; editar: boolean; adicionarComplemento: boolean; editarComplemento: boolean; podeCadastrarInsumo: boolean; podeVerFiscal?: boolean; podeEditarFiscal?: boolean;
}) {
  const [busca, setBusca] = useState("");
  const [tipo, setTipo] = useState<"TODOS" | TipoComplemento>("TODOS");
  const [situacao, setSituacao] = useState("ativos");
  const [abertos, setAbertos] = useState<string[]>([]);
  const [recolhidos, setRecolhidos] = useState<string[]>([]);
  const [complemento, setComplemento] = useState<ProdutoEntrada | null>(null);
  const [categoria, setCategoria] = useState<GrupoEntrada | null>(null);
  const [grupo, setGrupo] = useState<CategoriaEntrada | null>(null);

  const produtos = new Map(dados.produtos.map(p => [p.id, p]));
  const termo = normal(busca.trim());
  const visivel = (l: Linha) => (situacao === "todos" || (situacao === "ativos" ? l.ativo : l.inativo)) && l.texto.includes(termo);
  const linhasDe = (c: Categoria): Linha[] => c.opcoes.map(o => {
    const produto = o.produtoId ? produtos.get(o.produtoId) : undefined;
    const nome = produto?.nome ?? o.nome;
    return { chave: `${c.id}:${o.id}`, nome, ativo: o.ativo, inativo: !o.ativo || produto?.ativo === false, opcao: o, produto, texto: normal(`${nome} ${o.nome} ${produto?.especificacao ?? ""} ${produto?.codigo ?? ""} ${c.nome}`) };
  }).filter(visivel);
  const vinculados = new Set(dados.grupos.flatMap(c => c.opcoes.flatMap(o => o.produtoId ? [o.produtoId] : [])));
  const semCategoria: Linha[] = dados.produtos.filter(p => ehComplemento(p) && !vinculados.has(p.id))
    .map(p => ({ chave: `sem-categoria:${p.id}`, nome: p.nome, ativo: p.ativo, inativo: !p.ativo, produto: p, texto: normal(`${p.nome} ${p.especificacao ?? ""} ${p.codigo ?? ""}`) })).filter(visivel);
  const porCategoria = new Map(dados.grupos.map(c => [c.id, linhasDe(c)]));
  const quantidade = (t: TipoComplemento) => dados.grupos.filter(c => tipoComplemento(c.tipo) === t).reduce((n, c) => n + porCategoria.get(c.id)!.length, 0);
  const total = ORDEM_TIPO_COMPLEMENTO.reduce((n, t) => n + quantidade(t), 0) + semCategoria.length;
  const filtrando = !!termo;
  const categoriasVisiveis = (grupoId: string | null) => dados.grupos.filter(c => (c.categoriaId ?? null) === grupoId && (tipo === "TODOS" || tipoComplemento(c.tipo) === tipo) && (porCategoria.get(c.id)!.length > 0 || !filtrando));
  const secoes = [...dados.categoriasGrupos, null].map(g => ({ grupo: g, categorias: categoriasVisiveis(g?.id ?? null) }))
    .filter(s => s.categorias.length > 0 || (s.grupo && tipo === "TODOS" && !filtrando));
  const mostrarSemCategoria = tipo === "TODOS" && semCategoria.length > 0;
  const alternar = (chave: string) => setAbertos(a => a.includes(chave) ? a.filter(v => v !== chave) : [...a, chave]);
  const alternarSecao = (chave: string) => setRecolhidos(a => a.includes(chave) ? a.filter(v => v !== chave) : [...a, chave]);
  const chavesCategorias = secoes.flatMap(s => s.categorias.map(c => "categoria:" + c.id));
  const tudoRecolhido = chavesCategorias.length > 0 && chavesCategorias.every(c => recolhidos.includes(c));
  const irParaGrupo = (chave: string) => { setRecolhidos(a => a.filter(v => v !== "grupo:" + chave)); requestAnimationFrame(() => document.getElementById("grupo-" + chave)?.scrollIntoView({ block: "start" })); };
  /** Título que abre e fecha a seção; o conteúdo fica na região indicada por `controla`. */
  const alternador = (chave: string, controla: string, tipoSecao: string, nome: string, conteudo: React.ReactNode) => { const aberto = !recolhidos.includes(chave); return <Button type="button" variant="ghost" className="h-auto min-w-0 justify-start gap-2 p-0 text-left text-base font-[inherit] whitespace-normal hover:bg-transparent aria-expanded:bg-transparent" aria-label={`${aberto ? "Recolher" : "Expandir"} ${tipoSecao} ${nome}`} aria-expanded={aberto} aria-controls={controla} onClick={() => alternarSecao(chave)}><ChevronRight className={"size-4 shrink-0 text-muted-foreground transition-transform duration-200 " + (aberto ? "rotate-90" : "")} />{conteudo}</Button>; };
  const novaCategoria = (grupoId?: string) => setCategoria({ id: "", versao: 0, nome: "", tipo: tipo === "OPCAO" ? "OPCAO" : tipo === "ADICIONAL" ? "COMPLEMENTAR" : "COMPOSICAO", categoriaId: grupoId ?? null, minimo: 0, maximo: null, repetir: tipo !== "OPCAO", ativo: true, opcoes: [] });

  function linha(l: Linha, c?: Categoria) {
    const t = c ? tipoComplemento(c.tipo) : null;
    const p = l.produto;
    const precoNaCategoria = l.opcao && p && Number(l.opcao.preco) !== Number(p.preco) ? l.opcao.preco : null;
    const celulaTipo = <div className="space-y-0.5">{!t && <span className="text-xs text-muted-foreground">Sem categoria</span>}
      {precoNaCategoria != null && <p className="text-xs text-muted-foreground">Nesta categoria: {moeda(precoNaCategoria)}</p>}
      {l.opcao && !l.opcao.ativo && <p className="text-xs text-muted-foreground">Pausado nesta categoria</p>}</div>;
    if (!p) return <TableRow key={l.chave} className="border-b last:border-0">
      <TableCell className="px-4 py-1.5"><div className="flex items-center gap-3 pl-7"><span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted"><Package className="size-5 text-muted-foreground" /></span><span className="min-w-0"><span className="block font-semibold">{l.nome}</span><span className="block text-xs text-muted-foreground">{c && ehEscolhaInterna(c.tipo) ? "Sem cadastro próprio, foto ou aba Fiscal." : "Sem cadastro próprio. Edite pela categoria."}</span></span></div></TableCell>
      <TableCell data-tipo className="px-3 py-1.5">{celulaTipo}</TableCell>
      <TableCell data-preco className="py-1.5 pl-3 pr-6 align-middle tabular-nums">{moeda(l.opcao!.preco)}</TableCell>
      <TableCell data-status className="px-3 py-1.5"><Situacao ativo={l.ativo} /></TableCell>
      <TableCell data-acoes className="px-3 py-1.5">{c && ehEscolhaInterna(c.tipo) && adicionarComplemento && editar && <Button size="sm" variant="outline" aria-label={`Criar cadastro de ${l.nome}`} onClick={() => setComplemento({ ...complementoNovo(), nome: l.nome, preco: l.opcao!.preco, componentes: structuredClone(l.opcao!.composicao ?? []), novoVinculoComplemento: { grupoId: c.id, opcaoId: l.opcao!.id, preco: l.opcao!.preco, usarPrecoPadrao: false, ncm: l.opcao!.ncm ?? null } })}><Plus className="size-3" />Criar cadastro</Button>}</TableCell>
    </TableRow>;
    const cadastroComplemento = ehComplemento(p);
    const aberto = abertos.includes(l.chave);
    return <LinhaProduto key={l.chave} produto={p} dados={dados} aberto={aberto} alternar={() => alternar(l.chave)} idDetalhes={`detalhes-${l.chave}`} complemento={cadastroComplemento} compacta tipo={celulaTipo}
      editarPreco={editarComplemento && cadastroComplemento}
      status={<StatusCadastroVenda tipo="PRODUTO" id={p.id} versao={p.versao} ativo={p.ativo} nome={p.nome} editar={editarComplemento && cadastroComplemento} />}
      acoes={editarComplemento && cadastroComplemento ? <><Button aria-label={"Editar " + p.nome} onClick={() => setComplemento(structuredClone(p))} variant="editar" size="icon-sm" /><BotaoExcluirVenda tipo="PRODUTO" id={p.id} versao={p.versao} nome={p.nome} aviso="Retire o complemento das categorias antes de excluir." /></> : !cadastroComplemento ? <span className="text-xs text-muted-foreground">Edite em Produtos</span> : null} />;
  }
  function tabela(linhas: Linha[], c?: Categoria) {
    return <div className="overflow-x-auto border-t"><div className={c ? "ml-6 border-l-2 sm:ml-9" : undefined}>
      <Table className="produtos-catalogo w-full min-w-[812px] text-sm"><colgroup><col /><col style={{ width: 176 }} /><col style={{ width: 208 }} /><col style={{ width: 128 }} /><col style={{ width: 176 }} /></colgroup>
        <TableHeader className="sr-only"><TableRow><TableHead>Complemento</TableHead><TableHead>Nesta categoria</TableHead><TableHead>Preço</TableHead><TableHead>Status</TableHead><TableHead>Ações</TableHead></TableRow></TableHeader>
        <TableBody>{linhas.map(l => linha(l, c))}</TableBody>
      </Table>
    </div></div>;
  }

  return <div className="space-y-5">
    <CabecalhoVendas titulo="Complementos" descricao="Complementos organizados por grupo e categoria. O tipo é definido na categoria e vale para todos os seus complementos.">
      {adicionar && <><Button variant="outline" onClick={() => setGrupo({ id: "", versao: 0, nome: "", ativo: true })}><Plus className="size-4" />Novo grupo</Button><Button variant="outline" onClick={() => novaCategoria()}><Plus className="size-4" />Nova categoria</Button></>}
      {adicionarComplemento && <Button onClick={() => setComplemento(complementoNovo())}><Plus className="size-4" />Novo complemento</Button>}
    </CabecalhoVendas>
    <div className="flex flex-wrap items-center gap-2">
      <CampoBusca value={busca} onChange={v => { setBusca(v); setRecolhidos([]); }} placeholder="Complemento, código ou categoria..." aria-label="Buscar complementos" />
      <FiltroOpcoesContadas nome="Filtrar complementos por tipo" valor={tipo} onValueChange={setTipo} opcoes={[
        { valor: "TODOS" as const, nome: "Todos", quantidade: total },
        ...ORDEM_TIPO_COMPLEMENTO.map(t => ({ valor: t, nome: ROTULO_TIPO_COMPLEMENTO[t], quantidade: quantidade(t), icone: <IconeTipoComplemento tipo={t} /> })),
      ]} />
      <SelecaoFormulario aria-label="Status dos complementos" className="max-w-36 sm:ml-auto" value={situacao} onValueChange={setSituacao}><option value="ativos">Ativos</option><option value="inativos">Inativos</option><option value="todos">Todos</option></SelecaoFormulario>
    </div>
    {!secoes.length && !mostrarSemCategoria && <Vazio>{dados.grupos.length || semCategoria.length ? "Nenhum complemento encontrado neste filtro." : "Crie uma categoria de complementos para começar."}</Vazio>}
    {secoes.length > 0 && <nav aria-label="Grupos de complementos" className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Ir para o grupo</span>
      {secoes.map(({ grupo: g, categorias }) => <Button key={g?.id ?? "sem-grupo"} size="sm" variant="outline" onClick={() => irParaGrupo(g?.id ?? "sem-grupo")}><Folder className="size-3" />{g?.nome ?? "Sem grupo"}<span className="text-muted-foreground">{categorias.length}</span></Button>)}
      {chavesCategorias.length > 0 && <Button size="sm" variant="ghost" className="sm:ml-auto" onClick={() => setRecolhidos(tudoRecolhido ? [] : chavesCategorias)}>{tudoRecolhido ? "Expandir categorias" : "Recolher categorias"}</Button>}
    </nav>}
    {secoes.map(({ grupo: g, categorias }) => { const chave = g?.id ?? "sem-grupo"; const nome = g?.nome ?? "Sem grupo"; const itens = categorias.reduce((n, c) => n + porCategoria.get(c.id)!.length, 0); return <section key={chave} id={"grupo-" + chave} aria-label={nome} className="scroll-mt-4 overflow-hidden rounded-2xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/60 px-4 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"><h2 className="min-w-0 font-semibold">{alternador("grupo:" + chave, "categorias-" + chave, "grupo", nome, <><Folder className="size-4 shrink-0 text-muted-foreground" />{nome}</>)}</h2><span className="text-xs text-muted-foreground">{categorias.length} {categorias.length === 1 ? "categoria" : "categorias"} · {itens} {itens === 1 ? "complemento" : "complementos"}</span></div>
        <GrupoAcoes className="flex-wrap">{g && <StatusCadastroVenda tipo="CATEGORIA_GRUPO" id={g.id} versao={g.versao} nome={g.nome} ativo={g.ativo} editar={editar} />}{g && editar && <><Button onClick={() => setGrupo(g)} aria-label={`Editar grupo ${g.nome}`} variant="editar" size="icon-sm" /><BotaoExcluirVenda tipo="CATEGORIA_GRUPO" id={g.id} versao={g.versao} nome={g.nome} aviso="As categorias permanecerão sem grupo." /></>}{adicionar && <Button size="sm" variant="outline" onClick={() => novaCategoria(g?.id)}><Plus className="size-3" />Adicionar categoria</Button>}</GrupoAcoes>
      </div>
      {!recolhidos.includes("grupo:" + chave) && <div id={"categorias-" + chave}>
        {!categorias.length && <p className="border-t px-4 py-3 text-xs text-muted-foreground">Nenhuma categoria neste grupo.</p>}
        {categorias.map(c => { const linhas = porCategoria.get(c.id)!; return <div key={c.id} className="border-t">
          <div className="flex flex-wrap items-center justify-between gap-2 py-1.5 pl-6 pr-4 sm:pl-9">
            <h3 className="flex min-w-0 flex-wrap items-center gap-2 font-medium">{alternador("categoria:" + c.id, "complementos-" + c.id, "categoria", c.nome, c.nome)}<TipoComplementoBadge tipo={tipoComplemento(c.tipo)} /><span className="text-xs font-normal text-muted-foreground">({linhas.length})</span></h3>
            <GrupoAcoes className="flex-wrap"><StatusCadastroVenda tipo="GRUPO" id={c.id} versao={c.versao} ativo={c.ativo} nome={c.nome} editar={editar} />{editar && <><Button onClick={() => setCategoria(structuredClone(c))} aria-label={`Editar ${c.nome}`} variant="editar" size="icon-sm" />{c.tipo !== "EXTRAS" && <BotaoExcluirVenda tipo="GRUPO" id={c.id} versao={c.versao} nome={c.nome} aviso="Os produtos serão desvinculados desta categoria." />}</>}{adicionarComplemento && editar && <Button size="sm" variant="outline" onClick={() => setComplemento({ ...complementoNovo(), novoVinculoComplemento: { grupoId: c.id, preco: "0", usarPrecoPadrao: true } })}><Plus className="size-3" />Adicionar complemento</Button>}</GrupoAcoes>
          </div>
          {!recolhidos.includes("categoria:" + c.id) && <div id={"complementos-" + c.id}>{linhas.length ? tabela(linhas, c) : <p className="border-t py-2 pl-6 pr-4 text-xs text-muted-foreground sm:pl-9">Nenhum complemento desta categoria no filtro atual.</p>}</div>}
        </div>; })}
      </div>}
    </section>; })}
    {mostrarSemCategoria && <section aria-label="Sem categoria" className="overflow-hidden rounded-2xl border bg-card">
      <div className="bg-muted/60 px-4 py-2"><h2 className="font-semibold">Sem categoria <span className="text-xs font-normal text-muted-foreground">({semCategoria.length})</span></h2><p className="text-xs text-muted-foreground">Complementos cadastrados que ainda não foram incluídos em uma categoria. Edite o complemento para escolher a categoria.</p></div>
      {tabela(semCategoria)}
    </section>}
    <style>{ESTILO_TABELA_CATALOGO}</style>
    {grupo && <EditorCategoriaGrupo inicial={grupo} fechar={() => setGrupo(null)} />}
    {categoria && <EditorGrupo inicial={categoria} produtos={dados.produtos} insumos={dados.insumos} afetados={dados.grupos.find(c => c.id === categoria.id)?.produtos.length ?? 0} categoriasGrupos={dados.categoriasGrupos} podeCriarCategoria={adicionar} fechar={() => setCategoria(null)} />}
    {complemento && <EditorComplemento inicial={complemento} dados={dados} podeCadastrarInsumo={podeCadastrarInsumo} podeVincular={editar} podeVerFiscal={podeVerFiscal} podeEditarFiscal={podeEditarFiscal} fechar={() => setComplemento(null)} />}
  </div>;
}
