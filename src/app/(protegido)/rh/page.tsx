import Link from "next/link";
import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { KpiCard } from "@/components/kpi-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarraAcoes } from "@/components/padroes-operacionais";
import { consultarAdmissoes } from "@/lib/rh/admissoes";
import { resumoColaboradores } from "@/lib/rh/colaboradores";
import { resumoEscalas } from "@/lib/rh/escalas";
import { resumoDesligamentos } from "@/lib/rh/desligamentos";

/** Visão geral: só contagens e pendências das áreas que a pessoa pode ver. Sem dados pessoais. */
export default async function RhPage() {
  await exigirPermissao("rh");
  const [verColaboradores, verAdmissoes, verFolgas, verEscalas] = await Promise.all([podeAcessar("rh.colaboradores"), podeAcessar("rh.admissoes"), podeAcessar("rh.folgas"), podeAcessar("rh.escalas")]);
  const desligamentos = await podeAcessar("rh.desligamentos") ? await resumoDesligamentos() : null;
  const [resumo, admissoes, folgas] = await Promise.all([verColaboradores ? resumoColaboradores() : null, verAdmissoes ? consultarAdmissoes() : null, verFolgas ? resumoEscalas() : null]);
  const emAndamento = admissoes?.filter(a => a.coluna !== "CONCLUIDA") ?? [];
  const pendencias = emAndamento.filter(a => a.pendencias > 0).slice(0, 8);
  return <div className="space-y-6">
    <BarraAcoes titulo="Visão geral do RH" descricao="O que precisa de atenção na equipe hoje." />
    {!resumo && !admissoes && !folgas && !desligamentos ? <Card><CardContent><p className="text-sm text-muted-foreground">{verEscalas ? <>Seu perfil tem acesso às <Link href="/rh/escalas" className="font-medium text-primary hover:underline">Escalas</Link>. As outras áreas do RH dependem de permissão do administrador.</> : "Seu perfil tem acesso ao módulo, mas ainda não a uma área do RH. Peça ao administrador as permissões de Colaboradores, Admissões, Escalas ou Folgas."}</p></CardContent></Card> : <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {resumo && <KpiCard label="Colaboradores na equipe" value={resumo.ativos} />}
        {admissoes && <KpiCard label="Admissões em andamento" value={emAndamento.length} />}
        {admissoes && <KpiCard label="Prontas para concluir" value={emAndamento.filter(a => a.coluna === "PRONTA").length} />}
        {resumo && !desligamentos && <KpiCard label="Em desligamento" value={resumo.emDesligamento} />}
        {desligamentos && <KpiCard label="Desligamentos em andamento" value={desligamentos.abertos} />}
        {desligamentos && <KpiCard label="Rescisões com prazo crítico" value={desligamentos.prazoCritico} />}
        {folgas && <KpiCard label="Pedidos de folga pendentes" value={folgas.pedidos} />}
        {folgas && <KpiCard label="Créditos de feriado a conferir" value={folgas.creditos} />}
      </div>
      {admissoes && <Card>
        <CardHeader><CardTitle>Pendências de admissão</CardTitle></CardHeader>
        <CardContent>{pendencias.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma admissão com pendência.</p> : <ul className="divide-y text-sm">{pendencias.map(a => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <Link href={`/rh/admissoes/${a.id}`} className="min-w-0 break-words font-medium text-primary hover:underline">{a.nome}</Link>
          <span className="flex flex-wrap items-center gap-2 text-muted-foreground">{a.cargo} · início {a.dataAdmissao.split("-").reverse().join("/")}<Badge variant="warning">{a.pendencias === 1 ? "Falta 1 item" : `Faltam ${a.pendencias} itens`}</Badge></span>
        </li>)}</ul>}</CardContent>
      </Card>}
    </>}
  </div>;
}
