import { describe, expect, it } from "vitest";
import { descricaoServicoNfse, ESCOPO_DETALHES_FINANCEIROS, somenteCnpj, textoSeguro } from "@/lib/mcp/detalhes-financeiros";

describe("detalhes de leitura do financeiro", () => {
  it("anuncia o nome combinado da opção", () => expect(ESCOPO_DETALHES_FINANCEIROS).toBe("financeiro:detalhes:ler"));

  it("mascara CPF em texto livre, preserva CNPJ e limita o tamanho", () => {
    expect(textoSeguro("PIX RECEBIDO 123.456.789-09 FULANO")).toBe("PIX RECEBIDO *** FULANO");
    expect(textoSeguro("PIX 12345678909 LOJA")).toBe("PIX *** LOJA");
    expect(textoSeguro("PAGTO 12.345.678/0001-90 FORNECEDOR")).toBe("PAGTO 12.345.678/0001-90 FORNECEDOR");
    expect(textoSeguro("TED 12345678000190")).toBe("TED 12345678000190");
    expect(textoSeguro("linha\u0000 um\n dois")).toBe("linha um dois");
    expect(textoSeguro("a".repeat(400))?.length).toBe(300);
    expect(textoSeguro("  ")).toBeNull();
    expect(textoSeguro(null)).toBeNull();
  });

  it("só devolve documento de pessoa jurídica", () => {
    expect(somenteCnpj("12.345.678/0001-90")).toBe("12345678000190");
    expect(somenteCnpj("123.456.789-09")).toBeNull();
    expect(somenteCnpj(null)).toBeNull();
  });

  it("lê a descrição do serviço da NFS-e nacional e municipal", () => {
    expect(descricaoServicoNfse("<NFSe><infNFSe><DPS><serv><cServ><xDescServ>Manuten&amp;ção de forno</xDescServ></cServ></serv></DPS></infNFSe></NFSe>")).toBe("Manuten&ção de forno");
    expect(descricaoServicoNfse("<ns:Nfse><ns:Discriminacao>Frete do tomador 123.456.789-09</ns:Discriminacao></ns:Nfse>")).toBe("Frete do tomador ***");
    expect(descricaoServicoNfse("<NFSe><valor>10</valor></NFSe>")).toBeNull();
    expect(descricaoServicoNfse(null)).toBeNull();
  });
});
