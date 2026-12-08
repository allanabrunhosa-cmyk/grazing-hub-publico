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
import { Tabs, TabsList, TabsTriggerBotao, TabsContent } from "@/components/ui/tabs";
import { DisponibilidadeCadastro } from "./disponibilidade";

export function EditorComplemento({ inicial, dados, fechar, podeCadastrarInsumo, podeVincular = false }: { inicial: ProdutoEntrada; dados: DadosProdutos; fechar: () => void; podeCadastrarInsumo: boolean; podeVincular?: boolean }) {
  const [enviandoFoto, setEnviandoFoto] = useState(false);
  const [aba, setAba] = useState("cadastro");
  const [d, setD] = useState(() => ({ ...inicial }));
  const pertencentes = d.id ? dados.grupos.filter(g => g.opcoes.some(o => o.produtoId === d.id)) : [];
  const disponiveis = dados.grupos.filter(g => g.ativo && !pertencentes.some(v => v.id === g.id));
  const rotuloCategoria = pertencentes.length ? "Adicionar a outra categoria" : "Categoria";
  return <EditorVenda titulo={d.id ? `Editar ${inicial.nome}` : "Novo complemento"} descricao="Defina o padrão. Preço e composição podem ser ajustados em cada categoria ou produto." fechar={fechar} impedido={enviandoFoto} abrirSecao={setAba} salvar={() => salvarProdutoVendaAction(d)}>
    <div className="space-y-1.5"><Texto nome="Código do produto" maxLength={8} value={d.codigo ?? ""} readOnly placeholder="Gerado ao salvar" /><p className="text-xs text-muted-foreground">Código automático do cadastro. Não muda ao reorganizar categorias.</p></div>
    <Tabs value={aba} onValueChange={setAba}><TabsList variant="buttons"><TabsTriggerBotao value="cadastro">Cadastro</TabsTriggerBotao><TabsTriggerBotao value="disponibilidade">Disponibilidade</TabsTriggerBotao></TabsList>
    <TabsContent value="cadastro" keepMounted data-secao="cadastro" className="space-y-4">
    <Texto nome="Nome do complemento *" required maxLength={160} value={d.nome} onChange={e => setD(a => ({ ...a, nome: e.target.value }))} />
    <div className="grid items-start gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <FotoCampo nome="complemento" produtoId={d.id} url={d.fotoUrl} mudar={fotoUrl => setD(a => ({ ...a, fotoUrl }))} aoEnviar={setEnviandoFoto} />
      <div className="min-w-0 space-y-4"><Campo nome="Preço *"><CurrencyInput aria-label="Preço do complemento" required value={d.preco} onValueChange={preco => setD(a => ({ ...a, preco }))} /></Campo>
        <div className="space-y-2"><p className="text-sm font-medium">Categorias do complemento</p>
          {pertencentes.length ? <ul className="space-y-1.5">{pertencentes.map(g => <li key={g.id} className="flex flex-wrap items-center gap-2 text-sm">{g.nome}<TipoComplementoBadge tipo={tipoComplemento(g.tipo)} /></li>)}</ul> : <p className="text-xs text-muted-foreground">O complemento pode ser cadastrado antes de entrar em uma categoria.</p>}
          {podeVincular && disponiveis.length > 0 && <Campo nome={rotuloCategoria}><SelecaoFormulario aria-label={rotuloCategoria} value={d.novoVinculoComplemento?.grupoId ?? ""} onValueChange={valor => setD(a => ({ ...a, novoVinculoComplemento: valor ? { grupoId: valor, preco: "0", usarPrecoPadrao: true } : null }))}><option value="">{pertencentes.length ? "Não adicionar" : "Sem categoria"}</option>{disponiveis.map(g => <option key={g.id} value={g.id}>{g.nome} · {ROTULO_TIPO_COMPLEMENTO[tipoComplemento(g.tipo)]}</option>)}</SelecaoFormulario></Campo>}
          <p className="text-xs text-muted-foreground">O tipo do complemento é o tipo da categoria. Para retirá-lo de uma categoria, edite a categoria.</p></div>
      </div>
    </div>
    <h3 className="text-sm font-semibold">Composição padrão</h3>
    <p className="text-xs text-muted-foreground">Composição de uma unidade do complemento. Para usar outra porção em um produto, ajuste a escolha dentro da composição desse produto.</p>
    <ComposicaoProduto configurarFicha={false} componentes={d.componentes} insumos={dados.insumos} podeCadastrarInsumo={podeCadastrarInsumo} mudar={componentes => setD(a => ({ ...a, componentes }))} />
    </TabsContent><TabsContent value="disponibilidade"><DisponibilidadeCadastro produto={d} dados={dados} /></TabsContent></Tabs>
  </EditorVenda>;
}
