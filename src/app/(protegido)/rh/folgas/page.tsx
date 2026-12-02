import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { consultarFolgas } from "@/lib/rh/escalas";
import { FolgasRh } from "./folgas-client";

export default async function FolgasPage() {
  await exigirPermissao("rh.folgas");
  const [painel, adicionar, editar] = await Promise.all([consultarFolgas(), podeAcessar("rh.folgas", "adicionar"), podeAcessar("rh.folgas", "editar")]);
  return <FolgasRh painel={painel} adicionar={adicionar} editar={editar} />;
}
