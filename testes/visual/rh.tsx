import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { AdmissoesRh } from "@/app/(protegido)/rh/admissoes/admissoes-client";
import { DetalheAdmissaoRh } from "@/app/(protegido)/rh/admissoes/[id]/detalhe-client";
import { ColaboradoresRh } from "@/app/(protegido)/rh/colaboradores/colaboradores-client";
import { EscalasRh } from "@/app/(protegido)/rh/escalas/escalas-client";
import { FolgasRh } from "@/app/(protegido)/rh/folgas/folgas-client";
import type { CelulaEscala, EscalaMes, PainelFolgas } from "@/lib/rh/escalas";
import { DesligamentosRh } from "@/app/(protegido)/rh/desligamentos/desligamentos-client";
import { DetalheDesligamentoRh } from "@/app/(protegido)/rh/desligamentos/[id]/detalhe-client";
import { ReciboRescisao } from "@/app/receber-rescisao/recibo-rescisao";
import type { DesligamentoQuadro, DetalheDesligamento } from "@/lib/rh/desligamentos";
import { ConfiguracoesRh } from "@/app/(protegido)/rh/configuracoes/configuracoes-client";
import { PlantaoRh } from "@/app/(protegido)/rh/plantao/plantao-client";
import type { QuadroDoDia } from "@/lib/rh/plantao";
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
// Escala fictícia de dezembro de 2026: 6x1 com folga na segunda, 5x2 e 12x36; feriado no dia 25.
const diasDoMes = Array.from({ length: 31 }, (_, i) => { const data = `2026-12-${String(i + 1).padStart(2, "0")}`; return { data, semana: new Date(`${data}T00:00:00Z`).getUTCDay(), feriado: i === 24 ? "Natal" : "", empresaFecha: false }; });
const celulas = (tipoDe: (d: typeof diasDoMes[number], i: number) => CelulaEscala["tipo"], extras: Record<number, Partial<CelulaEscala>> = {}): CelulaEscala[] => diasDoMes.map((d, i) => { const tipo = tipoDe(d, i); return { data: d.data, tipo, camada: tipo === "FERIAS" ? "ferias" : "escala", pendente: false, manual: false, horaEntrada: tipo === "TRABALHO" ? "07:00" : "", horaSaida: tipo === "TRABALHO" ? "15:20" : "", nota: "", conferir: "", ...extras[i + 1] }; });
const regraBase = { horaEntrada: "07:00", horaSaida: "15:20", intervaloMin: 60, folgaFixa: 1, folgaFixa2: null, domingoACada: 3, ancoraDomingo: "2026-12-06", inicio12x36: "", acordo12x36: "", vigenteDesde: "2026-01-05" };
const escala: EscalaMes = { mes: "2026-12", hoje: "2026-12-02", dias: diasDoMes, gerado: parametros.get("estado") !== "vazio", avisos: parametros.get("estado") === "vazio" ? [] : [{ colaborador: "Ana Exemplo", mensagem: "7 dias seguidos de trabalho", inicio: "2026-12-08", fim: "2026-12-14" }],
  pessoas: [
    { id: "colaborador01", nome: "Ana Exemplo", cargo: "Auxiliar de cozinha", setor: "Cozinha", regra: { ...regraBase, tipo: "6X1" }, celulas: celulas(d => d.semana === 1 ? "FOLGA" : d.data === "2026-12-06" || d.data === "2026-12-27" ? "DSR" : "TRABALHO", { 10: { tipo: "FOLGA", manual: true, nota: "Troca combinada com a chefia" }, 18: { pendente: true } }) },
    { id: "colaborador02", nome: "Bruno Teste de Nome Bastante Comprido", cargo: "Auxiliar de cozinha", setor: "Cozinha", regra: { ...regraBase, tipo: "5X2", folgaFixa: 0, folgaFixa2: 6 }, celulas: celulas((d, i) => i >= 13 && i <= 22 ? "FERIAS" : d.semana === 0 || d.semana === 6 ? "FOLGA" : "TRABALHO") },
    { id: "colaborador03", nome: "Carla Exemplo", cargo: "Montador de mesas", setor: "Montagem", regra: { ...regraBase, tipo: "12X36", horaEntrada: "07:00", horaSaida: "19:00", folgaFixa: null, inicio12x36: "TRABALHO", acordo12x36: "Acordo coletivo fictício 2026" }, celulas: celulas((_, i) => i % 2 === 0 ? "TRABALHO" : "FOLGA") },
    { id: "colaborador04", nome: "Davi Exemplo", cargo: "Motorista", setor: "Entrega", regra: null, celulas: celulas(() => "SEM_ESCALA") },
  ].map(p => parametros.get("estado") === "vazio" ? { ...p, celulas: celulas(() => "SEM_ESCALA") } : p) as EscalaMes["pessoas"] };
