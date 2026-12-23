import type { ClienteEntrada, EnderecoVenda, EntregaCliente, EntregaPadraoCliente } from "./dominio";
import { cobrancasDoCliente, LIMITE_COBRANCAS_CLIENTE, nomeAbaCobranca } from "./cliente-cobranca";
import { chaveEnderecoPostal, indiceEnderecoPostalDuplicado } from "./cliente-enderecos";
import { atualizarEntregaCliente, entregasDoCliente, indiceEntregaCliente, selecionarEntregaCliente } from "./cliente-entrega";
import { digitosNacionaisTelefone, telefoneOpcionalArmazenado } from "./telefone";

/** Regras puras do vínculo entre o cadastro único do cliente e as cópias guardadas nos pedidos. */
export type Registro = Record<string, unknown>;
export type CadastroSincronia = {
  tipo: string; nome: string; primeiroNome?: string | null; sobrenome?: string | null; documento: string | null; razaoSocial?: string | null; inscricaoEstadual?: string | null;
  email: string | null; telefone: string | null; contato: string | null; enderecos: unknown; entregaPadrao?: unknown;
};
const IDENTIDADE_COMPRADOR = ["nome", "primeiroNome", "sobrenome", "tipo", "documento", "razaoSocial", "inscricaoEstadual", "contato"] as const;
const TITULAR = ["tipo", "nomeCompleto", "documento", "razaoSocial", "inscricaoEstadual", "inscricaoMunicipal"] as const;
const POSTAL = ["pais", "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "codigoMunicipio"] as const;
const DESTINATARIO = ["nome", "primeiroNome", "sobrenome", "contato"] as const;

export const registro = (valor: unknown): Registro | null => valor && typeof valor === "object" && !Array.isArray(valor) ? valor as Registro : null;
const texto = (valor: unknown) => typeof valor === "string" ? valor.trim() : "";
const digitos = (valor: unknown) => texto(valor).replace(/\D/g, "");
const nomeComparavel = (valor: unknown) => texto(valor).normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
const cepComparavel = (campo: string, valor: unknown) => campo === "cep" ? texto(valor).replace(/[-.\s]/g, "") : texto(valor);
const mudou = (campos: readonly string[], a: Registro, b: Registro) => campos.some(c => cepComparavel(c, a[c]) !== cepComparavel(c, b[c]));
export const mesmoTelefone = (a: unknown, b: unknown) => digitosNacionaisTelefone(texto(a)) === digitosNacionaisTelefone(texto(b));
/** Cadastro que já estava sem o dado não apaga o que só o pedido conhece. */
const informado = (antes: unknown, depois: unknown) => !!texto(antes) || !!texto(depois);
const telefoneGravado = (valor: unknown) => telefoneOpcionalArmazenado(texto(valor)) ?? texto(valor);

/** Reconhece o número que perdeu os dois últimos dígitos porque o DDI entrou no lugar do DDD. */
export function telefoneCortadoPeloDdi(valor: unknown, correto: unknown) {
  const atual = digitosNacionaisTelefone(texto(valor)), certo = digitosNacionaisTelefone(texto(correto));
  return certo.length >= 10 && atual !== certo && atual.length === 11 && atual === `55${certo}`.slice(0, 11);
}

export function livroCobrancas(cliente: CadastroSincronia): EnderecoVenda[] {
  return cobrancasDoCliente({ ...cliente, tipo: cliente.tipo === "PJ" ? "PJ" : "PF", razaoSocial: cliente.razaoSocial ?? null, inscricaoEstadual: cliente.inscricaoEstadual ?? null,
    enderecos: (Array.isArray(cliente.enderecos) ? cliente.enderecos : []) as EnderecoVenda[] });
}

/** Qual cobrança do cadastro este pedido usa. Titular de terceiro sem correspondência fica sem vínculo. */
export function indiceCobrancaVinculada(cobranca: Registro | null, livro: EnderecoVenda[]): number | null {
  if (!cobranca || !livro.length) return null;
  if (cobranca.selecionado === 0) return 0;
  const documento = digitos(cobranca.documento), chave = chaveEnderecoPostal(cobranca);
  const mesmoTitular = livro.flatMap((e, i) => digitos(e.documento) === documento ? [i] : []);
  const exatas = chave === null ? [] : mesmoTitular.filter(i => chaveEnderecoPostal(livro[i]) === chave);
  if (exatas.length === 1) return exatas[0];
  if (typeof cobranca.selecionado === "number" && mesmoTitular.includes(cobranca.selecionado)) return cobranca.selecionado;
  if (documento && mesmoTitular.length === 1) return mesmoTitular[0];
  return livro.length === 1 && (!documento || !digitos(livro[0].documento)) && (!cobranca.tipo || !livro[0].tipo || cobranca.tipo === livro[0].tipo) ? 0 : null;
}

function indiceDepois(indice: number, antes: EnderecoVenda[], depois: EnderecoVenda[]): number | null {
  if (!depois.length) return null;
  if (indice === 0) return 0;
  const alvo = antes[indice], chave = chaveEnderecoPostal(alvo);
  const iguais = depois.flatMap((e, i) => i > 0 && digitos(e.documento) === digitos(alvo.documento) && chave !== null && chaveEnderecoPostal(e) === chave ? [i] : []);
  if (iguais.length === 1) return iguais[0];
  return antes.length === depois.length ? indice : null;
}

/** Contato acompanha sempre; identidade só acompanha enquanto a nota não fixou os dados do pedido. */
export function compradorSincronizado(comprador: Registro, antes: CadastroSincronia, depois: CadastroSincronia, identidade: boolean): Registro {
  const novo = { ...comprador };
  if (informado(antes.telefone, depois.telefone) && !mesmoTelefone(comprador.telefone, depois.telefone)) novo.telefone = depois.telefone;
  if (informado(antes.email, depois.email) && texto(comprador.email).toLowerCase() !== texto(depois.email).toLowerCase()) novo.email = depois.email;
  if (identidade) for (const campo of IDENTIDADE_COMPRADOR) if ((antes[campo] ?? "") !== (depois[campo] ?? "") || (campo === "documento" && !digitos(comprador.documento) && digitos(depois.documento))) novo[campo] = depois[campo] ?? null;
  return novo;
}

export function cobrancaSincronizada(cobranca: Registro | null, antes: CadastroSincronia, depois: CadastroSincronia, identidade: boolean): Registro | null {
  const livroAntes = livroCobrancas(antes), livroDepois = livroCobrancas(depois);
  const origem = indiceCobrancaVinculada(cobranca, livroAntes);
  const destino = origem === null ? null : indiceDepois(origem, livroAntes, livroDepois);
  if (!cobranca || origem === null || destino === null) return cobranca;
  const de = livroAntes[origem] as unknown as Registro, para = livroDepois[destino] as unknown as Registro;
  const novo = { ...cobranca };
  const telefoneMudou = destino === 0 ? informado(de.telefone, para.telefone) && !mesmoTelefone(cobranca.telefone, para.telefone) : !mesmoTelefone(de.telefone, para.telefone) && !mesmoTelefone(cobranca.telefone, para.telefone);
  if (telefoneMudou) novo.telefone = telefoneGravado(para.telefone);
  if (!identidade) {
    const selecionado = typeof cobranca.selecionado === "number" ? cobranca.selecionado : -1;
    if (telefoneMudou && Array.isArray(cobranca.enderecos)) novo.enderecos = cobranca.enderecos.map((e, i) => i === selecionado ? { ...registro(e), telefone: novo.telefone } : e);
    return novo;
  }
  const copiar = (campos: readonly string[]) => { for (const campo of campos) if (para[campo] === undefined) delete novo[campo]; else novo[campo] = para[campo]; };
  // CPF/CNPJ em branco no pedido é completado pelo cadastro do mesmo titular.
  const semDocumento = !digitos(cobranca.documento) && !!digitos(para.documento) && (!cobranca.tipo || cobranca.tipo === para.tipo);
  if (semDocumento || mudou(TITULAR, de, para)) copiar([...TITULAR, "titularPendente"]);
  if (mudou(POSTAL, de, para)) copiar(POSTAL);
  if (JSON.stringify(novo) === JSON.stringify(cobranca) && cobranca.selecionado === destino) return cobranca;
  return comLivro(novo, livroDepois, destino);
}

/** O pedido guarda a cobrança usada e a posição dela no cadastro, para continuar vinculado. */
export function comLivro(cobranca: Registro, livro: EnderecoVenda[], selecionado: number): Registro {
  const propria = Object.fromEntries(Object.entries(cobranca).filter(([campo]) => !["enderecos", "selecionado", "nome", "destinatario"].includes(campo)));
  return { ...propria, nome: "Cobrança", enderecos: livro.map((e, i) => i === selecionado ? { ...e, ...propria } : e), selecionado };
}

function indiceEntregaDoPedido(padrao: unknown, endereco: unknown, nome: unknown): number | null {
  const chave = chaveEnderecoPostal(endereco);
  if (chave === null) return null;
  const indices = entregasDoCliente(padrao as EntregaPadraoCliente | null).flatMap((e, i) => chaveEnderecoPostal(e.endereco) === chave && (nome === undefined || nomeComparavel(e.destinatario.nome) === nomeComparavel(nome)) ? [i] : []);
  return indices.length === 1 ? indices[0] : null;
}

export function destinatarioSincronizado(destinatario: Registro | null, endereco: unknown, antes: CadastroSincronia, depois: CadastroSincronia, emAberto: boolean): Registro | null {
  if (!destinatario) return destinatario;
  const novo = { ...destinatario };
  const eraDoCliente = !!digitos(destinatario.contato) && mesmoTelefone(destinatario.contato, antes.telefone);
  if (digitos(depois.telefone) && !mesmoTelefone(destinatario.contato, depois.telefone) && (eraDoCliente || telefoneCortadoPeloDdi(destinatario.contato, depois.telefone))) novo.contato = telefoneGravado(depois.telefone);
  if (!emAberto) return novo;
  const origem = indiceEntregaDoPedido(antes.entregaPadrao, endereco, destinatario.nome), destino = indiceEntregaDoPedido(depois.entregaPadrao, endereco, undefined);
  if (origem === null || destino === null) return novo;
  const de = entregasDoCliente(antes.entregaPadrao as EntregaPadraoCliente)[origem].destinatario as Registro, para = entregasDoCliente(depois.entregaPadrao as EntregaPadraoCliente)[destino].destinatario as Registro;
  for (const campo of DESTINATARIO) if (texto(de[campo]) !== texto(para[campo])) novo[campo] = para[campo] ?? "";
  return novo;
}

/** Entregas do cadastro que repetiam o telefone do cliente acompanham a troca do número. */
export function entregaComTelefoneDoCliente(padrao: EntregaPadraoCliente | null | undefined, anterior: string | null, atual: string | null): EntregaPadraoCliente | null | undefined {
  if (!padrao || !digitos(atual) || mesmoTelefone(anterior, atual)) return padrao;
  const trocar = <T extends EntregaCliente>(e: T): T => digitos(e.destinatario?.contato) && mesmoTelefone(e.destinatario.contato, anterior) ? { ...e, destinatario: { ...e.destinatario, contato: telefoneGravado(atual) } } : e;
  return { ...trocar(padrao), ...(padrao.enderecos ? { enderecos: padrao.enderecos.map(trocar) } : {}) };
}

type CadastroPedido = CadastroSincronia & { id: string; versao: number };
type PedidoAnterior = { cobranca: unknown; destinatario: unknown; endereco: unknown };
export type EdicaoClientePedido = { cobranca?: unknown; destinatario?: unknown };
export type PlanoCadastroPedido = { entrada: Registro; indice: number | null; titular: boolean; postal: boolean };

/** Sem endereço no cadastro, a cobrança do pedido só vira a Principal quando é do próprio cliente. */
function cobrancaDoProprioCliente(cliente: CadastroSincronia, titular: Registro) {
  if (titular.tipo && titular.tipo !== cliente.tipo) return false;
  return !digitos(titular.documento) || !digitos(cliente.documento) || digitos(titular.documento) === digitos(cliente.documento);
}

/** Leva ao cadastro somente o que foi alterado no pedido. `null`: nada do cadastro mudou. */
export function cadastroComEdicaoDoPedido(cliente: CadastroPedido, pedido: PedidoAnterior, edicao: EdicaoClientePedido): PlanoCadastroPedido | null {
  const livro = livroCobrancas(cliente), anterior = registro(pedido.cobranca), nova = registro(edicao.cobranca);
  const campos: Registro = {};
  let enderecos = (Array.isArray(cliente.enderecos) ? cliente.enderecos as Registro[] : []).map(e => ({ ...e, pais: e.pais ?? "Brasil" }) as Registro);
  let indice: number | null = null, titular = false, postal = false;
  if (nova) {
    const base = anterior ?? {};
    titular = !!nova.tipo && mudou(TITULAR, base, nova); postal = mudou(POSTAL.filter(c => c !== "codigoMunicipio"), base, nova);
    const telefone = Object.hasOwn(nova, "telefone") && !mesmoTelefone(base.telefone, nova.telefone);
    if (titular || postal || telefone) {
      indice = livro.length ? indiceCobrancaVinculada(anterior, livro) : 0;
      const recorte = (lista: readonly string[]) => Object.fromEntries(lista.filter(c => nova[c] !== undefined).map(c => [c, nova[c]]));
      const pessoaCobrada = nova.tipo ? nova : base;
      if (!livro.length && !cobrancaDoProprioCliente(cliente, pessoaCobrada)) { indice = null; titular = postal = false; }
      else if (indice === null || !livro.length) {
        // Titular sem correspondência entra no livro; endereço já cadastrado para outro titular fica só no pedido.
        if (livro.length >= LIMITE_COBRANCAS_CLIENTE || indiceEnderecoPostalDuplicado(livro, nova) !== null) { indice = null; titular = postal = false; }
        else { indice = livro.length; titular = postal = true; enderecos = [...enderecos, { ...Object.fromEntries(TITULAR.filter(c => pessoaCobrada[c] !== undefined).map(c => [c, pessoaCobrada[c]])), ...recorte(POSTAL), telefone: telefoneGravado(nova.telefone), nome: nomeAbaCobranca(indice), destinatario: "" }]; }
      } else {
        const alterado: Registro = { ...enderecos[indice], ...(titular ? recorte(TITULAR) : {}), ...(telefone ? { telefone: telefoneGravado(nova.telefone) } : {}) };
        if (postal) { for (const c of POSTAL) delete alterado[c]; Object.assign(alterado, recorte(POSTAL)); }
        enderecos = enderecos.map((e, i) => i === indice ? alterado : e);
      }
      if (indice === 0) {
        if (telefone || !livro.length) campos.telefone = telefoneGravado(nova.telefone) || null;
        if (titular && nova.tipo) {
          campos.tipo = nova.tipo; campos.documento = digitos(nova.documento) || null;
          if (nova.tipo === "PJ") Object.assign(campos, { razaoSocial: nova.razaoSocial, inscricaoEstadual: nova.inscricaoEstadual, ...(cliente.tipo === "PJ" ? {} : { nome: nova.razaoSocial }) });
          else if (texto(nova.nomeCompleto) !== cliente.nome) { const partes = texto(nova.nomeCompleto).split(/\s+/); Object.assign(campos, { nome: texto(nova.nomeCompleto), primeiroNome: partes[0] ?? "", sobrenome: partes.slice(1).join(" ") }); }
        }
      }
    }
  }
  const pessoa = registro(edicao.destinatario), pessoaAnterior = registro(pedido.destinatario) ?? {};
  let entregaPadrao = cliente.entregaPadrao as ClienteEntrada["entregaPadrao"];
  let mudouEntrega = false;
  if (pessoa && (mudou(["nome"], pessoaAnterior, pessoa) || !mesmoTelefone(pessoaAnterior.contato, pessoa.contato))) {
    const posicao = indiceEntregaDoPedido(entregaPadrao, pedido.endereco, pessoaAnterior.nome);
    if (posicao !== null) {
      const atual = entregasDoCliente(entregaPadrao)[posicao];
      const destinatario = Object.fromEntries(DESTINATARIO.map(c => [c, texto(pessoa[c])])) as EntregaCliente["destinatario"];
      entregaPadrao = selecionarEntregaCliente(atualizarEntregaCliente(entregaPadrao, { ...atual, destinatario }, posicao), indiceEntregaCliente(entregaPadrao));
      mudouEntrega = true;
    }
  }
  if (indice === null && !mudouEntrega) return null;
  return { entrada: { ...cliente, ...campos, enderecos, entregaPadrao: entregaPadrao ?? null }, indice, titular, postal };
}

/** Após salvar, o pedido repete o que ficou no cadastro, inclusive a correção oficial do CNPJ. */
export function cobrancaDoCadastroSalvo(cobranca: Registro, salvo: CadastroSincronia, plano: Pick<PlanoCadastroPedido, "indice" | "titular" | "postal">): Registro {
  const livro = livroCobrancas(salvo);
  if (plano.indice === null || !livro[plano.indice]) return cobranca;
  const cadastro = livro[plano.indice] as unknown as Registro, novo = { ...cobranca };
  for (const campo of [...(plano.titular ? TITULAR : []), ...(plano.postal ? POSTAL : [])]) if (cadastro[campo] === undefined) delete novo[campo]; else novo[campo] = cadastro[campo];
  return comLivro(novo, livro, plano.indice);
}
