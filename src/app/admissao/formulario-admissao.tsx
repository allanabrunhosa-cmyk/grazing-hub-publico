"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LogoMark } from "@/components/logo";
import { BotaoRemoverItem } from "@/components/remover-item";
import { CamposCandidato, type SecaoCandidato } from "@/components/rh/campos-candidato";
import { ROTULO_DOC, camposFaltantesDoEnvio, type DadosCandidato, type Pendencia, type TipoDocAdmissao } from "@/lib/rh/admissao-dominio";

type Admissao = { nome: string; cargo: string; dataAdmissao: string; expiraEm: string; dados: DadosCandidato; arquivos: { id: string; tipo: string }[]; exigirTitulo: boolean };
const ETAPAS: { id: string; titulo: string; secoes: SecaoCandidato[]; chaves: string[] }[] = [
  { id: "dados", titulo: "Dados", secoes: ["dados"], chaves: ["cpf", "dataNascimento", "pis"] },
  { id: "endereco", titulo: "Endereço", secoes: ["endereco"], chaves: ["endereco"] },
  { id: "documentos", titulo: "Documentos", secoes: ["identidade"], chaves: ["identidade", "fotoCpf", "titulo", "ctps", "comprovante"] },
  { id: "banco", titulo: "Banco/PIX", secoes: ["banco"], chaves: ["banco"] },
  { id: "emergencia", titulo: "Emergência", secoes: ["emergencia"], chaves: ["emergencia"] },
  { id: "revisao", titulo: "Revisão", secoes: [], chaves: [] },
];

/** Comprime a foto no navegador antes de enviar; PDF segue como está. */
async function prepararArquivo(arquivo: File): Promise<Blob> {
  if (!arquivo.type.startsWith("image/")) return arquivo;
  try {
    const imagem = await createImageBitmap(arquivo), escala = Math.min(1, 2000 / Math.max(imagem.width, imagem.height));
    const tela = document.createElement("canvas"); tela.width = Math.round(imagem.width * escala); tela.height = Math.round(imagem.height * escala);
    tela.getContext("2d")!.drawImage(imagem, 0, 0, tela.width, tela.height);
    const comprimida = await new Promise<Blob | null>(resolver => tela.toBlob(resolver, "image/jpeg", 0.82));
    return comprimida && comprimida.size < arquivo.size ? comprimida : arquivo;
  } catch { return arquivo; }
}