const folgas: PainelFolgas = parametros.get("estado") === "vazio" ? { hoje: "2026-12-02", colaboradores: [], pedidos: [], ausencias: [], lancamentos: [], creditos: [], feriados: [] } : { hoje: "2026-12-02",
  colaboradores: [{ id: "colaborador01", nome: "Ana Exemplo", saldoMin: 510 }, { id: "colaborador02", nome: "Bruno Teste de Nome Bastante Comprido", saldoMin: -90 }, { id: "colaborador03", nome: "Carla Exemplo", saldoMin: 0 }],
  pedidos: [
    { id: "pedido01", versao: 1, colaboradorId: "colaborador01", colaborador: "Ana Exemplo", tipo: "BANCO_HORAS", inicio: "2026-12-18", fim: "2026-12-18", minutos: 440, status: "PENDENTE", observacao: "Consulta médica do filho", motivoRecusa: "", feriado: "" },
    { id: "pedido02", versao: 2, colaboradorId: "colaborador03", colaborador: "Carla Exemplo", tipo: "FOLGA_FERIADO", inicio: "2026-12-22", fim: "2026-12-22", minutos: null, status: "APROVADA", observacao: "", motivoRecusa: "", feriado: "Proclamação da República" },
    { id: "pedido03", versao: 2, colaboradorId: "colaborador02", colaborador: "Bruno Teste de Nome Bastante Comprido", tipo: "BANCO_HORAS", inicio: "2026-11-20", fim: "2026-11-21", minutos: 880, status: "RECUSADA", observacao: "", motivoRecusa: "Semana de evento grande, equipe completa", feriado: "" },
  ],
  ausencias: [{ id: "ausencia01", colaborador: "Bruno Teste de Nome Bastante Comprido", tipo: "FERIAS", inicio: "2026-12-14", fim: "2026-12-23", observacao: "Primeiro período" }],
  lancamentos: [{ id: "l1", colaborador: "Ana Exemplo", minutos: 510, motivo: "Horas extras do evento de novembro", em: "2026-11-30T15:00:00.000Z" }, { id: "l2", colaborador: "Bruno Teste de Nome Bastante Comprido", minutos: -90, motivo: "Saída antecipada combinada", em: "2026-11-28T15:00:00.000Z" }],
  creditos: [{ id: "credito01", colaboradorId: "colaborador01", colaborador: "Ana Exemplo", feriadoData: "2026-11-15", feriadoNome: "Proclamação da República", status: "PENDENTE_CONFERENCIA" }, { id: "credito02", colaboradorId: "colaborador01", colaborador: "Ana Exemplo", feriadoData: "2026-11-02", feriadoNome: "Finados", status: "DISPONIVEL" }],
  feriados: [{ id: "feriado01", data: "2026-12-25", nome: "Natal", tipo: "NACIONAL", empresaFecha: false }, { id: "feriado02", data: "2027-01-01", nome: "Confraternização Universal", tipo: "NACIONAL", empresaFecha: true }] };
