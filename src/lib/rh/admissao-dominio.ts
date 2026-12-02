// Regras puras da admissão por link. A lista do que trava a conclusão é calculada aqui,
// sempre no servidor; a tela só mostra. Documentos exigidos dependem do contador.
import { DIA_CIVIL, HORA_MINUTO, diaValido, falhar, minutosDaHora } from "./datas";

export const VALIDADE_LINK_DIAS = 7;
export const MENSAGEM_LINK_RECUSADO = "Este link não está mais válido. Peça um novo ao RH.";
export const MENSAGEM_CPF_INDISPONIVEL = "Não conseguimos seguir com este CPF. Confira o número ou fale com o RH.";
export const STATUS_ADMISSAO = ["PENDENTE", "DOCS_RECEBIDOS", "CONCLUIDO", "CANCELADO"] as const;
export type StatusAdmissao = typeof STATUS_ADMISSAO[number];
export const TIPOS_CONTRATO = ["EXPERIENCIA_45_45", "EXPERIENCIA_30_60", "INDETERMINADO", "APRENDIZ"] as const;
export const ROTULO_CONTRATO: Record<typeof TIPOS_CONTRATO[number], string> = { EXPERIENCIA_45_45: "Experiência 45+45", EXPERIENCIA_30_60: "Experiência 30+60", INDETERMINADO: "Prazo indeterminado", APRENDIZ: "Aprendiz" };
export const TIPOS_IDENTIDADE = ["RG_NOVO_CIN", "CNH", "RG_ANTIGO"] as const;
export type TipoIdentidade = typeof TIPOS_IDENTIDADE[number];
/** Arquivos que o candidato pode enviar pelo link. ASO, contrato e regulamento são do RH. */
export const TIPOS_DOC_CANDIDATO = ["rg", "cpf", "cnh", "ctps", "comprovante", "tituloEleitor", "foto"] as const;
export const TIPOS_DOC_RH = ["aso", "contrato", "regulamento"] as const;
export type TipoDocAdmissao = typeof TIPOS_DOC_CANDIDATO[number] | typeof TIPOS_DOC_RH[number];
export const ROTULO_DOC: Record<TipoDocAdmissao, string> = { rg: "RG", cpf: "CPF", cnh: "CNH", ctps: "CTPS", comprovante: "Comprovante de residência", tituloEleitor: "Título de eleitor", foto: "Foto", aso: "ASO", contrato: "Contrato", regulamento: "Regulamento do setor" };
/** Lista fechada do que o link grava. Salário, cargo e status nunca vêm do link. */
export const CAMPOS_DO_CANDIDATO = ["cpf", "dataNascimento", "email", "estadoCivil", "escolaridade", "nacionalidade", "endereco", "banco", "emergencia", "tipoIdentidade", "identidade", "tituloEleitor", "pis", "primeiroEmprego", "dependentes"] as const;

const FLUXO: Record<StatusAdmissao, StatusAdmissao[]> = { PENDENTE: ["DOCS_RECEBIDOS", "CANCELADO"], DOCS_RECEBIDOS: ["CONCLUIDO", "CANCELADO"], CONCLUIDO: [], CANCELADO: [] };
export const podeIr = (de: StatusAdmissao, para: StatusAdmissao) => FLUXO[de]?.includes(para) ?? false;

const texto = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
export const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

