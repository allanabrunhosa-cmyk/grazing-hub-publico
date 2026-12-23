/** Operação única de 22/12/2026, pedida pelo responsável: alinhar cadastro do cliente e pedidos já gravados.
 * 1. Recupera telefones que perderam o final (DDI no lugar do DDD ou um dígito a menos), só com um número comprovado no
 *    histórico do cadastro ou nos pedidos do cliente. 2. Completa o CPF/CNPJ do cadastro quando ele só existe na
 *    cobrança Principal do pedido, no nome do próprio cliente. 3. Leva telefone e e-mail do cadastro aos pedidos.
 * Não decide conflitos: lista-os. Não altera itens, valores nem documento fiscal; nada é transmitido.
 * Cada cliente é uma transação; sem `--aplicar` todas são desfeitas (ensaio). O detalhe tem dados pessoais: gravar fora do repositório.
 * Executar: node --conditions=react-server --import tsx scripts/clientes-pedidos-alinhar-cadastro.ts <usuarioId> <arquivo-detalhe.json> [--aplicar] */
import { writeFileSync } from "node:fs";
import { alteracoesIndevidas, cobrancasDivergentes, documentoSomenteNoPedido, telefoneIncompleto, telefoneRecuperado, type PedidoAlinhamento } from "../src/lib/vendas/cliente-sincronia-saneamento";

class Ensaio extends Error {}
async function executar() {
  const [usuarioId, arquivo, modo] = process.argv.slice(2), aplicar = modo === "--aplicar";
  if (!usuarioId || !arquivo || !process.env.DATABASE_URL) throw new Error("Informe o usuário administrador, o arquivo de detalhe e a conexão explícita do alvo.");
  const { bancoPrincipal: banco } = await import("../src/lib/prisma");
  const { salvarClienteNaTransacao } = await import("../src/lib/vendas/persistencia");
  const { prepararClienteParaSalvar } = await import("../src/lib/vendas/cliente-cobranca-servidor");
  const { sincronizarPedidosDoCliente, travarPedidosDoCliente } = await import("../src/lib/vendas/cliente-sincronia");
  const detalhe: Record<string, unknown[]> = { telefonesRecuperados: [], telefonesSemProva: [], documentosCompletados: [], divergenciasParaDecidir: [], falhas: [], pedidos: [] };
  try {
    const u = await banco.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: { id: true, nome: true, ativo: true, perfilAcesso: { select: { sistema: true } } } });
    if (!u.ativo || u.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new Error("Administrador ativo é obrigatório.");
    const autor = { userId: u.id, nome: u.nome };
    const comPedido = new Set((await banco.pedidoVenda.findMany({ where: { origem: "INTERNO", clienteId: { not: null }, status: { in: ["CONFIRMADO", "CANCELADO", "ESTORNADO"] } }, distinct: ["clienteId"], select: { clienteId: true } })).map(p => p.clienteId));
    const clientes = (await banco.clienteVenda.findMany({ where: { unificadoEmId: null }, orderBy: { id: "asc" } })).filter(c => comPedido.has(c.id) || telefoneIncompleto(c.telefone));
    for (const c of clientes) {
      const pedidos: PedidoAlinhamento[] = await banco.pedidoVenda.findMany({ where: { clienteId: c.id, origem: "INTERNO", status: { in: ["CONFIRMADO", "CANCELADO", "ESTORNADO"] } }, orderBy: { numero: "asc" }, select: { numero: true, numeroCanal: true, status: true, compradorSnapshot: true, cobrancaSnapshot: true, destinatarioSnapshot: true } });
      const cortado = telefoneIncompleto(c.telefone);
      const historico = cortado ? await banco.historicoCadastroVenda.findMany({ where: { registroId: c.id, entidade: "CLIENTE" }, select: { antes: true, depois: true } }) : [];
      const telefone = cortado ? telefoneRecuperado(c.telefone, historico, pedidos) : null, documento = documentoSomenteNoPedido(c, pedidos);
      const cliente = { id: c.id, nome: c.nome, telefone: c.telefone };
      if (cortado && !telefone) { detalhe.telefonesSemProva.push(cliente); continue; }
      if (!telefone && !documento && !pedidos.length) continue;
      try {
        const corrigir = !!(telefone || documento);
        const preparado = corrigir ? await prepararClienteParaSalvar({ ...c, dataNascimento: c.dataNascimento?.toISOString().slice(0, 10) ?? null, ...(telefone ? { telefone } : {}), ...(documento ? { documento } : {}) }) : null;
        await banco.$transaction(async tx => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vendas-cadastros'))`;
          if (preparado) await salvarClienteNaTransacao(tx, preparado.entrada, autor, "CADASTRO", preparado.comprovacao);
          const salvo = await tx.clienteVenda.findUniqueOrThrow({ where: { id: c.id } });
          const indevidas = preparado ? alteracoesIndevidas(c, salvo, { telefone: !!telefone, documento: !!documento }) : [];
          if (indevidas.length) throw new Error(`O salvamento mudaria também: ${indevidas.join(", ")}.`);
          await travarPedidosDoCliente(tx, c.id);
          await sincronizarPedidosDoCliente(tx, salvo, salvo, autor);
          const depois = await tx.pedidoVenda.findMany({ where: { clienteId: c.id, origem: "INTERNO", status: { in: ["CONFIRMADO", "CANCELADO", "ESTORNADO"] } }, orderBy: { numero: "asc" }, select: { numero: true, numeroCanal: true, status: true, compradorSnapshot: true, cobrancaSnapshot: true, destinatarioSnapshot: true } });
          const mudados = depois.flatMap((p, i) => { const campos = (["compradorSnapshot", "cobrancaSnapshot", "destinatarioSnapshot"] as const).filter(k => JSON.stringify(p[k]) !== JSON.stringify(pedidos[i][k])); return campos.length ? [{ numero: p.numero, numeroCanal: p.numeroCanal, status: p.status, campos: campos.map(k => ({ campo: k, antes: pedidos[i][k], depois: p[k] })) }] : []; });
          if (telefone) detalhe.telefonesRecuperados.push({ ...cliente, para: telefone });
          if (documento) detalhe.documentosCompletados.push({ ...cliente, documento });
          if (mudados.length) detalhe.pedidos.push({ cliente, mudados });
          const divergentes = cobrancasDivergentes(salvo, depois);
          if (divergentes.length) detalhe.divergenciasParaDecidir.push({ cliente, divergentes });
          if (!aplicar) throw new Ensaio();
        }, { timeout: 60000 });
      } catch (e) { if (!(e instanceof Ensaio)) detalhe.falhas.push({ cliente, telefone, documento, erro: e instanceof Error ? e.message.slice(0, 300) : "Falha" }); }
    }
  } finally { await banco.$disconnect(); }
  writeFileSync(arquivo, JSON.stringify(detalhe, null, 1));
  const pedidos = detalhe.pedidos.reduce<number>((n, x) => n + (x as { mudados: unknown[] }).mudados.length, 0);
  console.log(JSON.stringify({ modo: aplicar ? "APLICADO" : "ENSAIO_DESFEITO", ...Object.fromEntries(Object.entries(detalhe).map(([k, v]) => [k, v.length])), pedidos }, null, 1));
}
void executar().catch(e => { console.error(e instanceof Error ? e.message : "Operação não confirmada."); process.exitCode = 1; });
