import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { consultarColaboradores } from "@/lib/rh/colaboradores";
import { hojeCivilRh } from "@/lib/rh/datas";
import { consultarDesligamentos } from "@/lib/rh/desligamentos";
import { DesligamentosRh } from "./desligamentos-client";

export default async function DesligamentosPage() {
  await exigirPermissao("rh.desligamentos");
  const adicionar = await podeAcessar("rh.desligamentos", "adicionar");
  const [desligamentos, colaboradores] = await Promise.all([consultarDesligamentos(), adicionar ? consultarColaboradores() : []]);
  return <DesligamentosRh desligamentos={desligamentos} adicionar={adicionar} hoje={hojeCivilRh()}
    colaboradores={colaboradores.filter(c => ["ATIVO", "FERIAS", "AFASTADO"].includes(c.status)).map(c => ({ id: c.id, nome: c.nome, cargo: c.cargo ?? "" }))} />;
}
