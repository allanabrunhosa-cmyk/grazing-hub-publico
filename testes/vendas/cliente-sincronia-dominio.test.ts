import { describe, expect, it } from "vitest";
import { cadastroComEdicaoDoPedido, cobrancaSincronizada, compradorSincronizado, destinatarioSincronizado, entregaComTelefoneDoCliente, indiceCobrancaVinculada, livroCobrancas, telefoneCortadoPeloDdi, type CadastroSincronia } from "@/lib/vendas/cliente-sincronia-dominio";

const postal = (numero: string) => ({ pais: "Brasil", cep: "01001000", logradouro: "Rua fictícia", numero, complemento: "", bairro: "Centro", cidade: "São Paulo", uf: "SP" });
const certo = "+5519987654321", cortado = "+5555199876543";
const cliente = (extra: Partial<CadastroSincronia> = {}) => ({ id: "c", versao: 3, tipo: "PF", nome: "Pessoa Exemplo", primeiroNome: "Pessoa", sobrenome: "Exemplo", documento: "12345678901", razaoSocial: null, inscricaoEstadual: null,
  email: "pessoa@example.invalid", telefone: certo, contato: null, enderecos: [{ ...postal("10"), nome: "Endereço 1", destinatario: "" }] as unknown, entregaPadrao: null as unknown, ...extra });
const cobranca = (extra = {}) => ({ ...postal("10"), nome: "Cobrança", tipo: "PF", nomeCompleto: "Pessoa Exemplo", documento: "12345678901", telefone: cortado, selecionado: 0, enderecos: [], ...extra });
const terceiro = { tipo: "PJ", razaoSocial: "Terceira Exemplo Ltda", documento: "12345678000190", inscricaoEstadual: "ISENTO" };

describe("cadastro → pedido", () => {
  it("telefone e e-mail acompanham mesmo com a nota emitida; identidade não", () => {
    const antes = cliente({ telefone: cortado }), depois = cliente({ nome: "Pessoa Nova", email: "nova@example.invalid" });
    const comprador = { nome: "Pessoa Exemplo", telefone: cortado, email: "pessoa@example.invalid" };
    expect(compradorSincronizado(comprador, antes, depois, false)).toMatchObject({ nome: "Pessoa Exemplo", telefone: certo, email: "nova@example.invalid" });
    expect(compradorSincronizado(comprador, antes, depois, true)).toMatchObject({ nome: "Pessoa Nova" });
  });
  it("cadastro que nunca teve telefone não apaga o do pedido, mas a remoção explícita acompanha", () => {
    const vazio = cliente({ telefone: null });
    expect(compradorSincronizado({ telefone: certo }, vazio, vazio, true).telefone).toBe(certo);
    expect(cobrancaSincronizada(cobranca({ telefone: certo }), vazio, vazio, true)?.telefone).toBe(certo);
    expect(compradorSincronizado({ telefone: certo }, cliente(), vazio, true).telefone).toBeNull();
  });
  it("cobrança acompanha telefone e endereço; com nota emitida só o telefone", () => {
    const antes = cliente(), depois = cliente({ enderecos: [{ ...postal("99"), nome: "Endereço 1", destinatario: "" }] });
    expect(cobrancaSincronizada(cobranca(), antes, depois, true)).toMatchObject({ numero: "99", telefone: certo, selecionado: 0 });
    expect(cobrancaSincronizada(cobranca(), antes, depois, false)).toMatchObject({ numero: "10", telefone: certo });
  });
  it("CPF em branco no pedido sem nota é completado pelo cadastro", () => {
    const c = cliente(), semCpf = cobranca({ documento: "" });
    expect(cobrancaSincronizada(semCpf, c, c, true)?.documento).toBe("12345678901");
    expect(cobrancaSincronizada(semCpf, c, c, false)?.documento).toBe("");
    expect(compradorSincronizado({ documento: null }, c, c, true).documento).toBe("12345678901");
    expect(compradorSincronizado({ documento: null }, c, c, false).documento).toBeNull();
  });
  it("cobrança de terceiro sem correspondência não recebe dados do cliente", () => {
    const c = cobranca({ ...terceiro, ...postal("77"), selecionado: undefined });
    expect(cobrancaSincronizada(c, cliente({ telefone: cortado }), cliente(), true)).toBe(c);
    expect(indiceCobrancaVinculada(c, livroCobrancas(cliente({ documento: null })))).toBeNull();
  });
  it("destinatário acompanha só quando usava o telefone do cliente", () => {
    const antes = cliente({ telefone: "+5519912345678" }), depois = cliente();
    expect(destinatarioSincronizado({ nome: "A", contato: "+5519912345678" }, null, antes, depois, false)?.contato).toBe(certo);
    expect(destinatarioSincronizado({ nome: "A", contato: cortado }, null, antes, depois, false)?.contato).toBe(certo);
    expect(destinatarioSincronizado({ nome: "Portaria", contato: "+5511933334444" }, null, antes, depois, true)?.contato).toBe("+5511933334444");
  });
  it("entrega padrão que repetia o telefone do cliente também acompanha", () => {
    const entrega = { destinatario: { nome: "Pessoa Exemplo", contato: "+5519912345678" }, endereco: postal("10") } as never;
    expect(entregaComTelefoneDoCliente(entrega, "+5519912345678", certo)?.destinatario.contato).toBe(certo);
    expect(entregaComTelefoneDoCliente(entrega, "+5519900000000", certo)?.destinatario.contato).toBe("+5519912345678");
  });
  it("reconhece o número que perdeu o final pelo DDI", () => {
    expect(telefoneCortadoPeloDdi(cortado, certo)).toBe(true);
    expect(telefoneCortadoPeloDdi("+5555987654321", certo)).toBe(false);
  });
});

