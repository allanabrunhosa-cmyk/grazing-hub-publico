import { indiceCobrancaVinculada, livroCobrancas, mesmoTelefone, registro, telefoneCortadoPeloDdi, type CadastroSincronia } from "./cliente-sincronia-dominio";
import { chaveEnderecoPostal } from "./cliente-enderecos";
import { digitosNacionaisTelefone, telefoneComDdiNoLugarDoDdd, telefoneOpcionalArmazenado } from "./telefone";

/** Regras puras do alinhamento de dados já gravados (`scripts/clientes-pedidos-alinhar-cadastro.ts`). */
export type PedidoAlinhamento = { numero: number; numeroCanal: string | null; status: string; compradorSnapshot: unknown; cobrancaSnapshot: unknown; destinatarioSnapshot: unknown };
const texto = (v: unknown) => typeof v === "string" ? v.trim() : "";
const digitos = (v: unknown) => texto(v).replace(/\D/g, "");
const nome = (v: unknown) => texto(v).normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");

/** Número gravado sem o final: DDI no lugar do DDD ou celular com um dígito a menos. */
export function telefoneIncompleto(valor: string | null) {
  return telefoneComDdiNoLugarDoDdd(valor) || /^[1-9]{2}9\d{7}$/.test(digitosNacionaisTelefone(valor));
}
function completa(atual: string | null, candidato: unknown) {
  const curto = digitosNacionaisTelefone(atual), inteiro = digitosNacionaisTelefone(texto(candidato));
  return telefoneCortadoPeloDdi(atual, candidato) || (curto.length === 10 && inteiro.length === 11 && inteiro.startsWith(curto));
}

/** Só devolve o número quando histórico e pedidos comprovam um único candidato. */
export function telefoneRecuperado(atual: string | null, historico: { antes: unknown; depois: unknown }[], pedidos: PedidoAlinhamento[]): string | null {
  const fontes = [...historico.flatMap(h => [registro(h.antes)?.telefone, registro(h.depois)?.telefone]),
    ...pedidos.flatMap(p => [registro(p.compradorSnapshot)?.telefone, registro(p.cobrancaSnapshot)?.telefone, registro(p.destinatarioSnapshot)?.contato])];
  const candidatos = new Set(fontes.filter(t => completa(atual, t) && !telefoneIncompleto(texto(t)) && telefoneOpcionalArmazenado(texto(t))).map(t => digitosNacionaisTelefone(texto(t))));
  return candidatos.size === 1 ? `+55${[...candidatos][0]}` : null;
}

/** CPF/CNPJ que só existe na cobrança Principal do pedido, no nome do próprio cliente. */
export function documentoSomenteNoPedido(cliente: CadastroSincronia, pedidos: PedidoAlinhamento[]): string | null {
  if (digitos(cliente.documento)) return null;
  const livro = livroCobrancas(cliente), titular = cliente.tipo === "PJ" ? cliente.razaoSocial : cliente.nome;
  const documentos = new Set(pedidos.filter(p => p.status === "CONFIRMADO").flatMap(p => {
    const c = registro(p.cobrancaSnapshot);
    if (!c || c.tipo !== cliente.tipo || indiceCobrancaVinculada(c, livro) !== 0 || nome(c.tipo === "PJ" ? c.razaoSocial : c.nomeCompleto) !== nome(titular)) return [];
    return digitos(c.documento).length === (c.tipo === "PJ" ? 14 : 11) ? [digitos(c.documento)] : [];
  }));
  return documentos.size === 1 ? [...documentos][0] : null;
}

/** Nada além do que foi corrigido pode mudar no cadastro. */
export function alteracoesIndevidas(antes: object, depois: object, corrigido: { telefone: boolean; documento: boolean }): string[] {
  const livres = new Set(["versao", "updatedAt", "enderecos", "entregaPadrao", ...(corrigido.telefone ? ["telefone"] : []), ...(corrigido.documento ? ["documento"] : [])]);
  const a = antes as Record<string, unknown>, b = depois as Record<string, unknown>, limpo = (v: unknown) => JSON.stringify(v ?? null);
  const postais = (v: unknown) => limpo(Array.isArray(v) ? v.map(e => chaveEnderecoPostal(e)) : []);
  // O cadastro grava o mesmo número com +55; só a escrita muda.
  return [...Object.keys(b).filter(k => !livres.has(k) && limpo(a[k]) !== limpo(b[k]) && !(k === "telefone" && mesmoTelefone(a[k], b[k]))), ...(postais(a.enderecos) === postais(b.enderecos) ? [] : ["enderecos"])];
}

/** Titular ou endereço diferentes entre pedido confirmado e cadastro: exige decisão humana. */
export function cobrancasDivergentes(cliente: CadastroSincronia, pedidos: PedidoAlinhamento[]) {
  const livro = livroCobrancas(cliente);
  return pedidos.filter(p => p.status === "CONFIRMADO").flatMap(p => {
    const c = registro(p.cobrancaSnapshot); if (!c) return [];
    const indice = indiceCobrancaVinculada(c, livro), alvo = indice === null ? null : livro[indice];
    const motivos = [...(!alvo ? ["sem correspondência no cadastro"] : []), ...(alvo && digitos(alvo.documento) !== digitos(c.documento) ? ["CPF/CNPJ"] : []), ...(alvo && chaveEnderecoPostal(alvo) !== chaveEnderecoPostal(c) ? ["endereço"] : [])];
    const resumo = (e: Record<string, unknown> | null) => e && Object.fromEntries(["nomeCompleto", "razaoSocial", "documento", "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf"].map(k => [k, e[k] ?? ""]));
    return motivos.length ? [{ numero: p.numero, numeroCanal: p.numeroCanal, motivos, pedido: resumo(c), cadastro: resumo(alvo as unknown as Record<string, unknown> | null) }] : [];
  });
}
