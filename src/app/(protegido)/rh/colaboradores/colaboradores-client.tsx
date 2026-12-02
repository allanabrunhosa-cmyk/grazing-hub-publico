"use client";
import { useMemo, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyInput } from "@/components/ui/currency-input";
import { SelecaoFormulario } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CampoBusca } from "@/components/campo-busca";
import { FiltroOpcoesContadas } from "@/components/filtro-opcoes-contadas";
import { StatusAtivo } from "@/components/status-ativo";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { formatarCpfCnpj } from "@/lib/documento-brasileiro";
import { ROTULO_CONTRATO, TIPOS_CONTRATO, type DadosCandidato } from "@/lib/rh/admissao-dominio";
import type { CargoRh, ColaboradorDados, ColaboradorLista } from "@/lib/rh/colaboradores";
import { dadosColaboradorAction, salvarCargoAction, salvarColaboradorAction } from "../actions";
import { CabecalhoRh, Campo, Check, EditorRh, Texto, Vazio, dataBr } from "../componentes";

const ROTULO_STATUS: Record<string, string> = { ATIVO: "Ativo", FERIAS: "Férias", AFASTADO: "Afastado", EM_DESLIGAMENTO: "Em desligamento", DESLIGADO: "Desligado" };
const VARIANTE_STATUS: Record<string, "success" | "warning" | "secondary" | "outline"> = { ATIVO: "success", FERIAS: "secondary", AFASTADO: "secondary", EM_DESLIGAMENTO: "warning", DESLIGADO: "outline" };
type Filtro = "VIGENTES" | "EM_DESLIGAMENTO" | "DESLIGADO";
type Rascunho = { id?: string; versao?: number; nome: string; cargoId: string; dataAdmissao: string; status: string; travado: boolean; pessoais: (Omit<ColaboradorDados, "dados" | "cpfMascarado" | "dataDesligamento"> & { dados: DadosCandidato }) | null };
const normalizar = (v: string) => v.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[̀-ͯ]/g, "");
const pessoaisVazios = () => ({ cpf: "", email: "", celular: "", salarioCentavos: null, tipoContrato: "", observacao: "", dados: {} as DadosCandidato });

