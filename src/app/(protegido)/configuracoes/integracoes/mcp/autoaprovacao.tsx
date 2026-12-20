"use client";
import { useState } from "react";
import Link from "next/link";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { SelecaoFormulario } from "@/components/ui/select";
import { StatusAtivo } from "@/components/status-ativo";
import { Table, TableHeader, TableHead, TableBody, TableRow, TableCell } from "@/components/ui/table";
import { FiltroPeriodo } from "@/components/filtro-periodo";
import type { AutoaprovacoesMcp, DadosAdministracaoMcp, OperacaoMcp } from "@/lib/mcp/administracao";
import { FUNCOES_MCP } from "@/lib/mcp/catalogo";
import { cn } from "cn";
import { TONS } from "../tons";

type Conexao = DadosAdministracaoMcp["autorizacoes"][number];
const reais = (valor: string) => Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const titulo = (nome: string) => FUNCOES_MCP.find(f => f.nome === nome)?.titulo ?? nome;
const dataHora = (s: string) => new Date(s).toLocaleString("pt-BR");

/** Situação da autoaprovação na conexão. A lista de ações é fixa no servidor e só é exibida aqui. */
export function ResumoAutoaprovacao({ conexao, autoaprovaveis }: { conexao: Conexao; autoaprovaveis: string[] }) {
  const { ativa, limite } = conexao.autoaprovacao;
  return <div className="space-y-3 text-sm">
    <dl className="grid gap-4 sm:grid-cols-3">
      <div className="min-w-0"><dt className="text-xs text-muted-foreground">Situação</dt><dd><Badge variant={ativa ? "warning" : "muted"}>{ativa ? "Ligada" : "Desligada"}</Badge></dd></div>
      <div className="min-w-0"><dt className="text-xs text-muted-foreground">Limite por operação</dt><dd>{reais(limite)}</dd></div>
      <div className="min-w-0"><dt className="text-xs text-muted-foreground">Ações cobertas</dt><dd>{autoaprovaveis.length} do financeiro</dd></div>
    </dl>
    <p className="text-muted-foreground">{ativa
      ? "O assistente executa as ações abaixo sem aprovação na tela do HUB, com motivo obrigatório, até o limite por operação. Acima do limite, ou quando o valor não puder ser determinado, a proposta volta a aguardar aprovação."
      : "Toda ação sensível desta conexão gera uma proposta que precisa ser aprovada na tela do HUB."}</p>
    <p className="text-xs break-words text-muted-foreground">Cobre: {autoaprovaveis.map(titulo).join(" · ")}. Saldo inicial, pagamento, reversão de pagamento e cancelamento de fatura, exclusão de categoria e as demais ações continuam exigindo aprovação humana.</p>
  </div>;
}

/** Situação da confirmação de pedidos do Site sem revisão. A condição é fixa no servidor e só é exibida aqui. */
export function ResumoAutoaprovacaoPedidos({ conexao }: { conexao: Conexao }) {
  const ativa = conexao.autoaprovacaoPedidosSite;
  return <div className="space-y-3 text-sm">
    <dl className="grid gap-4 sm:grid-cols-3">
      <div className="min-w-0"><dt className="text-xs text-muted-foreground">Revisão humana</dt><dd><Badge variant={ativa ? "warning" : "muted"}>{ativa ? "Dispensada" : "Exigida"}</Badge></dd></div>
      <div className="min-w-0"><dt className="text-xs text-muted-foreground">Ação coberta</dt><dd>Confirmar orçamento</dd></div>
      <div className="min-w-0"><dt className="text-xs text-muted-foreground">Condição</dt><dd>Canal Site, com o número do site</dd></div>
    </dl>
    <p className="text-muted-foreground">{ativa
      ? "O assistente confirma direto o orçamento do canal Site que traz o número do pedido no site, com os efeitos normais da confirmação. Pedido de outro canal ou sem o número volta a aguardar aprovação."
      : "A confirmação de pedido por esta conexão gera uma proposta que precisa ser aprovada na tela do HUB."}</p>
    <p className="text-xs break-words text-muted-foreground">A emissão de nota fiscal não é alcançada e depende sempre de permissão humana no HUB. Cancelamento, devolução e financeiro do pedido continuam exigindo aprovação.</p>
  </div>;
}

/** Formulário da opção de pedidos do Site. Só confirma pelo botão; fechar descarta. */
export function FormularioAutoaprovacaoPedidos({ conexao, pendente, erro, aoSalvar, aoFechar }: { conexao: Conexao; pendente: boolean; erro: string; aoSalvar: (operacao: OperacaoMcp) => void; aoFechar: () => void }) {
  const [ativa, setAtiva] = useState(conexao.autoaprovacaoPedidosSite);
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); aoSalvar({ tipo: "autoaprovacaoPedidos", id: conexao.id, ativa }); }}>
    <fieldset disabled={pendente} className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm"><StatusAtivo ativo={ativa} nome="Autoaprovação de pedidos do Site" onChange={setAtiva} disabled={pendente} /><span className="text-muted-foreground">{ativa ? "Confirma pedido do Site sem aprovação humana." : "Toda confirmação aguarda aprovação na tela do HUB."}</span></div>
    </fieldset>
    {ativa && <p className={cn("rounded-[var(--ds-controle-raio)] px-3 py-2 text-sm", TONS.ambar)}>Com a opção ligada, o assistente desta conexão confirma pedidos do canal Site sem que ninguém revise cada um, com os efeitos normais da confirmação. Cada execução fica no registro e pode ser desfeita cancelando o pedido pelo fluxo normal do HUB. Nota fiscal continua sendo emitida somente por uma pessoa.</p>}
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    <GrupoAcoes><Button variant="outline" type="button" disabled={pendente} onClick={aoFechar}>Cancelar</Button><Button variant="entrada" type="submit" disabled={pendente}>{pendente ? "Salvando..." : "Salvar"}</Button></GrupoAcoes>
  </form>;
}

