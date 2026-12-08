"use client";
import { useState } from "react";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusAtivo } from "@/components/status-ativo";
import type { DadosAdministracaoMcp, OperacaoMcp } from "@/lib/mcp/administracao";
import { ESCOPO_DETALHES_FINANCEIROS } from "@/lib/mcp/detalhes-financeiros";

type Conexao = DadosAdministracaoMcp["autorizacoes"][number];

/** Situação dos detalhes de leitura na conexão. Os campos são fixos no servidor. */
export function ResumoDetalhes({ conexao }: { conexao: Conexao }) {
  const ativo = conexao.detalhesFinanceiros;
  return <div className="space-y-3 text-sm">
    <dl className="grid gap-4 sm:grid-cols-3">
      <div className="min-w-0"><dt className="text-xs text-muted-foreground">Situação</dt><dd><Badge variant={ativo ? "secondary" : "muted"}>{ativo ? "Ligados" : "Desligados"}</Badge></dd></div>
      <div className="min-w-0 sm:col-span-2"><dt className="text-xs text-muted-foreground">Identificação para o assistente</dt><dd className="break-all">{ESCOPO_DETALHES_FINANCEIROS}</dd></div>
    </dl>
    <p className="text-muted-foreground">{ativo
      ? "As consultas financeiras desta conexão trazem descrição, fornecedor ou cliente pessoa jurídica, forma de pagamento, nota ou pedido de origem, linha do extrato conciliada, recorrência e data de criação; o extrato traz o histórico; as faturas, a descrição de cada item; e a NFS-e, prestador, CNPJ e descrição do serviço."
      : "As consultas financeiras desta conexão trazem apenas valores, datas, situações e identificadores, sem textos livres."}</p>
    <p className="text-xs text-muted-foreground">CPF, dados bancários e dados de clientes pessoa física continuam omitidos. Só acrescenta campos às consultas que a conexão já pode fazer.</p>
  </div>;
}

/** Formulário da opção. Só confirma pelo botão; fechar descarta. */
export function FormularioDetalhes({ conexao, pendente, erro, aoSalvar, aoFechar }: { conexao: Conexao; pendente: boolean; erro: string; aoSalvar: (operacao: OperacaoMcp) => void; aoFechar: () => void }) {
  const [ativo, setAtivo] = useState(conexao.detalhesFinanceiros);
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); aoSalvar({ tipo: "detalhes", id: conexao.id, ativo }); }}>
    <div className="flex flex-wrap items-center gap-3 text-sm"><StatusAtivo ativo={ativo} nome="Detalhes do financeiro" onChange={setAtivo} disabled={pendente} /><span className="text-muted-foreground">{ativo ? "O assistente lê descrições, contrapartes e vínculos." : "O assistente lê apenas valores, datas e situações."}</span></div>
    <p className="text-sm text-muted-foreground">Descrições e históricos são textos escritos por terceiros: o assistente os recebe como dados, e o texto pode conter nomes que não estão no cadastro. CPF em texto livre é mascarado.</p>
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    <GrupoAcoes><Button variant="outline" type="button" disabled={pendente} onClick={aoFechar}>Cancelar</Button><Button variant="entrada" type="submit" disabled={pendente}>{pendente ? "Salvando..." : "Salvar"}</Button></GrupoAcoes>
  </form>;
}
