"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Download, Pencil, Send, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelecaoFormulario } from "@/components/ui/select";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { BotaoRemoverItem } from "@/components/remover-item";
import { AVISOS, ETAPA_DO_ANEXO, ROTULO_ANEXO, ROTULO_AVISO, ROTULO_ETAPA, ROTULO_TIPO, TIPOS_DESLIGAMENTO, type ChaveAnexo, type TipoDesligamento } from "@/lib/rh/desligamento-rotulos";
import type { DetalheDesligamento } from "@/lib/rh/desligamentos";
import { avancarEtapaDesligamentoAction, cancelarDesligamentoAction, criarEntregaDesligamentoAction, reabrirDesligamentoAction, registrarPedidoContadorAction, removerAnexoDesligamentoAction, revogarEntregaDesligamentoAction, salvarCondicoesDesligamentoAction, salvarValoresDesligamentoAction } from "../../actions";
import { LinkGerado, type LinkEntregue } from "../../admissoes/admissoes-client";
import { Aviso, Bloco, Campo, EditorRh, Pares, Texto, dataBr, moedaBr } from "../../componentes";
import { etiquetaDoPrazo } from "../desligamentos-client";

// Consumidor de referência: detalhe da Admissão (cabeçalho, blocos, upload por rota e diálogo de motivo).
const VARIANTE_ETAPA: Record<string, "secondary" | "success" | "warning" | "outline"> = { DADOS_INICIAIS: "warning", AGUARDANDO_CONTABILIDADE: "secondary", RETORNO_CONTABILIDADE: "secondary", AGUARDANDO_PAGAMENTO: "warning", CONCLUIDO: "success", CANCELADO: "outline" };
const ESTADO_ENTREGA: Record<string, [string, "success" | "warning" | "outline"]> = { ASSINADO: ["Recebimento confirmado", "success"], ABERTO: ["Aguardando o colaborador", "warning"], REVOGADO: ["Revogado", "outline"], EXPIRADO: ["Expirado", "outline"] };
const CANAL: Record<string, string> = { EMAIL: "E-mail", WHATSAPP: "WhatsApp", TELEFONE: "Telefone", OUTRO: "Outro" };
const tamanho = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const dataHora = (iso: string | null) => iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "";
const centavos = (v: string) => v === "" ? null : Math.round(Number(v) * 100);
const reais = (c: number | null) => c == null ? "" : (c / 100).toFixed(2);
type Condicoes = { tipo: string; tipoAviso: string; diasAviso: string; inicioAviso: string; dataDesligamento: string; motivo: string; alinea: string; dataFato: string; descricao: string };
type Valores = { valorLiquido: string; multaFgts: string; prazoInformado: string; chavePix: string };

