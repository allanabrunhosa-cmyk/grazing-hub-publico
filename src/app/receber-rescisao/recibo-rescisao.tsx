"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, FileText, Loader2, MapPin } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelecaoFormulario } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LogoMark } from "@/components/logo";
import { formatarCpfCnpj } from "@/lib/documento-brasileiro";

type Recibo = { primeiroNome: string; assinadoEm: string | null; reciboHash: string; verificado: boolean; documentos: { chave: string; nome: string }[]; textoAceite: string; aceitaAusencia: { selfie: boolean; local: boolean } };
type Local = { lat: number; lng: number; precisao: number };
const MOTIVOS: [string, string][] = [["negada", "Não quis autorizar"], ["indisponivel", "Meu aparelho não tem"], ["demorou", "Demorou demais para responder"], ["sem-suporte", "O navegador não permite"]];
const dataHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const cartao = "vidro-painel w-full max-w-xl";

/** Reduz a selfie no navegador antes de enviar. */
async function prepararSelfie(arquivo: File): Promise<Blob> {
  try {
    const imagem = await createImageBitmap(arquivo), escala = Math.min(1, 1280 / Math.max(imagem.width, imagem.height));
    const tela = document.createElement("canvas"); tela.width = Math.round(imagem.width * escala); tela.height = Math.round(imagem.height * escala);
    tela.getContext("2d")!.drawImage(imagem, 0, 0, tela.width, tela.height);
    return await new Promise<Blob | null>(resolver => tela.toBlob(resolver, "image/jpeg", 0.8)) ?? arquivo;
  } catch { return arquivo; }
}

