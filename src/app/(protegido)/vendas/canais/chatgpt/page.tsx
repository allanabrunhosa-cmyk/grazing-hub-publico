import { exigirPermissao, podeAcessar } from "@/lib/permissoes/servidor";
import { credencialFeedDoAmbiente, enderecoFeedChatgpt } from "@/lib/feeds/chatgpt/acesso";
import { lerSituacaoFeedChatgpt } from "@/lib/feeds/chatgpt/armazenamento";
import { configuracaoWooDoAmbiente } from "@/lib/feeds/chatgpt/woocommerce";
import { FeedChatgpt } from "./feed-chatgpt-client";

export default async function FeedChatgptPage() {
  await exigirPermissao("vendas.produtos");
  const [editar, situacao] = await Promise.all([podeAcessar("vendas.produtos", "editar"), lerSituacaoFeedChatgpt()]);
  return <FeedChatgpt situacao={situacao} editar={editar} endereco={enderecoFeedChatgpt()}
    wooConfigurado={!!configuracaoWooDoAmbiente()} protegido={!!credencialFeedDoAmbiente()} />;
}
