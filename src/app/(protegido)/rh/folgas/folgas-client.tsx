"use client";
import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check as IconeCheck, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelecaoFormulario } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { BotaoRemoverItem } from "@/components/remover-item";
import type { PainelFolgas } from "@/lib/rh/escalas";
import { cancelarPedidoFolgaAction, conferirCreditoFeriadoAction, decidirPedidoFolgaAction, lancarBancoHorasAction, registrarAusenciaAction, registrarPedidoFolgaAction, removerAusenciaAction, removerFeriadoAction, salvarFeriadoAction } from "../actions";
import { Aviso, CabecalhoRh, Campo, Check, EditorRh, Texto, Vazio, dataBr } from "../componentes";

// Consumidor de referência: Colaboradores (abas, tabela, editor em diálogo) e o diálogo de
// cancelamento da Admissão (confirmação com motivo). Sem variante nova de componente.
type Variante = "secondary" | "success" | "warning" | "destructive" | "outline";
const STATUS_PEDIDO: Record<string, [string, Variante]> = { PENDENTE: ["Pendente", "warning"], APROVADA: ["Aprovada", "success"], RECUSADA: ["Recusada", "destructive"], CANCELADA: ["Cancelada", "outline"] };
const STATUS_CREDITO: Record<string, [string, Variante]> = { PENDENTE_CONFERENCIA: ["A conferir", "warning"], DISPONIVEL: ["Disponível", "success"], RESERVADO: ["Reservado em pedido", "secondary"], COMPENSADO: ["Compensado", "outline"] };
const TIPO_FERIADO: Record<string, string> = { NACIONAL: "Nacional", ESTADUAL: "Estadual", MUNICIPAL: "Municipal", EMPRESA: "Da empresa" };
export const horasBr = (minutos: number) => `${minutos < 0 ? "−" : ""}${Math.floor(Math.abs(minutos) / 60)} h ${String(Math.abs(minutos) % 60).padStart(2, "0")} min`;
const periodo = (inicio: string, fim: string) => inicio === fim ? dataBr(inicio) : `${dataBr(inicio)} a ${dataBr(fim)}`;
const minutosDe = (horas: string, minutos: string) => Number(horas || 0) * 60 + Number(minutos || 0);

type Confirmacao = { titulo: string; descricao: string; botao: string; variante: "saida" | "entrada"; motivo?: { minimo: number; texto: string }; executar: (motivo: string) => Promise<{ erro?: string } | object> };
type NovoPedido = { colaboradorId: string; tipo: string; inicio: string; fim: string; horas: string; minutos: string; creditoFeriadoId: string; observacao: string };
type NovaAusencia = { colaboradorId: string; tipo: string; inicio: string; fim: string; observacao: string };
type Lancamento = { colaboradorId: string; sentido: "CREDITO" | "DEBITO"; horas: string; minutos: string; motivo: string };
type Feriado = { id?: string; data: string; nome: string; tipo: string; empresaFecha: boolean };

function Secao({ texto, acao, children }: { texto: string; acao?: ReactNode; children: ReactNode }) {
  return <Card className="gap-4 py-4"><div className="flex flex-wrap items-center justify-between gap-2 px-4"><p className="min-w-0 text-sm text-muted-foreground">{texto}</p>{acao}</div>{children}</Card>;
}
const CampoHoras = ({ horas, minutos, mudar }: { horas: string; minutos: string; mudar: (parte: { horas?: string; minutos?: string }) => void }) => <>
  <Campo nome="Horas"><Input restricao="inteiro" inputMode="numeric" maxLength={3} required value={horas} onChange={e => mudar({ horas: e.target.value })} /></Campo>
  <Campo nome="Minutos"><Input restricao="inteiro" inputMode="numeric" maxLength={2} value={minutos} onChange={e => mudar({ minutos: e.target.value === "" || Number(e.target.value) <= 59 ? e.target.value : "59" })} /></Campo>
</>;