export function cpfValido(cpf: unknown) {
  const d = digitos(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}
export const mascararCpf = (cpf: unknown) => { const d = digitos(cpf); return d.length === 11 ? `***.***.${d.slice(6, 9)}-**` : ""; };

export type LinkAdmissao = { finalidade: string; expiraEm: Date | string; usadoEm?: Date | string | null; revogadoEm?: Date | string | null };
export type MotivoRecusaLink = "NAO_ENCONTRADO" | "FINALIDADE_ERRADA" | "CANCELADA" | "JA_ENVIADO" | "REVOGADO" | "JA_USADO" | "VENCIDO";
/** Toda leitura e escrita pública passa por aqui. A mensagem pública é sempre a mesma; o motivo vai só para o log. */
export function validarLink(link: LinkAdmissao | null | undefined, admissao: { status: StatusAdmissao; preenchidoEm?: unknown } | null | undefined, agora: Date): { ok: true } | { ok: false; motivo: MotivoRecusaLink; mensagem: string } {
  const recusa = (motivo: MotivoRecusaLink) => ({ ok: false as const, motivo, mensagem: MENSAGEM_LINK_RECUSADO });
  if (!link || !admissao) return recusa("NAO_ENCONTRADO");
  if (link.finalidade !== "PREENCHER_ADMISSAO") return recusa("FINALIDADE_ERRADA");
  if (admissao.status === "CANCELADO") return recusa("CANCELADA");
  if (admissao.status !== "PENDENTE" || admissao.preenchidoEm) return recusa("JA_ENVIADO");
  if (link.revogadoEm) return recusa("REVOGADO");
  if (link.usadoEm) return recusa("JA_USADO");
  if (!(agora.getTime() < new Date(link.expiraEm).getTime())) return recusa("VENCIDO");
  return { ok: true };
}
export const validadeDoLink = (agora: Date) => new Date(agora.getTime() + VALIDADE_LINK_DIAS * 86_400_000);

export type DadosCandidato = {
  cpf?: string; dataNascimento?: string; email?: string; estadoCivil?: string; escolaridade?: string; nacionalidade?: string;
  endereco?: { cep?: string; rua?: string; numero?: string; complemento?: string; bairro?: string; cidade?: string; uf?: string };
  banco?: { pixTipo?: string; pixChave?: string; banco?: string; agencia?: string; conta?: string };
  emergencia?: { nome?: string; telefone?: string; parentesco?: string };
  tipoIdentidade?: TipoIdentidade; identidade?: { numero?: string; categoria?: string; emissao?: string; orgao?: string };
  tituloEleitor?: { numero?: string; zona?: string; secao?: string };
  pis?: string; primeiroEmprego?: boolean; dependentes?: { nome?: string; nascimento?: string; parentesco?: string; cpf?: string }[];
};
const cortar = (v: unknown): unknown => typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 500)
  : typeof v === "boolean" ? v
  : v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).slice(0, 12).filter(([, x]) => typeof x === "string" || typeof x === "boolean").map(([k, x]) => [k.slice(0, 40), typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 500) : x]))
  : undefined;
/** Autosave público: só a lista fechada, texto até 500 caracteres, no máximo 20 dependentes. */
export function sanitizarRascunho(campos: unknown): { aceitos: DadosCandidato; ignorados: string[] } {
  const aceitos: Record<string, unknown> = {}, ignorados: string[] = [];
  if (!campos || typeof campos !== "object" || Array.isArray(campos)) return { aceitos: {}, ignorados };
  for (const [chave, valor] of Object.entries(campos)) {
    if (!(CAMPOS_DO_CANDIDATO as readonly string[]).includes(chave)) { ignorados.push(chave.slice(0, 40)); continue; }
    if (chave === "dependentes") aceitos[chave] = Array.isArray(valor) ? valor.slice(0, 20).map(cortar).filter(Boolean) : [];
    else if (chave === "tipoIdentidade") { if ((TIPOS_IDENTIDADE as readonly unknown[]).includes(valor)) aceitos[chave] = valor; }
    else if (chave === "primeiroEmprego") aceitos[chave] = valor === true;
    else { const limpo = cortar(valor); if (limpo !== undefined) aceitos[chave] = limpo; }
  }
  return { aceitos: aceitos as DadosCandidato, ignorados };
}

export type Pendencia = { chave: string; texto: string };
type Documentos = Partial<Record<TipoDocAdmissao, number>>;

