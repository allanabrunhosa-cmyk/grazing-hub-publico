import { notFound } from "next/navigation";
import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { detalheAdmissao } from "@/lib/rh/admissoes";
import { configuracaoRh } from "@/lib/rh/comum";
import { consultarCargos } from "@/lib/rh/colaboradores";
import { DetalheAdmissaoRh } from "./detalhe-client";

export default async function AdmissaoPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await exigirPermissao("rh.admissoes");
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/.test(id)) notFound();
  const [editar, cancelar, verSaude, editarSaude, verDados] = await Promise.all([podeAcessar("rh.admissoes", "editar"), podeAcessar("rh.admissoes", "excluir"), podeAcessar("rh.admissoes.saude"), podeAcessar("rh.admissoes.saude", "editar"), podeAcessar("rh.colaboradores.dados")]);
  const [admissao, cargos, config] = await Promise.all([detalheAdmissao(id, verSaude), consultarCargos(), configuracaoRh()]);
  if (!admissao) notFound();
  return <DetalheAdmissaoRh admissao={admissao} cargos={cargos.filter(c => c.ativo || c.id === admissao.cargoId)} exigirTitulo={config.exigirTituloEleitor}
    pode={{ editar, cancelar, verSaude, editarSaude, administrador: sessao.admin, pacote: verSaude && verDados }} />;
}
