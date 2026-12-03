"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SelecaoFormulario } from "@/components/ui/select";
import { CampoBusca } from "@/components/campo-busca";
import { ETAPAS, ROTULO_ETAPA, ROTULO_TIPO, TIPOS_DESLIGAMENTO, type SituacaoPrazo } from "@/lib/rh/desligamento-rotulos";
import type { DesligamentoQuadro } from "@/lib/rh/desligamentos";
import { abrirDesligamentoAction } from "../actions";
import { Aviso, CabecalhoRh, Campo, Check, EditorRh, QuadroRh, Texto, Vazio, dataBr, type CartaoQuadro, type VarianteEtiqueta } from "../componentes";

// Consumidor de referência: quadro de Admissões (mesmo QuadroRh, busca e editor em diálogo).
const normalizar = (v: string) => v.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "");
export function etiquetaDoPrazo(prazo: string | null, situacao: SituacaoPrazo, dias: number | null): { texto: string; variante: VarianteEtiqueta } | null {
  if (!prazo || situacao === "SEM_DATA") return null;
  if (situacao === "VENCIDO") return { texto: `Prazo vencido em ${dataBr(prazo)}`, variante: "destructive" };
  if (situacao === "HOJE") return { texto: "Pagamento vence hoje", variante: "destructive" };
  return { texto: `Pagar até ${dataBr(prazo)}${situacao === "URGENTE" ? ` (${dias === 1 ? "falta 1 dia" : `faltam ${dias} dias`})` : ""}`, variante: situacao === "URGENTE" ? "warning" : "secondary" };
}
type Novo = { colaboradorId: string; tipo: string; motivo: string; excecao: boolean; ate: string; motivoExcecao: string };

export function DesligamentosRh({ desligamentos, colaboradores, adicionar, hoje }: { desligamentos: DesligamentoQuadro[]; colaboradores: { id: string; nome: string; cargo: string }[]; adicionar: boolean; hoje: string }) {
  const router = useRouter(), [busca, setBusca] = useState(""), [novo, setNovo] = useState<Novo | null>(null);
  const colunas = useMemo(() => {
    const termo = normalizar(busca.trim()), visiveis = desligamentos.filter(d => d.etapa !== "CANCELADO" && normalizar(`${d.nome} ${d.cargo} ${d.tipo}`).includes(termo));
    return ETAPAS.map(etapa => ({ id: etapa, titulo: ROTULO_ETAPA[etapa], cartoes: visiveis.filter(d => d.etapa === etapa).map((d): CartaoQuadro => { const prazo = etiquetaDoPrazo(d.prazo, d.situacao, d.diasRestantes);
      return { id: d.id, href: `/rh/desligamentos/${d.id}`, titulo: d.nome, subtitulo: [d.cargo, d.tipo].filter(Boolean).join(" · "),
        etiquetas: [...(prazo ? [prazo] : []), ...(etapa === "CONCLUIDO" ? [] : [{ texto: d.faltam ? (d.faltam === 1 ? "Falta 1 item" : `Faltam ${d.faltam} itens`) : "Pronto para avançar", variante: (d.faltam ? "outline" : "success") as VarianteEtiqueta }]), ...(d.reciboAssinado ? [{ texto: "Recibo assinado", variante: "success" as VarianteEtiqueta }] : [])] }; }) }));
  }, [desligamentos, busca]);
  const cancelados = desligamentos.filter(d => d.etapa === "CANCELADO").length;

  return <div className="space-y-6">
    <CabecalhoRh titulo="Desligamentos" descricao="Do aviso ao pagamento, com os documentos do contador e o recibo de entrega. O sistema organiza e prova; não calcula verbas.">
      {adicionar && <Button disabled={!colaboradores.length} title={colaboradores.length ? undefined : "Nenhum colaborador na equipe"} onClick={() => setNovo({ colaboradorId: colaboradores[0]?.id ?? "", tipo: "PEDIDO_DEMISSAO", motivo: "", excecao: false, ate: "", motivoExcecao: "" })}><Plus className="size-4" />Novo desligamento</Button>}
    </CabecalhoRh>
    <div className="flex flex-wrap items-center gap-2"><CampoBusca value={busca} onChange={setBusca} placeholder="Buscar por nome, cargo ou tipo..." aria-label="Buscar desligamentos" /></div>
    {!desligamentos.length ? <Vazio>Nenhum desligamento registrado.</Vazio> : <QuadroRh nome="Desligamentos por etapa" colunas={colunas} />}
    {cancelados > 0 && <p className="text-xs text-muted-foreground">{cancelados === 1 ? "1 processo cancelado não aparece no quadro." : `${cancelados} processos cancelados não aparecem no quadro.`}</p>}

    {novo && <EditorRh titulo="Novo desligamento" descricao="O colaborador passa para “Em desligamento” e o acesso ao HUB é cortado na hora, salvo exceção registrada." varianteSalvar="saida" fechar={() => setNovo(null)} salvar={async () => {
      const r = await abrirDesligamentoAction({ colaboradorId: novo.colaboradorId, tipo: novo.tipo, motivo: novo.motivo, excecaoAcesso: novo.excecao ? { ate: novo.ate, motivo: novo.motivoExcecao } : null });
      if ("erro" in r) return { erro: r.erro };
      router.push(`/rh/desligamentos/${r.id}`); return {};
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="Colaborador"><SelecaoFormulario required value={novo.colaboradorId} onValueChange={colaboradorId => setNovo({ ...novo, colaboradorId })}>{colaboradores.map(c => <option key={c.id} value={c.id}>{c.nome}{c.cargo ? ` · ${c.cargo}` : ""}</option>)}</SelecaoFormulario></Campo>
        <Campo nome="Tipo de desligamento"><SelecaoFormulario required value={novo.tipo} onValueChange={tipo => setNovo({ ...novo, tipo })}>{TIPOS_DESLIGAMENTO.map(t => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}</SelecaoFormulario></Campo>
      </div>
      <Campo nome="Observação interna"><Textarea maxLength={500} value={novo.motivo} onChange={e => setNovo({ ...novo, motivo: e.target.value })} /></Campo>
      <Check checked={novo.excecao} onChange={e => setNovo({ ...novo, excecao: e.target.checked })}>Manter o acesso ao HUB por um período (exceção)</Check>
      {novo.excecao ? <div className="grid gap-4 sm:grid-cols-2">
        <Texto nome="Manter acesso até" type="date" required min={hoje} value={novo.ate} onChange={e => setNovo({ ...novo, ate: e.target.value })} />
        <Texto nome="Motivo da exceção" required minLength={10} maxLength={240} value={novo.motivoExcecao} onChange={e => setNovo({ ...novo, motivoExcecao: e.target.value })} />
      </div> : <Aviso>Se o colaborador tem conta no HUB, ela é desativada ao salvar. Conta de administrador não é desativada sozinha: revogue em Usuários &amp; Permissões.</Aviso>}
    </EditorRh>}
  </div>;
}