/** Documentos conforme o tipo de identidade, mais CTPS, comprovante e título de eleitor. */
export function pendenciasDeDocumentos(dados: DadosCandidato, documentos: Documentos, exigirTitulo = true): Pendencia[] {
  const p: Pendencia[] = [], id = dados.identidade ?? {}, titulo = dados.tituloEleitor ?? {};
  const tem = (tipo: TipoDocAdmissao) => (documentos[tipo] ?? 0) > 0;
  if (exigirTitulo && (!texto(titulo.numero) || !texto(titulo.zona) || !texto(titulo.secao) || !tem("tituloEleitor"))) p.push({ chave: "titulo", texto: "Título de eleitor com número, zona, seção e foto" });
  const tipo = dados.tipoIdentidade ?? "RG_ANTIGO";
  if (tipo === "CNH") {
    if (!tem("cnh") || !texto(id.numero) || !texto(id.categoria)) p.push({ chave: "identidade", texto: "CNH com foto, número e categoria" });
  } else {
    if (!tem("rg") || !texto(id.numero) || !texto(id.emissao) || !texto(id.orgao)) p.push({ chave: "identidade", texto: `${tipo === "RG_NOVO_CIN" ? "RG novo (CIN)" : "RG"} com foto, número, emissão e órgão` });
    if (tipo === "RG_ANTIGO" && !tem("cpf")) p.push({ chave: "fotoCpf", texto: "Foto do CPF (quem usa RG antigo)" });
  }
  if (!tem("ctps")) p.push({ chave: "ctps", texto: "CTPS (foto ou print da carteira digital)" });
  if (!tem("comprovante")) p.push({ chave: "comprovante", texto: "Comprovante de residência" });
  return p;
}

/** O que falta para o candidato (ou o RH por ele) enviar o cadastro. */
export function camposFaltantesDoEnvio(dados: DadosCandidato, documentos: Documentos, exigirTitulo = true): Pendencia[] {
  const f: Pendencia[] = [], b = dados.banco ?? {};
  if (!cpfValido(dados.cpf)) f.push({ chave: "cpf", texto: "CPF válido" });
  if (!diaValido(dados.dataNascimento)) f.push({ chave: "dataNascimento", texto: "Data de nascimento" });
  if (!texto(dados.pis) && dados.primeiroEmprego !== true) f.push({ chave: "pis", texto: "PIS ou indicação de primeiro emprego" });
  if (!texto(dados.endereco?.cep) || !texto(dados.endereco?.rua) || !texto(dados.endereco?.numero)) f.push({ chave: "endereco", texto: "Endereço com CEP, rua e número" });
  if (!(texto(b.pixTipo) && texto(b.pixChave)) && !(texto(b.banco) && texto(b.agencia) && texto(b.conta))) f.push({ chave: "banco", texto: "Chave PIX ou conta bancária" });
  if (!texto(dados.emergencia?.nome) || !texto(dados.emergencia?.telefone)) f.push({ chave: "emergencia", texto: "Contato de emergência" });
  return [...f, ...pendenciasDeDocumentos(dados, documentos, exigirTitulo)];
}

export type Jornada = {
  tipoEscala?: string; entrada?: string; saida?: string; intervaloMin?: number; cargaSemanal?: number; horasMensais?: string;
  folgas?: number[]; fonteConfirmacao?: string; confirmadaEm?: string; confirmadaParaData?: string;
};
/** Jornada nunca presumida: tudo informado e confirmado com a fonte. */
export function pendenciasDaJornada(j: Jornada | null | undefined): string[] {
  if (!j) return ["jornada não informada"];
  const p: string[] = [];
  if (!["6X1", "5X2", "12X36"].includes(j.tipoEscala ?? "")) p.push("escala");
  if (!HORA_MINUTO.test(j.entrada ?? "") || !HORA_MINUTO.test(j.saida ?? "")) p.push("horários");
  else {
    let turno = minutosDaHora(j.saida!) - minutosDaHora(j.entrada!); if (turno <= 0) turno += 1440;
    if (!Number.isInteger(j.intervaloMin) || j.intervaloMin! < 0 || j.intervaloMin! > 240 || j.intervaloMin! >= turno) p.push("intervalo");
    if (j.tipoEscala === "12X36" && turno !== 720) p.push("plantão de 12 horas");
  }
  if (!(Number(j.cargaSemanal) > 0 && Number(j.cargaSemanal) <= 60)) p.push("carga semanal");
  const hm = /^(\d{1,3}):([0-5]\d)$/.exec(j.horasMensais ?? "");
  if (!hm || Number(hm[1]) < 1 || Number(hm[1]) > 744) p.push("horas mensais");
  if (j.tipoEscala === "5X2" && !(Array.isArray(j.folgas) && j.folgas.length === 2 && j.folgas[0] !== j.folgas[1])) p.push("duas folgas fixas");
  if (j.tipoEscala === "6X1" && !(Array.isArray(j.folgas) && j.folgas.length === 1)) p.push("folga fixa");
  if (String(j.fonteConfirmacao ?? "").trim().length < 5 || !j.confirmadaEm) p.push("confirmação do RH");
  return p;
}

