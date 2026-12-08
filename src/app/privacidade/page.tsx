import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacidade — Grazing HUB" };

// Página pública exigida pelos provedores de entrada externa. Descreve somente o que o
// código faz hoje; ao mudar o fluxo de login, revisar este texto junto.
export default function Privacidade() {
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <h1 className="text-display">Privacidade no acesso ao Grazing HUB</h1>
      <p>O Grazing HUB é um sistema de gestão de uso interno. Só entra quem já tem uma conta criada pela administração da operação; não há cadastro aberto ao público.</p>

      <h2 className="text-lg font-semibold">Entrar com Google ou Apple</h2>
      <p>Quando você escolhe entrar com sua conta Google ou Apple, o Grazing HUB recebe do provedor apenas o seu endereço de e-mail e a confirmação de que ele foi verificado. Esse e-mail é usado para uma única finalidade: encontrar a conta que já existe no Grazing HUB com o mesmo endereço e abrir a sua sessão.</p>
      <p>O Grazing HUB não solicita nem recebe nome, foto, contatos, agenda, arquivos ou mensagens, não acessa nenhum outro serviço da sua conta e não guarda senhas nem credenciais do Google ou da Apple. Se o e-mail não corresponder a uma conta ativa, nenhum dado é gravado e nenhuma conta é criada.</p>

      <h2 className="text-lg font-semibold">Registros e cookies</h2>
      <p>Cada entrada ou tentativa recusada gera um registro de auditoria de acesso, visível somente à administração. O navegador guarda um cookie de sessão, necessário para manter você conectado por até sete dias, e, durante a ida ao provedor, um cookie temporário de segurança que expira em dez minutos. Não usamos cookies de publicidade nem de rastreamento.</p>

      <h2 className="text-lg font-semibold">Compartilhamento</h2>
      <p>Os dados de acesso não são vendidos nem compartilhados com terceiros para publicidade. O Google e a Apple tratam o seu login conforme as políticas deles: <a className="underline" href="https://policies.google.com/privacy">Política de Privacidade do Google</a> e <a className="underline" href="https://www.apple.com/br/legal/privacy/">Política de Privacidade da Apple</a>.</p>

      <h2 className="text-lg font-semibold">Como encerrar o acesso</h2>
      <p>Você pode remover a ligação com o Grazing HUB a qualquer momento nas configurações de segurança da sua conta Google ou Apple. Para desativar ou excluir a sua conta no Grazing HUB, fale com a administração da operação que concedeu o seu acesso.</p>
    </main>
  );
}