export function DetalheDesligamentoRh({ desligamento: d, pode }: { desligamento: DetalheDesligamento; pode: { editar: boolean; cancelar: boolean; reabrir: boolean } }) {
  const router = useRouter(), operacao = useRef("");
  const [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(false);
  const [condicoes, setCondicoes] = useState<Condicoes | null>(null), [valores, setValores] = useState<Valores | null>(null);
  const [motivo, setMotivo] = useState<{ acao: "cancelar" | "reabrir"; texto: string } | null>(null);
  const [canal, setCanal] = useState("EMAIL"), [entrega, setEntrega] = useState<LinkEntregue | null>(null), [escolha, setEscolha] = useState<ChaveAnexo[] | null>(null);
  const aberto = !["CONCLUIDO", "CANCELADO"].includes(d.etapa), editavel = pode.editar && aberto;
  const chavesDaEtapa = (Object.keys(ETAPA_DO_ANEXO) as ChaveAnexo[]).filter(c => ETAPA_DO_ANEXO[c] === d.etapa);
  const [chave, setChave] = useState<ChaveAnexo | "">(d.documentoDoTipo && chavesDaEtapa.includes(d.documentoDoTipo) ? d.documentoDoTipo : chavesDaEtapa[0] ?? "");
  const prazo = etiquetaDoPrazo(d.prazo, d.situacao, d.diasRestantes);
  const vinculoEncerrado = ["AGUARDANDO_PAGAMENTO", "CONCLUIDO"].includes(d.etapa);
  const enviaveis = d.anexos.filter(a => ETAPA_DO_ANEXO[a.chave] === "RETORNO_CONTABILIDADE");
  const podeCriarLink = editavel && ["RETORNO_CONTABILIDADE", "AGUARDANDO_PAGAMENTO"].includes(d.etapa);

  async function executar(acao: () => Promise<{ erro: string } | object>) {
    if (ocupado) return false;
    setOcupado(true); setErro("");
    try { const r = await acao(); if ("erro" in r) { setErro(r.erro); return false; } router.refresh(); return true; }
    catch { setErro("Não foi possível concluir. Atualize a página e confira antes de tentar de novo."); return false; }
    finally { setOcupado(false); }
  }
  const enviarAnexo = (arquivo: File) => executar(async () => {
    const corpo = new FormData(); corpo.set("chave", chave); corpo.set("arquivo", arquivo);
    const resposta = await fetch(`/api/rh/desligamentos/${d.id}/anexos`, { method: "POST", body: corpo });
    return await resposta.json().catch(() => ({ erro: "Não foi possível enviar o arquivo." })) as { erro: string } | object;
  });
  const avancar = () => { operacao.current ||= crypto.randomUUID(); void executar(async () => {
    const r = await avancarEtapaDesligamentoAction(d.id, d.versao, d.proxima!, operacao.current);
    if (!("erro" in r) && r.bloqueios.length) return { erro: `Ainda falta: ${r.bloqueios.map(b => b.mensagem).join(" ")}` };
    operacao.current = ""; return r;
  }); };

  return <div className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <Link href="/rh/desligamentos" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ChevronLeft className="size-4" />Desligamentos</Link>
        <div className="flex flex-wrap items-center gap-2"><h1 className="text-display break-words">{d.nome}</h1><Badge variant={VARIANTE_ETAPA[d.etapa] ?? "outline"}>{ROTULO_ETAPA[d.etapa]}</Badge>{prazo && <Badge variant={prazo.variante} className="whitespace-normal">{prazo.texto}</Badge>}</div>
        <p className="text-sm text-muted-foreground">{[d.cargo, ROTULO_TIPO[d.tipo as TipoDesligamento] ?? d.tipo, `CPF ${d.cpfMascarado || "não informado"}`].filter(Boolean).join(" · ")}</p>
      </div>
      <GrupoAcoes nome="Ações do desligamento" className="flex-wrap">
        {editavel && d.proxima && <Button variant="entrada" disabled={ocupado || d.bloqueios.length > 0} title={d.bloqueios.length ? "Resolva o que ainda falta para avançar" : undefined} onClick={avancar}>{d.proxima === "AGUARDANDO_PAGAMENTO" ? "Encerrar vínculo" : d.proxima === "CONCLUIDO" ? "Concluir (pagamento feito)" : `Avançar para ${ROTULO_ETAPA[d.proxima]}`}</Button>}
        {pode.reabrir && vinculoEncerrado && <Button variant="outline" disabled={ocupado} onClick={() => setMotivo({ acao: "reabrir", texto: "" })}>Reabrir para correção</Button>}
        {pode.cancelar && aberto && !vinculoEncerrado && <BotaoRemoverItem nome={`Cancelar desligamento de ${d.nome}`} disabled={ocupado} onClick={() => setMotivo({ acao: "cancelar", texto: "" })} />}
      </GrupoAcoes>
    </header>
    {erro && <Aviso tom="erro">{erro}</Aviso>}
    {d.etapa === "CANCELADO" && <Aviso>Processo cancelado: {d.motivoCancelamento}</Aviso>}

    {aberto && d.proxima && <Bloco titulo={`Para ${d.proxima === "AGUARDANDO_PAGAMENTO" ? "encerrar o vínculo" : d.proxima === "CONCLUIDO" ? "concluir" : `avançar para ${ROTULO_ETAPA[d.proxima]}`}`}>
      {d.bloqueios.length === 0 ? <Aviso tom="sucesso">Nada pendente nesta etapa.</Aviso> : <ul className="list-disc space-y-1 pl-5 text-sm">{d.bloqueios.map(b => <li key={b.codigo}>{b.mensagem}</li>)}</ul>}
      {d.proxima === "AGUARDANDO_PAGAMENTO" && <p className="text-xs text-muted-foreground">Encerrar o vínculo marca o colaborador como desligado. Depois disso não se cancela: só reabre, com motivo.</p>}
    </Bloco>}

    <div className="grid gap-6 xl:grid-cols-2">
      <Bloco titulo="Condições" acoes={editavel && d.condicoesEditaveis && <Button variant="outline" size="sm" disabled={ocupado} onClick={() => setCondicoes({ tipo: d.tipo, tipoAviso: d.tipoAviso, diasAviso: d.diasAviso == null ? "" : String(d.diasAviso), inicioAviso: d.inicioAviso, dataDesligamento: d.dataDesligamento, motivo: d.motivo, ...d.justaCausa })}><Pencil className="size-4" />Editar</Button>}>
        <Pares itens={[["Tipo", ROTULO_TIPO[d.tipo as TipoDesligamento] ?? d.tipo], ["Aviso prévio", d.tipoAviso ? `${ROTULO_AVISO[d.tipoAviso as keyof typeof ROTULO_AVISO]}${d.tipoAviso === "TRABALHADO" && d.diasAviso ? ` · ${d.diasAviso} dias a partir de ${dataBr(d.inicioAviso)}` : ""}` : ""],
          ["Término do contrato", dataBr(d.termino)], ["Prazo de pagamento", d.prazo ? `${dataBr(d.prazo)}${d.prazoInformado ? " (informado pelo contador)" : ""}` : ""], ["Observação", d.motivo],
          ...(d.tipo === "COM_JUSTA_CAUSA" ? [["Justa causa", [d.justaCausa.alinea && `Alínea ${d.justaCausa.alinea}`, d.justaCausa.dataFato && `fato em ${dataBr(d.justaCausa.dataFato)}`, d.justaCausa.descricao].filter(Boolean).join(" · ")] as [string, string]] : [])]} />
        {aberto && !d.condicoesEditaveis && <p className="text-xs text-muted-foreground">As condições travaram: há documento do contador, valor lançado ou link enviado. Para corrigir, reabra o processo.</p>}
      </Bloco>

      <Bloco titulo="Contabilidade e pagamento" acoes={editavel && d.etapa === "RETORNO_CONTABILIDADE" && <Button variant="outline" size="sm" disabled={ocupado} onClick={() => setValores({ valorLiquido: reais(d.valorLiquidoCentavos), multaFgts: reais(d.multaFgtsCentavos), prazoInformado: d.prazoInformado, chavePix: d.chavePix })}><Pencil className="size-4" />Lançar valores</Button>}>
        <Pares itens={[["Pedido ao contador", d.pedidoContador ? `${dataHora(d.pedidoContador.em)} · ${CANAL[d.pedidoContador.canal] ?? d.pedidoContador.canal}` : ""], ["Valor líquido (TRCT)", moedaBr(d.valorLiquidoCentavos)], ["Multa do FGTS", moedaBr(d.multaFgtsCentavos)], ["Chave PIX", d.chavePix],
          ["Vínculo encerrado", dataHora(d.vinculoEncerradoEm)], ["Pagamento registrado", dataHora(d.pagoEm)]]} />
        {editavel && d.etapa === "AGUARDANDO_CONTABILIDADE" && <div className="flex flex-wrap items-end gap-2 border-t pt-3">
          <Campo nome="Pedido feito por"><SelecaoFormulario value={canal} onValueChange={setCanal}>{Object.entries(CANAL).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</SelecaoFormulario></Campo>
          <Button variant="outline" disabled={ocupado} onClick={() => executar(() => registrarPedidoContadorAction(d.id, d.versao, canal))}>{d.pedidoContador ? "Registrar novo pedido" : "Registrar pedido ao contador"}</Button>
        </div>}
        <p className="text-xs text-muted-foreground">Os valores são os que o contador mandou. O HUB não calcula verbas rescisórias.</p>
      </Bloco>

      <Bloco titulo="Anexos">
        {d.anexos.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum anexo ainda.</p> : <ul className="divide-y text-sm">{d.anexos.map(a => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="min-w-0"><a className="break-words font-medium text-primary hover:underline" href={`/api/rh/desligamentos/${d.id}/anexos/${a.id}`} target="_blank" rel="noreferrer">{a.rotulo}</a><span className="block text-xs text-muted-foreground">{a.nome} · {tamanho(a.tamanho)} · {dataHora(a.enviadoEm)}</span></span>
          {editavel && (a.travado ? <span className="max-w-64 text-xs text-muted-foreground">{a.travado}</span> : <BotaoRemoverItem discreto nome={`Remover ${a.rotulo}`} disabled={ocupado} onClick={() => executar(() => removerAnexoDesligamentoAction(d.id, a.id))} />)}
        </li>)}</ul>}
        {editavel && chavesDaEtapa.length > 0 && <div className="flex flex-wrap items-end gap-2 border-t pt-3">
          <Campo nome="Documento desta etapa"><SelecaoFormulario value={chave} onValueChange={v => setChave(v as ChaveAnexo)}>{chavesDaEtapa.map(c => <option key={c} value={c}>{ROTULO_ANEXO[c]}</option>)}</SelecaoFormulario></Campo>
          <label className={buttonVariants({ variant: "outline", className: "relative overflow-hidden" })} aria-disabled={ocupado || undefined}><Upload className="size-4" />Anexar arquivo
            <Input type="file" className="sr-only" aria-label="Arquivo do anexo" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={ocupado} onChange={e => { const arquivo = e.target.files?.[0]; e.target.value = ""; if (arquivo) void enviarAnexo(arquivo); }} /></label>
        </div>}
        <p className="text-xs text-muted-foreground">Cada anexo pertence a uma etapa e trava quando o processo passa dela. PDF de até 5 MB ou foto.</p>
      </Bloco>

      <Bloco titulo="Recibo de entrega" acoes={podeCriarLink && <Button variant="outline" size="sm" disabled={ocupado || !enviaveis.some(a => a.chave === "trct")} title={enviaveis.some(a => a.chave === "trct") ? undefined : "Anexe o TRCT antes"} onClick={() => setEscolha(enviaveis.map(a => a.chave))}><Send className="size-4" />Enviar documentos ao colaborador</Button>}>
        {!d.temEmail && aberto && <Aviso>O colaborador não tem e-mail cadastrado: o código de confirmação do link vai por e-mail. Cadastre em Colaboradores.</Aviso>}
        {d.entregas.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum link enviado. O colaborador confirma pelo celular que recebeu os documentos, com CPF, código, selfie e localização.</p> : <ul className="divide-y text-sm">{d.entregas.map(e => { const [rotulo, variante] = ESTADO_ENTREGA[e.estado];
          return <li key={e.id} className="space-y-1 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><Badge variant={variante}>{rotulo}</Badge>
              <GrupoAcoes nome="Ações do link de recebimento">
                {e.estado === "ASSINADO" && <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/api/rh/desligamentos/${d.id}/entregas/${e.id}/recibo`}><Download className="size-4" />Recibo em PDF</a>}
                {e.estado === "ASSINADO" && e.temSelfie && pode.editar && <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/api/rh/desligamentos/${d.id}/entregas/${e.id}/selfie`} target="_blank" rel="noreferrer">Ver selfie</a>}
                {e.estado === "ABERTO" && pode.editar && <BotaoRemoverItem nome="Revogar link de recebimento" disabled={ocupado} onClick={() => executar(() => revogarEntregaDesligamentoAction(d.id, e.id))} />}
              </GrupoAcoes></div>
            <p className="text-muted-foreground">{e.documentos.join(", ")}</p>
            <p className="text-xs text-muted-foreground">{e.estado === "ASSINADO" ? `Confirmado em ${dataHora(e.assinadoEm)}` : `Válido até ${dataHora(e.expiraEm)}`}{e.local ? ` · Local: ${e.local}` : ""}{e.ausencias.length ? ` · Sem registro: ${e.ausencias.join("; ")}` : ""}</p>
            {e.reciboHash && <p className="break-all font-mono text-xs text-muted-foreground">Recibo {e.reciboHash}</p>}
          </li>; })}</ul>}
      </Bloco>

      <Bloco titulo="Acesso ao HUB">
        <p className="text-sm">{d.acesso.revogadoEm ? `Acesso revogado em ${dataHora(d.acesso.revogadoEm)}.` : d.acesso.revogarApos ? `Acesso mantido até ${dataBr(d.acesso.revogarApos)}: ${d.acesso.motivo}` : "Sem corte automático registrado: confira o histórico."}</p>
      </Bloco>

      <Bloco titulo="Histórico">
        <ol className="space-y-2 text-sm">{d.eventos.map(e => <li key={e.id}><span className="break-words">{e.resumo}</span><span className="block text-xs text-muted-foreground">{dataHora(e.em)} · {e.ator}</span></li>)}</ol>
      </Bloco>
    </div>

    {condicoes && <EditorRh titulo="Condições do desligamento" descricao="Tipo, aviso e datas. Os dias de aviso vêm do contador." fechar={() => setCondicoes(null)} salvar={async () => {
      const r = await salvarCondicoesDesligamentoAction(d.id, d.versao, { tipo: condicoes.tipo, tipoAviso: condicoes.tipoAviso, diasAviso: condicoes.diasAviso === "" ? null : Number(condicoes.diasAviso), inicioAviso: condicoes.inicioAviso, dataDesligamento: condicoes.dataDesligamento, motivo: condicoes.motivo, justaCausa: { alinea: condicoes.alinea, dataFato: condicoes.dataFato, descricao: condicoes.descricao } });
      return "erro" in r ? { erro: r.erro } : {};
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Tipo de desligamento"><SelecaoFormulario required value={condicoes.tipo} onValueChange={tipo => setCondicoes({ ...condicoes, tipo })}>{TIPOS_DESLIGAMENTO.map(t => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}</SelecaoFormulario></Campo>
        <Campo nome="Aviso prévio"><SelecaoFormulario required value={condicoes.tipoAviso} onValueChange={tipoAviso => setCondicoes({ ...condicoes, tipoAviso })}><option value="">Escolha</option>{AVISOS.map(a => <option key={a} value={a}>{ROTULO_AVISO[a]}</option>)}</SelecaoFormulario></Campo>
        {condicoes.tipoAviso === "TRABALHADO" ? <>
          <Texto nome="Início do aviso" type="date" required value={condicoes.inicioAviso} onChange={e => setCondicoes({ ...condicoes, inicioAviso: e.target.value })} />
          <Campo nome="Dias de aviso (contador)"><Input restricao="inteiro" inputMode="numeric" maxLength={2} required value={condicoes.diasAviso} onChange={e => setCondicoes({ ...condicoes, diasAviso: e.target.value })} /></Campo>
        </> : <Texto nome="Data de desligamento" type="date" required value={condicoes.dataDesligamento} onChange={e => setCondicoes({ ...condicoes, dataDesligamento: e.target.value })} />}
      </div>
      {condicoes.tipo === "COM_JUSTA_CAUSA" && <div className="grid gap-4 sm:grid-cols-2">
        <Texto nome="Alínea do art. 482" required maxLength={40} value={condicoes.alinea} onChange={e => setCondicoes({ ...condicoes, alinea: e.target.value })} />
        <Texto nome="Data do fato" type="date" required value={condicoes.dataFato} onChange={e => setCondicoes({ ...condicoes, dataFato: e.target.value })} />
        <div className="sm:col-span-2"><Campo nome="Descrição do fato"><Textarea required minLength={20} maxLength={1000} value={condicoes.descricao} onChange={e => setCondicoes({ ...condicoes, descricao: e.target.value })} /></Campo></div>
      </div>}
      <Campo nome="Observação interna"><Textarea maxLength={500} value={condicoes.motivo} onChange={e => setCondicoes({ ...condicoes, motivo: e.target.value })} /></Campo>
    </EditorRh>}

    {valores && <EditorRh titulo="Valores do contador" descricao="Lance como está no TRCT e na guia. O HUB não calcula verbas." fechar={() => setValores(null)} salvar={async () => {
      const r = await salvarValoresDesligamentoAction(d.id, d.versao, { valorLiquidoCentavos: centavos(valores.valorLiquido), multaFgtsCentavos: centavos(valores.multaFgts), prazoInformado: valores.prazoInformado, chavePix: valores.chavePix });
      return "erro" in r ? { erro: r.erro } : {};
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Valor líquido (TRCT)"><CurrencyInput value={valores.valorLiquido} onValueChange={valorLiquido => setValores({ ...valores, valorLiquido })} /></Campo>
        <Campo nome="Multa do FGTS"><CurrencyInput value={valores.multaFgts} onValueChange={multaFgts => setValores({ ...valores, multaFgts })} /></Campo>
        <Texto nome="Prazo informado pelo contador (opcional)" type="date" value={valores.prazoInformado} onChange={e => setValores({ ...valores, prazoInformado: e.target.value })} />
        <Texto nome="Chave PIX do colaborador" maxLength={160} value={valores.chavePix} onChange={e => setValores({ ...valores, chavePix: e.target.value })} />
      </div>
      <p className="text-xs text-muted-foreground">Sem prazo informado, vale a regra configurada no RH a partir do término do contrato.</p>
    </EditorRh>}

    {escolha && <Dialog open onOpenChange={aberta => { if (!aberta && !ocupado) setEscolha(null); }}><DialogContent className="sm:max-w-lg">
      <DialogHeader><DialogTitle>Enviar documentos ao colaborador</DialogTitle><DialogDescription>O link vale 14 dias e substitui links anteriores sem confirmação. O TRCT sempre vai.</DialogDescription></DialogHeader>
      <ul className="space-y-2 text-sm">{enviaveis.map(a => <li key={a.id}><label className="flex items-center gap-2"><Checkbox checked={escolha.includes(a.chave)} disabled={a.chave === "trct"} onCheckedChange={marcado => setEscolha(marcado === true ? [...escolha, a.chave] : escolha.filter(c => c !== a.chave))} />{a.rotulo}</label></li>)}</ul>
      <DialogFooter><Button variant="outline" disabled={ocupado} onClick={() => setEscolha(null)}>Voltar</Button>
        <Button variant="entrada" disabled={ocupado} onClick={async () => { let criado: LinkEntregue | null = null; if (await executar(async () => { const r = await criarEntregaDesligamentoAction(d.id, d.versao, escolha); if (!("erro" in r)) criado = r; return r; })) { setEscolha(null); setEntrega(criado); } else setEscolha(null); }}>Criar link</Button></DialogFooter>
    </DialogContent></Dialog>}
    {entrega && <LinkGerado entrega={entrega} fechar={() => setEntrega(null)} />}

    {motivo && <Dialog open onOpenChange={aberta => { if (!aberta && !ocupado) setMotivo(null); }}><DialogContent className="sm:max-w-lg">
      <DialogHeader><DialogTitle>{motivo.acao === "cancelar" ? "Cancelar desligamento" : "Reabrir para correção"}</DialogTitle>
        <DialogDescription>{motivo.acao === "cancelar" ? "O colaborador volta à situação anterior e os links param de abrir. O acesso ao HUB não é devolvido sozinho." : "O processo volta para o Retorno da contabilidade para corrigir anexos e valores. O vínculo continua encerrado."}</DialogDescription></DialogHeader>
      <Campo nome="Motivo (pelo menos 10 caracteres)"><Textarea maxLength={500} value={motivo.texto} onChange={e => setMotivo({ ...motivo, texto: e.target.value })} /></Campo>
      <DialogFooter><Button variant="outline" disabled={ocupado} onClick={() => setMotivo(null)}>Voltar</Button>
        <Button variant={motivo.acao === "cancelar" ? "saida" : "entrada"} disabled={ocupado || motivo.texto.trim().length < 10} onClick={async () => { await executar(() => motivo.acao === "cancelar" ? cancelarDesligamentoAction(d.id, d.versao, motivo.texto) : reabrirDesligamentoAction(d.id, d.versao, motivo.texto)); setMotivo(null); }}>{motivo.acao === "cancelar" ? "Cancelar desligamento" : "Reabrir processo"}</Button></DialogFooter>
    </DialogContent></Dialog>}
  </div>;
}