export type AsoAdmissao = { arquivoPresente: boolean; hashConfere: boolean; apto: boolean; dataExame: string; dataValidade?: string | null };
export type DispensaAso = { autorAdministrador: boolean; motivo: string; revogadaEm?: unknown };
/** A dispensa só cobre a falta do ASO, só por administrador e com motivo. Nunca vale como exame feito. */
export const dispensaValida = (d: DispensaAso | null | undefined) => !!d && d.autorAdministrador && d.motivo.trim().length >= 10 && !d.revogadaEm;
export function pendenciasDoAso(aso: AsoAdmissao | null | undefined, dispensa: DispensaAso | null | undefined, dataAdmissao: string, hoje: string): Pendencia[] {
  const p = (t: string) => [{ chave: "aso", texto: t }];
  if (!aso) return dispensaValida(dispensa) ? [] : p("ASO admissional enviado e conferido");
  if (!aso.arquivoPresente || !aso.hashConfere) return p("Arquivo do ASO sumiu ou não confere com o original");
  if (aso.apto !== true) return p("ASO inapto: não existe dispensa para isso");
  if (!diaValido(aso.dataExame) || aso.dataExame > hoje || aso.dataExame > dataAdmissao) return p("Data do exame no futuro ou depois da admissão");
  if (aso.dataValidade && aso.dataValidade < dataAdmissao) return p("Validade do ASO termina antes da admissão");
  return [];
}

export type AssinaturaAdmissao = { assinadoEm?: unknown; hash?: string | null; revisaoAssinada?: number | null; revisaoAtual: number };
/** Assinatura só conta com data, hash do arquivo assinado e na revisão atual do documento. */
export const assinado = (s: AssinaturaAdmissao | null | undefined) => !!s && !!s.assinadoEm && texto(s.hash) && s.revisaoAssinada === s.revisaoAtual;

export type AdmissaoParaConcluir = {
  status: StatusAdmissao; preenchidoEm?: unknown; nome: string; cargo?: string | null; dataAdmissao: string;
  jornada: Jornada | null; dados: DadosCandidato; documentos: Documentos;
  aso?: AsoAdmissao | null; dispensaAso?: DispensaAso | null;
  contrato?: AssinaturaAdmissao | null; regulamento?: AssinaturaAdmissao | null;
  exigeRegulamento: boolean; setor?: string | null; exigirTitulo?: boolean;
};
/** Lista do que trava "Concluir admissão". `hoje` é o dia civil da empresa. */
export function pendenciasParaConcluir(a: AdmissaoParaConcluir, hoje: string): Pendencia[] {
  if (!DIA_CIVIL.test(hoje)) falhar("Informe o dia civil da empresa.");
  if (a.status === "CANCELADO") return [{ chave: "status", texto: "Admissão cancelada" }];
  if (a.status === "CONCLUIDO") return [{ chave: "status", texto: "Admissão já concluída" }];
  const p: Pendencia[] = [];
  if (a.status !== "DOCS_RECEBIDOS" || !a.preenchidoEm) p.push({ chave: "envio", texto: "Cadastro ainda não enviado" });
  const j = pendenciasDaJornada(a.jornada);
  if (j.length || a.jornada?.confirmadaParaData !== a.dataAdmissao) p.push({ chave: "escala", texto: `Escala e jornada confirmadas para esta data: ${j.join(", ") || "a data de admissão mudou"}` });
  if (!cpfValido(a.dados.cpf)) p.push({ chave: "cpf", texto: "CPF" });
  if (!texto(a.nome) || a.nome.trim().split(/\s+/).length < 2) p.push({ chave: "nome", texto: "Nome completo" });
  if (!diaValido(a.dataAdmissao)) p.push({ chave: "data", texto: "Data de admissão" });
  if (!texto(a.cargo)) p.push({ chave: "funcao", texto: "Cargo" });
  p.push(...pendenciasDeDocumentos(a.dados, a.documentos, a.exigirTitulo ?? true));
  if (diaValido(a.dataAdmissao)) p.push(...pendenciasDoAso(a.aso, a.dispensaAso, a.dataAdmissao, hoje));
  if (!assinado(a.contrato)) p.push({ chave: "contrato", texto: "Contrato assinado na revisão atual" });
  if (a.exigeRegulamento && !assinado(a.regulamento)) p.push({ chave: "regulamento", texto: `Regulamento do setor${a.setor ? ` (${a.setor})` : ""} assinado` });
  return p;
}