// Desligamentos fictícios, um por etapa; o detalhe está no Retorno da contabilidade.
const dq = (id: string, nome: string, etapa: DesligamentoQuadro["etapa"], tipo: string, extra: Partial<DesligamentoQuadro> = {}): DesligamentoQuadro => ({ id, nome, cargo: "Auxiliar de cozinha", tipo, etapa, prazo: null, situacao: "SEM_DATA", diasRestantes: null, faltam: 2, reciboAssinado: false, ...extra });
const desligamentos = parametros.get("estado") === "vazio" ? [] : [
  dq("d1", "João Exemplo", "DADOS_INICIAIS", "Pedido de demissão"), dq("d2", "Rafael Teste de Nome Bastante Comprido da Silva", "AGUARDANDO_CONTABILIDADE", "Sem justa causa", { prazo: "2026-12-20", situacao: "NO_PRAZO", diasRestantes: 18, faltam: 1 }),
  dq("d3", "Carla Exemplo", "RETORNO_CONTABILIDADE", "Acordo", { prazo: "2026-12-04", situacao: "URGENTE", diasRestantes: 2, faltam: 3 }), dq("d4", "Bruno Teste", "AGUARDANDO_PAGAMENTO", "Sem justa causa", { prazo: "2026-12-01", situacao: "VENCIDO", diasRestantes: -1, faltam: 1, reciboAssinado: true }),
  dq("d5", "Sofia Exemplo", "CONCLUIDO", "Fim de experiência", { faltam: 0, reciboAssinado: true }), dq("d6", "Tiago Teste", "CANCELADO", "Pedido de demissão"),
];
const concluido = parametros.get("estado") === "concluido";
const anexo = (id: string, chave: DetalheDesligamento["anexos"][number]["chave"], rotulo: string, travado = "") => ({ id, chave, rotulo, nome: `${chave}.pdf`, tamanho: 184_000, enviadoEm: "2026-11-28T15:00:00.000Z", travado });
const desligamento: DetalheDesligamento = {
  id: "desligamentoficticio1", versao: 6, colaboradorId: "colaborador03", nome: "Carla Exemplo", cpfMascarado: "***.***.247-**", cargo: "Montador de mesas", etapa: concluido ? "CONCLUIDO" : "RETORNO_CONTABILIDADE", tipo: "ACORDO", tipoAviso: "TRABALHADO", diasAviso: 30,
  inicioAviso: "2026-10-26", dataDesligamento: "", motivo: "Acordo proposto pela colaboradora.", justaCausa: { alinea: "", dataFato: "", descricao: "" }, valorLiquidoCentavos: concluido ? 412_350 : null, multaFgtsCentavos: concluido ? 98_000 : null, prazoInformado: "", chavePix: "carla@example.invalid",
  termino: "2026-11-24", prazo: "2026-12-04", situacao: concluido ? "SEM_DATA" : "URGENTE", diasRestantes: concluido ? null : 2, proxima: concluido ? null : "AGUARDANDO_PAGAMENTO",
  bloqueios: concluido ? [] : [{ codigo: "VALOR_LIQUIDO", mensagem: "Lance o valor líquido como está no TRCT." }, { codigo: "MULTA_FGTS", mensagem: "Lance a multa do FGTS." }, { codigo: "GUIA_FGTS", mensagem: "Anexe a guia do FGTS." }],
  condicoesEditaveis: false, documentoDoTipo: "termo_acordo", pedidoContador: { em: "2026-11-25T14:00:00.000Z", canal: "EMAIL" }, acesso: { revogadoEm: "2026-10-26T13:05:00.000Z", revogarApos: null, motivo: "" },
  vinculoEncerradoEm: concluido ? "2026-11-30T15:00:00.000Z" : null, pagoEm: concluido ? "2026-12-01T16:00:00.000Z" : null, motivoCancelamento: "",
  anexos: [anexo("x1", "termo_acordo", "Termo de acordo", "Este anexo é da etapa Dados iniciais. Para corrigir, reabra o processo."), anexo("x2", "trct", "TRCT"), anexo("x3", "comunicado", "Comprovante do comunicado de dispensa")],
  entregas: concluido ? [{ id: "e1", documentos: ["TRCT", "Guia do FGTS"], expiraEm: "2026-12-13T15:00:00.000Z", estado: "ASSINADO", assinadoEm: "2026-11-29T22:10:00.000Z", reciboHash: "9f2c4a7d1e3b5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8", temSelfie: true, ausencias: ["Localização: negada"], local: "" }]
    : [{ id: "e0", documentos: ["TRCT", "Comprovante do comunicado de dispensa"], expiraEm: "2026-12-13T15:00:00.000Z", estado: "ABERTO", assinadoEm: null, reciboHash: "", temSelfie: false, ausencias: [], local: "" }],
  eventos: [{ id: "v3", tipo: "ANEXO", resumo: "Anexado: TRCT", ator: "Equipe Grazing", em: "2026-11-28T15:00:00.000Z" }, { id: "v2", tipo: "PEDIDO_CONTADOR", resumo: "Pedido ao contador registrado (email)", ator: "Equipe Grazing", em: "2026-11-25T14:00:00.000Z" }, { id: "v1", tipo: "ABERTO", resumo: "Desligamento aberto: Acordo", ator: "Equipe Grazing", em: "2026-10-26T13:00:00.000Z" }],
  temEmail: parametros.get("estado") !== "sem-email",
};
// Plantão fictício de 14/11/2026: Dora e Edu incluídos, Ivo fora (exemplo do blueprint).
const estadoPlantao = parametros.get("estado") ?? "rascunho";
const itemPlantao = (freelancerId: string, nome: string, diariaCentavos: number, incluido = true) => ({ freelancerId, nome, chavePix: `${freelancerId}@example.invalid`, funcao: incluido ? "Garçom" : "", entrada: incluido ? "18:00" : "", saida: incluido ? "23:30" : "", diariaCentavos, incluido });
const plantao: QuadroDoDia = { data: "2026-11-14", hoje: "2026-11-15", id: estadoPlantao === "vazio" ? null : "quadroficticio01", versao: estadoPlantao === "vazio" ? 0 : 3, status: estadoPlantao === "confirmado" ? "CONFIRMADO" : estadoPlantao === "pago" ? "PAGO" : "RASCUNHO",
  totalCentavos: estadoPlantao === "vazio" ? 0 : 33_000, pagoCentavos: estadoPlantao === "pago" ? 33_000 : 0, editavel: ["rascunho", "vazio"].includes(estadoPlantao), motivoTrava: estadoPlantao === "confirmado" ? "Quadro confirmado. Para corrigir, um administrador precisa reabrir." : estadoPlantao === "pago" ? "Quadro pago não muda." : "",
  fechaEm: "2026-11-18T03:00:00.000Z", tetoCentavos: 22_000, confirmadoEm: estadoPlantao === "rascunho" || estadoPlantao === "vazio" ? null : "2026-11-15T13:00:00.000Z", reabertura: null,
  itens: estadoPlantao === "vazio" ? [] : [itemPlantao("dora", "Dora Demonstração", 17_000), itemPlantao("edu", "Edu Teste de Nome Bastante Comprido", 16_000), itemPlantao("ivo", "Ivo Exemplo", 0, false)],
  freelancers: [{ id: "dora", nome: "Dora Demonstração", funcao: "Garçom", chavePix: "dora@example.invalid" }, { id: "edu", nome: "Edu Teste de Nome Bastante Comprido", funcao: "Garçom", chavePix: "" }, { id: "ivo", nome: "Ivo Exemplo", funcao: "Montador", chavePix: "" }, { id: "lia", nome: "Lia Exemplo", funcao: "Copeira", chavePix: "" }] };
