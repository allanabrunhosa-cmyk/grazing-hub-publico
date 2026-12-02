import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { consultarCargos, consultarColaboradores } from "@/lib/rh/colaboradores";
import { ColaboradoresRh } from "./colaboradores-client";

export default async function ColaboradoresPage() {
  await exigirPermissao("rh.colaboradores");
  const [colaboradores, cargos, adicionar, editar, verDados, editarDados] = await Promise.all([
    consultarColaboradores(), consultarCargos(), podeAcessar("rh.colaboradores", "adicionar"), podeAcessar("rh.colaboradores", "editar"),
    podeAcessar("rh.colaboradores.dados"), podeAcessar("rh.colaboradores.dados", "editar"),
  ]);
  return <ColaboradoresRh {...{ colaboradores, cargos, adicionar, editar, verDados, editarDados }} />;
}
