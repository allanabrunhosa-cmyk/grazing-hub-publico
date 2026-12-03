"use client";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { SelecaoFormulario } from "@/components/ui/select";
import { formatarCpfCnpj } from "@/lib/documento-brasileiro";
import type { DadosCandidato, TipoIdentidade } from "@/lib/rh/admissao-dominio";

// Campos do cadastro do candidato, compartilhados pelo link público e pela correção do RH.
// Só existem aqui os campos que o servidor aceita na lista fechada do candidato.
export type SecaoCandidato = "dados" | "endereco" | "identidade" | "banco" | "emergencia";
type Grupo = "endereco" | "banco" | "emergencia" | "identidade" | "tituloEleitor";

function Campo({ nome, children }: { nome: string; children: ReactNode }) { return <label className="grid min-w-0 gap-1.5 text-sm font-medium">{nome}{children}</label>; }

export function CamposCandidato({ dados, mudar, secoes, exigirTitulo = true }: { dados: DadosCandidato; mudar: (dados: DadosCandidato) => void; secoes: SecaoCandidato[]; exigirTitulo?: boolean }) {
  const grupo = <G extends Grupo>(nome: G, parte: NonNullable<DadosCandidato[G]>) => mudar({ ...dados, [nome]: { ...dados[nome], ...parte } });
  const texto = (valor: string | undefined, aoMudar: (v: string) => void, extras: React.ComponentProps<typeof Input> = {}) => <Input maxLength={120} {...extras} value={valor ?? ""} onChange={e => aoMudar(e.target.value)} />;
  const tipo = dados.tipoIdentidade ?? "RG_ANTIGO";
  return <div className="min-w-0 space-y-5">
    {secoes.includes("dados") && <div className="grid gap-4 sm:grid-cols-2">
      <Campo nome="CPF">{texto(formatarCpfCnpj(dados.cpf ?? ""), v => mudar({ ...dados, cpf: formatarCpfCnpj(v.replace(/\D/g, "").slice(0, 11)) }), { inputMode: "numeric", maxLength: 14, autoComplete: "off" })}</Campo>
      <Campo nome="Data de nascimento">{texto(dados.dataNascimento, v => mudar({ ...dados, dataNascimento: v }), { type: "date" })}</Campo>
      <Campo nome="Estado civil"><SelecaoFormulario value={dados.estadoCivil ?? ""} onValueChange={estadoCivil => mudar({ ...dados, estadoCivil })}><option value="">Selecione</option>{["Solteiro(a)", "Casado(a)", "União estável", "Divorciado(a)", "Viúvo(a)"].map(o => <option key={o} value={o}>{o}</option>)}</SelecaoFormulario></Campo>
      <Campo nome="Escolaridade"><SelecaoFormulario value={dados.escolaridade ?? ""} onValueChange={escolaridade => mudar({ ...dados, escolaridade })}><option value="">Selecione</option>{["Fundamental incompleto", "Fundamental completo", "Médio incompleto", "Médio completo", "Superior incompleto", "Superior completo"].map(o => <option key={o} value={o}>{o}</option>)}</SelecaoFormulario></Campo>
      <Campo nome="PIS (deixe vazio se for o primeiro emprego)">{texto(dados.pis, v => mudar({ ...dados, pis: v.replace(/[^\d.\-]/g, "") }), { inputMode: "numeric", maxLength: 14, disabled: dados.primeiroEmprego === true })}</Campo>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><Checkbox checked={dados.primeiroEmprego === true} onCheckedChange={marcado => mudar({ ...dados, primeiroEmprego: marcado === true, ...(marcado === true ? { pis: "" } : {}) })} />É meu primeiro emprego</label>
    </div>}
    {secoes.includes("endereco") && <div className="grid gap-4 sm:grid-cols-2">
      <Campo nome="CEP">{texto(dados.endereco?.cep, v => grupo("endereco", { cep: v.replace(/[^\d-]/g, "") }), { inputMode: "numeric", maxLength: 9, autoComplete: "postal-code" })}</Campo>
      <Campo nome="Rua">{texto(dados.endereco?.rua, v => grupo("endereco", { rua: v }), { maxLength: 160, autoComplete: "address-line1" })}</Campo>
      <Campo nome="Número">{texto(dados.endereco?.numero, v => grupo("endereco", { numero: v }), { maxLength: 20 })}</Campo>
      <Campo nome="Complemento">{texto(dados.endereco?.complemento, v => grupo("endereco", { complemento: v }), { maxLength: 80 })}</Campo>
      <Campo nome="Bairro">{texto(dados.endereco?.bairro, v => grupo("endereco", { bairro: v }), { maxLength: 80 })}</Campo>
      <Campo nome="Cidade">{texto(dados.endereco?.cidade, v => grupo("endereco", { cidade: v }), { maxLength: 80 })}</Campo>
      <Campo nome="UF">{texto(dados.endereco?.uf, v => grupo("endereco", { uf: v.replace(/[^a-zA-Z]/g, "").toUpperCase() }), { maxLength: 2 })}</Campo>
    </div>}
    {secoes.includes("identidade") && <div className="space-y-4">
      <Campo nome="Documento de identidade"><SelecaoFormulario value={tipo} onValueChange={valor => mudar({ ...dados, tipoIdentidade: valor as TipoIdentidade })}><option value="RG_NOVO_CIN">RG novo (CIN)</option><option value="CNH">CNH</option><option value="RG_ANTIGO">RG antigo + CPF</option></SelecaoFormulario></Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome={tipo === "CNH" ? "Número da CNH" : "Número do RG"}>{texto(dados.identidade?.numero, v => grupo("identidade", { numero: v }), { maxLength: 30 })}</Campo>
        {tipo === "CNH" ? <Campo nome="Categoria">{texto(dados.identidade?.categoria, v => grupo("identidade", { categoria: v.replace(/[^a-eA-E]/g, "").toUpperCase() }), { maxLength: 2 })}</Campo>
          : <><Campo nome="Data de emissão">{texto(dados.identidade?.emissao, v => grupo("identidade", { emissao: v }), { type: "date" })}</Campo><Campo nome="Órgão emissor">{texto(dados.identidade?.orgao, v => grupo("identidade", { orgao: v }), { maxLength: 30 })}</Campo></>}
      </div>
      {exigirTitulo && <div className="grid gap-4 sm:grid-cols-3">
        <Campo nome="Título de eleitor">{texto(dados.tituloEleitor?.numero, v => grupo("tituloEleitor", { numero: v.replace(/[^\d\s]/g, "") }), { inputMode: "numeric", maxLength: 16 })}</Campo>
        <Campo nome="Zona">{texto(dados.tituloEleitor?.zona, v => grupo("tituloEleitor", { zona: v.replace(/\D/g, "") }), { inputMode: "numeric", maxLength: 4 })}</Campo>
        <Campo nome="Seção">{texto(dados.tituloEleitor?.secao, v => grupo("tituloEleitor", { secao: v.replace(/\D/g, "") }), { inputMode: "numeric", maxLength: 5 })}</Campo>
      </div>}
    </div>}
    {secoes.includes("banco") && <div className="grid gap-4 sm:grid-cols-2">
      <Campo nome="Tipo da chave PIX"><SelecaoFormulario value={dados.banco?.pixTipo ?? ""} onValueChange={pixTipo => grupo("banco", { pixTipo })}><option value="">Sem PIX</option>{["CPF", "Celular", "E-mail", "Chave aleatória"].map(o => <option key={o} value={o}>{o}</option>)}</SelecaoFormulario></Campo>
      <Campo nome="Chave PIX">{texto(dados.banco?.pixChave, v => grupo("banco", { pixChave: v }), { maxLength: 160 })}</Campo>
      <Campo nome="Banco (se não tiver PIX)">{texto(dados.banco?.banco, v => grupo("banco", { banco: v }), { maxLength: 60 })}</Campo>
      <Campo nome="Agência">{texto(dados.banco?.agencia, v => grupo("banco", { agencia: v.replace(/[^\d-]/g, "") }), { inputMode: "numeric", maxLength: 8 })}</Campo>
      <Campo nome="Conta">{texto(dados.banco?.conta, v => grupo("banco", { conta: v.replace(/[^\dxX-]/g, "") }), { maxLength: 16 })}</Campo>
    </div>}
    {secoes.includes("emergencia") && <div className="grid gap-4 sm:grid-cols-2">
      <Campo nome="Contato de emergência">{texto(dados.emergencia?.nome, v => grupo("emergencia", { nome: v }))}</Campo>
      <Campo nome="Telefone com DDD">{texto(dados.emergencia?.telefone, v => grupo("emergencia", { telefone: v }), { type: "tel", maxLength: 16 })}</Campo>
      <Campo nome="Parentesco">{texto(dados.emergencia?.parentesco, v => grupo("emergencia", { parentesco: v }), { maxLength: 40 })}</Campo>
    </div>}
  </div>;
}
