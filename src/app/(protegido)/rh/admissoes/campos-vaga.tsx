"use client";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { SelecaoFormulario } from "@/components/ui/select";
import { ROTULO_CONTRATO, TIPOS_CONTRATO, type Jornada } from "@/lib/rh/admissao-dominio";
import type { CargoRh } from "@/lib/rh/colaboradores";
import { Campo, Texto, DIAS_SEMANA } from "../componentes";

export type Vaga = { cargoId: string; salario: string; tipoContrato: string; dataAdmissao: string; jornada: Jornada };
export const vagaVazia = (cargoId = ""): Vaga => ({ cargoId, salario: "", tipoContrato: "EXPERIENCIA_45_45", dataAdmissao: "", jornada: { tipoEscala: "6X1", entrada: "", saida: "", intervaloMin: 60, cargaSemanal: 44, horasMensais: "220:00", folgas: [1], fonteConfirmacao: "" } });
export const centavosDaVaga = (vaga: Vaga) => Math.round(Number(vaga.salario || 0) * 100);

/** Vaga e jornada: a jornada nunca é presumida, é informada e confirmada com a fonte. */
export function CamposVaga({ vaga, mudar, cargos }: { vaga: Vaga; mudar: (vaga: Vaga) => void; cargos: Pick<CargoRh, "id" | "nome" | "setor">[] }) {
  const j = vaga.jornada, jornada = (parte: Partial<Jornada>) => mudar({ ...vaga, jornada: { ...j, ...parte } });
  const folga = (indice: number, valor: string) => { const folgas = [...(j.folgas ?? [])]; folgas[indice] = Number(valor); jornada({ folgas }); };
  return <>
    <div className="grid gap-4 sm:grid-cols-2">
      <Campo nome="Cargo"><SelecaoFormulario required value={vaga.cargoId} onValueChange={cargoId => mudar({ ...vaga, cargoId })}>{cargos.map(c => <option key={c.id} value={c.id}>{c.nome} · {c.setor}</option>)}</SelecaoFormulario></Campo>
      <Campo nome="Salário"><CurrencyInput required value={vaga.salario} onValueChange={salario => mudar({ ...vaga, salario })} /></Campo>
      <Campo nome="Tipo de contrato"><SelecaoFormulario value={vaga.tipoContrato} onValueChange={tipoContrato => mudar({ ...vaga, tipoContrato })}>{TIPOS_CONTRATO.map(t => <option key={t} value={t}>{ROTULO_CONTRATO[t]}</option>)}</SelecaoFormulario></Campo>
      <Texto nome="Data de admissão" type="date" required value={vaga.dataAdmissao} onChange={e => mudar({ ...vaga, dataAdmissao: e.target.value })} />
    </div>
    <fieldset className="min-w-0 space-y-4 border-t pt-4">
      <legend className="text-sm font-semibold">Jornada confirmada</legend>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo nome="Escala"><SelecaoFormulario value={j.tipoEscala ?? "6X1"} onValueChange={tipoEscala => jornada({ tipoEscala, folgas: tipoEscala === "5X2" ? [6, 0] : tipoEscala === "6X1" ? [1] : [] })}><option value="6X1">6x1</option><option value="5X2">5x2</option><option value="12X36">12x36</option></SelecaoFormulario></Campo>
        <Texto nome="Entrada" type="time" required value={j.entrada ?? ""} onChange={e => jornada({ entrada: e.target.value })} />
        <Texto nome="Saída" type="time" required value={j.saida ?? ""} onChange={e => jornada({ saida: e.target.value })} />
        <Campo nome="Intervalo (min)"><Input restricao="inteiro" inputMode="numeric" maxLength={3} required value={String(j.intervaloMin ?? "")} onChange={e => jornada({ intervaloMin: e.target.value === "" ? undefined : Number(e.target.value) })} /></Campo>
        <Campo nome="Carga semanal (h)"><Input restricao="inteiro" inputMode="numeric" maxLength={2} required value={String(j.cargaSemanal ?? "")} onChange={e => jornada({ cargaSemanal: e.target.value === "" ? undefined : Number(e.target.value) })} /></Campo>
        <Texto nome="Horas mensais (hhh:mm)" required maxLength={6} pattern="\d{1,3}:[0-5]\d" placeholder="220:00" value={j.horasMensais ?? ""} onChange={e => jornada({ horasMensais: e.target.value.replace(/[^\d:]/g, "") })} />
        {j.tipoEscala !== "12X36" && <Campo nome={j.tipoEscala === "5X2" ? "Primeira folga" : "Folga fixa"}><SelecaoFormulario value={String(j.folgas?.[0] ?? 1)} onValueChange={v => folga(0, v)}>{DIAS_SEMANA.map((d, i) => <option key={d} value={i}>{d}</option>)}</SelecaoFormulario></Campo>}
        {j.tipoEscala === "5X2" && <Campo nome="Segunda folga"><SelecaoFormulario value={String(j.folgas?.[1] ?? 0)} onValueChange={v => folga(1, v)}>{DIAS_SEMANA.map((d, i) => <option key={d} value={i}>{d}</option>)}</SelecaoFormulario></Campo>}
      </div>
      <Texto nome="Com quem a jornada foi confirmada" required minLength={5} maxLength={120} placeholder="Ex.: chefe de cozinha" value={j.fonteConfirmacao ?? ""} onChange={e => jornada({ fonteConfirmacao: e.target.value })} />
      <p className="text-xs text-muted-foreground">A jornada vale para a data de admissão informada. Mudar a data exige confirmar de novo.</p>
    </fieldset>
  </>;
}