export function ReciboRescisao() {
  const token = useRef(""), sessao = useRef("");
  const [estado, setEstado] = useState<"carregando" | "recusado" | "identificar" | "codigo" | "documentos" | "confirmado">("carregando");
  const [recibo, setRecibo] = useState<Recibo | null>(null), [mensagem, setMensagem] = useState(""), [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(false);
  const [cpf, setCpf] = useState(""), [codigo, setCodigo] = useState(""), [emailMascarado, setEmailMascarado] = useState("");
  const [abertos, setAbertos] = useState<string[]>([]), [leu, setLeu] = useState(false), [aceite, setAceite] = useState(false);
  const [selfie, setSelfie] = useState<Blob | null>(null), [local, setLocal] = useState<Local | null>(null), [ausencia, setAusencia] = useState({ selfie: "", local: "" });
  const [faltas, setFaltas] = useState<string[]>([]), [final, setFinal] = useState<{ reciboHash: string; assinadoEm: string } | null>(null);

  const chamar = useCallback(async (campos: Record<string, string | Blob>) => {
    const corpo = new FormData(); Object.entries(campos).forEach(([k, v]) => corpo.set(k, v));
    const resposta = await fetch("/api/rh/rescisao-publica", { method: "POST", body: corpo, headers: { "x-rh-link": token.current, ...(sessao.current ? { "x-rh-sessao": sessao.current } : {}) }, cache: "no-store", referrerPolicy: "no-referrer" });
    if (resposta.status === 410) { const json = await resposta.json().catch(() => ({})); setMensagem(json.erro ?? "Este link não abre mais. Peça um novo ao RH."); setEstado("recusado"); }
    return resposta;
  }, []);
  const carregar = useCallback(async () => {
    const resposta = await chamar({ acao: "ler" }), json = await resposta.clone().json().catch(() => ({})) as { recibo?: Recibo; erro?: string };
    if (!json.recibo) { if (resposta.status !== 410) { setMensagem(json.erro ?? "Este link não abre mais. Peça um novo ao RH."); setEstado("recusado"); } return; }
    setRecibo(json.recibo);
    if (json.recibo.assinadoEm) { setFinal({ reciboHash: json.recibo.reciboHash, assinadoEm: json.recibo.assinadoEm }); setEstado("confirmado"); }
    else setEstado(json.recibo.verificado ? "documentos" : "identificar");
  }, [chamar]);

  useEffect(() => {
    token.current = window.location.hash.slice(1);
    // Tira o link da barra de endereço: ele continua só na memória desta página.
    window.history.replaceState(null, "", window.location.pathname);
    void (async () => { await carregar(); })();
  }, [carregar]);

  async function executar(acao: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(true); setErro(""); setFaltas([]);
    try { await acao(); } catch { setErro("Não foi possível concluir agora. Confira a internet e tente de novo."); } finally { setOcupado(false); }
  }
  const pedirCodigo = () => executar(async () => {
    const resposta = await chamar({ acao: "codigo", cpf }), json = await resposta.json().catch(() => ({})) as { erro?: string; emailMascarado?: string };
    if (!resposta.ok) { if (resposta.status !== 410) setErro(json.erro ?? "Não foi possível enviar o código."); return; }
    setEmailMascarado(json.emailMascarado ?? ""); setCodigo(""); setEstado("codigo");
  });
  const verificar = () => executar(async () => {
    const resposta = await chamar({ acao: "verificar", codigo }), json = await resposta.json().catch(() => ({})) as { erro?: string; sessao?: string };
    if (!resposta.ok || !json.sessao) { if (resposta.status !== 410) setErro(json.erro ?? "Código incorreto."); return; }
    sessao.current = json.sessao; await carregar();
  });
  const abrirDocumento = (chave: string) => executar(async () => {
    const resposta = await chamar({ acao: "documento", chave });
    if (!resposta.ok) { setErro("Não foi possível abrir o documento. Confirme o código de novo."); return; }
    const url = URL.createObjectURL(await resposta.blob()), link = document.createElement("a");
    link.href = url; link.target = "_blank"; link.rel = "noreferrer"; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setAbertos(lista => lista.includes(chave) ? lista : [...lista, chave]);
  });
  const pedirLocal = () => {
    if (!("geolocation" in navigator)) { setAusencia(a => ({ ...a, local: "sem-suporte" })); return; }
    setOcupado(true);
    navigator.geolocation.getCurrentPosition(
      p => { setLocal({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: p.coords.accuracy }); setAusencia(a => ({ ...a, local: "" })); setOcupado(false); },
      e => { setAusencia(a => ({ ...a, local: e.code === e.PERMISSION_DENIED ? "negada" : e.code === e.TIMEOUT ? "demorou" : "indisponivel" })); setOcupado(false); },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 });
  };
  const confirmar = () => executar(async () => {
    const campos: Record<string, string | Blob> = { acao: "confirmar", aceite: aceite ? "sim" : "nao", leu: leu ? "sim" : "nao", ausenciaSelfie: selfie ? "" : ausencia.selfie, ausenciaLocal: local ? "" : ausencia.local };
    if (selfie) campos.selfie = selfie;
    if (local) { campos.lat = String(local.lat); campos.lng = String(local.lng); campos.precisao = String(local.precisao); }
    const resposta = await chamar(campos), json = await resposta.json().catch(() => ({})) as { erro?: string; bloqueios?: { mensagem: string }[]; reciboHash?: string; assinadoEm?: string };
    if (json.bloqueios) { setFaltas(json.bloqueios.map(b => b.mensagem)); return; }
    if (!resposta.ok || !json.reciboHash) { if (resposta.status !== 410) setErro(json.erro ?? "Não foi possível confirmar."); return; }
    setFinal({ reciboHash: json.reciboHash, assinadoEm: json.assinadoEm! }); setEstado("confirmado");
  });

  if (estado === "carregando") return <Card className={cartao}><CardContent className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Abrindo seus documentos...</CardContent></Card>;
  if (estado === "recusado") return <Card className={cartao}><CardHeader className="items-center text-center"><LogoMark className="size-10" /><CardTitle>Link indisponível</CardTitle><CardDescription>{mensagem}</CardDescription></CardHeader></Card>;
  if (estado === "confirmado" && final) return <Card className={cartao}><CardHeader className="items-center text-center"><CheckCircle2 className="size-10 text-success" /><CardTitle>Recebimento confirmado</CardTitle>
    <CardDescription>Registrado em {dataHora(final.assinadoEm)}. Você já pode fechar esta página.</CardDescription></CardHeader>
    <CardContent><p className="text-xs text-muted-foreground">Código do recibo</p><p className="break-all font-mono text-xs">{final.reciboHash}</p></CardContent></Card>;

  const alerta = erro && <p role="alert" className="rounded-xl border border-destructive bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>;
  return <Card className={cartao}>
    <CardHeader className="gap-2">
      <div className="flex items-center gap-2 text-sm font-medium"><LogoMark className="size-8" />Grazing Table &amp; Co · Rescisão</div>
      <CardTitle>Olá, {recibo?.primeiroNome}.</CardTitle>
      <CardDescription>{estado === "documentos" ? "Abra os documentos, leia a declaração e confirme o recebimento." : "Para ver os documentos da sua rescisão, confirme que é você."}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {estado === "identificar" && <form className="space-y-4" onSubmit={e => { e.preventDefault(); void pedirCodigo(); }}>
        <div className="space-y-1.5"><Label htmlFor="rescisao-cpf">Seu CPF</Label><Input id="rescisao-cpf" inputMode="numeric" autoComplete="off" maxLength={14} required value={cpf} onChange={e => setCpf(formatarCpfCnpj(e.target.value.replace(/\D/g, "").slice(0, 11)))} /></div>
        {alerta}
        <Button type="submit" className="w-full" disabled={ocupado || cpf.replace(/\D/g, "").length !== 11}>{ocupado ? "Enviando..." : "Enviar código por e-mail"}</Button>
      </form>}

      {estado === "codigo" && <form className="space-y-4" onSubmit={e => { e.preventDefault(); void verificar(); }}>
        <p className="text-sm text-muted-foreground">Enviamos um código de 6 dígitos para {emailMascarado}. Ele vale por 15 minutos.</p>
        <div className="space-y-1.5"><Label htmlFor="rescisao-codigo">Código</Label><Input id="rescisao-codigo" restricao="inteiro" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={codigo} onChange={e => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))} /></div>
        {alerta}
        <Button type="submit" className="w-full" disabled={ocupado || codigo.length !== 6}>{ocupado ? "Conferindo..." : "Confirmar código"}</Button>
        <Button type="button" variant="outline" className="w-full" disabled={ocupado} onClick={() => { setErro(""); setEstado("identificar"); }}>Pedir outro código</Button>
      </form>}

      {estado === "documentos" && recibo && <>
        <section className="space-y-2" aria-label="Documentos">
          <h2 className="text-sm font-semibold">Seus documentos</h2>
          <ul className="space-y-2">{recibo.documentos.map(d => <li key={d.chave} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
            <span className="flex min-w-0 items-center gap-2"><FileText className="size-4 shrink-0 text-muted-foreground" /><span className="break-words">{d.nome}</span></span>
            <Button variant="outline" size="sm" disabled={ocupado} onClick={() => abrirDocumento(d.chave)}>{abertos.includes(d.chave) ? "Abrir de novo" : "Abrir"}</Button>
          </li>)}</ul>
        </section>
        <section className="space-y-2" aria-label="Declaração">
          <h2 className="text-sm font-semibold">Declaração de recebimento</h2>
          <div tabIndex={0} role="group" aria-label="Texto da declaração: role até o fim" className="max-h-40 space-y-3 overflow-y-auto rounded-xl border p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" onScroll={e => { const c = e.currentTarget; if (c.scrollTop + c.clientHeight >= c.scrollHeight - 8) setLeu(true); }} ref={c => { if (c && c.scrollHeight <= c.clientHeight + 8 && !leu) setLeu(true); }}>
            <p>{recibo.textoAceite}</p>
            <p>Para registrar que foi você quem recebeu, guardamos: seu CPF e o código confirmado, a data e a hora, uma selfie e a localização do aparelho neste momento. Esses dados ficam com o RH junto do recibo e servem só como prova da entrega.</p>
            <p>Se você não concorda com algum valor, confirme o recebimento mesmo assim e procure o RH ou o sindicato: esta confirmação não é quitação nem concordância.</p>
            <p>Documentos entregues: {recibo.documentos.map(d => d.nome).join(", ")}.</p>
          </div>
          {!leu && <p className="text-xs text-muted-foreground">Role o texto até o fim para liberar a confirmação.</p>}
        </section>
        <section className="space-y-3" aria-label="Selfie e localização">
          <h2 className="text-sm font-semibold">Selfie e localização</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className={buttonVariants({ variant: "outline", size: "sm", className: "relative overflow-hidden" })}><Camera className="size-4" />{selfie ? "Tirar outra selfie" : "Tirar selfie"}
              <Input type="file" className="sr-only" aria-label="Selfie" accept="image/jpeg,image/png,image/webp" capture="user" disabled={ocupado} onChange={e => { const arquivo = e.target.files?.[0]; e.target.value = ""; if (arquivo) void prepararSelfie(arquivo).then(b => { setSelfie(b); setAusencia(a => ({ ...a, selfie: "" })); }); }} /></label>
            {selfie && <span className="text-sm text-success">Selfie pronta</span>}
            <Button variant="outline" size="sm" disabled={ocupado} onClick={pedirLocal}><MapPin className="size-4" />{local ? "Atualizar localização" : "Compartilhar localização"}</Button>
            {local && <span className="text-sm text-success">Localização pronta</span>}
          </div>
          {!selfie && recibo.aceitaAusencia.selfie && <div className="space-y-1.5"><Label htmlFor="rescisao-sem-selfie">Não consegue tirar a selfie? Diga o motivo</Label><SelecaoFormulario id="rescisao-sem-selfie" value={ausencia.selfie} onValueChange={v => setAusencia({ ...ausencia, selfie: v })}><option value="">Vou tirar a selfie</option>{MOTIVOS.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</SelecaoFormulario></div>}
          {!local && recibo.aceitaAusencia.local && <div className="space-y-1.5"><Label htmlFor="rescisao-sem-local">Não consegue compartilhar a localização? Diga o motivo</Label><SelecaoFormulario id="rescisao-sem-local" value={ausencia.local} onValueChange={v => setAusencia({ ...ausencia, local: v })}><option value="">Vou compartilhar a localização</option>{MOTIVOS.map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</SelecaoFormulario></div>}
        </section>
        <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={aceite} disabled={!leu} onCheckedChange={marcado => setAceite(marcado === true)} />Li a declaração e confirmo que recebi os documentos listados.</label>
        {faltas.length > 0 && <div role="alert" className="rounded-xl border border-warning/40 bg-warning-bg p-3 text-sm text-warning"><p className="font-medium">Falta para confirmar:</p><ul className="list-disc pl-5">{faltas.map(f => <li key={f}>{f}</li>)}</ul></div>}
        {alerta}
        <Button variant="entrada" className="w-full" disabled={ocupado || !aceite || !leu} onClick={confirmar}>{ocupado ? "Aguarde..." : "Confirmar recebimento"}</Button>
      </>}
    </CardContent>
  </Card>;
}
