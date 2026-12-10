import { describe, expect, it } from "vitest";
import tls from "tls";
import { X509Certificate } from "crypto";
import { autoridadesConfiaveisSefaz, CERTIFICADOS_INTERMEDIARIOS_SEFAZ } from "@/lib/sefaz/cadeia-confianca";

// O webservice de manifestação (www.nfe.fazenda.gov.br) apresenta folha → YR2 → Root YR e
// não envia a Root YR assinada pela ISRG Root X1. Sem esse intermediário o Node recusa a
// conexão com "unable to get local issuer certificate".
describe("cadeia de confiança dos webservices da SEFAZ", () => {
  const raizesNode = tls.rootCertificates.map((pem) => new X509Certificate(pem));

  it("mantém as autoridades padrão do Node e acrescenta os intermediários", () => {
    const autoridades = autoridadesConfiaveisSefaz();
    for (const raiz of tls.rootCertificates) expect(autoridades).toContain(raiz);
    for (const intermediario of CERTIFICADOS_INTERMEDIARIOS_SEFAZ) expect(autoridades).toContain(intermediario);
  });

  it("só inclui intermediários assinados por uma raiz que o Node já confia", () => {
    expect(CERTIFICADOS_INTERMEDIARIOS_SEFAZ.length).toBeGreaterThan(0);
    for (const pem of CERTIFICADOS_INTERMEDIARIOS_SEFAZ) {
      const certificado = new X509Certificate(pem);
      expect(certificado.ca).toBe(true);
      // Nunca uma raiz autoassinada: isso criaria uma âncora de confiança nova.
      expect(certificado.subject).not.toBe(certificado.issuer);
      const emissora = raizesNode.find((raiz) => certificado.checkIssued(raiz) && certificado.verify(raiz.publicKey));
      expect(emissora, `sem raiz confiável para ${certificado.subject}`).toBeDefined();
    }
  });

  it("inclui a Root YR da Let's Encrypt assinada pela ISRG Root X1", () => {
    const [rootYr] = CERTIFICADOS_INTERMEDIARIOS_SEFAZ.map((pem) => new X509Certificate(pem));
    expect(rootYr.subject).toContain("CN=Root YR");
    expect(rootYr.issuer).toContain("CN=ISRG Root X1");
    expect(rootYr.fingerprint256).toBe(
      "07:26:39:D0:B1:40:D5:BF:FA:E1:6A:D9:C3:F6:CC:60:86:04:06:21:F5:1E:E6:1A:6D:46:A8:91:5C:07:CF:76"
    );
  });

  it("avisa com antecedência quando um intermediário estiver para vencer", () => {
    const margem = 90 * 24 * 60 * 60 * 1000;
    for (const pem of CERTIFICADOS_INTERMEDIARIOS_SEFAZ) {
      const certificado = new X509Certificate(pem);
      expect(new Date(certificado.validTo).getTime()).toBeGreaterThan(Date.now() + margem);
    }
  });
});
