import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { diaValido, hojeCivilRh } from "@/lib/rh/datas";
import { consultarFreelancers, consultarQuadro, historicoPlantao } from "@/lib/rh/plantao";
import { PlantaoRh } from "./plantao-client";

export default async function PlantaoPage({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const sessao = await exigirPermissao("rh.plantao");
  const hoje = hojeCivilRh(), pedido = (await searchParams).dia, dia = diaValido(pedido) && pedido <= hoje ? pedido : hoje;
  const [quadro, historico, freelancers, adicionar, editar] = await Promise.all([consultarQuadro(dia), historicoPlantao(), consultarFreelancers(), podeAcessar("rh.plantao", "adicionar"), podeAcessar("rh.plantao", "editar")]);
  return <PlantaoRh key={`${dia}|${quadro.versao}`} quadro={quadro} historico={historico} freelancers={freelancers} pode={{ adicionar, editar, administrador: sessao.admin }} />;
}
