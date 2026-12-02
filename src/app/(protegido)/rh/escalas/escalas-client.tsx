"use client";
import { Fragment, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCog, ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SelecaoFormulario } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { BotaoRemoverItem } from "@/components/remover-item";
import type { CelulaEscala, EscalaMes, PreviaEscala, RegraResumo } from "@/lib/rh/escalas";
import { ajustarDiaEscalaAction, gerarEscalaAction, previaEscalaAction, salvarRegraEscalaAction } from "../actions";
import { Aviso, CabecalhoRh, Campo, DIAS_SEMANA, EditorRh, Pares, Texto, Vazio, dataBr } from "../componentes";

// Consumidor de referência: tabela de Colaboradores (grade e ações) e o diálogo de cancelamento
// da Admissão (confirmação com resumo). Sem cores locais: o tipo do dia é lido pela sigla e pelo nome.
const SIGLA: Record<CelulaEscala["tipo"], string> = { TRABALHO: "T", FOLGA: "F", DSR: "D", FERIADO: "FE", FERIAS: "FR", AFASTADO: "AF", SEM_ESCALA: "·" };
const NOME: Record<CelulaEscala["tipo"], string> = { TRABALHO: "Trabalho", FOLGA: "Folga", DSR: "Descanso de domingo", FERIADO: "Feriado", FERIAS: "Férias", AFASTADO: "Afastamento", SEM_ESCALA: "Sem escala" };
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeDoMes = (mes: string) => `${MESES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}`;
const mesVizinho = (mes: string, passo: number) => { const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)) - 1 + passo, 1)); return d.toISOString().slice(0, 7); };
const textoDaRegra = (r: RegraResumo | null) => !r ? "Sem regra" : r.tipo === "12X36" ? "12x36" : r.tipo === "5X2" ? `5x2 · folgas ${[r.folgaFixa, r.folgaFixa2].map(d => DIAS_SEMANA[d ?? 0].slice(0, 3)).join(" e ")}` : `6x1 · folga ${DIAS_SEMANA[r.folgaFixa ?? 1].slice(0, 3)}`;
const descricaoDaCelula = (c: CelulaEscala) => [NOME[c.tipo], c.horaEntrada && c.tipo === "TRABALHO" ? `${c.horaEntrada} às ${c.horaSaida}` : "", c.camada === "pedido" ? "folga aprovada" : "", c.pendente ? "pedido de folga pendente" : "", c.manual ? "ajuste manual" : "", c.conferir ? "a conferir" : ""].filter(Boolean).join(", ");

type RascunhoRegra = { colaboradorId: string; nome: string; tipo: string; horaEntrada: string; horaSaida: string; intervaloMin: string; folgaFixa: string; folgaFixa2: string; domingoACada: string; ancoraDomingo: string; inicio12x36: string; acordo12x36: string; vigenteDesde: string };
type RascunhoDia = { colaboradorId: string; nome: string; celula: CelulaEscala; tipo: string; horaEntrada: string; horaSaida: string; nota: string };
const numero = (v: string) => v === "" ? null : Number(v);

