import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { AdmissoesRh } from "@/app/(protegido)/rh/admissoes/admissoes-client";
import { DetalheAdmissaoRh } from "@/app/(protegido)/rh/admissoes/[id]/detalhe-client";
import { ColaboradoresRh } from "@/app/(protegido)/rh/colaboradores/colaboradores-client";
import { FormularioAdmissao } from "@/app/admissao/formulario-admissao";
import type { AdmissaoQuadro, DetalheAdmissao } from "@/lib/rh/admissoes";
import type { CargoRh, ColaboradorLista } from "@/lib/rh/colaboradores";
import "@/app/globals.css";

// Prévia isolada: pessoas, cargos, documentos e valores fictícios; nenhuma ação grava dados.
const parametros = new URLSearchParams(window.location.search), tela = parametros.get("tela") ?? "quadro";
const tema = parametros.get("tema") === "escuro" ? "dark" : "light";
const cargos: CargoRh[] = [
  { id: "cargo1", nome: "Auxiliar de cozinha", setor: "Cozinha", exigeRegulamento: true, ativo: true, colaboradores: 3 },
  { id: "cargo2", nome: "Montador de mesas", setor: "Montagem", exigeRegulamento: false, ativo: true, colaboradores: 2 },
  { id: "cargo3", nome: "Motorista", setor: "Entrega", exigeRegulamento: false, ativo: false, colaboradores: 0 },
];
const quadro = (id: string, nome: string, cargo: string, coluna: AdmissaoQuadro["coluna"], pendencias: number, dias: number | null): AdmissaoQuadro =>
  ({ id, nome, cargo, dataAdmissao: "2026-12-15", coluna, pendencias, linkExpiraEm: dias === null ? null : new Date(Date.now() + dias * 86_400_000 - 60_000).toISOString(), preenchidoPeloRh: false });
