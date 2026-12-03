"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelecaoFormulario } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { BotaoRemoverItem } from "@/components/remover-item";
import { StatusAtivo } from "@/components/status-ativo";
import { ROTULO_QUADRO, type StatusQuadro } from "@/lib/rh/plantao-dominio";
import type { FreelancerRh, PlantaoHistorico, QuadroDoDia } from "@/lib/rh/plantao";
import { pagarQuadroPlantaoAction, reabrirQuadroPlantaoAction, salvarFreelancerAction, salvarQuadroPlantaoAction } from "../actions";
import { Aviso, CabecalhoRh, Campo, EditorRh, Texto, Vazio, dataBr, moedaBr } from "../componentes";

// Consumidor de referência: Folgas (abas, tabela e confirmação) e Colaboradores (editor e StatusAtivo).
const VARIANTE: Record<StatusQuadro, "secondary" | "success" | "warning" | "outline"> = { RASCUNHO: "outline", CONFIRMADO: "secondary", PAGO_PARCIAL: "warning", PAGO: "success" };
type Linha = { freelancerId: string; nome: string; chavePix: string; funcao: string; entrada: string; saida: string; diaria: string; incluido: boolean };
type Motivo = { acao: "reabrir"; texto: string } | { acao: "pagar"; valor: string };
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const centavos = (v: string) => v === "" ? 0 : Math.round(Number(v) * 100);

