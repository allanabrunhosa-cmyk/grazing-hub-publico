"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { SelecaoFormulario } from "@/components/ui/select";
import type { ConfiguracaoRh } from "@/lib/rh/configuracoes";
import { salvarConfiguracaoRhAction } from "../actions";
import { Bloco, CabecalhoRh, Campo, Check, EditorRh, Pares, Texto } from "../componentes";

// Consumidor de referência: detalhe da Admissão (blocos de leitura) e o editor em diálogo de Colaboradores.
const CONTAGEM = { CORRIDOS: "dias corridos", UTEIS: "dias úteis" } as const;
const SEM_EXPEDIENTE = { MANTER: "Mantém a data", ANTECIPAR: "Antecipa para o dia útil anterior", ADIAR: "Adia para o próximo dia útil" } as const;
const simNao = (v: boolean) => v ? "Sim" : "Não";
type Rascunho = Omit<ConfiguracaoRh, "diasAnonimizar" | "diasRetroativosAdmissao" | "prazoDias" | "tetoDiariaCentavos"> & { diasAnonimizar: string; diasRetroativosAdmissao: string; prazoDias: string; tetoDiaria: string };

export function ConfiguracoesRh({ configuracao: c, editar }: { configuracao: ConfiguracaoRh; editar: boolean }) {
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const numero = (campo: "diasAnonimizar" | "diasRetroativosAdmissao" | "prazoDias", nome: string, maximo: number) => <Campo nome={nome}><Input restricao="inteiro" inputMode="numeric" maxLength={maximo} required value={rascunho![campo]} onChange={e => setRascunho({ ...rascunho!, [campo]: e.target.value })} /></Campo>;
  return <div className="space-y-6">
    <CabecalhoRh titulo="Configurações do RH" descricao="Regras combinadas com o contador. O HUB aplica o que estiver aqui; não decide prazos nem documentos por conta própria.">
      {editar && <Button variant="outline" onClick={() => setRascunho({ ...c, diasAnonimizar: String(c.diasAnonimizar), diasRetroativosAdmissao: String(c.diasRetroativosAdmissao), prazoDias: String(c.prazoDias), tetoDiaria: c.tetoDiariaCentavos == null ? "" : (c.tetoDiariaCentavos / 100).toFixed(2) })}><Pencil className="size-4" />Editar</Button>}
    </CabecalhoRh>
    <div className="grid gap-6 xl:grid-cols-2">
      <Bloco titulo="Admissão">
        <Pares itens={[["Título de eleitor", c.exigirTituloEleitor ? "Obrigatório" : "Opcional"], ["Admissão retroativa", c.diasRetroativosAdmissao ? `Até ${c.diasRetroativosAdmissao} dias antes de hoje, só por administrador` : "Não permitida"], ["Clínica do ASO", c.clinicaAso], ["E-mail do contador", c.emailContador],
          ["Dados de admissão cancelada", `Anonimizados depois de ${c.diasAnonimizar} dias`]]} />
      </Bloco>
      <Bloco titulo="Rescisão">
        <Pares itens={[["Prazo de pagamento", `${c.prazoDias} ${CONTAGEM[c.prazoContagem]} depois do término do contrato`], ["Se cair em dia sem expediente", SEM_EXPEDIENTE[c.prazoDiaSemExpediente]], ["Recibo sem selfie", c.aceitaAusenciaSelfie ? "Aceito, com o motivo registrado" : "Não aceito"], ["Recibo sem localização", c.aceitaAusenciaLocal ? "Aceito, com o motivo registrado" : "Não aceito"]]} />
        <p className="text-xs text-muted-foreground">Quando o contador informa uma data no processo, ela vale no lugar desta conta. Dia sem expediente considera sábado, domingo e os feriados cadastrados em Folgas.</p>
      </Bloco>
      <Bloco titulo="Plantão de freelancers">
        <Pares itens={[["Teto da diária", c.tetoDiariaCentavos == null ? "Sem teto" : (c.tetoDiariaCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })], ["Prazo para confirmar o quadro", "72 horas depois do fim do dia"]]} />
      </Bloco>
    </div>
    <p className="text-xs text-muted-foreground">Exige título de eleitor: {simNao(c.exigirTituloEleitor)}. Documentos pedidos ao candidato além do título seguem o padrão: identidade, foto do CPF, CTPS e comprovante de residência.</p>

    {rascunho && <EditorRh titulo="Configurações do RH" descricao="Vale para os próximos processos. Processos em andamento passam a usar a nova regra de prazo." fechar={() => setRascunho(null)} salvar={async () => {
      const r = await salvarConfiguracaoRhAction({ ...rascunho, diasAnonimizar: Number(rascunho.diasAnonimizar), diasRetroativosAdmissao: Number(rascunho.diasRetroativosAdmissao), prazoDias: Number(rascunho.prazoDias), tetoDiariaCentavos: rascunho.tetoDiaria === "" ? null : Math.round(Number(rascunho.tetoDiaria) * 100) });
      return "erro" in r ? { erro: r.erro } : {};
    }}>
      <fieldset className="min-w-0 space-y-4"><legend className="text-sm font-semibold">Admissão</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {numero("diasRetroativosAdmissao", "Dias de admissão retroativa (0 a 60)", 2)}
          {numero("diasAnonimizar", "Dias para anonimizar admissão cancelada", 3)}
          <Texto nome="Clínica do ASO" maxLength={160} value={rascunho.clinicaAso} onChange={e => setRascunho({ ...rascunho, clinicaAso: e.target.value })} />
          <Texto nome="E-mail do contador" type="email" maxLength={160} value={rascunho.emailContador} onChange={e => setRascunho({ ...rascunho, emailContador: e.target.value })} />
        </div>
        <Check checked={rascunho.exigirTituloEleitor} onChange={e => setRascunho({ ...rascunho, exigirTituloEleitor: e.target.checked })}>Exigir título de eleitor na admissão</Check>
      </fieldset>
      <fieldset className="min-w-0 space-y-4 border-t pt-4"><legend className="text-sm font-semibold">Rescisão</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {numero("prazoDias", "Dias do prazo de pagamento", 2)}
          <Campo nome="Contagem"><SelecaoFormulario required value={rascunho.prazoContagem} onValueChange={v => setRascunho({ ...rascunho, prazoContagem: v as Rascunho["prazoContagem"] })}><option value="CORRIDOS">Dias corridos</option><option value="UTEIS">Dias úteis</option></SelecaoFormulario></Campo>
          <Campo nome="Se cair em dia sem expediente"><SelecaoFormulario required value={rascunho.prazoDiaSemExpediente} onValueChange={v => setRascunho({ ...rascunho, prazoDiaSemExpediente: v as Rascunho["prazoDiaSemExpediente"] })}>{Object.entries(SEM_EXPEDIENTE).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}</SelecaoFormulario></Campo>
        </div>
        <Check checked={rascunho.aceitaAusenciaSelfie} onChange={e => setRascunho({ ...rascunho, aceitaAusenciaSelfie: e.target.checked })}>Aceitar recibo sem selfie, com o motivo registrado</Check>
        <Check checked={rascunho.aceitaAusenciaLocal} onChange={e => setRascunho({ ...rascunho, aceitaAusenciaLocal: e.target.checked })}>Aceitar recibo sem localização, com o motivo registrado</Check>
      </fieldset>
      <fieldset className="min-w-0 space-y-4 border-t pt-4"><legend className="text-sm font-semibold">Plantão de freelancers</legend>
        <div className="grid gap-4 sm:grid-cols-2"><Campo nome="Teto da diária (vazio = sem teto)"><CurrencyInput value={rascunho.tetoDiaria} onValueChange={tetoDiaria => setRascunho({ ...rascunho, tetoDiaria })} /></Campo></div>
      </fieldset>
    </EditorRh>}
  </div>;
}
