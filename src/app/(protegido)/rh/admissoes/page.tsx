import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { consultarAdmissoes } from "@/lib/rh/admissoes";
import { consultarCargos } from "@/lib/rh/colaboradores";
import { hojeCivilRh } from "@/lib/rh/datas";
import { AdmissoesRh } from "./admissoes-client";

export default async function AdmissoesPage() {
  await exigirPermissao("rh.admissoes");
  const [admissoes, cargos, adicionar] = await Promise.all([consultarAdmissoes(), consultarCargos(), podeAcessar("rh.admissoes", "adicionar")]);
  return <AdmissoesRh admissoes={admissoes} cargos={cargos.filter(c => c.ativo)} adicionar={adicionar} hoje={hojeCivilRh()} />;
}