export function PlantaoRh({ quadro: q, historico, freelancers, pode }: { quadro: QuadroDoDia; historico: PlantaoHistorico[]; freelancers: FreelancerRh[]; pode: { adicionar: boolean; editar: boolean; administrador: boolean } }) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>(() => q.itens.map(i => ({ freelancerId: i.freelancerId, nome: i.nome, chavePix: i.chavePix, funcao: i.funcao, entrada: i.entrada, saida: i.saida, diaria: i.diariaCentavos ? (i.diariaCentavos / 100).toFixed(2) : "", incluido: i.incluido })));
  const [novo, setNovo] = useState(""), [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(false), [alterado, setAlterado] = useState(false);
  const [motivo, setMotivo] = useState<Motivo | null>(null), [freelancer, setFreelancer] = useState<(Omit<FreelancerRh, "id"> & { id?: string }) | null>(null);
  const editavel = pode.editar && q.editavel, disponiveis = q.freelancers.filter(f => !linhas.some(l => l.freelancerId === f.id));
  const total = linhas.filter(l => l.incluido).reduce((soma, l) => soma + centavos(l.diaria), 0), restante = q.totalCentavos - q.pagoCentavos;
  const mudar = (id: string, parte: Partial<Linha>) => { setAlterado(true); setLinhas(lista => lista.map(l => l.freelancerId === id ? { ...l, ...parte } : l)); };

  async function executar(acao: () => Promise<{ erro: string } | object>) {
    if (ocupado) return false;
    setOcupado(true); setErro("");
    try { const r = await acao(); if ("erro" in r) { setErro(r.erro); return false; } setAlterado(false); router.refresh(); return true; }
    catch { setErro("Não foi possível concluir. Nada foi gravado; atualize a página e tente de novo."); return false; }
    finally { setOcupado(false); }
  }
  // O dia e a versão vão junto com a lista: o servidor recusa lista de outro dia ou de outra aba.
  const salvar = (confirmar: boolean) => executar(() => salvarQuadroPlantaoAction({ data: q.data, versao: q.versao, confirmar, itens: linhas.map(l => ({ freelancerId: l.freelancerId, funcao: l.funcao, entrada: l.entrada, saida: l.saida, diariaCentavos: centavos(l.diaria), incluido: l.incluido })) }));
  const adicionar = () => { const f = q.freelancers.find(x => x.id === novo); if (!f) return; setAlterado(true); setLinhas([...linhas, { freelancerId: f.id, nome: f.nome, chavePix: f.chavePix, funcao: f.funcao, entrada: "", saida: "", diaria: "", incluido: true }]); setNovo(""); };

  return <div className="space-y-6">
    <CabecalhoRh titulo="Plantão de freelancers" descricao="Quadro do dia: quem veio, em que função, horário e diária. Confirmado o quadro, o total vai para pagamento." />
    {erro && <Aviso tom="erro">{erro}</Aviso>}
    <Tabs defaultValue="quadro">
      <TabsList aria-label="Áreas do plantão"><TabsTrigger className="flex-none" value="quadro">Quadro do dia</TabsTrigger><TabsTrigger className="flex-none" value="historico">Histórico</TabsTrigger><TabsTrigger className="flex-none" value="freelancers">Freelancers</TabsTrigger></TabsList>

      <TabsContent value="quadro"><Card className="gap-4 py-4">
        <div className="flex flex-wrap items-end justify-between gap-3 px-4">
          <div className="flex flex-wrap items-end gap-2">
            <Texto nome="Dia do plantão" type="date" max={q.hoje} value={q.data} disabled={ocupado || alterado} title={alterado ? "Salve o rascunho antes de trocar o dia" : undefined} onChange={e => { if (e.target.value) router.push(`/rh/plantao?dia=${e.target.value}`); }} />
            <Badge variant={VARIANTE[q.status]}>{ROTULO_QUADRO[q.status]}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">Total: <strong className="tabular-nums text-foreground">{moedaBr(editavel ? total : q.totalCentavos)}</strong>{q.pagoCentavos > 0 && <> · pago {moedaBr(q.pagoCentavos)}</>}</p>
        </div>
        <div className="space-y-2 px-4">
          {q.status === "RASCUNHO" && q.editavel && <p className="text-xs text-muted-foreground">Pode ser alterado até {dataHora(q.fechaEm)}.{q.tetoCentavos != null ? ` Teto da diária: ${moedaBr(q.tetoCentavos)}.` : ""}</p>}
          {!q.editavel && q.motivoTrava && q.status !== "PAGO" && <Aviso>{q.motivoTrava}</Aviso>}
          {q.reabertura && q.status === "RASCUNHO" && <Aviso>Reaberto em {dataHora(q.reabertura.em)}: {q.reabertura.motivo}</Aviso>}
        </div>
        {linhas.length === 0 ? <div className="px-4"><Vazio>{q.freelancers.length ? "Ninguém no quadro deste dia. Adicione quem trabalhou." : "Nenhum freelancer cadastrado. Cadastre na aba Freelancers."}</Vazio></div> : <Table aria-label={`Quadro de ${dataBr(q.data)}`}>
          <TableHeader><TableRow><TableHead>Incluir</TableHead><TableHead className="min-w-40">Freelancer</TableHead><TableHead className="min-w-36">Função</TableHead><TableHead>Entrada</TableHead><TableHead>Saída</TableHead><TableHead className="min-w-32">Diária</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
          <TableBody>{linhas.map(l => <TableRow key={l.freelancerId}>
            <TableCell><Checkbox aria-label={`Incluir ${l.nome} no pagamento`} checked={l.incluido} disabled={!editavel || ocupado} onCheckedChange={marcado => mudar(l.freelancerId, { incluido: marcado === true })} /></TableCell>
            <TableCell><p className="font-medium">{l.nome}</p>{l.chavePix && <p className="break-all text-xs text-muted-foreground">PIX {l.chavePix}</p>}</TableCell>
            {editavel ? <>
              <TableCell><Input aria-label={`Função de ${l.nome}`} maxLength={60} value={l.funcao} disabled={ocupado} onChange={e => mudar(l.freelancerId, { funcao: e.target.value })} /></TableCell>
              <TableCell><Input aria-label={`Entrada de ${l.nome}`} type="time" value={l.entrada} disabled={ocupado} onChange={e => mudar(l.freelancerId, { entrada: e.target.value })} /></TableCell>
              <TableCell><Input aria-label={`Saída de ${l.nome}`} type="time" value={l.saida} disabled={ocupado} onChange={e => mudar(l.freelancerId, { saida: e.target.value })} /></TableCell>
              <TableCell><CurrencyInput aria-label={`Diária de ${l.nome}`} value={l.diaria} disabled={ocupado} onValueChange={diaria => mudar(l.freelancerId, { diaria })} /></TableCell>
              <TableCell><BotaoRemoverItem discreto nome={`Tirar ${l.nome} do quadro`} disabled={ocupado} onClick={() => { setAlterado(true); setLinhas(linhas.filter(x => x.freelancerId !== l.freelancerId)); }} /></TableCell>
            </> : <><TableCell>{l.funcao || "—"}</TableCell><TableCell className="tabular-nums">{l.entrada || "—"}</TableCell><TableCell className="tabular-nums">{l.saida || "—"}</TableCell><TableCell className="tabular-nums">{l.diaria ? moedaBr(centavos(l.diaria)) : "—"}</TableCell><TableCell /></>}
          </TableRow>)}</TableBody>
        </Table>}
        <div className="flex flex-wrap items-end justify-between gap-3 px-4">
          {editavel ? <div className="flex flex-wrap items-end gap-2">
            <Campo nome="Adicionar freelancer"><SelecaoFormulario value={novo} onValueChange={setNovo}><option value="">Escolha</option>{disponiveis.map(f => <option key={f.id} value={f.id}>{f.nome}{f.funcao ? ` · ${f.funcao}` : ""}</option>)}</SelecaoFormulario></Campo>
            <Button variant="outline" disabled={!novo || ocupado} onClick={adicionar}><Plus className="size-4" />Adicionar</Button>
          </div> : <span />}
          <GrupoAcoes nome="Ações do quadro" className="flex-wrap">
            {editavel && <Button variant="outline" disabled={ocupado || (!alterado && !!q.id)} onClick={() => salvar(false)}>Salvar rascunho</Button>}
            {editavel && <Button variant="entrada" disabled={ocupado || !linhas.some(l => l.incluido)} onClick={() => salvar(true)}>Confirmar quadro</Button>}
            {pode.editar && q.id && ["CONFIRMADO", "PAGO_PARCIAL"].includes(q.status) && <Button variant="entrada" disabled={ocupado} onClick={() => setMotivo({ acao: "pagar", valor: (restante / 100).toFixed(2) })}>Registrar pagamento</Button>}
            {pode.editar && pode.administrador && q.id && !q.editavel && !["PAGO", "PAGO_PARCIAL"].includes(q.status) && <Button variant="outline" disabled={ocupado} onClick={() => setMotivo({ acao: "reabrir", texto: "" })}>Reabrir quadro</Button>}
          </GrupoAcoes>
        </div>
      </Card></TabsContent>

      <TabsContent value="historico"><Card className="gap-4 py-4">
        {!historico.length ? <div className="px-4"><Vazio>Nenhum plantão lançado ainda.</Vazio></div> : <Table>
          <TableHeader><TableRow><TableHead>Dia</TableHead><TableHead>Situação</TableHead><TableHead>Pessoas</TableHead><TableHead>Total</TableHead><TableHead>Pago</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
          <TableBody>{historico.map(h => <TableRow key={h.id}>
            <TableCell className="tabular-nums font-medium">{dataBr(h.data)}</TableCell><TableCell><Badge variant={VARIANTE[h.status]}>{ROTULO_QUADRO[h.status]}</Badge></TableCell><TableCell className="tabular-nums">{h.pessoas}</TableCell>
            <TableCell className="tabular-nums">{moedaBr(h.totalCentavos)}</TableCell><TableCell className="tabular-nums">{h.pagoCentavos ? moedaBr(h.pagoCentavos) : "—"}</TableCell>
            <TableCell><Button variant="outline" size="sm" onClick={() => router.push(`/rh/plantao?dia=${h.data}`)}>Abrir</Button></TableCell>
          </TableRow>)}</TableBody>
        </Table>}
      </Card></TabsContent>

      <TabsContent value="freelancers"><Card className="gap-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4"><p className="text-sm text-muted-foreground">Quem pode entrar no quadro do dia. A chave PIX é copiada para o quadro no momento do lançamento.</p>{pode.adicionar && <Button variant="outline" onClick={() => setFreelancer({ nome: "", funcao: "", celular: "", chavePix: "", observacao: "", ativo: true })}><Plus className="size-4" />Novo freelancer</Button>}</div>
        {!freelancers.length ? <div className="px-4"><Vazio>Nenhum freelancer cadastrado.</Vazio></div> : <Table>
          <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Função</TableHead><TableHead>Celular</TableHead><TableHead>Chave PIX</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
          <TableBody>{freelancers.map(f => <TableRow key={f.id}>
            <TableCell className="font-medium">{f.nome}</TableCell><TableCell>{f.funcao || "—"}</TableCell><TableCell className="tabular-nums">{f.celular || "—"}</TableCell><TableCell className="break-all">{f.chavePix || "—"}</TableCell><TableCell><Badge variant={f.ativo ? "success" : "outline"}>{f.ativo ? "Ativo" : "Inativo"}</Badge></TableCell>
            <TableCell>{pode.editar && <GrupoAcoes nome={`Ações de ${f.nome}`}><Button variant="editar" size="icon-sm" aria-label={`Editar ${f.nome}`} title={`Editar ${f.nome}`} onClick={() => setFreelancer(f)}><Pencil className="size-4" /></Button></GrupoAcoes>}</TableCell>
          </TableRow>)}</TableBody>
        </Table>}
      </Card></TabsContent>
    </Tabs>

    {freelancer && <EditorRh titulo={freelancer.id ? "Editar freelancer" : "Novo freelancer"} descricao="Cadastro usado no quadro do dia do plantão." fechar={() => setFreelancer(null)} salvar={async () => { const r = await salvarFreelancerAction(freelancer); return "erro" in r ? { erro: r.erro } : {}; }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Texto nome="Nome" required maxLength={120} value={freelancer.nome} onChange={e => setFreelancer({ ...freelancer, nome: e.target.value })} />
        <Texto nome="Função habitual" maxLength={60} value={freelancer.funcao} onChange={e => setFreelancer({ ...freelancer, funcao: e.target.value })} />
        <Texto nome="Celular com DDD" type="tel" inputMode="numeric" maxLength={16} value={freelancer.celular} onChange={e => setFreelancer({ ...freelancer, celular: e.target.value.replace(/[^\d() -]/g, "") })} />
        <Texto nome="Chave PIX" maxLength={160} value={freelancer.chavePix} onChange={e => setFreelancer({ ...freelancer, chavePix: e.target.value })} />
      </div>
      <Campo nome="Observação"><Textarea maxLength={240} value={freelancer.observacao} onChange={e => setFreelancer({ ...freelancer, observacao: e.target.value })} /></Campo>
      {freelancer.id && <StatusAtivo ativo={freelancer.ativo} nome={freelancer.nome || "freelancer"} onChange={ativo => setFreelancer({ ...freelancer, ativo })} />}
    </EditorRh>}

    {motivo && q.id && <Dialog open onOpenChange={aberto => { if (!aberto && !ocupado) setMotivo(null); }}><DialogContent className="sm:max-w-lg">
      <DialogHeader><DialogTitle>{motivo.acao === "reabrir" ? "Reabrir quadro" : "Registrar pagamento"}</DialogTitle>
        <DialogDescription>{motivo.acao === "reabrir" ? `Quadro de ${dataBr(q.data)}. Volta a rascunho por 24 horas e precisa ser confirmado de novo.` : `Quadro de ${dataBr(q.data)}: total ${moedaBr(q.totalCentavos)}, falta ${moedaBr(restante)}. Pagamento registrado não é desfeito.`}</DialogDescription></DialogHeader>
      {motivo.acao === "reabrir" ? <Campo nome="Motivo (pelo menos 10 caracteres)"><Textarea maxLength={240} value={motivo.texto} onChange={e => setMotivo({ ...motivo, texto: e.target.value })} /></Campo>
        : <Campo nome="Valor pago agora"><CurrencyInput value={motivo.valor} onValueChange={valor => setMotivo({ ...motivo, valor })} /></Campo>}
      <DialogFooter><Button variant="outline" disabled={ocupado} onClick={() => setMotivo(null)}>Voltar</Button>
        <Button variant="entrada" disabled={ocupado || (motivo.acao === "reabrir" ? motivo.texto.trim().length < 10 : centavos(motivo.valor) <= 0)} onClick={async () => { await executar(() => motivo.acao === "reabrir" ? reabrirQuadroPlantaoAction(q.id!, q.versao, motivo.texto) : pagarQuadroPlantaoAction(q.id!, q.versao, centavos(motivo.valor))); setMotivo(null); }}>{motivo.acao === "reabrir" ? "Reabrir quadro" : "Registrar pagamento"}</Button></DialogFooter>
    </DialogContent></Dialog>}
  </div>;
}
