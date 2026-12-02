import { notFound } from "next/navigation";
import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { detalheDesligamento } from "@/lib/rh/desligamentos";
import { DetalheDesligamentoRh } from "./detalhe-client";

export default async function DesligamentoPage({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("rh.desligamentos");
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/.test(id)) notFound();
  const [desligamento, editar, cancelar, reabrir] = await Promise.all([detalheDesligamento(id), podeAcessar("rh.desligamentos", "editar"), podeAcessar("rh.desligamentos", "excluir"), podeAcessar("rh.desligamentos.reabrir", "editar")]);
  if (!desligamento) notFound();
  return <DetalheDesligamentoRh desligamento={desligamento} pode={{ editar, cancelar, reabrir: editar && reabrir }} />;
}