describe("pedido → cadastro", () => {
  const plano = (c: ReturnType<typeof cliente>, anterior: object | null, nova: object, extra = {}) => cadastroComEdicaoDoPedido(c, { cobranca: anterior, destinatario: null, endereco: null }, { cobranca: nova, ...extra });
  it("nada muda quando o pedido não alterou cobrança", () => expect(plano(cliente(), cobranca(), cobranca())).toBeNull());
  it("telefone e endereço da Principal vão ao cadastro sem mexer no restante", () => {
    const p = plano(cliente({ telefone: cortado }), cobranca(), cobranca({ telefone: certo, numero: "42" }))!;
    expect(p.entrada).toMatchObject({ telefone: certo, nome: "Pessoa Exemplo", documento: "12345678901", enderecos: [{ numero: "42" }] });
  });
  it("CPF informado no pedido completa o cadastro", () => {
    const c = cliente({ documento: null });
    expect(plano(c, cobranca({ documento: "" }), cobranca({ documento: "12345678901" }))!.entrada).toMatchObject({ documento: "12345678901", tipo: "PF" });
  });
  it("cobrança de terceiro nova entra no livro sem trocar a identidade do cliente", () => {
    const p = plano(cliente(), cobranca({ ...terceiro, ...postal("77"), selecionado: undefined }), cobranca({ ...terceiro, ...postal("78"), selecionado: undefined }))!;
    expect(p.indice).toBe(1);
    expect(p.entrada).toMatchObject({ tipo: "PF", documento: "12345678901", telefone: certo, enderecos: [{ numero: "10" }, { numero: "78", documento: "12345678000190" }] });
  });
  it("cliente sem endereço não vira a empresa terceira cobrada no pedido", () => {
    const c = cliente({ enderecos: [] });
    expect(plano(c, cobranca({ ...terceiro }), cobranca({ ...terceiro, numero: "42" }))).toBeNull();
    expect(plano(c, cobranca(), cobranca({ numero: "42" }))!.entrada).toMatchObject({ tipo: "PF", enderecos: [{ numero: "42", documento: "12345678901" }] });
  });
  it("destinatário editado atualiza a entrega correspondente do cadastro", () => {
    const entregaPadrao = { destinatario: { nome: "Pessoa Exemplo", primeiroNome: "", sobrenome: "", contato: cortado }, endereco: postal("10") };
    const p = cadastroComEdicaoDoPedido(cliente({ entregaPadrao }), { cobranca: null, destinatario: { nome: "Pessoa Exemplo", contato: cortado }, endereco: postal("10") }, { destinatario: { nome: "Pessoa Exemplo", contato: certo } })!;
    expect(p.entrada.entregaPadrao).toMatchObject({ destinatario: { contato: certo } });
  });
});
