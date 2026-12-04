"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarraAcoes } from "@/components/padroes-operacionais";
import type { OrigemGeracao, SituacaoFeedChatgpt } from "@/lib/feeds/chatgpt/armazenamento";
import { gerarFeedChatgptAction } from "./actions";

const DATA_HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
const dataHora = (iso: string) => DATA_HORA.format(new Date(iso));
const tamanho = (bytes: number) => bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
const ORIGENS: Record<OrigemGeracao, string> = { agenda: "Agenda diária", manual: "Gerado manualmente", "primeira-leitura": "Primeira leitura do ChatGPT" };

type Props = { situacao: SituacaoFeedChatgpt | null; editar: boolean; endereco: string; wooConfigurado: boolean; protegido: boolean };

export function FeedChatgpt({ situacao, editar, endereco, wooConfigurado, protegido }: Props) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const trava = useRef(false);
  const geracao = situacao?.ultimaGeracao ?? null;
  const tentativa = situacao?.ultimaTentativa ?? null;
  const falhaRecente = tentativa && !tentativa.ok && (!geracao || Date.parse(tentativa.em) >= Date.parse(geracao.geradoEm)) ? tentativa : null;

  async function gerar() {
    if (trava.current) return;
    trava.current = true; setOcupado(true); setErro(""); setAviso("");
    try {
      const r = await gerarFeedChatgptAction();
      if ("erro" in r) setErro(r.erro ?? "Não foi possível gerar o feed.");
      else setAviso(`Feed gerado com ${r.incluidos} itens; ${r.excluidos} ficaram de fora.`);
      router.refresh();
    } catch { setErro("Resultado não confirmado. Atualize a página e confira a data da última geração antes de repetir."); }
    finally { trava.current = false; setOcupado(false); }
  }

  return <div className="space-y-5">
    <BarraAcoes titulo="Feed do ChatGPT" descricao="Catálogo publicado no site, no formato do ChatGPT Shopping. Atualiza sozinho todo dia a partir das 5h; depois de mudar produtos no site, use Gerar agora.">
      <Button variant="outline" nativeButton={false} role="link" render={<Link href="/vendas/canais" />}>Canais de venda</Button>
      {editar && <Button onClick={() => void gerar()} disabled={ocupado || !wooConfigurado}><RefreshCw />{ocupado ? "Gerando..." : "Gerar agora"}</Button>}
    </BarraAcoes>
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    {aviso && <p role="status" className="text-sm text-success">{aviso}</p>}

    <Card size="sm"><CardHeader><CardTitle>Endereço para o ChatGPT</CardTitle></CardHeader><CardContent className="space-y-3">
      <p className="min-w-0 break-all font-mono text-sm">{endereco}</p>
      <div className="flex flex-wrap gap-2">
        <Badge variant={protegido ? "success" : "warning"}>{protegido ? "Protegido por usuário e senha" : "Usuário e senha não configurados: o endereço responde 404"}</Badge>
        <Badge variant={wooConfigurado ? "success" : "warning"}>{wooConfigurado ? "Leitura do site configurada" : "WooCommerce não configurado no servidor"}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">Cadastre no ChatGPT em “Usar uma URL hospedada”. O usuário e a senha ficam nas variáveis FEED_CHATGPT_USUARIO e FEED_CHATGPT_SENHA do servidor do HUB.</p>
    </CardContent></Card>

    {falhaRecente && <div role="alert" className="rounded-[var(--ds-cartao-raio)] border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
      A tentativa de {dataHora(falhaRecente.em)} falhou: {falhaRecente.erro ?? "motivo não informado"}{geracao ? ` O ChatGPT continua recebendo o arquivo de ${dataHora(geracao.geradoEm)}.` : ""}
    </div>}

    <Card size="sm"><CardHeader><CardTitle>Última geração</CardTitle></CardHeader><CardContent>
      {!geracao ? <p className="text-sm text-muted-foreground">Ainda não gerado neste servidor. Depois de uma publicação, a agenda gera cerca de 1 minuto após a primeira visita ao HUB, e a primeira leitura do ChatGPT também gera na hora.</p>
        : <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <Dado rotulo="Gerado em" valor={dataHora(geracao.geradoEm)} apoio={geracao.origem === "manual" && geracao.autor ? `Por ${geracao.autor}` : ORIGENS[geracao.origem]} />
          <Dado rotulo="Itens no feed" valor={String(geracao.incluidos)} apoio={`${geracao.produtosSimples} produtos simples e ${geracao.variacoes} variações de ${geracao.grupos} produtos`} />
          <Dado rotulo="Ficaram de fora" valor={String(geracao.excluidos.length)} apoio={geracao.excluidos.length ? "Motivos na lista abaixo" : "Nenhum"} />
          <Dado rotulo="Arquivo" valor={tamanho(geracao.bytes)} apoio="products.jsonl.gz, UTF-8" />
        </dl>}
    </CardContent></Card>

    {geracao && <Card size="sm"><CardHeader><CardTitle>Ficaram de fora</CardTitle></CardHeader><CardContent>
      <Table><TableHeader><TableRow><TableHead>Produto</TableHead><TableHead>Motivo</TableHead><TableHead>ID no site</TableHead></TableRow></TableHeader><TableBody>
        {geracao.excluidos.map(e => <TableRow key={`${e.produtoId}-${e.id}`}><TableCell className="whitespace-normal">{e.nome}</TableCell><TableCell className="whitespace-normal">{e.motivo}</TableCell><TableCell className="tabular-nums">{e.id}</TableCell></TableRow>)}
        {!geracao.excluidos.length && <TableRow><TableCell colSpan={3}>Nenhum produto ficou de fora.</TableCell></TableRow>}
      </TableBody></Table>
    </CardContent></Card>}

    {geracao && geracao.amostra.length > 0 && <Card size="sm"><CardContent>
      <details>
        <summary className="cursor-pointer text-sm font-medium">Primeiras linhas do arquivo</summary>
        <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-[var(--ds-aba-raio)] bg-muted p-3 font-mono text-xs">{geracao.amostra.join("\n")}</pre>
      </details>
    </CardContent></Card>}
  </div>;
}

function Dado({ rotulo, valor, apoio }: { rotulo: string; valor: string; apoio: string }) {
  return <div className="min-w-0"><dt className="text-label uppercase text-muted-foreground">{rotulo}</dt><dd className="mt-1 text-title tabular-nums">{valor}</dd><dd className="text-sm text-muted-foreground">{apoio}</dd></div>;
}
