import "server-only";
import { prisma } from "@/lib/prisma";
import { registrarAutenticacao } from "@/lib/atividades/autenticacao";
import { createSessionToken } from "@/lib/session-token";

/**
 * Abre sessão somente para conta que já existe no HUB, pelas mesmas condições do login
 * com senha. Entrada externa nunca cria usuário nem conclui convite pendente.
 */
export async function abrirSessaoPorEmailVerificado(email: string): Promise<string | null> {
  const usuario = await prisma.usuario.findUnique({ where: { email }, select: {
    id: true, email: true, nome: true, admin: true, ativo: true, excluidoEm: true, senhaDefinida: true, sessaoVersao: true,
  } });
  if (!usuario || !usuario.ativo || usuario.excluidoEm || !usuario.senhaDefinida) {
    await registrarAutenticacao(null, "LOGIN_RECUSADO");
    return null;
  }
  const token = await createSessionToken({
    userId: usuario.id, email: usuario.email, nome: usuario.nome, admin: usuario.admin, versao: usuario.sessaoVersao,
  });
  // Sem registro de auditoria não há sessão, como no login com senha.
  await registrarAutenticacao({ userId: usuario.id, nome: usuario.nome }, "LOGIN", "configuracoes.usuarios", true);
  return token;
}