export function FormularioAdmissao() {
  const token = useRef("");
  const [estado, setEstado] = useState<"carregando" | "aberto" | "enviado" | "recusado">("carregando");
  const [mensagem, setMensagem] = useState(""), [erro, setErro] = useState("");
  const [admissao, setAdmissao] = useState<Admissao | null>(null), [dados, setDados] = useState<DadosCandidato>({});
  const [arquivos, setArquivos] = useState<{ id: string; tipo: string }[]>([]);
  const [etapa, setEtapa] = useState(0), [salvoEm, setSalvoEm] = useState(""), [ocupado, setOcupado] = useState("");
  const [faltas, setFaltas] = useState<Pendencia[]>([]);
  const pendente = useRef<DadosCandidato | null>(null), relogio = useRef<ReturnType<typeof setTimeout> | null>(null);

  const chamar = useCallback(async (campos: Record<string, string | Blob>) => {
    const corpo = new FormData(); Object.entries(campos).forEach(([k, v]) => corpo.set(k, v));
    const resposta = await fetch("/api/rh/admissao-publica", { method: "POST", body: corpo, headers: { "x-rh-link": token.current }, cache: "no-store", referrerPolicy: "no-referrer" });
    const json = await resposta.json().catch(() => ({ erro: "Não foi possível salvar agora. Tente de novo em instantes." }));
    if (resposta.status === 410) { setMensagem(json.erro); setEstado("recusado"); }
    return { status: resposta.status, json: json as { erro?: string; id?: string; admissao?: Admissao; camposFaltantes?: Pendencia[] } };
  }, []);

  useEffect(() => {
    token.current = window.location.hash.slice(1);
    // Tira o link da barra de endereço: ele continua só na memória desta página.
    window.history.replaceState(null, "", window.location.pathname);
    void (async () => {
      const { json } = await chamar({ acao: "ler" });
      if (json.admissao) { setAdmissao(json.admissao); setDados(json.admissao.dados); setArquivos(json.admissao.arquivos); setEstado("aberto"); }
      else { setMensagem(json.erro ?? "Este link não está mais válido. Peça um novo ao RH."); setEstado("recusado"); }
    })();
  }, [chamar]);

  const salvarAgora = useCallback(async () => {
    if (relogio.current) { clearTimeout(relogio.current); relogio.current = null; }
    const campos = pendente.current; if (!campos) return true;
    pendente.current = null;
    const { status, json } = await chamar({ acao: "rascunho", campos: JSON.stringify(campos) });
    if (status === 200) { setErro(""); setSalvoEm(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })); return true; }
    pendente.current ??= campos; setErro(json.erro ?? "Não foi possível salvar."); return false;
  }, [chamar]);
  // Salvamento automático a cada 2 segundos de pausa na digitação.
  function mudar(novos: DadosCandidato) { setDados(novos); pendente.current = novos; if (relogio.current) clearTimeout(relogio.current); relogio.current = setTimeout(() => void salvarAgora(), 2000); }

  async function anexar(tipo: TipoDocAdmissao, arquivo: File) {
    setOcupado(tipo); setErro("");
    try { const { status, json } = await chamar({ acao: "arquivo", tipo, arquivo: await prepararArquivo(arquivo) }); if (status === 200 && json.id) setArquivos(a => [...a, { id: json.id!, tipo }]); else setErro(json.erro ?? "Não foi possível enviar a foto."); }
    catch { setErro("Não foi possível enviar a foto. Confira a conexão e tente de novo."); }
    finally { setOcupado(""); }
  }
  async function remover(id: string) { setOcupado(id); const { status, json } = await chamar({ acao: "remover", arquivoId: id }); if (status === 200) setArquivos(a => a.filter(x => x.id !== id)); else setErro(json.erro ?? "Não foi possível remover."); setOcupado(""); }

  if (estado === "carregando") return <Card className="vidro-painel w-full max-w-xl"><CardContent className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Abrindo sua admissão...</CardContent></Card>;
  if (estado === "recusado") return <Card className="vidro-painel w-full max-w-xl"><CardHeader className="items-center text-center"><LogoMark className="size-10" /><CardTitle>Link indisponível</CardTitle><CardDescription>{mensagem}</CardDescription></CardHeader></Card>;
  if (estado === "enviado" || !admissao) return <Card className="vidro-painel w-full max-w-xl"><CardHeader className="items-center text-center"><CheckCircle2 className="size-10 text-success" /><CardTitle>Cadastro enviado</CardTitle><CardDescription>Recebemos seus dados e documentos. O RH confere tudo e fala com você sobre os próximos passos. Você já pode fechar esta página.</CardDescription></CardHeader></Card>;

  const contagem = Object.fromEntries(Object.entries(arquivos.reduce<Record<string, number>>((s, x) => ({ ...s, [x.tipo]: (s[x.tipo] ?? 0) + 1 }), {})));
  const todasFaltas = camposFaltantesDoEnvio(dados, contagem, admissao.exigirTitulo);
  const atual = ETAPAS[etapa], faltasDaEtapa = todasFaltas.filter(p => atual.chaves.includes(p.chave)), ultima = etapa === ETAPAS.length - 1;
  const tipo = dados.tipoIdentidade ?? "RG_ANTIGO";
  const fotos: TipoDocAdmissao[] = [...(tipo === "CNH" ? ["cnh"] : tipo === "RG_ANTIGO" ? ["rg", "cpf"] : ["rg"]) as TipoDocAdmissao[], "ctps", "comprovante", ...(admissao.exigirTitulo ? ["tituloEleitor" as const] : [])];

  async function avancar() {
    setFaltas([]);
    if (faltasDaEtapa.length) { setFaltas(faltasDaEtapa); return; }
    if (!await salvarAgora()) return;
    if (!ultima) { setEtapa(etapa + 1); window.scrollTo({ top: 0 }); return; }
    setOcupado("enviar");
    const { status, json } = await chamar({ acao: "enviar" });
    setOcupado("");
    if (status === 200) setEstado("enviado"); else if (json.camposFaltantes) setFaltas(json.camposFaltantes); else setErro(json.erro ?? "Não foi possível enviar.");
  }

  return <Card className="vidro-painel w-full max-w-xl">
    <CardHeader className="gap-2">
      <div className="flex items-center gap-2 text-sm font-medium"><LogoMark className="size-8" />Grazing Table &amp; Co · Admissão</div>
      <CardTitle className="text-xl">Olá, {admissao.nome}! Vamos completar sua admissão.</CardTitle>
      <CardDescription>{admissao.cargo} · início em {admissao.dataAdmissao.split("-").reverse().join("/")}. O link vale até {new Date(admissao.expiraEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.</CardDescription>
      <ol aria-label="Etapas" className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{ETAPAS.map((e, i) => <li key={e.id} aria-current={i === etapa ? "step" : undefined} className={i === etapa ? "font-semibold text-primary" : i < etapa ? "text-foreground" : "text-muted-foreground"}>{i + 1}. {e.titulo}</li>)}</ol>
      <p role="status" className="min-h-4 text-xs text-muted-foreground">{salvoEm ? `Salvo automaticamente às ${salvoEm}` : "Seu preenchimento é salvo automaticamente."}</p>
    </CardHeader>
    <CardContent className="space-y-5">
      {atual.secoes.length > 0 && <CamposCandidato dados={dados} mudar={mudar} secoes={atual.secoes} exigirTitulo={admissao.exigirTitulo} />}
      {atual.id === "documentos" && <ul className="space-y-3">{fotos.map(t => { const enviados = arquivos.filter(x => x.tipo === t); return <li key={t} className="space-y-2 rounded-[var(--ds-cartao-raio)] border bg-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="flex min-w-0 items-center gap-2 text-sm font-medium">{enviados.length > 0 && <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-success" />}{ROTULO_DOC[t]}{enviados.length > 0 && <span className="text-xs font-normal text-muted-foreground">· {enviados.length === 1 ? "foto enviada" : `${enviados.length} fotos enviadas`}</span>}</p>
          <label className={buttonVariants({ variant: "outline", size: "sm", className: "relative overflow-hidden" })}>{ocupado === t ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}{enviados.length ? "Enviar outra" : "Tirar foto"}<Input type="file" className="sr-only" aria-label={`Foto de ${ROTULO_DOC[t]}`} accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" disabled={!!ocupado} onChange={e => { const arquivo = e.target.files?.[0]; e.target.value = ""; if (arquivo) void anexar(t, arquivo); }} /></label></div>
        {enviados.map((x, i) => <div key={x.id} className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>Arquivo {i + 1}</span><BotaoRemoverItem discreto nome={`Remover arquivo ${i + 1} de ${ROTULO_DOC[t]}`} disabled={!!ocupado} onClick={() => void remover(x.id)} /></div>)}
      </li>; })}</ul>}
      {atual.id === "revisao" && (todasFaltas.length === 0 ? <p className="flex items-start gap-2 text-sm"><CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />Tudo preenchido. Confira os dados nas etapas anteriores e toque em Enviar. Depois do envio, o link deixa de aceitar alterações.</p>
        : <div className="space-y-2 text-sm"><p>Ainda falta:</p><ul className="list-disc space-y-1 pl-5">{todasFaltas.map(p => <li key={p.chave}>{p.texto}</li>)}</ul></div>)}
      {faltas.length > 0 && <p role="alert" className="rounded-xl border border-warning/40 bg-warning-bg p-3 text-sm text-warning">{faltas.length === 1 ? "Falta 1 campo" : `Faltam ${faltas.length} campos`}: {faltas.map(p => p.texto).join("; ")}.</p>}
      {erro && <p role="alert" className="rounded-xl border border-destructive bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}
      <div className="flex justify-between gap-2 border-t pt-4">
        <Button variant="outline" disabled={etapa === 0 || !!ocupado} onClick={() => { setFaltas([]); setEtapa(etapa - 1); }}>Voltar</Button>
        <Button variant={ultima ? "entrada" : "default"} disabled={!!ocupado || (ultima && todasFaltas.length > 0)} onClick={() => void avancar()}>{ocupado === "enviar" ? "Enviando..." : ultima ? "Enviar cadastro" : "Continuar"}</Button>
      </div>
    </CardContent>
  </Card>;
}