/** Formulário da opção. Só confirma pelo botão; fechar descarta. */
export function FormularioAutoaprovacao({ conexao, pendente, erro, aoSalvar, aoFechar }: { conexao: Conexao; pendente: boolean; erro: string; aoSalvar: (operacao: OperacaoMcp) => void; aoFechar: () => void }) {
  const [ativa, setAtiva] = useState(conexao.autoaprovacao.ativa);
  const [limite, setLimite] = useState(conexao.autoaprovacao.limite);
  const valido = Number(limite) > 0 && Number(limite) <= 1_000_000;
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); if (valido) aoSalvar({ tipo: "autoaprovacao", id: conexao.id, ativa, limite: Number(limite).toFixed(2) }); }}>
    <fieldset disabled={pendente} className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm"><StatusAtivo ativo={ativa} nome="Autoaprovação do financeiro" onChange={setAtiva} disabled={pendente} /><span className="text-muted-foreground">{ativa ? "Executa sem aprovação humana, até o limite." : "Toda ação aguarda aprovação na tela do HUB."}</span></div>
      <label className="block space-y-1.5 text-sm font-medium">Limite por operação<CurrencyInput name="limite" value={limite} onValueChange={setLimite} aria-invalid={!valido} aria-describedby="limite-autoaprovacao" /></label>
      <p id="limite-autoaprovacao" className="text-sm text-muted-foreground">Operação acima deste valor volta a pedir aprovação na tela do HUB. Informe de R$ 0,01 a R$ 1.000.000,00.</p>
    </fieldset>
    {ativa && <p className={cn("rounded-[var(--ds-controle-raio)] px-3 py-2 text-sm", TONS.ambar)}>Com a opção ligada, o assistente desta conexão baixa, estorna, exclui e concilia lançamentos sem que ninguém revise cada operação. Cada execução fica no registro, com motivo e estado antes e depois, e pode ser desfeita pelo fluxo normal do HUB.</p>}
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    <GrupoAcoes><Button variant="outline" type="button" disabled={pendente} onClick={aoFechar}>Cancelar</Button><Button variant="entrada" type="submit" disabled={pendente || !valido}>{pendente ? "Salvando..." : "Salvar"}</Button></GrupoAcoes>
  </form>;
}

/** Registro das execuções sem revisão humana, com filtro por conexão e período. */
export function RegistroAutoaprovacoes({ dados, conexoes }: { dados: AutoaprovacoesMcp; conexoes: Conexao[] }) {
  const [conexao, setConexao] = useState(dados.filtros.conexao);
  const [periodo, setPeriodo] = useState({ de: dados.filtros.de, ate: dados.filtros.ate });
  const endereco = (pagina: number) => { const p = new URLSearchParams({ conexao: "servidor", apagina: String(pagina) }); if (conexao) p.set("aconexao", conexao); if (periodo.de) p.set("ade", periodo.de); if (periodo.ate) p.set("aate", periodo.ate); return `?${p}#autoaprovacoes`; };
  return <div className="space-y-4">
    <FiltroPeriodo de={periodo.de} ate={periodo.ate} aoAlterar={setPeriodo} />
    <div className="flex flex-wrap items-end gap-3">
      <label className="block space-y-1.5 text-sm font-medium">Conexão<SelecaoFormulario value={conexao} onValueChange={setConexao}><option value="">Todas</option>{conexoes.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelecaoFormulario></label>
      <Button variant="outline" render={<Link href={endereco(1)} />}>Filtrar execuções</Button>
    </div>
    <Table><TableHeader><TableRow><TableHead>Data e hora</TableHead><TableHead>Conexão</TableHead><TableHead>Ação</TableHead><TableHead>Lançamentos</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Motivo</TableHead><TableHead>Antes</TableHead><TableHead>Depois</TableHead></TableRow></TableHeader>
      <TableBody>{dados.registros.map(r => <TableRow key={r.id}>
        <TableCell className="text-xs whitespace-nowrap">{dataHora(r.createdAt)}</TableCell>
        <TableCell>{r.conexaoNome}</TableCell>
        <TableCell>{titulo(r.ferramenta)}<div className="text-xs text-muted-foreground"><code className="break-all">{r.ferramenta}</code></div></TableCell>
        <TableCell className="text-xs"><code className="break-all">{r.lancamentoIds.join(", ") || "—"}</code></TableCell>
        <TableCell className="text-right whitespace-nowrap">{reais(r.valor)}<div className="text-xs text-muted-foreground">{Number(r.limite) > 0 ? `limite ${reais(r.limite)}` : "sem limite"}</div></TableCell>
        <TableCell className="max-w-64 break-words whitespace-normal">{r.motivo}</TableCell>
        <TableCell className="max-w-56 text-xs break-words whitespace-normal">{r.antes}</TableCell>
        <TableCell className="max-w-56 text-xs break-words whitespace-normal">{r.depois}</TableCell>
      </TableRow>)}</TableBody></Table>
    {!dados.registros.length && <p className="text-sm text-muted-foreground">Nenhuma execução sem revisão nesta seleção.</p>}
    <GrupoAcoes className="flex-wrap"><span className="text-sm text-muted-foreground">Página {dados.pagina} · {dados.total} execuções</span><Button variant="outline" disabled={dados.pagina <= 1} render={<Link href={endereco(Math.max(1, dados.pagina - 1))} />}>Anterior</Button><Button variant="outline" disabled={dados.pagina * 50 >= dados.total} render={<Link href={endereco(dados.pagina + 1)} />}>Próxima</Button></GrupoAcoes>
  </div>;
}
