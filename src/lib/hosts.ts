/** O proxy precisa preservar Host. Não escolhemos o destino por X-Forwarded-Host. */
import { caminhoLoginExterno } from "./login-externo/provedores";
export const HOST_ETIQUETAS = "validades.grazinghub.com.br";
export const HOST_ETIQUETAS_LEGADO = "etiquetas.grazinghub.com.br";
export const CAMINHO_ETIQUETAS = "/producao/etiquetas";
export const CAMINHO_CONECTOR_ETIQUETAS = "/api/etiquetas/conector";
export const HOST_PEDIDOS = "pedidos.grazinghub.com.br";
export const HOST_ATENDIMENTO = "atendimento.grazinghub.com.br";
/** Rota do HUB que leva ao Atendimento sem novo login; relativa, para valer no host em que a sessão está. */
export const CAMINHO_ENTRADA_ATENDIMENTO = "/vendas/atendimento/entrar";
/** Rota do HUB que leva ao Validades sem novo login; relativa, para valer no host em que a sessão está. */
export const CAMINHO_ENTRADA_VALIDADES = "/producao/etiquetas/entrar";
/** Rota do HUB que leva ao Gestor de pedidos sem novo login. Fica fora de /vendas/pedidos, que o middleware encaminha. */
export const CAMINHO_ENTRADA_PEDIDOS = "/vendas/entrar-pedidos";
/** Chegada, no endereço dedicado, de quem veio do HUB com um passe de uso único. */
export const CAMINHO_CHEGADA_HUB = "/entrada-hub";
export const CAMINHO_PEDIDOS = "/vendas/pedidos";
export type IdentidadeInterface = "hub" | "etiquetas" | "pedidos";
const HOSTS_PUBLICOS = new Set(["grazinghub.com.br", "www.grazinghub.com.br", HOST_ETIQUETAS, HOST_ETIQUETAS_LEGADO, HOST_PEDIDOS]);

export function contextoDoHost(cabecalhos: Pick<Headers, "get">, producao = process.env.NODE_ENV === "production") {
  const host = cabecalhos.get("host")?.toLowerCase();
  if (!host) return null;
  const publico = HOSTS_PUBLICOS.has(host);
  const local = !producao && /^(localhost|127\.0\.0\.1|validades\.localhost|etiquetas\.localhost|pedidos\.localhost)(:\d{1,5})?$/.test(host);
  if (!publico && !local) return null;
  const encaminhado = cabecalhos.get("x-forwarded-host");
  if (encaminhado && encaminhado.toLowerCase() !== host) return null;
  const hostname = host.split(":")[0];
  const identidade: IdentidadeInterface = [HOST_ETIQUETAS, HOST_ETIQUETAS_LEGADO, "validades.localhost", "etiquetas.localhost"].includes(hostname)
    ? "etiquetas" : hostname === HOST_PEDIDOS || hostname === "pedidos.localhost" ? "pedidos" : "hub";
  return {
    host,
    identidade,
    dedicado: identidade !== "hub",
    origem: `${publico ? "https" : "http"}://${host}`,
  };
}

/** Endereço dedicado correspondente ao host atual: produção fixa; fora dela, o alias local na mesma porta. */
export function origemDedicada(contexto: { host: string; origem: string }, destino: "etiquetas" | "pedidos") {
  if (contexto.origem.startsWith("https://")) return `https://${destino === "pedidos" ? HOST_PEDIDOS : HOST_ETIQUETAS}`;
  const porta = contexto.host.split(":")[1];
  return `http://${destino === "pedidos" ? "pedidos" : "validades"}.localhost${porta ? `:${porta}` : ""}`;
}
export const origemEtiquetas = (contexto: { host: string; origem: string }) => origemDedicada(contexto, "etiquetas");

/**
 * Caminho (com consulta) de Pedidos pedido por quem vem do HUB. Só aceita página que o
 * endereço de Pedidos já serve; qualquer outra coisa vira a entrada do gestor. Nunca
 * devolve host, protocolo ou fragmento informados pelo cliente.
 */
export function destinoPedidosSeguro(valor: unknown) {
  if (typeof valor !== "string" || valor.length > 2000 || !valor.startsWith(`${CAMINHO_PEDIDOS}`) || valor.includes("\\")) return CAMINHO_PEDIDOS;
  let url: URL;
  try { url = new URL(valor, "https://destino.invalid"); } catch { return CAMINHO_PEDIDOS; }
  if (url.origin !== "https://destino.invalid") return CAMINHO_PEDIDOS;
  const dentro = url.pathname === CAMINHO_PEDIDOS || url.pathname.startsWith(`${CAMINHO_PEDIDOS}/`);
  return dentro && caminhoDedicadoPermitido(url.pathname, "pedidos") ? url.pathname + url.search : CAMINHO_PEDIDOS;
}

export function caminhoPublico(caminho: string) {
  return caminho === "/login" || caminho === "/login/recuperar" || caminho === "/login/redefinir" || caminhoLoginExterno(caminho) || caminho === "/privacidade" || caminho === "/termos-mapas" || caminho === "/privacidade-mapas";
}

export function recursoEstatico(caminho: string) {
  return caminho.startsWith("/_next/static/") || caminho === "/_next/image" ||
    caminho.startsWith("/browser-print/") || caminho.startsWith("/marca/") || caminho === "/logo-etiquetas.png" ||
    ["/favicon.ico", "/icon", "/window.svg", "/vercel.svg", "/next.svg", "/globe.svg", "/file.svg"].includes(caminho);
}

export function caminhoDedicadoPermitido(caminho: string, identidade: IdentidadeInterface = "etiquetas") {
  if (caminho === "/" || caminho === "/sem-acesso" || caminhoPublico(caminho)) return true;
  if (identidade === "etiquetas") return caminho === CAMINHO_ETIQUETAS || caminho === CAMINHO_CHEGADA_HUB
    || caminho.startsWith(`${CAMINHO_CONECTOR_ETIQUETAS}/`)
    || /^\/api\/etiquetas\/produtos\/[a-zA-Z0-9_-]{1,100}\/(foto|sifs)$/.test(caminho);
  if (identidade !== "pedidos") return false;
  if (caminho === CAMINHO_CHEGADA_HUB) return true;
  if (caminho === "/api/vendas/clientes/identidade" || caminho === "/api/vendas/pedidos/lista") return true;
  if (/^\/api\/vendas\/fotos\/[a-zA-Z0-9_-]{1,100}$/.test(caminho)) return true;
  if (/^\/api\/fiscal-saida\/[a-zA-Z0-9_-]{1,100}\/arquivo$/.test(caminho)) return true;
  if ([CAMINHO_PEDIDOS, `${CAMINHO_PEDIDOS}/novo`, `${CAMINHO_PEDIDOS}/gestao`, `${CAMINHO_PEDIDOS}/prontidao`].includes(caminho)) return true;
  // Somente as páginas de um pedido, sem admitir submódulos pela regra genérica de IDs.
  const segmentos = caminho.slice(`${CAMINHO_PEDIDOS}/`.length).split("/");
  if (!caminho.startsWith(`${CAMINHO_PEDIDOS}/`) || !segmentos[0] ||
      ["producao", "calendario", "gestao", "prontidao", "novo"].includes(segmentos[0])) return false;
  return segmentos.length === 1 || (segmentos.length === 2 && ["operacao", "comanda"].includes(segmentos[1]));
}