export function ColaboradoresRh({ colaboradores, cargos, adicionar, editar, verDados, editarDados }: { colaboradores: ColaboradorLista[]; cargos: CargoRh[]; adicionar: boolean; editar: boolean; verDados: boolean; editarDados: boolean }) {
  const [busca, setBusca] = useState(""), [filtro, setFiltro] = useState<Filtro>("VIGENTES");
  const [rascunho, setRascunho] = useState<Rascunho | null>(null), [cargo, setCargo] = useState<(Partial<CargoRh> & { nome: string; setor: string; exigeRegulamento: boolean; ativo: boolean }) | null>(null);
  const [erro, setErro] = useState("");
  const grupo = (c: ColaboradorLista): Filtro => c.status === "DESLIGADO" ? "DESLIGADO" : c.status === "EM_DESLIGAMENTO" ? "EM_DESLIGAMENTO" : "VIGENTES";
  const encontrados = useMemo(() => { const termo = normalizar(busca.trim()); return colaboradores.filter(c => normalizar([c.nome, c.cargo, c.setor].filter(Boolean).join(" ")).includes(termo)); }, [colaboradores, busca]);
  const visiveis = encontrados.filter(c => grupo(c) === filtro);
  const cargosAtivos = cargos.filter(c => c.ativo);

  async function abrir(c?: ColaboradorLista) {
    setErro("");
    if (!c) { setRascunho({ nome: "", cargoId: cargosAtivos[0]?.id ?? "", dataAdmissao: "", status: "ATIVO", travado: false, pessoais: editarDados ? pessoaisVazios() : null }); return; }
    let pessoais: Rascunho["pessoais"] = null;
    if (verDados) { try { const d = await dadosColaboradorAction(c.id); if (d) pessoais = { cpf: formatarCpfCnpj(d.cpf), email: d.email, celular: d.celular, salarioCentavos: d.salarioCentavos, tipoContrato: d.tipoContrato, observacao: d.observacao, dados: d.dados }; } catch { setErro("Não foi possível carregar os dados pessoais. Atualize a página."); return; } }
    setRascunho({ id: c.id, versao: c.versao, nome: c.nome, cargoId: c.cargoId ?? "", dataAdmissao: c.dataAdmissao ?? "", status: c.status, travado: ["EM_DESLIGAMENTO", "DESLIGADO"].includes(c.status), pessoais });
  }
  const mudarPessoais = (parte: Partial<NonNullable<Rascunho["pessoais"]>>) => setRascunho(r => r?.pessoais ? { ...r, pessoais: { ...r.pessoais, ...parte } } : r);
  const mudarDados = <K extends "endereco" | "banco" | "emergencia">(grupoDados: K, parte: NonNullable<DadosCandidato[K]>) => setRascunho(r => r?.pessoais ? { ...r, pessoais: { ...r.pessoais, dados: { ...r.pessoais.dados, [grupoDados]: { ...r.pessoais.dados[grupoDados], ...parte } } } } : r);

  return <div className="space-y-6">
    <CabecalhoRh titulo="Colaboradores" descricao="Quem trabalha na empresa, por cargo e situação. Contratação nova entra por Admissões.">{adicionar && <Button onClick={() => abrir()} disabled={!cargosAtivos.length} title={cargosAtivos.length ? undefined : "Cadastre um cargo antes"}><Plus className="size-4" />Novo colaborador</Button>}</CabecalhoRh>
    {erro && <p role="alert" className="rounded-xl border border-destructive bg-destructive/10 p-3 text-sm text-destructive">{erro}</p>}
    <Tabs defaultValue="pessoas">
      <TabsList><TabsTrigger value="pessoas">Pessoas</TabsTrigger><TabsTrigger value="cargos">Cargos e setores</TabsTrigger></TabsList>
      <TabsContent value="pessoas">
        <Card className="gap-4 py-4">
          <div className="flex flex-wrap items-center gap-2 px-4">
            <CampoBusca value={busca} onChange={setBusca} placeholder="Buscar por nome, cargo ou setor..." aria-label="Buscar colaboradores" />
            <FiltroOpcoesContadas nome="Filtrar colaboradores por situação" valor={filtro} onValueChange={setFiltro} opcoes={[
              { valor: "VIGENTES", nome: "Na equipe", quantidade: encontrados.filter(c => grupo(c) === "VIGENTES").length },
              { valor: "EM_DESLIGAMENTO", nome: "Em desligamento", quantidade: encontrados.filter(c => grupo(c) === "EM_DESLIGAMENTO").length },
              { valor: "DESLIGADO", nome: "Desligados", quantidade: encontrados.filter(c => grupo(c) === "DESLIGADO").length },
            ]} />
          </div>
          {visiveis.length === 0 ? <div className="px-4"><Vazio>{colaboradores.length ? "Nenhum colaborador com esses filtros." : "Nenhum colaborador cadastrado ainda."}</Vazio></div> : <Table>
            <TableHeader><TableRow><TableHead>Nome</TableHead><TableHead>Cargo</TableHead><TableHead>Setor</TableHead><TableHead>Admissão</TableHead><TableHead>Situação</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
            <TableBody>{visiveis.map(c => <TableRow key={c.id}>
              <TableCell className="font-medium">{c.nome}</TableCell><TableCell>{c.cargo ?? "—"}</TableCell><TableCell>{c.setor ?? "—"}</TableCell><TableCell className="tabular-nums">{dataBr(c.dataAdmissao) || "—"}</TableCell>
              <TableCell><Badge variant={VARIANTE_STATUS[c.status] ?? "outline"}>{ROTULO_STATUS[c.status] ?? c.status}</Badge></TableCell>
              <TableCell>{editar && <GrupoAcoes nome={`Ações de ${c.nome}`}><Button variant="editar" size="icon-sm" aria-label={`Editar ${c.nome}`} title={`Editar ${c.nome}`} onClick={() => abrir(c)}><Pencil className="size-4" /></Button></GrupoAcoes>}</TableCell>
            </TableRow>)}</TableBody>
          </Table>}
        </Card>
      </TabsContent>
      <TabsContent value="cargos">
        <Card className="gap-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4"><p className="text-sm text-muted-foreground">O setor agrupa a escala. Cargo com regulamento exige o documento assinado na admissão.</p>{adicionar && <Button variant="outline" onClick={() => setCargo({ nome: "", setor: "", exigeRegulamento: false, ativo: true })}><Plus className="size-4" />Novo cargo</Button>}</div>
          {cargos.length === 0 ? <div className="px-4"><Vazio>Nenhum cargo cadastrado. Comece por aqui: admissões e colaboradores precisam de um cargo.</Vazio></div> : <Table>
            <TableHeader><TableRow><TableHead>Cargo</TableHead><TableHead>Setor</TableHead><TableHead>Regulamento do setor</TableHead><TableHead>Pessoas</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader>
            <TableBody>{cargos.map(c => <TableRow key={c.id}>
              <TableCell className="font-medium">{c.nome}</TableCell><TableCell>{c.setor}</TableCell><TableCell>{c.exigeRegulamento ? "Exige assinatura" : "Não exige"}</TableCell><TableCell className="tabular-nums">{c.colaboradores}</TableCell>
              <TableCell><Badge variant={c.ativo ? "success" : "outline"}>{c.ativo ? "Ativo" : "Inativo"}</Badge></TableCell>
              <TableCell>{editar && <GrupoAcoes nome={`Ações de ${c.nome}`}><Button variant="editar" size="icon-sm" aria-label={`Editar cargo ${c.nome}`} title={`Editar cargo ${c.nome}`} onClick={() => setCargo(c)}><Pencil className="size-4" /></Button></GrupoAcoes>}</TableCell>
            </TableRow>)}</TableBody>
          </Table>}
        </Card>
      </TabsContent>
    </Tabs>

    {cargo && <EditorRh titulo={cargo.id ? "Editar cargo" : "Novo cargo"} descricao="Cargo e setor usados em admissões, colaboradores e escala." fechar={() => setCargo(null)} salvar={async () => { const r = await salvarCargoAction({ id: cargo.id, nome: cargo.nome, setor: cargo.setor, exigeRegulamento: cargo.exigeRegulamento, ativo: cargo.ativo }); return "erro" in r ? { erro: r.erro } : {}; }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Texto nome="Nome do cargo" required maxLength={80} value={cargo.nome} onChange={e => setCargo({ ...cargo, nome: e.target.value })} />
        <Texto nome="Setor" required maxLength={60} list="rh-setores" value={cargo.setor} onChange={e => setCargo({ ...cargo, setor: e.target.value })} />
        <datalist id="rh-setores">{[...new Set(cargos.map(c => c.setor))].map(s => <option key={s} value={s} />)}</datalist>
      </div>
      <Check checked={cargo.exigeRegulamento} onChange={e => setCargo({ ...cargo, exigeRegulamento: e.target.checked })}>Exige regulamento do setor assinado na admissão</Check>
      {cargo.id && <StatusAtivo ativo={cargo.ativo} nome={cargo.nome || "cargo"} onChange={ativo => setCargo({ ...cargo, ativo })} />}
    </EditorRh>}

    {rascunho && <EditorRh titulo={rascunho.id ? "Editar colaborador" : "Novo colaborador"} descricao={rascunho.id ? "Cadastro do colaborador." : "Cadastro direto de quem já trabalha na empresa."} fechar={() => setRascunho(null)} salvar={async () => {
      const p = rascunho.pessoais;
      const r = await salvarColaboradorAction({ id: rascunho.id, versao: rascunho.versao, nome: rascunho.nome, cargoId: rascunho.cargoId, dataAdmissao: rascunho.dataAdmissao, status: rascunho.travado ? undefined : rascunho.status,
        pessoais: p && editarDados ? { cpf: p.cpf, email: p.email, celular: p.celular, salarioCentavos: p.salarioCentavos, tipoContrato: p.tipoContrato, observacao: p.observacao, dados: p.dados } : undefined });
      return "erro" in r ? { erro: r.erro } : {};
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Texto nome="Nome completo" required maxLength={120} value={rascunho.nome} onChange={e => setRascunho({ ...rascunho, nome: e.target.value })} />
        <Campo nome="Cargo"><SelecaoFormulario required value={rascunho.cargoId} onValueChange={cargoId => setRascunho({ ...rascunho, cargoId })}>{cargos.filter(c => c.ativo || c.id === rascunho.cargoId).map(c => <option key={c.id} value={c.id}>{c.nome} · {c.setor}</option>)}</SelecaoFormulario></Campo>
        <Texto nome="Data de admissão" type="date" required value={rascunho.dataAdmissao} onChange={e => setRascunho({ ...rascunho, dataAdmissao: e.target.value })} />
        {rascunho.travado ? <Campo nome="Situação"><Input readOnly value={`${ROTULO_STATUS[rascunho.status]} (controlada pelo desligamento)`} /></Campo>
          : <Campo nome="Situação"><SelecaoFormulario value={rascunho.status} onValueChange={status => setRascunho({ ...rascunho, status })}><option value="ATIVO">Ativo</option><option value="FERIAS">Férias</option><option value="AFASTADO">Afastado</option></SelecaoFormulario></Campo>}
      </div>
      {rascunho.pessoais ? <fieldset disabled={!editarDados} className="min-w-0 space-y-4 border-t pt-4">
        <legend className="text-sm font-semibold">Dados pessoais e contrato</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Texto nome="CPF" inputMode="numeric" maxLength={14} value={rascunho.pessoais.cpf} onChange={e => mudarPessoais({ cpf: formatarCpfCnpj(e.target.value.replace(/\D/g, "").slice(0, 11)) })} />
          <Texto nome="Celular com DDD" type="tel" maxLength={16} value={rascunho.pessoais.celular} onChange={e => mudarPessoais({ celular: e.target.value })} />
          <Texto nome="E-mail" type="email" maxLength={160} value={rascunho.pessoais.email} onChange={e => mudarPessoais({ email: e.target.value })} />
          <Campo nome="Salário"><CurrencyInput value={rascunho.pessoais.salarioCentavos == null ? "" : (rascunho.pessoais.salarioCentavos / 100).toFixed(2)} onValueChange={v => mudarPessoais({ salarioCentavos: v === "" ? null : Math.round(Number(v) * 100) })} /></Campo>
          <Campo nome="Tipo de contrato"><SelecaoFormulario value={rascunho.pessoais.tipoContrato} onValueChange={tipoContrato => mudarPessoais({ tipoContrato })}><option value="">Não informado</option>{TIPOS_CONTRATO.map(t => <option key={t} value={t}>{ROTULO_CONTRATO[t]}</option>)}</SelecaoFormulario></Campo>
          <Texto nome="Chave PIX" maxLength={160} value={rascunho.pessoais.dados.banco?.pixChave ?? ""} onChange={e => mudarDados("banco", { pixChave: e.target.value, pixTipo: rascunho.pessoais?.dados.banco?.pixTipo || "Chave" })} />
          <Texto nome="Contato de emergência" maxLength={120} value={rascunho.pessoais.dados.emergencia?.nome ?? ""} onChange={e => mudarDados("emergencia", { nome: e.target.value })} />
          <Texto nome="Telefone de emergência" type="tel" maxLength={16} value={rascunho.pessoais.dados.emergencia?.telefone ?? ""} onChange={e => mudarDados("emergencia", { telefone: e.target.value })} />
          <Texto nome="CEP" inputMode="numeric" maxLength={9} value={rascunho.pessoais.dados.endereco?.cep ?? ""} onChange={e => mudarDados("endereco", { cep: e.target.value })} />
          <Texto nome="Rua" maxLength={160} value={rascunho.pessoais.dados.endereco?.rua ?? ""} onChange={e => mudarDados("endereco", { rua: e.target.value })} />
          <Texto nome="Número" maxLength={20} value={rascunho.pessoais.dados.endereco?.numero ?? ""} onChange={e => mudarDados("endereco", { numero: e.target.value })} />
          <Texto nome="Cidade e UF" maxLength={120} value={rascunho.pessoais.dados.endereco?.cidade ?? ""} onChange={e => mudarDados("endereco", { cidade: e.target.value })} />
        </div>
        <Campo nome="Observação"><Textarea maxLength={500} value={rascunho.pessoais.observacao} onChange={e => mudarPessoais({ observacao: e.target.value })} /></Campo>
      </fieldset> : <p className="text-sm text-muted-foreground">CPF, salário e dados bancários ficam visíveis só para quem tem a permissão de dados pessoais.</p>}
    </EditorRh>}
  </div>;
}
