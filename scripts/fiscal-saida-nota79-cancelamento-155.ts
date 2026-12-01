/** Operação única de 01/12/2026: a NF-e 79 (série 6, pedido 100) foi cancelada na SEFAZ com o
 * código 155 (cancelamento homologado fora de prazo), que o sistema ainda não aceitava; o
 * documento ficou AUTORIZADO com cancelamento pendente e sem o protocolo do evento.
 * Busca o evento no emissor (somente leitura), valida o XML da SEFAZ pelo validador oficial e
 * registra CANCELADO com o protocolo e o XML do evento. Nada é transmitido.
 * Exige a versão do sistema que aceita o 155. Sem `--aplicar` desfaz tudo ao final (ensaio).
 * Executar: node --conditions=react-server --import tsx scripts/fiscal-saida-nota79-cancelamento-155.ts <usuarioId> [--aplicar] */
export {};
const DOCUMENTO = "cmx36unrf002q2ep3fsnnr0lc", CHAVE = "35261134599471000180550060000000791040793768", PROTOCOLO = "135265216317482";
class Ensaio extends Error {}

async function executar() {
  const [usuarioId, modo] = process.argv.slice(2), aplicar = modo === "--aplicar";
  if (!usuarioId || !process.env.DATABASE_URL) throw new Error("Informe o usuário administrador e a conexão explícita do alvo.");
  const { bancoPrincipal } = await import("../src/lib/prisma");
  const { decifrar } = await import("../src/lib/crypto");
  const { validarXmlCancelamentoBrasilNfe } = await import("../src/lib/fiscal-saida/brasilnfe/arquivos");
  let relatorio: unknown;
  try {
    const c = await bancoPrincipal.configuracaoBrasilNfe.findUnique({ where: { id: "singleton" } });
    if (!c?.tokenCifrado) throw new Error("Emissor sem configuração.");
    const r = await fetch("https://api.brasilnfe.com.br/services/fiscal/BuscarEventos", { method: "POST", redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", Token: decifrar(c.tokenCifrado, "grazing-hub-brasilnfe-token-v1") },
      body: JSON.stringify({ TipoAmbiente: 1, Chave: CHAVE, TipoEvento: 110111 }) });
    const resposta = await r.json() as { Eventos?: Record<string, unknown>[]; Error?: string }, e = resposta.Eventos?.[0];
    if (r.status !== 200 || resposta.Error || resposta.Eventos?.length !== 1 || !e || e.Chave !== CHAVE || e.TipoEvento !== 110111 || e.ModeloDocumento !== 55 || e.NumeroSequencial !== 1
      || ![135, 155].includes(e.CodStatusRespostaSefaz as number) || typeof e.NuProtocolo !== "string" || !/^\d{1,30}$/.test(e.NuProtocolo) || typeof e.Base64Xml !== "string") throw new Error("O emissor não mostra um único cancelamento homologado; nada foi alterado.");
    const protocoloCancelamento = e.NuProtocolo, codigo = e.CodStatusRespostaSefaz as number;
    await bancoPrincipal.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('fiscal-saida'))`;
      const u = await tx.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: { id: true, nome: true, ativo: true, perfilAcesso: { select: { sistema: true } } } });
      if (!u.ativo || u.perfilAcesso?.sistema !== "ADMINISTRADOR") throw new Error("Administrador ativo é obrigatório.");
      const d = await tx.documentoFiscalSaida.findUniqueOrThrow({ where: { id: DOCUMENTO } });
      const cnpj = (d.payload as { emitente?: { cnpj?: unknown } } | null)?.emitente?.cnpj;
      if (d.status !== "AUTORIZADO" || !d.cancelamentoPendente || d.protocoloCancelamento || d.acao || d.leaseToken || d.chaveFiscal !== CHAVE || d.protocolo !== PROTOCOLO || d.numero !== "79" || d.serie !== "6"
        || d.provedor !== "BRASIL_NFE" || d.ambiente !== "PRODUCAO" || d.modeloDocumento !== 55 || typeof cnpj !== "string") throw new Error("Documento diverge da auditoria; nada foi alterado.");
      // Validador oficial: emitente, chave, ambiente, tipo do evento, protocolo e código de homologação.
      const xml = validarXmlCancelamentoBrasilNfe(e.Base64Xml, { identidade: { documentoId: d.id, ambiente: "PRODUCAO", referencia: d.referenciaProvedor, chaveIdempotencia: d.id, ultimaSequencia: d.ultimaSequencia, emitenteCnpj: cnpj, modeloDocumento: 55 } as never,
        chave: CHAVE, protocoloCancelamento, numeroSequencialEvento: 1 });
      if (!xml.includes(`<nProt>${PROTOCOLO}</nProt>`)) throw new Error("O evento não cita o protocolo de autorização desta nota; nada foi alterado.");
      const sequencia = Math.max(d.ultimaSequencia, d.ultimaSequenciaObservada) + 1;
      await tx.eventoFiscalSaida.create({ data: { documentoId: d.id, chave: `conferencia-evento:${d.id}:cancelado`, tipo: "RETORNO", dados: {
        documentoId: d.id, status: "CANCELADO", ordenacao: "LOCAL_OBSERVACAO", sequenciaLocal: sequencia, chave: CHAVE, referencia: CHAVE, numero: d.numero, serie: d.serie, protocolo: PROTOCOLO, protocoloCancelamento,
        codigoSefaz: codigo, origem: "EVENTO_SEFAZ_RECUPERADO_NO_EMISSOR", usuarioId: u.id, observacao: "Cancelamento homologado fora de prazo (155), confirmado pelo XML do evento da SEFAZ." } } });
      const novo = await tx.documentoFiscalSaida.update({ where: { id: d.id }, data: { status: "CANCELADO", ultimaSequencia: sequencia, ultimaSequenciaObservada: sequencia, protocoloCancelamento, cancelamentoPendente: false,
        xmlCancelamento: xml, ultimoErro: null, acao: null, proximaTentativa: null, leaseToken: null, leaseAte: null } });
      relatorio = { nota: `${d.numero}/${d.serie}`, status: `${d.status} → ${novo.status}`, codigoSefaz: codigo, protocoloCancelamento, sequencia: `${d.ultimaSequencia} → ${sequencia}`, xmlValidado: xml.length, autor: u.nome };
      if (!aplicar) throw new Ensaio();
    }, { timeout: 60000 });
  } catch (erro) { if (!(erro instanceof Ensaio)) throw erro; }
  finally { await bancoPrincipal.$disconnect(); }
  console.log(JSON.stringify({ modo: aplicar ? "APLICADO" : "ENSAIO_DESFEITO", relatorio }, null, 1));
}
void executar().catch(e => { console.error(e instanceof Error ? e.message : "Operação não confirmada."); process.exitCode = 1; });
