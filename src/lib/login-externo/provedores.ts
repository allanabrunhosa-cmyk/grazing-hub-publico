// Entrada com conta Google ou Apple (OpenID Connect). Sem dependências de servidor:
// este arquivo também é lido pelo middleware para reconhecer os caminhos públicos.
export const PROVEDORES_EXTERNOS = ["google", "apple"] as const;
export type ProvedorExterno = (typeof PROVEDORES_EXTERNOS)[number];

export const NOME_PROVEDOR: Record<ProvedorExterno, string> = { google: "Google", apple: "Apple" };

export function provedorExterno(valor: unknown): ProvedorExterno | null {
  return PROVEDORES_EXTERNOS.includes(valor as ProvedorExterno) ? (valor as ProvedorExterno) : null;
}

export function caminhoInicioExterno(provedor: ProvedorExterno) {
  return `/login/externo/${provedor}`;
}

export function caminhoRetornoExterno(provedor: ProvedorExterno) {
  return `/login/externo/${provedor}/retorno`;
}

/** Somente início e retorno dos provedores conhecidos; nada mais sob /login/externo. */
export function caminhoLoginExterno(caminho: string) {
  return PROVEDORES_EXTERNOS.some(p => caminho === caminhoInicioExterno(p) || caminho === caminhoRetornoExterno(p));
}

// A Apple devolve o resultado por POST vindo do próprio domínio dela (form_post).
// A rota confere estado assinado e nonce; a origem do navegador não é a do HUB.
export const CAMINHO_RETORNO_APPLE = caminhoRetornoExterno("apple");

type Ambiente = Record<string, string | undefined>;

export type ConfiguracaoProvedor = {
  provedor: ProvedorExterno;
  clientId: string;
  autorizacao: string;
  token: string;
  chaves: string;
  emissores: string[];
} & ({ provedor: "google"; clientSecret: string } | { provedor: "apple"; teamId: string; keyId: string; chavePrivada: string });

const preenchido = (v: string | undefined) => (v ?? "").trim();

/** Provedor sem todas as credenciais fica desligado: o botão não aparece e a rota responde 404. */
export function configuracaoProvedor(provedor: ProvedorExterno, env: Ambiente = process.env): ConfiguracaoProvedor | null {
  if (provedor === "google") {
    const clientId = preenchido(env.LOGIN_GOOGLE_CLIENT_ID), clientSecret = preenchido(env.LOGIN_GOOGLE_CLIENT_SECRET);
    if (!clientId || !clientSecret) return null;
    return {
      provedor, clientId, clientSecret,
      autorizacao: "https://accounts.google.com/o/oauth2/v2/auth",
      token: "https://oauth2.googleapis.com/token",
      chaves: "https://www.googleapis.com/oauth2/v3/certs",
      emissores: ["https://accounts.google.com", "accounts.google.com"],
    };
  }
  const clientId = preenchido(env.LOGIN_APPLE_CLIENT_ID), teamId = preenchido(env.LOGIN_APPLE_TEAM_ID), keyId = preenchido(env.LOGIN_APPLE_KEY_ID);
  // Painéis de ambiente costumam gravar a chave .p8 em uma linha, com \n literal.
  const chavePrivada = preenchido(env.LOGIN_APPLE_CHAVE_PRIVADA).replace(/\\n/g, "\n");
  if (!clientId || !teamId || !keyId || !chavePrivada) return null;
  return {
    provedor, clientId, teamId, keyId, chavePrivada,
    autorizacao: "https://appleid.apple.com/auth/authorize",
    token: "https://appleid.apple.com/auth/token",
    chaves: "https://appleid.apple.com/auth/keys",
    emissores: ["https://appleid.apple.com"],
  };
}

export function provedoresConfigurados(env: Ambiente = process.env): ProvedorExterno[] {
  return PROVEDORES_EXTERNOS.filter(p => configuracaoProvedor(p, env));
}
