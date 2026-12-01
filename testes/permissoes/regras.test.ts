import { describe, expect, it } from "vitest";
import { acessoPermite, permissaoEfetiva, todasPermissoes, validarPermissoes, validarExcecoes, recursoDaRota } from "@/lib/permissoes/catalogo";
describe("perfis e exceções", () => {
  it("bloqueia tudo que não foi concedido", () => expect(permissaoEfetiva({}, {}, "compras", "editar")).toBe(false));
  it("não transforma visualizar em permissão de escrita", () => expect(permissaoEfetiva({ compras: ["visualizar"] }, {}, "compras", "adicionar")).toBe(false));
  it("exceção pode permitir ou negar sem alterar o perfil", () => {
    const perfil = { compras: ["visualizar", "editar"] as ("visualizar"|"editar")[] };
    expect(permissaoEfetiva(perfil, { compras: { editar: false } }, "compras", "editar")).toBe(false);
    expect(permissaoEfetiva(perfil, { compras: { adicionar: true } }, "compras", "adicionar")).toBe(true);
    expect(perfil.compras).toEqual(["visualizar", "editar"]);
  });
  it("bloquear visualização impede qualquer escrita", () => expect(permissaoEfetiva({ compras: ["visualizar", "editar"] }, { compras: { visualizar: false } }, "compras", "editar")).toBe(false));
  it("as ações não personalizadas continuam acompanhando o perfil", () => {
    const excecoes = { compras: { excluir: false } };
    expect(permissaoEfetiva({ compras: ["visualizar"] }, excecoes, "compras", "editar")).toBe(false);
    expect(permissaoEfetiva({ compras: ["visualizar", "editar"] }, excecoes, "compras", "editar")).toBe(true);
  });
  it("valida recursos e ações no servidor", () => {
    expect(() => validarPermissoes({ compras: ["superadmin"] })).toThrow();
    expect(() => validarPermissoes({ inexistente: ["visualizar"] })).toThrow();
    expect(() => validarPermissoes({ compras: ["editar"] })).toThrow();
    expect(() => validarExcecoes({ compras: { editar: "sim" } }, {})).toThrow();
    expect(validarExcecoes({ compras: { editar: false, visualizar: true } }, { compras: ["visualizar"] })).toEqual({});
  });
  it("mapeia rotas específicas antes das gerais", () => {
    expect(recursoDaRota("/vendas/bi")).toBe("vendas.bi");
    expect(recursoDaRota("/inventario/contagem/123")).toBe("inventario.contagem");
    expect(recursoDaRota("/financeiro/movimentacoes")).toBe("financeiro.movimentacoes");
    expect(recursoDaRota("/configuracoes/usuarios")).toBe("configuracoes.usuarios");
  });
  it("separa consulta, exportação, contatos e custos do Dashboard sem concessão implícita", () => {
    const base = validarPermissoes({ "vendas.bi": ["visualizar"] });
    expect(permissaoEfetiva(base, {}, "vendas.bi", "visualizar")).toBe(true);
    for (const recurso of ["vendas.bi.exportar", "vendas.bi.contatos", "vendas.bi.custos"]) {
      expect(permissaoEfetiva(base, {}, recurso, "visualizar")).toBe(false);
      expect(() => validarPermissoes({ [recurso]: ["visualizar"] })).not.toThrow();
      expect(() => validarPermissoes({ [recurso]: ["editar"] })).toThrow();
    }
    expect(permissaoEfetiva({ vendas: ["visualizar"] }, {}, "vendas.bi", "visualizar")).toBe(false);
  });
  it("emitir, cancelar e numerar notas são permissões próprias, sem herança dos cadastros fiscais ou da integração", () => {
    const novos = ["financeiro.fiscal.emissao", "financeiro.fiscal.cancelamento", "financeiro.fiscal.numeracao"];
    const administracao = validarPermissoes({ "vendas.fiscal": ["visualizar", "editar", "excluir"], "configuracoes.brasilnfe": ["visualizar", "editar"], "vendas.pedidos.revisar": ["visualizar", "editar"] });
    for (const recurso of novos) {
      expect(permissaoEfetiva(administracao, {}, recurso, "visualizar")).toBe(false);
      expect(() => validarPermissoes({ [recurso]: ["visualizar", "editar"] })).not.toThrow();
      expect(() => validarPermissoes({ [recurso]: ["editar"] })).toThrow();
      expect(todasPermissoes()[recurso]).toEqual(["visualizar", "editar"]);
    }
    // Atendente: emite sem cancelar e sem alcançar cadastros fiscais ou credenciais do emissor.
    const atendente = validarPermissoes({ "vendas.pedidos": ["visualizar"], "financeiro.fiscal.emissao": ["visualizar", "editar"] });
    expect(permissaoEfetiva(atendente, {}, "financeiro.fiscal.emissao", "editar")).toBe(true);
    for (const recurso of ["financeiro.fiscal.cancelamento", "financeiro.fiscal.numeracao", "vendas.fiscal", "configuracoes.brasilnfe"]) expect(permissaoEfetiva(atendente, {}, recurso, "editar")).toBe(false);
  });
  it("operações antes exclusivas do administrador têm recurso próprio na matriz e nascem negadas", () => {
    const novos = ["financeiro.fluxo.fechamento", "inventario.contagem.cancelar", "inventario.producao.corrigir", "producao.pontos", "producao.responsaveis", "financeiro.fiscal.tributacao", "vendas.pedidos.estoque"];
    const gerente = validarPermissoes({ "financeiro.fluxo": ["visualizar"], "inventario.contagem": ["visualizar", "editar", "adicionar", "excluir"], inventario: ["visualizar", "editar"], producao: ["visualizar", "adicionar"], "vendas.fiscal": ["visualizar", "editar"], "configuracoes.loja": ["visualizar", "editar", "excluir"] });
    for (const recurso of [...novos, "inventario.perdas.exclusoes", "configuracoes.certificado"]) {
      expect(acessoPermite({ admin: false, permissoes: gerente, excecoes: {} }, recurso)).toBe(false);
      expect(acessoPermite({ admin: true, permissoes: {}, excecoes: {} }, recurso, "editar")).toBe(true);
      expect(todasPermissoes()).toHaveProperty(recurso);
    }
    for (const recurso of novos) expect(acessoPermite({ permissoes: validarPermissoes({ [recurso]: ["visualizar", "editar"] }), excecoes: {} }, recurso, "editar")).toBe(true);
    expect(acessoPermite({ permissoes: {}, excecoes: { "configuracoes.certificado": { visualizar: true, excluir: true } } }, "configuracoes.certificado", "excluir")).toBe(true);
    expect(acessoPermite({}, "producao.pontos", "editar")).toBe(false);
  });
  it("reserva a Central de Design para administradores", () => {
    expect(recursoDaRota("/configuracoes/design/componentes")).toBe("configuracoes.design");
    expect(todasPermissoes()).not.toHaveProperty("configuracoes.design");
    expect(() => validarPermissoes({ "configuracoes.design": ["visualizar"] })).toThrow();
    expect(() => validarExcecoes({ "configuracoes.design": { visualizar: true } }, {})).toThrow();
  });
});
