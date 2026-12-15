"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { nomeArquivoGrazing, nomeDaDisposicao } from "@/lib/nome-arquivo";
import type { FiltrosDashboardFiscal } from "@/lib/fiscal-dashboard/tipos";

/** Baixa em ZIP os XML das notas somadas em Faturamento e das canceladas, com o filtro já aplicado no painel. */
export function BaixarXmlReceita({ filtros, permitido, desabilitado }: { filtros: FiltrosDashboardFiscal; permitido: boolean; desabilitado: boolean }) {
  const [baixando, definirBaixando] = useState(false);
  async function baixar() {
    definirBaixando(true);
    try {
      const consulta = new URLSearchParams({ ambiente: filtros.ambiente, mes: filtros.mes });
      if (filtros.de !== undefined || filtros.ate !== undefined) { consulta.set("de", filtros.de ?? ""); consulta.set("ate", filtros.ate ?? ""); }
      const resposta = await fetch(`/api/fiscal-saida/exportar-xml?${consulta}`);
      if (!resposta.ok) {
        const retorno = await resposta.json().catch(() => null) as { erro?: string } | null;
        toast.error(retorno?.erro ?? "Não foi possível baixar os XML. Tente novamente.");
        return;
      }
      const url = URL.createObjectURL(await resposta.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = nomeDaDisposicao(resposta.headers.get("Content-Disposition")) ?? nomeArquivoGrazing("XML receita", "zip");
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      const numero = (nome: string) => Number(resposta.headers.get(nome));
      const incluidas = numero("X-Notas-Incluidas"), canceladas = numero("X-Notas-Canceladas"), ausentes = numero("X-Notas-Ausentes"), semEvento = numero("X-Cancelamentos-Ausentes");
      const resumo = `${incluidas} ${incluidas === 1 ? "nota" : "notas"} de receita${canceladas ? ` e ${canceladas} ${canceladas === 1 ? "cancelada" : "canceladas"}` : ""} no arquivo.`;
      const avisos = [
        ausentes > 0 && `${ausentes} ${ausentes === 1 ? "nota ficou" : "notas ficaram"} de fora por falta de XML conferido.`,
        semEvento > 0 && `${semEvento} ${semEvento === 1 ? "cancelada está" : "canceladas estão"} sem o XML do cancelamento.`,
      ].filter(Boolean);
      if (avisos.length) toast.warning([resumo, ...avisos].join(" "));
      else toast.success(resumo);
    } catch { toast.error("Não foi possível baixar os XML. Tente novamente."); }
    finally { definirBaixando(false); }
  }
  return <Button type="button" size="sm" variant="outline" className="h-9!" disabled={!permitido || desabilitado || baixando} aria-busy={baixando || undefined}
    title={permitido ? "Baixa os XML das notas de saída autorizadas e canceladas do período" : "Seu acesso não permite baixar os XML das notas de saída."} onClick={() => void baixar()}>
    {baixando ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Download aria-hidden="true" />}{baixando ? "Baixando…" : "Baixar XML de receita"}
  </Button>;
}