export function FolgasRh({ painel, adicionar, editar }: { painel: PainelFolgas; adicionar: boolean; editar: boolean }) {
  const router = useRouter(), [ocupado, iniciar] = useTransition();
  const [erro, setErro] = useState(""), [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const [pedido, setPedido] = useState<NovoPedido | null>(null), [ausencia, setAusencia] = useState<NovaAusencia | null>(null), [lancamento, setLancamento] = useState<Lancamento | null>(null), [feriado, setFeriado] = useState<Feriado | null>(null);
  const primeiro = painel.colaboradores[0]?.id ?? "", semEquipe = !painel.colaboradores.length;
  const pendentes = painel.pedidos.filter(p => p.status === "PENDENTE").length, aConferir = painel.creditos.filter(c => c.status === "PENDENTE_CONFERENCIA").length;
  const creditosDe = (colaboradorId: string) => painel.creditos.filter(c => c.colaboradorId === colaboradorId && c.status === "DISPONIVEL");
  const saldoDe = (colaboradorId: string) => painel.colaboradores.find(c => c.id === colaboradorId)?.saldoMin ?? 0;
  const resposta = (r: object) => "erro" in r && typeof r.erro === "string" ? { erro: r.erro } : {};
  const executar = (operacao: () => Promise<object>) => iniciar(async () => {
    try { const r = resposta(await operacao()); setErro(r.erro ?? ""); if (!r.erro) router.refresh(); }
    catch { setErro("Não foi possível concluir. Nada foi gravado; atualize a página e tente de novo."); }
  });
  const confirmar = () => confirmacao && iniciar(async () => {
    try { const r = resposta(await confirmacao.executar(confirmacao.motivo?.texto ?? "")); if (r.erro) setErro(r.erro); else { setErro(""); router.refresh(); } }
    catch { setErro("Não foi possível concluir. Nada foi gravado; atualize a página e tente de novo."); }
    setConfirmacao(null);
  });

  return <div className="space-y-6">
    <CabecalhoRh titulo="Folgas e banco de horas" descricao="Pedidos de folga, férias e afastamentos, banco de horas, créditos de feriado e o calendário de feriados." />
    {erro && <Aviso tom="erro">{erro}</Aviso>}
    <Tabs defaultValue="pedidos">
      <TabsList aria-label="Áreas de folgas"><TabsTrigger className="flex-none" value="pedidos">Pedidos{pendentes ? ` (${pendentes})` : ""}</TabsTrigger><TabsTrigger className="flex-none" value="ausencias">Férias e afastamentos</TabsTrigger><TabsTrigger className="flex-none" value="banco">Banco de horas</TabsTrigger><TabsTrigger className="flex-none" value="creditos">Créditos de feriado{aConferir ? ` (${aConferir})` : ""}</TabsTrigger><TabsTrigger className="flex-none" value="feriados">Feriados</TabsTrigger></TabsList>

      <TabsContent value="pedidos"><Secao texto="A folga do banco de horas debita o saldo na aprovação. Ninguém decide a própria folga." acao={adicionar && <Button disabled={semEquipe} onClick={() => setPedido({ colaboradorId: primeiro, tipo: "BANCO_HORAS", inicio: "", fim: "", horas: "", minutos: "", creditoFeriadoId: "", observacao: "" })}><Plus className="size-4" />Novo pedido</Button>}>
        {!painel.pedidos.length ? <div className="px-4"><Vazio>Nenhum pedido de folga nos últimos 90 dias.</Vazio></div> : <Table>
          <TableHeader><TableRow><TableHead>Pessoa</TableHead><TableHead>Tipo</TableHead><TableHead>Período</TableHead><TableHead>Débito</TableHead><TableHead>Situação</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
          <TableBody>{painel.pedidos.map(p => { const [rotulo, variante] = STATUS_PEDIDO[p.status] ?? [p.status, "outline"]; const cancelavel = p.status === "PENDENTE" || (p.status === "APROVADA" && p.inicio >= painel.hoje);
            return <TableRow key={p.id}>
              <TableCell className="font-medium">{p.colaborador}{p.observacao && <p className="text-xs font-normal text-muted-foreground">{p.observacao}</p>}</TableCell>
              <TableCell>{p.tipo === "BANCO_HORAS" ? "Banco de horas" : `Folga de feriado${p.feriado ? ` (${p.feriado})` : ""}`}</TableCell>
              <TableCell className="tabular-nums">{periodo(p.inicio, p.fim)}</TableCell><TableCell className="tabular-nums">{p.minutos ? horasBr(p.minutos) : "—"}</TableCell>
              <TableCell><Badge variant={variante}>{rotulo}</Badge>{p.motivoRecusa && <p className="mt-1 text-xs text-muted-foreground">{p.motivoRecusa}</p>}</TableCell>
              <TableCell>{editar && (p.status === "PENDENTE" || cancelavel) && <GrupoAcoes nome={`Ações do pedido de ${p.colaborador}`}>
                {p.status === "PENDENTE" && <>
                  <Button variant="entrada" size="sm" disabled={ocupado} onClick={() => setConfirmacao({ titulo: "Aprovar folga", descricao: `${p.colaborador}, ${periodo(p.inicio, p.fim)}.${p.minutos ? ` Serão debitados ${horasBr(p.minutos)} do banco de horas (saldo atual: ${horasBr(saldoDe(p.colaboradorId))}).` : " O crédito de feriado será compensado."}`, botao: "Aprovar folga", variante: "entrada", executar: () => decidirPedidoFolgaAction(p.id, p.versao, "APROVAR", "") })}><IconeCheck className="size-4" />Aprovar</Button>
                  <Button variant="outline" size="sm" disabled={ocupado} onClick={() => setConfirmacao({ titulo: "Recusar folga", descricao: `${p.colaborador}, ${periodo(p.inicio, p.fim)}. A recusa fica registrada com o motivo.`, botao: "Recusar folga", variante: "saida", motivo: { minimo: 8, texto: "" }, executar: motivo => decidirPedidoFolgaAction(p.id, p.versao, "RECUSAR", motivo) })}>Recusar</Button>
                </>}
                {cancelavel && <BotaoRemoverItem nome={`Cancelar folga de ${p.colaborador}`} disabled={ocupado} onClick={() => setConfirmacao({ titulo: "Cancelar folga", descricao: `${p.colaborador}, ${periodo(p.inicio, p.fim)}.${p.status === "APROVADA" && p.minutos ? ` O débito de ${horasBr(p.minutos)} volta para o banco de horas.` : ""}${p.feriado ? " O crédito de feriado volta a ficar disponível." : ""}`, botao: "Cancelar folga", variante: "saida", executar: () => cancelarPedidoFolgaAction(p.id, p.versao) })} />}
              </GrupoAcoes>}</TableCell>
            </TableRow>; })}</TableBody>
        </Table>}
      </Secao></TabsContent>

      <TabsContent value="ausencias"><Secao texto="Férias e afastamentos valem sobre a escala: no período não há turno." acao={adicionar && <Button variant="outline" disabled={semEquipe} onClick={() => setAusencia({ colaboradorId: primeiro, tipo: "FERIAS", inicio: "", fim: "", observacao: "" })}><Plus className="size-4" />Registrar</Button>}>
        {!painel.ausencias.length ? <div className="px-4"><Vazio>Nenhuma férias ou afastamento recente ou futuro.</Vazio></div> : <Table>
          <TableHeader><TableRow><TableHead>Pessoa</TableHead><TableHead>Tipo</TableHead><TableHead>Período</TableHead><TableHead>Observação</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
          <TableBody>{painel.ausencias.map(a => <TableRow key={a.id}>
            <TableCell className="font-medium">{a.colaborador}</TableCell><TableCell>{a.tipo === "FERIAS" ? "Férias" : "Afastamento"}</TableCell><TableCell className="tabular-nums">{periodo(a.inicio, a.fim)}</TableCell><TableCell className="text-muted-foreground">{a.observacao || "—"}</TableCell>
            <TableCell>{editar && <GrupoAcoes nome={`Ações de ${a.colaborador}`}><BotaoRemoverItem nome={`Remover ${a.tipo === "FERIAS" ? "férias" : "afastamento"} de ${a.colaborador}`} disabled={ocupado} onClick={() => setConfirmacao({ titulo: "Remover registro", descricao: `${a.tipo === "FERIAS" ? "Férias" : "Afastamento"} de ${a.colaborador}, ${periodo(a.inicio, a.fim)}. A escala do período volta a valer.`, botao: "Remover registro", variante: "saida", executar: () => removerAusenciaAction(a.id) })} /></GrupoAcoes>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
      </Secao></TabsContent>

      <TabsContent value="banco"><Secao texto="Saldo por pessoa. Todo lançamento manual pede motivo e fica na auditoria." acao={editar && <Button variant="outline" disabled={semEquipe} onClick={() => setLancamento({ colaboradorId: primeiro, sentido: "CREDITO", horas: "", minutos: "", motivo: "" })}><Plus className="size-4" />Lançar horas</Button>}>
        {semEquipe ? <div className="px-4"><Vazio>Nenhum colaborador na equipe.</Vazio></div> : <Table>
          <TableHeader><TableRow><TableHead>Pessoa</TableHead><TableHead>Saldo</TableHead></TableRow></TableHeader>
          <TableBody>{painel.colaboradores.map(c => <TableRow key={c.id}><TableCell className="font-medium">{c.nome}</TableCell><TableCell className="tabular-nums">{c.saldoMin < 0 ? <Badge variant="warning">{horasBr(c.saldoMin)}</Badge> : horasBr(c.saldoMin)}</TableCell></TableRow>)}</TableBody>
        </Table>}
        {painel.lancamentos.length > 0 && <><h2 className="px-4 text-sm font-semibold">Últimos lançamentos</h2><Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Pessoa</TableHead><TableHead>Horas</TableHead><TableHead>Motivo</TableHead></TableRow></TableHeader>
          <TableBody>{painel.lancamentos.map(l => <TableRow key={l.id}><TableCell className="tabular-nums">{new Date(l.em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</TableCell><TableCell>{l.colaborador}</TableCell><TableCell className="tabular-nums">{l.minutos > 0 ? "+" : ""}{horasBr(l.minutos)}</TableCell><TableCell className="text-muted-foreground">{l.motivo}</TableCell></TableRow>)}</TableBody>
        </Table></>}
      </Secao></TabsContent>

      <TabsContent value="creditos"><Secao texto="Quem trabalha em feriado com a empresa aberta ganha um crédito, que só vale depois de conferido pelo RH.">
        {!painel.creditos.length ? <div className="px-4"><Vazio>Nenhum crédito de feriado. Eles aparecem quando a escala gerada tem trabalho em feriado.</Vazio></div> : <Table>
          <TableHeader><TableRow><TableHead>Pessoa</TableHead><TableHead>Feriado</TableHead><TableHead>Data</TableHead><TableHead>Situação</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
          <TableBody>{painel.creditos.map(c => { const [rotulo, variante] = STATUS_CREDITO[c.status] ?? [c.status, "outline"]; return <TableRow key={c.id}>
            <TableCell className="font-medium">{c.colaborador}</TableCell><TableCell>{c.feriadoNome}</TableCell><TableCell className="tabular-nums">{dataBr(c.feriadoData)}</TableCell><TableCell><Badge variant={variante}>{rotulo}</Badge></TableCell>
            <TableCell>{editar && c.status === "PENDENTE_CONFERENCIA" && <GrupoAcoes nome={`Conferir crédito de ${c.colaborador}`}>
              <Button variant="entrada" size="sm" disabled={ocupado} onClick={() => executar(() => conferirCreditoFeriadoAction(c.id, true))}><IconeCheck className="size-4" />Confirmar</Button>
              <Button variant="outline" size="sm" disabled={ocupado} onClick={() => setConfirmacao({ titulo: "Recusar crédito", descricao: `${c.colaborador} não trabalhou em ${c.feriadoNome} (${dataBr(c.feriadoData)})? O crédito deixa de existir.`, botao: "Recusar crédito", variante: "saida", executar: () => conferirCreditoFeriadoAction(c.id, false) })}>Não trabalhou</Button>
            </GrupoAcoes>}</TableCell>
          </TableRow>; })}</TableBody>
        </Table>}
      </Secao></TabsContent>

      <TabsContent value="feriados"><Secao texto="Feriados do ano em diante. “Empresa fecha” transforma o dia de trabalho em feriado na escala; aberto gera crédito para quem trabalhar." acao={editar && <Button variant="outline" onClick={() => setFeriado({ data: "", nome: "", tipo: "NACIONAL", empresaFecha: false })}><Plus className="size-4" />Novo feriado</Button>}>
        {!painel.feriados.length ? <div className="px-4"><Vazio>Nenhum feriado cadastrado. Cadastre os nacionais, estaduais e municipais antes de gerar a escala.</Vazio></div> : <Table>
          <TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Feriado</TableHead><TableHead>Tipo</TableHead><TableHead>Empresa</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
          <TableBody>{painel.feriados.map(f => <TableRow key={f.id}>
            <TableCell className="tabular-nums">{dataBr(f.data)}</TableCell><TableCell className="font-medium">{f.nome}</TableCell><TableCell>{TIPO_FERIADO[f.tipo] ?? f.tipo}</TableCell><TableCell>{f.empresaFecha ? "Fecha" : "Abre"}</TableCell>
            <TableCell>{editar && <GrupoAcoes nome={`Ações de ${f.nome}`}>
              <Button variant="editar" size="icon-sm" aria-label={`Editar ${f.nome}`} title={`Editar ${f.nome}`} onClick={() => setFeriado(f)}><Pencil className="size-4" /></Button>
              <BotaoRemoverItem nome={`Remover ${f.nome}`} disabled={ocupado} onClick={() => setConfirmacao({ titulo: "Remover feriado", descricao: `${f.nome}, ${dataBr(f.data)}. A escala já gerada não muda sozinha: gere o mês de novo.`, botao: "Remover feriado", variante: "saida", executar: () => removerFeriadoAction(f.id) })} />
            </GrupoAcoes>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
      </Secao></TabsContent>
    </Tabs>

    {pedido && <EditorRh titulo="Novo pedido de folga" descricao="O pedido entra como pendente e precisa ser decidido por outra pessoa." fechar={() => setPedido(null)} salvar={async () => resposta(await registrarPedidoFolgaAction({ colaboradorId: pedido.colaboradorId, tipo: pedido.tipo, inicio: pedido.inicio, fim: pedido.tipo === "FOLGA_FERIADO" ? pedido.inicio : pedido.fim, minutos: pedido.tipo === "BANCO_HORAS" ? minutosDe(pedido.horas, pedido.minutos) : null, creditoFeriadoId: pedido.creditoFeriadoId, observacao: pedido.observacao }))}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Colaborador"><SelecaoFormulario required value={pedido.colaboradorId} onValueChange={colaboradorId => setPedido({ ...pedido, colaboradorId, creditoFeriadoId: "" })}>{painel.colaboradores.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelecaoFormulario></Campo>
        <Campo nome="Tipo"><SelecaoFormulario required value={pedido.tipo} onValueChange={tipo => setPedido({ ...pedido, tipo })}><option value="BANCO_HORAS">Banco de horas</option><option value="FOLGA_FERIADO">Folga de feriado trabalhado</option></SelecaoFormulario></Campo>
        <Texto nome={pedido.tipo === "FOLGA_FERIADO" ? "Dia da folga" : "Início"} type="date" required min={painel.hoje} value={pedido.inicio} onChange={e => setPedido({ ...pedido, inicio: e.target.value })} />
        {pedido.tipo === "BANCO_HORAS" ? <>
          <Texto nome="Fim" type="date" required min={pedido.inicio || painel.hoje} value={pedido.fim} onChange={e => setPedido({ ...pedido, fim: e.target.value })} />
          <CampoHoras horas={pedido.horas} minutos={pedido.minutos} mudar={parte => setPedido({ ...pedido, ...parte })} />
        </> : <Campo nome="Crédito de feriado"><SelecaoFormulario required value={pedido.creditoFeriadoId} onValueChange={creditoFeriadoId => setPedido({ ...pedido, creditoFeriadoId })}><option value="">Escolha o crédito</option>{creditosDe(pedido.colaboradorId).map(c => <option key={c.id} value={c.id}>{c.feriadoNome} · {dataBr(c.feriadoData)}</option>)}</SelecaoFormulario></Campo>}
      </div>
      {pedido.tipo === "BANCO_HORAS" ? <p className="text-xs text-muted-foreground">Saldo atual do banco de horas: {horasBr(saldoDe(pedido.colaboradorId))}. No máximo 7 dias; para mais, registre férias.</p>
        : !creditosDe(pedido.colaboradorId).length && <Aviso>Esta pessoa não tem crédito de feriado disponível. Confira os créditos na aba “Créditos de feriado”.</Aviso>}
      <Campo nome="Observação"><Textarea maxLength={240} value={pedido.observacao} onChange={e => setPedido({ ...pedido, observacao: e.target.value })} /></Campo>
    </EditorRh>}

    {ausencia && <EditorRh titulo="Registrar férias ou afastamento" descricao="No período não há turno na escala. Pedidos de folga do período devem ser cancelados antes." fechar={() => setAusencia(null)} salvar={async () => resposta(await registrarAusenciaAction(ausencia))}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Colaborador"><SelecaoFormulario required value={ausencia.colaboradorId} onValueChange={colaboradorId => setAusencia({ ...ausencia, colaboradorId })}>{painel.colaboradores.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelecaoFormulario></Campo>
        <Campo nome="Tipo"><SelecaoFormulario required value={ausencia.tipo} onValueChange={tipo => setAusencia({ ...ausencia, tipo })}><option value="FERIAS">Férias (até 30 dias)</option><option value="AFASTAMENTO">Afastamento</option></SelecaoFormulario></Campo>
        <Texto nome="Início" type="date" required value={ausencia.inicio} onChange={e => setAusencia({ ...ausencia, inicio: e.target.value })} />
        <Texto nome="Fim" type="date" required min={ausencia.inicio || undefined} value={ausencia.fim} onChange={e => setAusencia({ ...ausencia, fim: e.target.value })} />
      </div>
      <Texto nome="Observação" maxLength={240} value={ausencia.observacao} onChange={e => setAusencia({ ...ausencia, observacao: e.target.value })} />
    </EditorRh>}

    {lancamento && <EditorRh titulo="Lançar no banco de horas" descricao="Crédito soma horas ao saldo; débito desconta. Não substitui o controle de ponto." fechar={() => setLancamento(null)} salvar={async () => resposta(await lancarBancoHorasAction(lancamento.colaboradorId, (lancamento.sentido === "DEBITO" ? -1 : 1) * minutosDe(lancamento.horas, lancamento.minutos), lancamento.motivo))}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Colaborador"><SelecaoFormulario required value={lancamento.colaboradorId} onValueChange={colaboradorId => setLancamento({ ...lancamento, colaboradorId })}>{painel.colaboradores.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</SelecaoFormulario></Campo>
        <Campo nome="Lançamento"><SelecaoFormulario required value={lancamento.sentido} onValueChange={sentido => setLancamento({ ...lancamento, sentido: sentido as Lancamento["sentido"] })}><option value="CREDITO">Crédito (horas a mais)</option><option value="DEBITO">Débito (horas a menos)</option></SelecaoFormulario></Campo>
        <CampoHoras horas={lancamento.horas} minutos={lancamento.minutos} mudar={parte => setLancamento({ ...lancamento, ...parte })} />
      </div>
      <Texto nome="Motivo" required minLength={8} maxLength={240} value={lancamento.motivo} onChange={e => setLancamento({ ...lancamento, motivo: e.target.value })} />
      <p className="text-xs text-muted-foreground">Saldo atual: {horasBr(saldoDe(lancamento.colaboradorId))}.</p>
    </EditorRh>}

    {feriado && <EditorRh titulo={feriado.id ? "Editar feriado" : "Novo feriado"} descricao="Vale para as próximas gerações de escala." fechar={() => setFeriado(null)} salvar={async () => resposta(await salvarFeriadoAction(feriado))}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Texto nome="Data" type="date" required value={feriado.data} onChange={e => setFeriado({ ...feriado, data: e.target.value })} />
        <Texto nome="Nome" required maxLength={80} value={feriado.nome} onChange={e => setFeriado({ ...feriado, nome: e.target.value })} />
        <Campo nome="Tipo"><SelecaoFormulario required value={feriado.tipo} onValueChange={tipo => setFeriado({ ...feriado, tipo })}>{Object.entries(TIPO_FERIADO).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</SelecaoFormulario></Campo>
      </div>
      <Check checked={feriado.empresaFecha} onChange={e => setFeriado({ ...feriado, empresaFecha: e.target.checked })}>A empresa fecha neste dia</Check>
    </EditorRh>}

    {confirmacao && <Dialog open onOpenChange={aberto => { if (!aberto && !ocupado) setConfirmacao(null); }}><DialogContent className="sm:max-w-lg">
      <DialogHeader><DialogTitle>{confirmacao.titulo}</DialogTitle><DialogDescription>{confirmacao.descricao}</DialogDescription></DialogHeader>
      {confirmacao.motivo && <Campo nome={`Motivo (pelo menos ${confirmacao.motivo.minimo} caracteres)`}><Textarea maxLength={240} value={confirmacao.motivo.texto} onChange={e => setConfirmacao({ ...confirmacao, motivo: { ...confirmacao.motivo!, texto: e.target.value } })} /></Campo>}
      <DialogFooter><Button variant="outline" disabled={ocupado} onClick={() => setConfirmacao(null)}>Voltar</Button>
        <Button variant={confirmacao.variante} disabled={ocupado || (!!confirmacao.motivo && confirmacao.motivo.texto.trim().length < confirmacao.motivo.minimo)} onClick={confirmar}>{confirmacao.botao}</Button></DialogFooter>
    </DialogContent></Dialog>}
  </div>;
}
