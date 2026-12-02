import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { hojeCivilRh } from "@/lib/rh/datas";
import { consultarEscala } from "@/lib/rh/escalas";
import { EscalasRh } from "./escalas-client";

export default async function EscalasPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  await exigirPermissao("rh.escalas");
  const pedido = (await searchParams).mes ?? "", mes = /^20\d{2}-(0[1-9]|1[0-2])$/.test(pedido) ? pedido : hojeCivilRh().slice(0, 7);
  const [escala, editar] = await Promise.all([consultarEscala(mes), podeAcessar("rh.escalas", "editar")]);
  return <EscalasRh key={mes} escala={escala} editar={editar} />;
}