export type EntradaAbertura = { nome: string; celular: string; email?: string; cpf?: string; salarioCentavos: number; tipoContrato: string; dataAdmissao: string; jornada: Jornada };
/** Abertura: sem jornada confirmada, não abre. Data até 60 dias no futuro; retroativa só em janela curta, por administrador. */
export function problemasDaAbertura(e: EntradaAbertura, hoje: string, administrador: boolean, diasRetroativos = 10): string[] {
  const p: string[] = [];
  if (!texto(e.nome) || e.nome.trim().split(/\s+/).length < 2 || e.nome.length > 120) p.push("Informe o nome completo.");
  if (![10, 11].includes(digitos(e.celular).length)) p.push("Informe o celular com DDD.");
  if (e.email && (e.email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email))) p.push("E-mail inválido.");
  if (e.cpf && !cpfValido(e.cpf)) p.push("CPF inválido.");
  if (!Number.isSafeInteger(e.salarioCentavos) || e.salarioCentavos <= 0 || e.salarioCentavos > 100_000_000) p.push("Informe o salário.");
  if (!(TIPOS_CONTRATO as readonly string[]).includes(e.tipoContrato)) p.push("Tipo de contrato inválido.");
  if (!diaValido(e.dataAdmissao)) p.push("Data de admissão inválida.");
  else {
    const limite = (base: string, dias: number) => new Date(Date.parse(`${base}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);
    if (e.dataAdmissao > limite(hoje, 60)) p.push("A data de admissão pode ser até 60 dias no futuro.");
    if (e.dataAdmissao < hoje && (!administrador || e.dataAdmissao < limite(hoje, -diasRetroativos))) p.push(`Data retroativa só por administrador, até ${diasRetroativos} dias.`);
  }
  const j = pendenciasDaJornada(e.jornada);
  if (j.length) p.push(`Confirme a jornada: ${j.join(", ")}.`);
  else if (e.jornada.confirmadaParaData !== e.dataAdmissao) p.push("A jornada precisa ser confirmada para a data de admissão.");
  return p;
}

/** Bytes reais do arquivo: JPEG, PNG, WebP ou PDF; nunca SVG ou HTML. Até 15 MB por imagem e 5 MB por PDF. */
export function tipoDoArquivo(bytes: Uint8Array): { mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; extensao: string } | null {
  const b = bytes, ascii = (inicio: number, fim: number) => String.fromCharCode(...b.subarray(inicio, fim));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", extensao: "jpg" };
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 4) === "PNG") return { mime: "image/png", extensao: "png" };
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { mime: "image/webp", extensao: "webp" };
  if (b.length >= 5 && ascii(0, 5) === "%PDF-") return { mime: "application/pdf", extensao: "pdf" };
  return null;
}
const MB = 1024 * 1024;
export function problemaDoArquivo(bytes: Uint8Array): string | null {
  const tipo = tipoDoArquivo(bytes);
  if (!tipo) return "Envie uma foto (JPEG, PNG ou WebP) ou um PDF.";
  if (bytes.length === 0 || bytes.length > (tipo.mime === "application/pdf" ? 5 : 15) * MB) return tipo.mime === "application/pdf" ? "PDF de até 5 MB." : "Imagem de até 15 MB.";
  return null;
}
