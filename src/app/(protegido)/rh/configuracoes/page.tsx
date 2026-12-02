import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { consultarConfiguracaoRh } from "@/lib/rh/configuracoes";
import { ConfiguracoesRh } from "./configuracoes-client";

export default async function ConfiguracoesRhPage() {
  await exigirPermissao("rh.configuracoes");
  const [configuracao, editar] = await Promise.all([consultarConfiguracaoRh(), podeAcessar("rh.configuracoes", "editar")]);
  return <ConfiguracoesRh configuracao={configuracao} editar={editar} />;
}