if (tela === "recibo") {
  // Rede simulada do link de rescisão: CPF e código fictícios, nenhum documento real.
  const estadoRecibo = parametros.get("estado");
  let verificado = false;
  window.location.hash ||= "link-ficticio-de-demonstracao";
  window.fetch = async (_url, opcoes) => {
    const corpo = opcoes?.body as FormData, acao = corpo.get("acao"), json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json" } });
    if (estadoRecibo === "recusado") return json({ erro: "Este link não abre mais. Peça um novo ao RH." }, 410);
    if (acao === "ler") return json({ recibo: { primeiroNome: "Carla", assinadoEm: estadoRecibo === "confirmado" ? "2026-11-29T22:10:00.000Z" : null, reciboHash: estadoRecibo === "confirmado" ? "9f2c4a7d1e3b5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8" : "", verificado, documentos: verificado ? [{ chave: "trct", nome: "TRCT" }, { chave: "guia_fgts", nome: "Guia do FGTS" }] : [],
      textoAceite: "Declaro que recebi e li os documentos da minha rescisão listados neste recibo. Esta confirmação registra o recebimento dos documentos e não significa concordância com os valores.", aceitaAusencia: { selfie: true, local: true } } });
    if (acao === "codigo") return corpo.get("cpf") === "529.982.247-25" ? json({ ok: true, emailMascarado: "c•••@example.invalid" }) : json({ erro: "Não foi possível confirmar seus dados. Confira o CPF e tente de novo." }, 400);
    if (acao === "verificar") { if (corpo.get("codigo") !== "123456") return json({ erro: "Código incorreto." }, 400); verificado = true; return json({ ok: true, sessao: "sessao-ficticia" }); }
    if (acao === "confirmar") return corpo.get("ausenciaSelfie") ? json({ ok: true, reciboHash: "9f2c4a7d1e3b5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8", assinadoEm: "2026-11-29T22:10:00.000Z" }) : json({ bloqueios: [{ codigo: "SELFIE", mensagem: "Tire a selfie ou registre por que não foi possível." }] }, 422);
    return json({ erro: "Ação inválida." }, 400);
  };
}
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
  {tela === "publico" || tela === "recibo" ? <main className="tela-login px-4 py-6">{tela === "recibo" ? <ReciboRescisao /> : <FormularioAdmissao />}</main> : <main className="conteudo-sistema mx-auto max-w-[90rem] p-4 md:p-8">
    <p className="mb-4 text-xs text-muted-foreground">Prévia isolada do RH: dados fictícios, sem gravação.</p>
    {tela === "quadro" && <AdmissoesRh admissoes={admissoes} cargos={cargos.filter(c => c.ativo)} adicionar hoje="2026-12-02" />}
    {tela === "detalhe" && <DetalheAdmissaoRh admissao={detalhe} cargos={cargos} exigirTitulo pode={pode} />}
    {tela === "desligamentos" && <DesligamentosRh desligamentos={desligamentos} colaboradores={[{ id: "colaborador01", nome: "Ana Exemplo", cargo: "Auxiliar de cozinha" }]} adicionar hoje="2026-12-02" />}
    {tela === "desligamento" && <DetalheDesligamentoRh desligamento={desligamento} pode={{ editar: true, cancelar: true, reabrir: true }} />}
    {tela === "configuracoes" && <ConfiguracoesRh editar={parametros.get("estado") !== "leitura"} configuracao={{ exigirTituloEleitor: true, diasAnonimizar: 30, diasRetroativosAdmissao: 10, clinicaAso: "Clínica Fictícia de Medicina do Trabalho", emailContador: "contador@example.invalid", prazoDias: 10, prazoContagem: "CORRIDOS", prazoDiaSemExpediente: "MANTER", aceitaAusenciaSelfie: true, aceitaAusenciaLocal: true, tetoDiariaCentavos: 22000 }} />}
    {tela === "plantao" && <PlantaoRh quadro={plantao} pode={{ adicionar: true, editar: true, administrador: true }} historico={[{ id: "quadroficticio01", data: "2026-11-14", status: plantao.status, pessoas: 2, totalCentavos: 33_000, pagoCentavos: plantao.pagoCentavos }, { id: "quadroficticio00", data: "2026-11-07", status: "PAGO_PARCIAL", pessoas: 3, totalCentavos: 51_000, pagoCentavos: 34_000 }]}
      freelancers={plantao.freelancers.map((f, i) => ({ ...f, celular: "11999990000", observacao: "", ativo: i !== 3 }))} />}
    {tela === "escalas" && <EscalasRh escala={escala} editar={parametros.get("estado") !== "leitura"} />}
    {tela === "folgas" && <FolgasRh painel={folgas} adicionar editar />}
    {tela === "colaboradores" && <ColaboradoresRh colaboradores={parametros.get("estado") === "vazio" ? [] : colaboradores} cargos={cargos} adicionar editar verDados editarDados />}
  </main>}
  <Toaster />
</ThemeProvider>);