const admissoes = parametros.get("estado") === "vazio" ? [] : [
  quadro("a1", "Paulo Exemplo", "Auxiliar de cozinha", "AGUARDANDO", 9, 6), quadro("a2", "Rafael Teste de Nome Bastante Comprido da Silva", "Montador de mesas", "AGUARDANDO", 7, 2),
  quadro("a3", "Maria Exemplo", "Auxiliar de cozinha", "DOCUMENTOS", 3, null), quadro("a4", "João Teste", "Motorista", "ASSINATURA", 1, null),
  quadro("a5", "Sofia Exemplo", "Montador de mesas", "PRONTA", 0, null), quadro("a6", "Tiago Teste", "Motorista", "CONCLUIDA", 0, null),
];
const colaboradores: ColaboradorLista[] = [
  { id: "c1", nome: "Ana Exemplo", cargoId: "cargo1", cargo: "Auxiliar de cozinha", setor: "Cozinha", status: "ATIVO", dataAdmissao: "2025-03-10", versao: 1, usuarioId: null },
  { id: "c2", nome: "Bruno Teste", cargoId: "cargo1", cargo: "Auxiliar de cozinha", setor: "Cozinha", status: "FERIAS", dataAdmissao: "2024-08-01", versao: 1, usuarioId: null },
  { id: "c3", nome: "Carla Exemplo", cargoId: "cargo2", cargo: "Montador de mesas", setor: "Montagem", status: "EM_DESLIGAMENTO", dataAdmissao: "2023-01-15", versao: 2, usuarioId: null },
];
const detalhe: DetalheAdmissao = {
  id: "admissaoficticia1", status: parametros.get("estado") === "pendente" ? "PENDENTE" : "DOCS_RECEBIDOS", versao: 7, nome: "Maria Exemplo", celular: "11999990000", email: "maria@example.invalid", cpfMascarado: "***.***.247-**",
  cargoId: "cargo1", cargo: "Auxiliar de cozinha", setor: "Cozinha", exigeRegulamento: true, salarioCentavos: 190000, tipoContrato: "EXPERIENCIA_45_45", rotuloContrato: "Experiência 45+45", dataAdmissao: "2026-12-15",
  jornada: { tipoEscala: "6X1", entrada: "07:00", saida: "15:20", intervaloMin: 60, cargaSemanal: 44, horasMensais: "220:00", folgas: [1], fonteConfirmacao: "Chefe de cozinha", confirmadaEm: "2026-12-02", confirmadaParaData: "2026-12-15" },
  dados: { dataNascimento: "1995-04-10", primeiroEmprego: true, tipoIdentidade: "CNH", identidade: { numero: "123456", categoria: "B" }, tituloEleitor: { numero: "1234 5678 9012", zona: "145", secao: "0321" },
    endereco: { cep: "01000-000", rua: "Rua Fictícia", numero: "123", bairro: "Centro", cidade: "São Paulo", uf: "SP" }, banco: { pixTipo: "E-mail", pixChave: "maria@example.invalid" }, emergencia: { nome: "José Exemplo", parentesco: "Marido", telefone: "11988880000" } },
  preenchidoEm: "2026-12-01T23:15:00.000Z", preenchidoPor: "CANDIDATO",
  pendencias: parametros.get("estado") === "pronta" ? [] : [{ chave: "regulamento", texto: "Regulamento do setor (Cozinha) assinado" }],
  faltaParaEnviar: parametros.get("estado") === "pendente" ? [{ chave: "ctps", texto: "CTPS (foto ou print da carteira digital)" }] : [],
  arquivos: [["x1", "cnh"], ["x2", "ctps"], ["x3", "comprovante"], ["x4", "tituloEleitor"], ["x5", "aso"], ["x6", "contrato"]].map(([id, tipo]) => ({ id, tipo: tipo as never, rotulo: ({ cnh: "CNH", ctps: "CTPS", comprovante: "Comprovante de residência", tituloEleitor: "Título de eleitor", aso: "ASO", contrato: "Contrato" } as Record<string, string>)[tipo], nome: `${tipo}.jpg`, mime: "image/jpeg", tamanho: 684_000, origem: tipo === "aso" || tipo === "contrato" ? "RH" : "CANDIDATO", enviadoEm: "2026-12-01T23:10:00.000Z" })),
  link: parametros.get("estado") === "pendente" ? { expiraEm: "2026-12-09T13:00:00.000Z" } : null,
  aso: { dataExame: "2026-11-25", dataValidade: null, apto: true, arquivoId: "x5" }, dispensaAso: null,
  assinaturas: [{ documento: "CONTRATO", revisaoAtual: 1, revisaoAssinada: 1, assinadoEm: "2026-11-26" }, { documento: "REGULAMENTO", revisaoAtual: 1, revisaoAssinada: null, assinadoEm: null }],
  eventos: [{ id: "e3", tipo: "ASSINATURA_REGISTRADA", resumo: "Contrato assinado registrado", ator: "Equipe Grazing", em: "2026-11-26T15:00:00.000Z" }, { id: "e2", tipo: "CADASTRO_ENVIADO", resumo: "Cadastro enviado pelo candidato", ator: "Candidato", em: "2026-11-18T23:15:00.000Z" }, { id: "e1", tipo: "ABERTA", resumo: "Admissão aberta com link para o candidato", ator: "Equipe Grazing", em: "2026-11-17T13:00:00.000Z" }],
  colaboradorId: null, motivoCancelamento: null,
};
if (tela === "publico") {
  // Rede simulada do link público: devolve um rascunho fictício e aceita as gravações.
  const arquivosPublicos = parametros.get("estado") === "recusado" ? null : [{ id: "p1", tipo: "cnh" }, { id: "p2", tipo: "ctps" }];
  window.location.hash ||= "link-ficticio-de-demonstracao";
  window.fetch = async (_url, opcoes) => {
    const acao = (opcoes?.body as FormData).get("acao");
    const corpo = !arquivosPublicos ? { erro: "Este link não está mais válido. Peça um novo ao RH." }
      : acao === "ler" ? { admissao: { nome: "Maria", cargo: "Auxiliar de cozinha", dataAdmissao: "2026-12-15", expiraEm: "2026-12-09T13:00:00.000Z", dados: { ...detalhe.dados, cpf: "52998224725", tituloEleitor: { numero: "1234 5678 9012", zona: "145" } }, arquivos: arquivosPublicos, exigirTitulo: true } }
      : acao === "arquivo" ? { ok: true, id: `p${Date.now()}` } : { ok: true };
    return new Response(JSON.stringify(corpo), { status: arquivosPublicos ? 200 : 410, headers: { "Content-Type": "application/json" } });
  };
}
const pode = { editar: true, cancelar: true, verSaude: true, editarSaude: true, administrador: true, pacote: true };
createRoot(document.getElementById("root")!).render(<ThemeProvider attribute="class" forcedTheme={tema}>
  {tela === "publico" ? <main className="tela-login px-4 py-6"><FormularioAdmissao /></main> : <main className="conteudo-sistema mx-auto max-w-[90rem] p-4 md:p-8">
    <p className="mb-4 text-xs text-muted-foreground">Prévia isolada do RH: dados fictícios, sem gravação.</p>
    {tela === "quadro" && <AdmissoesRh admissoes={admissoes} cargos={cargos.filter(c => c.ativo)} adicionar hoje="2026-12-02" />}
    {tela === "detalhe" && <DetalheAdmissaoRh admissao={detalhe} cargos={cargos} exigirTitulo pode={pode} />}
    {tela === "colaboradores" && <ColaboradoresRh colaboradores={parametros.get("estado") === "vazio" ? [] : colaboradores} cargos={cargos} adicionar editar verDados editarDados />}
  </main>}
  <Toaster />
</ThemeProvider>);
