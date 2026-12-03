"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CampoBusca } from "@/components/campo-busca";
import { formatarCpfCnpj } from "@/lib/documento-brasileiro";
import type { AdmissaoQuadro, ColunaAdmissao } from "@/lib/rh/admissoes";
import type { CargoRh } from "@/lib/rh/colaboradores";
import { abrirAdmissaoAction } from "../actions";
import { Aviso, CabecalhoRh, Check, EditorRh, QuadroRh, Texto, Vazio, dataBr, type CartaoQuadro } from "../componentes";
import { CamposVaga, centavosDaVaga, vagaVazia, type Vaga } from "./campos-vaga";

const COLUNAS: [ColunaAdmissao, string][] = [["AGUARDANDO", "Aguardando cadastro"], ["DOCUMENTOS", "Documentos recebidos"], ["ASSINATURA", "Contrato para assinar"], ["PRONTA", "Prontas para concluir"], ["CONCLUIDA", "Concluídas"]];
export type LinkEntregue = { link: { url: string | null; caminho: string; expiraEm: string } | null; emailEnviado: boolean; avisoEmail: string };

/** O link aparece uma única vez: o HUB guarda só o hash. */
export function LinkGerado({ entrega, fechar }: { entrega: LinkEntregue; fechar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const url = entrega.link ? entrega.link.url ?? `${window.location.origin}${entrega.link.caminho}` : "";
  return <Dialog open onOpenChange={aberto => { if (!aberto) fechar(); }}><DialogContent className="sm:max-w-xl">
    <DialogHeader><DialogTitle>Link do candidato</DialogTitle><DialogDescription>Válido por 7 dias. Ele não será mostrado de novo: copie agora ou gere outro depois em Reenviar link.</DialogDescription></DialogHeader>
    <div className="flex min-w-0 items-center gap-2"><Input readOnly aria-label="Link da admissão" value={url} onFocus={e => e.target.select()} /><Button variant="outline" onClick={async () => { await navigator.clipboard.writeText(url); setCopiado(true); }}><Copy className="size-4" />{copiado ? "Copiado" : "Copiar"}</Button></div>
    {entrega.emailEnviado ? <Aviso tom="sucesso">E-mail enviado ao candidato com o link.</Aviso> : entrega.avisoEmail && <Aviso>{entrega.avisoEmail}</Aviso>}
    <DialogFooter><Button onClick={fechar}>Concluir</Button></DialogFooter>
  </DialogContent></Dialog>;
}

export function AdmissoesRh({ admissoes, cargos, adicionar, hoje }: { admissoes: AdmissaoQuadro[]; cargos: CargoRh[]; adicionar: boolean; hoje: string }) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [nova, setNova] = useState<{ nome: string; celular: string; email: string; cpf: string; gerarLink: boolean; vaga: Vaga } | null>(null);
  const [entrega, setEntrega] = useState<(LinkEntregue & { id: string }) | null>(null);
  const colunas = useMemo(() => {
    const normalizar = (v: string) => v.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, ""), termo = normalizar(busca.trim());
    const visiveis = admissoes.filter(a => normalizar(`${a.nome} ${a.cargo}`).includes(termo));
    return COLUNAS.map(([id, titulo]) => ({ id, titulo, cartoes: visiveis.filter(a => a.coluna === id).map((a): CartaoQuadro => {
      const diasLink = a.linkExpiraEm ? Math.ceil((Date.parse(a.linkExpiraEm) - Date.now()) / 86_400_000) : null;
      const etiquetas: CartaoQuadro["etiquetas"] = [];
      if (a.coluna === "CONCLUIDA") etiquetas.push({ texto: "Concluída", variante: "success" });
      else if (a.coluna === "PRONTA") etiquetas.push({ texto: "Sem pendências", variante: "success" });
      else etiquetas.push({ texto: a.pendencias === 1 ? "Falta 1 item" : `Faltam ${a.pendencias} itens`, variante: "warning" });
      if (a.coluna === "AGUARDANDO") etiquetas.push(diasLink === null ? { texto: a.preenchidoPeloRh ? "Preenchimento pelo RH" : "Sem link ativo", variante: "outline" } : diasLink <= 0 ? { texto: "Link vencido", variante: "destructive" } : { texto: diasLink === 1 ? "Link vence em 1 dia" : `Link vence em ${diasLink} dias`, variante: diasLink <= 2 ? "warning" : "secondary" });
      if (a.coluna !== "CONCLUIDA" && a.dataAdmissao < hoje) etiquetas.push({ texto: "Início já passou", variante: "destructive" });
      return { id: a.id, href: `/rh/admissoes/${a.id}`, titulo: a.nome, subtitulo: a.cargo, linhas: [`Início ${dataBr(a.dataAdmissao)}`], etiquetas };
    }) }));
  }, [admissoes, busca, hoje]);

  return <div className="space-y-6">
    <CabecalhoRh titulo="Admissões" descricao="Do link enviado à conclusão, com o que ainda falta em cada uma.">{adicionar && <Button disabled={!cargos.length} title={cargos.length ? undefined : "Cadastre um cargo em Colaboradores antes"} onClick={() => setNova({ nome: "", celular: "", email: "", cpf: "", gerarLink: true, vaga: vagaVazia(cargos[0]?.id) })}><Plus className="size-4" />Nova admissão</Button>}</CabecalhoRh>
    <Card className="gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2"><CampoBusca value={busca} onChange={setBusca} placeholder="Buscar por nome ou cargo..." aria-label="Buscar admissões" /></div>
      {admissoes.length === 0 ? <Vazio>Nenhuma admissão em andamento.{!cargos.length && " Cadastre um cargo em Colaboradores para abrir a primeira."}</Vazio> : <QuadroRh nome="Admissões por etapa" colunas={colunas} />}
    </Card>

    {nova && <EditorRh titulo="Nova admissão" descricao="Dados da vaga e jornada confirmada. O candidato preenche o restante pelo link." fechar={() => setNova(null)} salvar={async () => {
      const r = await abrirAdmissaoAction({ nome: nova.nome, celular: nova.celular, email: nova.email, cpf: nova.cpf, cargoId: nova.vaga.cargoId, salarioCentavos: centavosDaVaga(nova.vaga), tipoContrato: nova.vaga.tipoContrato, dataAdmissao: nova.vaga.dataAdmissao, jornada: nova.vaga.jornada, gerarLink: nova.gerarLink });
      if ("erro" in r) return { erro: r.erro };
      if (r.link) setEntrega({ id: r.id, link: r.link, emailEnviado: r.emailEnviado, avisoEmail: r.avisoEmail }); else router.push(`/rh/admissoes/${r.id}`);
      return {};
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Texto nome="Nome completo" required maxLength={120} value={nova.nome} onChange={e => setNova({ ...nova, nome: e.target.value })} />
        <Texto nome="Celular com DDD" type="tel" required maxLength={16} value={nova.celular} onChange={e => setNova({ ...nova, celular: e.target.value })} />
        <Texto nome="E-mail (para enviar o link)" type="email" maxLength={160} value={nova.email} onChange={e => setNova({ ...nova, email: e.target.value })} />
        <Texto nome="CPF (opcional)" inputMode="numeric" maxLength={14} value={nova.cpf} onChange={e => setNova({ ...nova, cpf: formatarCpfCnpj(e.target.value.replace(/\D/g, "").slice(0, 11)) })} />
      </div>
      <CamposVaga vaga={nova.vaga} mudar={vaga => setNova({ ...nova, vaga })} cargos={cargos} />
      <Check checked={nova.gerarLink} onChange={e => setNova({ ...nova, gerarLink: e.target.checked })}>Gerar o link para o candidato preencher (desmarque para o RH preencher)</Check>
    </EditorRh>}
    {entrega && <LinkGerado entrega={entrega} fechar={() => { const id = entrega.id; setEntrega(null); router.push(`/rh/admissoes/${id}`); }} />}
  </div>;
}
