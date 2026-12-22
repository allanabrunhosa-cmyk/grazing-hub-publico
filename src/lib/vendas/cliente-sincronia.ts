import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type ClienteVenda } from "@/generated/prisma/client";
import { cobrancaSincronizada, compradorSincronizado, destinatarioSincronizado, registro, type Registro } from "./cliente-sincronia-dominio";

type Autor = { userId: string; nome: string };
export const EVENTO_CADASTRO_SINCRONIZADO = "CADASTRO_SINCRONIZADO";
const MOTIVO = "Dados atualizados pelo cadastro do cliente.";
const json = (valor: unknown) => JSON.parse(JSON.stringify(valor)) as Prisma.InputJsonValue;
const jsonOuNulo = (valor: Registro | null) => valor ? json(valor) : Prisma.DbNull;

/** Nota transmitida ou em transmissão fixa titular e endereço; telefone e e-mail não fazem parte dela. */
export function notaFixaIdentidade(documentos: { status: string; ambiente: string; acao: string | null }[]) {
  return documentos.some(d => d.ambiente !== "HOMOLOGACAO" && (d.acao !== null || !["SEM_EMISSOR", "PREPARADO", "REJEITADO", "CANCELADO"].includes(d.status)));
}
export async function pedidoComIdentidadeFixada(tx: Prisma.TransactionClient, pedidoId: string) {
  return notaFixaIdentidade(await tx.documentoFiscalSaida.findMany({ where: { pedidoId }, select: { status: true, ambiente: true, acao: true } }))
    || await tx.historicoPedidoVenda.count({ where: { pedidoId, tipo: "DOCUMENTO_FISCAL_EXTERNO" } }) > 0;
}

const pedidosDoCliente = (clienteId: string) => ({ clienteId, origem: "INTERNO", status: { in: ["RASCUNHO", "CONFIRMADO", "CANCELADO", "ESTORNADO"] } }) satisfies Prisma.PedidoVendaWhereInput;
/** Trava os pedidos antes da linha do cliente, na mesma ordem das operações de crédito e devolução. */
export async function travarPedidosDoCliente(tx: Prisma.TransactionClient, clienteId: string) {
  const ids = (await tx.pedidoVenda.findMany({ where: pedidosDoCliente(clienteId), select: { id: true }, orderBy: { id: "asc" } })).map(p => p.id);
  if (ids.length) await tx.$queryRaw`SELECT id FROM "PedidoVenda" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
}

/**
 * O cadastro é a fonte única: salvar o cliente atualiza a cópia dos pedidos dele na mesma transação.
 * Pedidos do iFood e históricos importados conservam o dado recebido da origem.
 */
export async function sincronizarPedidosDoCliente(tx: Prisma.TransactionClient, antes: ClienteVenda, depois: ClienteVenda, autor: Autor, ignorarPedidoId?: string): Promise<number> {
  const pedidos = await tx.pedidoVenda.findMany({ where: { ...pedidosDoCliente(depois.id), ...(ignorarPedidoId ? { id: { not: ignorarPedidoId } } : {}) }, orderBy: { id: "asc" }, select: { id: true, versao: true, status: true, statusOperacional: true, rascunho: true, compradorSnapshot: true, cobrancaSnapshot: true, destinatarioSnapshot: true, enderecoSnapshot: true } });
  let atualizados = 0;
  for (const pedido of pedidos) {
    const dados: Prisma.PedidoVendaUpdateManyMutationInput = {}, fotoAntes: Registro = {}, fotoDepois: Registro = {};
    const registrar = (campo: "rascunho" | "compradorSnapshot" | "cobrancaSnapshot" | "destinatarioSnapshot", anterior: Registro | null, novo: Registro | null) => {
      if (JSON.stringify(anterior) === JSON.stringify(novo)) return;
      dados[campo] = jsonOuNulo(novo); fotoAntes[campo] = anterior; fotoDepois[campo] = novo;
    };
    if (pedido.status === "RASCUNHO") {
      const rascunho = registro(pedido.rascunho);
      if (!rascunho) continue;
      const cobranca = registro(rascunho.cobranca), novo = { ...rascunho };
      if (cobranca) {
        const vinculada = { ...cobranca, ...(Array.isArray(rascunho.enderecosCobranca) ? { enderecos: rascunho.enderecosCobranca, selecionado: rascunho.cobrancaSelecionada ?? 0 } : {}) };
        const sincronizada = cobrancaSincronizada(vinculada, antes, depois, true)!;
        if (sincronizada !== vinculada && Array.isArray(sincronizada.enderecos)) {
          novo.enderecosCobranca = sincronizada.enderecos; novo.cobrancaSelecionada = sincronizada.selecionado; novo.cobranca = sincronizada.enderecos[sincronizada.selecionado as number];
        }
      }
      if (rascunho.destinatario) novo.destinatario = destinatarioSincronizado(registro(rascunho.destinatario), rascunho.endereco, antes, depois, true);
      registrar("rascunho", rascunho, novo);
    } else {
      const comprador = registro(pedido.compradorSnapshot), cobranca = registro(pedido.cobrancaSnapshot), destinatario = registro(pedido.destinatarioSnapshot);
      const identidade = pedido.status === "CONFIRMADO" && !await pedidoComIdentidadeFixada(tx, pedido.id);
      if (comprador) registrar("compradorSnapshot", comprador, compradorSincronizado(comprador, antes, depois, identidade));
      registrar("cobrancaSnapshot", cobranca, cobrancaSincronizada(cobranca, antes, depois, identidade));
      registrar("destinatarioSnapshot", destinatario, destinatarioSincronizado(destinatario, pedido.enderecoSnapshot, antes, depois, pedido.status === "CONFIRMADO" && pedido.statusOperacional !== "ENTREGUE"));
    }
    if (!Object.keys(dados).length) continue;
    await tx.pedidoVenda.update({ where: { id: pedido.id }, data: { ...dados, versao: { increment: 1 } } });
    const chaveOperacao = `cadastro-${createHash("sha256").update(`${depois.id}:${depois.versao}:${pedido.id}:${pedido.versao}`).digest("hex")}`;
    await tx.historicoPedidoVenda.create({ data: { pedidoId: pedido.id, tipo: EVENTO_CADASTRO_SINCRONIZADO, chaveOperacao, hashOperacao: createHash("sha256").update(JSON.stringify(fotoDepois)).digest("hex"),
      usuarioId: autor.userId, usuarioNome: autor.nome, versaoAnterior: pedido.versao, versaoNova: pedido.versao + 1, motivo: MOTIVO, antes: json(fotoAntes), depois: json(fotoDepois) } });
    atualizados++;
  }
  return atualizados;
}