export function EscalasRh({ escala, editar }: { escala: EscalaMes; editar: boolean }) {
  const router = useRouter();
  const [regra, setRegra] = useState<RascunhoRegra | null>(null), [diaAberto, setDiaAberto] = useState<RascunhoDia | null>(null);
  const [geracao, setGeracao] = useState<{ cheia: string[]; novoDia: string; previa: PreviaEscala | null; erro: string } | null>(null);
  const [ocupado, iniciar] = useTransition(), [erroDia, setErroDia] = useState("");
  const setores = [...new Set(escala.pessoas.map(p => p.setor))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const semRegra = escala.pessoas.filter(p => !p.regra);
  const irPara = (mes: string) => router.push(`/rh/escalas?mes=${mes}`);

  const abrirRegra = (p: EscalaMes["pessoas"][number]) => setRegra({ colaboradorId: p.id, nome: p.nome, tipo: p.regra?.tipo ?? "6X1", horaEntrada: p.regra?.horaEntrada ?? "", horaSaida: p.regra?.horaSaida ?? "", intervaloMin: p.regra?.intervaloMin == null ? "" : String(p.regra.intervaloMin),
    folgaFixa: String(p.regra?.folgaFixa ?? 1), folgaFixa2: String(p.regra?.folgaFixa2 ?? 0), domingoACada: String(p.regra?.domingoACada ?? 3), ancoraDomingo: p.regra?.ancoraDomingo ?? "", inicio12x36: p.regra?.inicio12x36 || "TRABALHO", acordo12x36: p.regra?.acordo12x36 ?? "", vigenteDesde: p.regra?.vigenteDesde ?? escala.hoje });
  const carregarPrevia = (cheia: string[]) => iniciar(async () => {
    try { const r = await previaEscalaAction(escala.mes, cheia); setGeracao(g => g && ("erro" in r ? { ...g, cheia, previa: null, erro: r.erro } : { ...g, cheia, previa: r, erro: "" })); }
    catch { setGeracao(g => g && { ...g, previa: null, erro: "Não foi possível calcular a prévia. Tente de novo." }); }
  });
  const abrirGeracao = () => { setGeracao({ cheia: [], novoDia: "", previa: null, erro: "" }); carregarPrevia([]); };
  const gerar = () => geracao?.previa && iniciar(async () => {
    try { const r = await gerarEscalaAction(escala.mes, geracao.cheia, geracao.previa!.hash); if ("erro" in r) setGeracao({ ...geracao, erro: r.erro }); else { setGeracao(null); router.refresh(); } }
    catch { setGeracao({ ...geracao, erro: "Não foi possível gerar a escala. Nada foi gravado; tente de novo." }); }
  });

  return <div className="space-y-6">
    <CabecalhoRh titulo="Escalas" descricao="Regra de cada pessoa, geração do mês e ajustes de dia. Regras trabalhistas aparecem como aviso; quem decide é o RH com o contador.">
      {editar && <Button onClick={abrirGeracao} disabled={!escala.pessoas.length}><CalendarCog className="size-4" />Gerar mês</Button>}
    </CabecalhoRh>
    <Card className="gap-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4">
        <GrupoAcoes nome="Navegar entre meses">
          <Button variant="outline" size="icon-sm" aria-label="Mês anterior" title="Mês anterior" onClick={() => irPara(mesVizinho(escala.mes, -1))}><ChevronLeft className="size-4" /></Button>
          <h2 className="min-w-40 text-center text-sm font-semibold first-letter:uppercase" aria-live="polite">{nomeDoMes(escala.mes)}</h2>
          <Button variant="outline" size="icon-sm" aria-label="Próximo mês" title="Próximo mês" onClick={() => irPara(mesVizinho(escala.mes, 1))}><ChevronRight className="size-4" /></Button>
        </GrupoAcoes>
        <p className="text-xs text-muted-foreground">T trabalho · F folga · D descanso de domingo · FE feriado · FR férias · AF afastamento · sublinhado = ajuste manual · ? = pedido pendente</p>
      </div>
      {!escala.pessoas.length ? <div className="px-4"><Vazio>Nenhum colaborador na equipe. Cadastre em Colaboradores ou conclua uma admissão.</Vazio></div> : <>
        {!escala.gerado && <div className="px-4"><Aviso>A escala de {nomeDoMes(escala.mes)} ainda não foi gerada.{editar ? " Confira as regras e use “Gerar mês”." : ""}</Aviso></div>}
        <Table aria-label={`Escala de ${nomeDoMes(escala.mes)}`}>
          <TableHeader><TableRow>
            <TableHead className="min-w-44">Pessoa</TableHead><TableHead className="min-w-40">Regra</TableHead>
            {escala.dias.map(d => <TableHead key={d.data} className="px-1 text-center" title={d.feriado ? `${dataBr(d.data)} · ${d.feriado}${d.empresaFecha ? " (empresa fecha)" : ""}` : `${dataBr(d.data)} · ${DIAS_SEMANA[d.semana]}`}>
              <span className="block text-[0.65rem] font-normal text-muted-foreground">{DIAS_SEMANA[d.semana].slice(0, 1)}</span><span className={d.data === escala.hoje ? "font-bold text-primary" : undefined}>{Number(d.data.slice(8))}{d.feriado ? "*" : ""}</span><span className="sr-only"> {DIAS_SEMANA[d.semana]}{d.feriado ? `, feriado: ${d.feriado}` : ""}</span>
            </TableHead>)}
          </TableRow></TableHeader>
          <TableBody>{setores.map(setor => <Fragment key={setor}>
            <TableRow><TableCell colSpan={escala.dias.length + 2} className="bg-muted/40 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{setor}</TableCell></TableRow>
            {escala.pessoas.filter(p => p.setor === setor).map(p => <TableRow key={p.id}>
              <TableCell><p className="font-medium">{p.nome}</p><p className="text-xs text-muted-foreground">{p.cargo}</p></TableCell>
              <TableCell><div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{textoDaRegra(p.regra)}{p.regra?.horaEntrada ? ` · ${p.regra.horaEntrada}–${p.regra.horaSaida}` : ""}</span>
                {editar && <Button variant="editar" size="icon-sm" aria-label={`Regra de escala de ${p.nome}`} title={`Regra de escala de ${p.nome}`} onClick={() => abrirRegra(p)}><Pencil className="size-4" /></Button>}</div></TableCell>
              {p.celulas.map(c => { const rotulo = `${p.nome}, ${dataBr(c.data)}: ${descricaoDaCelula(c)}`, texto = `${SIGLA[c.tipo]}${c.pendente ? "?" : ""}`;
                const classe = `${c.tipo === "TRABALHO" ? "font-semibold" : "text-muted-foreground"} ${c.manual ? "underline underline-offset-4" : ""}`;
                return <TableCell key={c.data} className="px-0.5 text-center text-xs">{editar && !["FERIAS", "AFASTADO"].includes(c.tipo)
                  ? <Button variant="ghost" size="icon-sm" className={`pointer-coarse:min-w-11 ${classe}`} aria-label={rotulo} title={rotulo} onClick={() => setDiaAberto({ colaboradorId: p.id, nome: p.nome, celula: c, tipo: c.tipo === "SEM_ESCALA" ? "TRABALHO" : c.tipo, horaEntrada: c.horaEntrada || p.regra?.horaEntrada || "", horaSaida: c.horaSaida || p.regra?.horaSaida || "", nota: c.manual ? c.nota : "" })}>{texto}</Button>
                  : <span className={classe} title={rotulo}><span aria-hidden="true">{texto}</span><span className="sr-only">{descricaoDaCelula(c)}</span></span>}</TableCell>; })}
            </TableRow>)}
          </Fragment>)}</TableBody>
        </Table>
      </>}
    </Card>

    {(escala.avisos.length > 0 || semRegra.length > 0) && <Card>
      <CardHeader><CardTitle>Avisos da escala</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {semRegra.length > 0 && <Aviso>Sem regra de escala: {semRegra.map(p => p.nome).join(", ")}. A geração do mês pula quem não tem regra.</Aviso>}
        {escala.avisos.length > 0 && <ul className="divide-y text-sm">{escala.avisos.map((a, i) => <li key={i} className="flex flex-wrap justify-between gap-2 py-2"><span className="min-w-0 break-words"><strong className="font-medium">{a.colaborador}</strong>: {a.mensagem}</span><span className="tabular-nums text-muted-foreground">{dataBr(a.inicio)}{a.fim !== a.inicio ? ` a ${dataBr(a.fim)}` : ""}</span></li>)}</ul>}
        <p className="text-xs text-muted-foreground">Avisos não bloqueiam: confira com a convenção coletiva e o contador.</p>
      </CardContent>
    </Card>}

    {regra && <EditorRh titulo="Regra de escala" descricao={`${regra.nome}. Uma nova data de vigência guarda a regra anterior; gere o mês de novo para aplicar.`} fechar={() => setRegra(null)} salvar={async () => {
      const r = await salvarRegraEscalaAction({ colaboradorId: regra.colaboradorId, tipo: regra.tipo, horaEntrada: regra.horaEntrada, horaSaida: regra.horaSaida, intervaloMin: numero(regra.intervaloMin), folgaFixa: numero(regra.folgaFixa), folgaFixa2: numero(regra.folgaFixa2), domingoACada: numero(regra.domingoACada), ancoraDomingo: regra.ancoraDomingo, inicio12x36: regra.inicio12x36, acordo12x36: regra.acordo12x36, vigenteDesde: regra.vigenteDesde });
      return "erro" in r ? { erro: r.erro } : {};
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Tipo de escala"><SelecaoFormulario required value={regra.tipo} onValueChange={tipo => setRegra({ ...regra, tipo })}><option value="6X1">6x1 (uma folga na semana)</option><option value="5X2">5x2 (duas folgas na semana)</option><option value="12X36">12x36 (por acordo)</option></SelecaoFormulario></Campo>
        <Texto nome="Vale a partir de" type="date" required value={regra.vigenteDesde} onChange={e => setRegra({ ...regra, vigenteDesde: e.target.value })} />
        <Texto nome="Entrada" type="time" value={regra.horaEntrada} onChange={e => setRegra({ ...regra, horaEntrada: e.target.value })} />
        <Texto nome="Saída" type="time" value={regra.horaSaida} onChange={e => setRegra({ ...regra, horaSaida: e.target.value })} />
        <Campo nome="Intervalo (min)"><Input restricao="inteiro" inputMode="numeric" maxLength={3} value={regra.intervaloMin} onChange={e => setRegra({ ...regra, intervaloMin: e.target.value })} /></Campo>
        {regra.tipo !== "12X36" && <Campo nome={regra.tipo === "5X2" ? "Primeira folga" : "Folga fixa"}><SelecaoFormulario required value={regra.folgaFixa} onValueChange={folgaFixa => setRegra({ ...regra, folgaFixa })}>{DIAS_SEMANA.map((d, i) => <option key={d} value={i}>{d}</option>)}</SelecaoFormulario></Campo>}
        {regra.tipo === "5X2" && <Campo nome="Segunda folga"><SelecaoFormulario required value={regra.folgaFixa2} onValueChange={folgaFixa2 => setRegra({ ...regra, folgaFixa2 })}>{DIAS_SEMANA.map((d, i) => <option key={d} value={i}>{d}</option>)}</SelecaoFormulario></Campo>}
        {regra.tipo === "6X1" && <>
          <Campo nome="Domingo de descanso a cada"><SelecaoFormulario value={regra.domingoACada} onValueChange={domingoACada => setRegra({ ...regra, domingoACada })}><option value="0">Sem rodízio de domingo</option>{[1, 2, 3, 4, 5, 6, 7].map(n => <option key={n} value={n}>{n === 1 ? "Todo domingo" : `${n} domingos`}</option>)}</SelecaoFormulario></Campo>
          <Texto nome="Um domingo de descanso (referência)" type="date" required={regra.domingoACada !== "0"} value={regra.ancoraDomingo} onChange={e => setRegra({ ...regra, ancoraDomingo: e.target.value })} />
        </>}
        {regra.tipo === "12X36" && <>
          <Campo nome="No primeiro dia da vigência"><SelecaoFormulario required value={regra.inicio12x36} onValueChange={inicio12x36 => setRegra({ ...regra, inicio12x36 })}><option value="TRABALHO">Trabalha</option><option value="FOLGA">Folga</option></SelecaoFormulario></Campo>
          <Texto nome="Acordo ou convenção que autoriza" required maxLength={160} value={regra.acordo12x36} onChange={e => setRegra({ ...regra, acordo12x36: e.target.value })} />
        </>}
      </div>
      {regra.tipo === "6X1" && regra.domingoACada !== "0" && <p className="text-xs text-muted-foreground">O sistema não escolhe o domingo: informe um domingo em que a pessoa descansa e o rodízio segue a partir dele.</p>}
    </EditorRh>}

    {diaAberto && <EditorRh titulo="Ajustar dia" descricao={`${diaAberto.nome}, ${dataBr(diaAberto.celula.data)}. O ajuste manual não é alterado por gerações futuras.`} fechar={() => { setDiaAberto(null); setErroDia(""); }} salvar={async () => {
      const r = await ajustarDiaEscalaAction({ colaboradorId: diaAberto.colaboradorId, data: diaAberto.celula.data, tipo: diaAberto.tipo, horaEntrada: diaAberto.horaEntrada, horaSaida: diaAberto.horaSaida, nota: diaAberto.nota });
      return "erro" in r ? { erro: r.erro } : {};
    }}>
      {diaAberto.celula.camada === "pedido" && <Aviso>Há folga aprovada neste dia. Ela continua valendo sobre a escala; para mudar, cancele a folga em Folgas.</Aviso>}
      {diaAberto.celula.conferir && <Aviso>{diaAberto.celula.conferir}</Aviso>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Dia"><SelecaoFormulario required value={diaAberto.tipo} onValueChange={tipo => setDiaAberto({ ...diaAberto, tipo })}><option value="TRABALHO">Trabalho</option><option value="FOLGA">Folga</option><option value="DSR">Descanso de domingo</option><option value="FERIADO">Feriado (empresa fechada)</option></SelecaoFormulario></Campo>
        <div className="hidden sm:block" />
        {diaAberto.tipo === "TRABALHO" && <><Texto nome="Entrada" type="time" value={diaAberto.horaEntrada} onChange={e => setDiaAberto({ ...diaAberto, horaEntrada: e.target.value })} /><Texto nome="Saída" type="time" value={diaAberto.horaSaida} onChange={e => setDiaAberto({ ...diaAberto, horaSaida: e.target.value })} /></>}
      </div>
      <Texto nome="Motivo do ajuste" required minLength={5} maxLength={240} value={diaAberto.nota} onChange={e => setDiaAberto({ ...diaAberto, nota: e.target.value })} />
      {diaAberto.celula.manual && <div><Button type="button" variant="outline" onClick={async () => { const r = await ajustarDiaEscalaAction({ colaboradorId: diaAberto.colaboradorId, data: diaAberto.celula.data, tipo: "", horaEntrada: "", horaSaida: "", nota: "", automatico: true }); if ("erro" in r) setErroDia(r.erro); else { setDiaAberto(null); router.refresh(); } }}>Voltar à regra automática</Button>{erroDia && <p role="alert" className="mt-2 text-sm text-destructive">{erroDia}</p>}</div>}
    </EditorRh>}

    {geracao && <Dialog open onOpenChange={aberto => { if (!aberto && !ocupado) setGeracao(null); }}><DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>Gerar escala de {nomeDoMes(escala.mes)}</DialogTitle><DialogDescription>Confira a prévia antes de gravar. Ajustes manuais, férias e afastamentos são preservados; dias que já passaram não são reescritos.</DialogDescription></DialogHeader>
      <div className="space-y-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <Texto nome="Dia de operação cheia (opcional)" type="date" min={escala.dias[0].data} max={escala.dias.at(-1)!.data} value={geracao.novoDia} onChange={e => setGeracao({ ...geracao, novoDia: e.target.value })} />
            <Button variant="outline" disabled={ocupado || !geracao.novoDia || geracao.cheia.includes(geracao.novoDia)} onClick={() => { const cheia = [...geracao.cheia, geracao.novoDia].sort(); setGeracao({ ...geracao, novoDia: "" }); carregarPrevia(cheia); }}>Adicionar dia</Button>
          </div>
          <p className="text-xs text-muted-foreground">Em dia de operação cheia ninguém folga: a folga é levada para um dia próximo (não vale para 12x36).</p>
          {geracao.cheia.length > 0 && <ul className="flex flex-wrap gap-2" aria-label="Dias de operação cheia">{geracao.cheia.map(d => <li key={d} className="flex items-center gap-1 rounded-full border py-0.5 pl-3 pr-1 text-sm tabular-nums">{dataBr(d)}<BotaoRemoverItem discreto nome={`Remover operação cheia de ${dataBr(d)}`} disabled={ocupado} onClick={() => carregarPrevia(geracao.cheia.filter(x => x !== d))} /></li>)}</ul>}
        </div>
        {geracao.erro && <Aviso tom="erro">{geracao.erro}</Aviso>}
        {!geracao.previa ? !geracao.erro && <p role="status" className="text-sm text-muted-foreground">Calculando a prévia…</p> : <>
          <Pares itens={[["Pessoas com regra", String(geracao.previa.pessoas)], ["Dias a gravar", String(geracao.previa.gravar)], ["Ajustes manuais preservados", String(geracao.previa.preservados)], ["Dias em férias ou afastamento", String(geracao.previa.bloqueados)], ["Dias passados mantidos", String(geracao.previa.passados)], ["Trabalho em feriado (crédito a conferir)", String(geracao.previa.creditos)]]} />
          {geracao.previa.semRegra.length > 0 && <Aviso>Sem regra, ficam de fora: {geracao.previa.semRegra.join(", ")}.</Aviso>}
          {geracao.previa.avisos.length > 0 && <div><p className="text-sm font-medium">Avisos ({geracao.previa.avisos.length})</p><ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-sm text-muted-foreground">{geracao.previa.avisos.map((a, i) => <li key={i}>{a.colaborador}: {a.mensagem} ({dataBr(a.inicio)}{a.fim !== a.inicio ? ` a ${dataBr(a.fim)}` : ""})</li>)}</ul></div>}
        </>}
      </div>
      <DialogFooter><Button variant="outline" disabled={ocupado} onClick={() => setGeracao(null)}>Cancelar</Button>
        <Button variant="entrada" disabled={ocupado || !geracao.previa || geracao.previa.gravar + geracao.previa.creditos === 0} onClick={gerar}>{ocupado ? "Aguarde…" : "Gerar escala"}</Button></DialogFooter>
    </DialogContent></Dialog>}
  </div>;
}
