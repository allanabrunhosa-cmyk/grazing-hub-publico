"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronLeft, CircleAlert, Download, Eye, Pencil, RefreshCw, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelecaoFormulario } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BotaoRemoverItem } from "@/components/remover-item";
import { GrupoAcoes } from "@/components/padroes-operacionais";
import { CamposCandidato } from "@/components/rh/campos-candidato";
import { ROTULO_DOC, TIPOS_DOC_CANDIDATO, type DadosCandidato, type TipoDocAdmissao } from "@/lib/rh/admissao-dominio";
import type { DetalheAdmissao } from "@/lib/rh/admissoes";
import type { CargoRh } from "@/lib/rh/colaboradores";
import { atualizarVagaAction, cancelarAdmissaoAction, concluirAdmissaoAction, dispensarAsoAction, enviarCadastroPeloRhAction, reenviarLinkAction, removerArquivoAdmissaoAction, salvarDadosAdmissaoAction } from "../../actions";
import { Aviso, Bloco, Campo, EditorRh, Pares, Texto, DIAS_SEMANA, dataBr, moedaBr } from "../../componentes";
import { LinkGerado, type LinkEntregue } from "../admissoes-client";
import { CamposVaga, centavosDaVaga, type Vaga } from "../campos-vaga";

const STATUS: Record<string, [string, "secondary" | "success" | "warning" | "outline"]> = { PENDENTE: ["Aguardando cadastro", "warning"], DOCS_RECEBIDOS: ["Documentos recebidos", "secondary"], CONCLUIDO: ["Concluída", "success"], CANCELADO: ["Cancelada", "outline"] };
type Pode = { editar: boolean; cancelar: boolean; verSaude: boolean; editarSaude: boolean; administrador: boolean; pacote: boolean };
const tamanho = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function DetalheAdmissaoRh({ admissao: a, cargos, exigirTitulo, pode }: { admissao: DetalheAdmissao; cargos: CargoRh[]; exigirTitulo: boolean; pode: Pode }) {
  const router = useRouter();
  const [erro, setErro] = useState(""), [ocupado, setOcupado] = useState(false);
  const [entrega, setEntrega] = useState<LinkEntregue | null>(null);
  const [dados, setDados] = useState<DadosCandidato | null>(null), [vaga, setVaga] = useState<Vaga | null>(null);
  const [motivo, setMotivo] = useState<{ acao: "cancelar" | "dispensar"; texto: string } | null>(null);
  const [tipoDoc, setTipoDoc] = useState<TipoDocAdmissao>("ctps");
  const [aso, setAso] = useState({ dataExame: a.aso?.dataExame ?? "", dataValidade: a.aso?.dataValidade ?? "", apto: a.aso ? (a.aso.apto ? "sim" : "nao") : "sim" });
  const [assinadoEm, setAssinadoEm] = useState<Record<string, string>>({});
  const operacao = useRef("");
  const aberta = a.status === "PENDENTE" || a.status === "DOCS_RECEBIDOS", editavel = pode.editar && aberta;
  const [rotuloStatus, varianteStatus] = STATUS[a.status] ?? [a.status, "outline"];
  const j = a.jornada;

  async function executar(acao: () => Promise<{ erro: string } | object>) {
    if (ocupado) return false;
    setOcupado(true); setErro("");
    try { const r = await acao(); if ("erro" in r) { setErro(r.erro); return false; } router.refresh(); return true; }
    catch { setErro("Não foi possível concluir. Atualize a página e confira antes de tentar de novo."); return false; }
    finally { setOcupado(false); }
  }
  /** Arquivos vão por rota própria; a permissão é conferida de novo no servidor. */
  const enviarArquivo = (campos: Record<string, string>, arquivo: File | null | undefined) => executar(async () => {
    const corpo = new FormData(); Object.entries(campos).forEach(([k, v]) => corpo.set(k, v)); if (arquivo) corpo.set("arquivo", arquivo);
    const resposta = await fetch(`/api/rh/admissoes/${a.id}/arquivos`, { method: "POST", body: corpo });
    return await resposta.json().catch(() => ({ erro: "Não foi possível enviar o arquivo." })) as { erro: string } | object;
  });
  const seletor = (aoEscolher: (arquivo: File) => void, rotulo: string, nome: string) => <label className={buttonVariants({ variant: "outline", size: "sm", className: "relative overflow-hidden" })} aria-disabled={ocupado || undefined}>
    <Upload className="size-4" />{rotulo}<Input type="file" className="sr-only" aria-label={nome} accept="image/jpeg,image/png,image/webp,application/pdf" disabled={ocupado} onChange={e => { const arquivo = e.target.files?.[0]; e.target.value = ""; if (arquivo) aoEscolher(arquivo); }} /></label>;

  return <div className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 space-y-1">
        <Link href="/rh/admissoes" className="inline-flex items-center gap-1 text-sm text-primary hover:underline"><ChevronLeft className="size-4" />Admissões</Link>
        <div className="flex flex-wrap items-center gap-2"><h1 className="text-display break-words">{a.nome}</h1><Badge variant={varianteStatus}>{rotuloStatus}</Badge></div>
        <p className="text-sm text-muted-foreground">{a.cargo} · {a.setor} · {moedaBr(a.salarioCentavos)} · {a.rotuloContrato} · Início {dataBr(a.dataAdmissao)}</p>
      </div>
      <GrupoAcoes nome="Ações da admissão" className="flex-wrap">
        {pode.pacote && a.status !== "CANCELADO" && <a className={buttonVariants({ variant: "outline" })} href={`/api/rh/admissoes/${a.id}/pacote`}><Download className="size-4" />Pacote da contabilidade</a>}
        {editavel && a.status === "PENDENTE" && <Button variant="outline" disabled={ocupado} onClick={() => executar(async () => { const r = await reenviarLinkAction(a.id); if (!("erro" in r)) setEntrega(r); return r; })}><RefreshCw className="size-4" />{a.link ? "Reenviar link" : "Gerar link"}</Button>}
        {editavel && <Button variant="entrada" disabled={ocupado || a.pendencias.length > 0} title={a.pendencias.length ? "Resolva o que ainda falta para concluir" : undefined} onClick={() => { operacao.current ||= crypto.randomUUID(); void executar(async () => { const r = await concluirAdmissaoAction(a.id, a.versao, operacao.current); if (!("erro" in r) && r.pendencias.length) return { erro: `Ainda falta: ${r.pendencias.map(p => p.texto).join("; ")}.` }; return r; }); }}>Concluir admissão</Button>}
        {pode.cancelar && aberta && <BotaoRemoverItem nome={`Cancelar admissão de ${a.nome}`} disabled={ocupado} onClick={() => setMotivo({ acao: "cancelar", texto: "" })} />}
      </GrupoAcoes>
    </header>
    {erro && <Aviso tom="erro">{erro}</Aviso>}
    {a.status === "CANCELADO" && <Aviso>Admissão cancelada{a.motivoCancelamento ? `: ${a.motivoCancelamento}` : ""}. O link foi revogado e os arquivos foram apagados.</Aviso>}
    {a.status === "CONCLUIDO" && <Aviso tom="sucesso">Admissão concluída. {a.nome.split(" ")[0]} já está em Colaboradores, com a regra de escala criada.</Aviso>}

    <div className="grid min-w-0 gap-6 xl:grid-cols-2">
      <div className="min-w-0 space-y-6">
        <Bloco titulo="Dados do candidato" acoes={editavel && <Button variant="outline" size="sm" onClick={() => setDados({ ...a.dados, cpf: "" })}><Pencil className="size-4" />Corrigir dados</Button>}>
          <Pares itens={[["CPF", a.cpfMascarado], ["Celular", a.celular], ["E-mail", a.email], ["Nascimento", dataBr(a.dados.dataNascimento)], ["PIS", a.dados.primeiroEmprego ? "Primeiro emprego" : a.dados.pis],
            ["Endereço", [a.dados.endereco?.rua, a.dados.endereco?.numero, a.dados.endereco?.complemento, a.dados.endereco?.bairro, a.dados.endereco?.cidade, a.dados.endereco?.uf, a.dados.endereco?.cep].filter(Boolean).join(", ")],
            ["Banco / PIX", a.dados.banco?.pixChave ? `PIX ${a.dados.banco.pixTipo ?? ""}: ${a.dados.banco.pixChave}` : [a.dados.banco?.banco, a.dados.banco?.agencia, a.dados.banco?.conta].filter(Boolean).join(" / ")],
            ["Emergência", [a.dados.emergencia?.nome, a.dados.emergencia?.parentesco, a.dados.emergencia?.telefone].filter(Boolean).join(" · ")],
            ["Identidade", [a.dados.tipoIdentidade === "CNH" ? "CNH" : a.dados.tipoIdentidade === "RG_NOVO_CIN" ? "RG novo (CIN)" : a.dados.tipoIdentidade ? "RG" : "", a.dados.identidade?.numero, a.dados.identidade?.categoria, a.dados.identidade?.orgao].filter(Boolean).join(" · ")],
            ["Título de eleitor", [a.dados.tituloEleitor?.numero, a.dados.tituloEleitor?.zona && `zona ${a.dados.tituloEleitor.zona}`, a.dados.tituloEleitor?.secao && `seção ${a.dados.tituloEleitor.secao}`].filter(Boolean).join(" · ")]]} />
          {a.status === "PENDENTE" && <div className="space-y-2 border-t pt-3">
            <p className="text-sm">{a.link ? `Link ativo até ${new Date(a.link.expiraEm).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}.` : "Sem link ativo: o RH preenche ou gera um link novo."}</p>
            {a.faltaParaEnviar.length > 0 ? <p className="text-sm text-muted-foreground">Para enviar o cadastro ainda falta: {a.faltaParaEnviar.map(p => p.texto).join("; ")}.</p> : null}
            {editavel && <Button variant="outline" size="sm" disabled={ocupado || a.faltaParaEnviar.length > 0} onClick={() => executar(() => enviarCadastroPeloRhAction(a.id, a.versao))}>Enviar cadastro pelo RH</Button>}
          </div>}
        </Bloco>
        <Bloco titulo="Jornada confirmada" acoes={editavel && <Button variant="outline" size="sm" onClick={() => setVaga({ cargoId: a.cargoId, salario: (a.salarioCentavos / 100).toFixed(2), tipoContrato: a.tipoContrato, dataAdmissao: a.dataAdmissao, jornada: { ...j, fonteConfirmacao: "" } })}><Pencil className="size-4" />Alterar vaga</Button>}>
          <Pares itens={[["Escala", j.tipoEscala?.replace("X", "x")], ["Horário", j.entrada && `${j.entrada} – ${j.saida}`], ["Intervalo", j.intervaloMin != null && `${j.intervaloMin} min`], ["Carga semanal", j.cargaSemanal && `${j.cargaSemanal} h`], ["Carga mensal", j.horasMensais],
            ["Folga fixa", (j.folgas ?? []).map(d => DIAS_SEMANA[d]).join(" e ")], ["Confirmação", j.fonteConfirmacao && `${j.fonteConfirmacao}, em ${dataBr(j.confirmadaEm)}`]]} />
        </Bloco>
        <Bloco titulo="Histórico">
          {a.eventos.length === 0 ? <p className="text-sm text-muted-foreground">Sem eventos.</p> : <ul className="space-y-2 text-sm">{a.eventos.map(e => <li key={e.id} className="flex flex-wrap justify-between gap-x-4"><span className="min-w-0 break-words">{e.resumo}</span><span className="text-xs text-muted-foreground">{e.ator} · {new Date(e.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}</span></li>)}</ul>}
        </Bloco>
      </div>

      <div className="min-w-0 space-y-6">
        {aberta && <Bloco titulo="O que ainda falta">
          {a.pendencias.length === 0 ? <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="size-4" />Nada pendente: a admissão pode ser concluída.</p>
            : <ul className="space-y-2 text-sm">{a.pendencias.map(p => <li key={p.chave} className="flex items-start gap-2"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" /><span className="min-w-0 break-words">{p.texto}</span></li>)}</ul>}
          <p className="text-xs text-muted-foreground">Esta lista é calculada no servidor; o botão Concluir só funciona com ela vazia.</p>
        </Bloco>}

        <Bloco titulo="Documentos">
          {a.arquivos.filter(x => !["aso", "contrato", "regulamento"].includes(x.tipo)).length === 0 ? <p className="text-sm text-muted-foreground">Nenhum documento enviado.</p> : <ul className="divide-y text-sm">{a.arquivos.filter(x => !["aso", "contrato", "regulamento"].includes(x.tipo)).map(x => <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0 break-words"><span className="font-medium">{x.rotulo}</span> <span className="text-xs text-muted-foreground">· {tamanho(x.tamanho)} · {x.origem === "RH" ? "enviado pelo RH" : "enviado pelo candidato"}</span></span>
            <GrupoAcoes nome={`Ações de ${x.rotulo}`}><a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/api/rh/admissoes/${a.id}/arquivos/${x.id}`} target="_blank" rel="noopener noreferrer"><Eye className="size-4" />Ver</a>
              {editavel && <BotaoRemoverItem discreto nome={`Remover ${x.rotulo}`} disabled={ocupado} onClick={() => executar(() => removerArquivoAdmissaoAction(a.id, x.id))} />}</GrupoAcoes>
          </li>)}</ul>}
          {editavel && <div className="flex flex-wrap items-end gap-2 border-t pt-3">
            <Campo nome="Enviar documento"><SelecaoFormulario value={tipoDoc} onValueChange={v => setTipoDoc(v as TipoDocAdmissao)}>{TIPOS_DOC_CANDIDATO.map(t => <option key={t} value={t}>{ROTULO_DOC[t]}</option>)}</SelecaoFormulario></Campo>
            {seletor(arquivo => void enviarArquivo({ acao: "documento", tipo: tipoDoc }, arquivo), "Escolher arquivo", `Arquivo de ${ROTULO_DOC[tipoDoc]}`)}
          </div>}
        </Bloco>

        <Bloco titulo="ASO admissional">
          {a.aso ? <Pares itens={[["Resultado", a.aso.apto ? "Apto" : "Inapto"], ["Data do exame", dataBr(a.aso.dataExame)], ["Validade", dataBr(a.aso.dataValidade)],
            ["Arquivo", pode.verSaude ? <a className="text-primary hover:underline" href={`/api/rh/admissoes/${a.id}/arquivos/${a.aso.arquivoId}`} target="_blank" rel="noopener noreferrer">Ver ASO</a> : "Restrito à saúde ocupacional"]]} />
            : a.dispensaAso ? <Aviso>ASO dispensado pelo administrador: {a.dispensaAso.motivo}</Aviso> : <p className="text-sm text-muted-foreground">Nenhum exame conferido.</p>}
          {editavel && pode.editarSaude && <div className="grid gap-3 border-t pt-3 sm:grid-cols-3">
            <Texto nome="Data do exame" type="date" value={aso.dataExame} onChange={e => setAso({ ...aso, dataExame: e.target.value })} />
            <Texto nome="Validade (opcional)" type="date" value={aso.dataValidade} onChange={e => setAso({ ...aso, dataValidade: e.target.value })} />
            <Campo nome="Resultado"><SelecaoFormulario value={aso.apto} onValueChange={apto => setAso({ ...aso, apto })}><option value="sim">Apto</option><option value="nao">Inapto</option></SelecaoFormulario></Campo>
            <div className="flex flex-wrap gap-2 sm:col-span-3">{seletor(arquivo => void enviarArquivo({ acao: "aso", dataExame: aso.dataExame, dataValidade: aso.dataValidade, apto: aso.apto }, arquivo), a.aso ? "Trocar arquivo e conferir" : "Anexar ASO e conferir", "Arquivo do ASO")}
              {a.aso && <Button variant="outline" size="sm" disabled={ocupado} onClick={() => enviarArquivo({ acao: "aso", dataExame: aso.dataExame, dataValidade: aso.dataValidade, apto: aso.apto }, null)}>Conferir de novo</Button>}</div>
          </div>}
          {editavel && pode.administrador && !a.aso && <div className="border-t pt-3">{a.dispensaAso ? <Button variant="outline" size="sm" disabled={ocupado} onClick={() => executar(() => dispensarAsoAction(a.id, "", true))}>Revogar dispensa</Button>
            : <Button variant="outline" size="sm" disabled={ocupado} onClick={() => setMotivo({ acao: "dispensar", texto: "" })}>Dispensar ASO (administrador)</Button>}</div>}
        </Bloco>

        <Bloco titulo="Contrato e regulamento">
          {a.assinaturas.filter(s => s.documento === "CONTRATO" || a.exigeRegulamento).map(s => {
            const nome = s.documento === "CONTRATO" ? "Contrato" : `Regulamento do setor (${a.setor})`, valida = s.assinadoEm && s.revisaoAssinada === s.revisaoAtual;
            const arquivo = a.arquivos.find(x => x.tipo === (s.documento === "CONTRATO" ? "contrato" : "regulamento"));
            return <div key={s.documento} className="space-y-2 border-b pb-3 last:border-b-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{nome} <span className="text-xs font-normal text-muted-foreground">· revisão {s.revisaoAtual}</span></p>
                <Badge variant={valida ? "success" : "warning"}>{valida ? `Assinado em ${dataBr(s.assinadoEm)}` : s.assinadoEm ? "Assinado em revisão anterior" : "Aguardando assinatura"}</Badge></div>
              {arquivo && <a className="text-sm text-primary hover:underline" href={`/api/rh/admissoes/${a.id}/arquivos/${arquivo.id}`} target="_blank" rel="noopener noreferrer">Ver documento assinado</a>}
              {editavel && a.status === "DOCS_RECEBIDOS" && <div className="flex flex-wrap items-end gap-2"><Texto nome="Data da assinatura" type="date" value={assinadoEm[s.documento] ?? ""} onChange={e => setAssinadoEm({ ...assinadoEm, [s.documento]: e.target.value })} />
                {seletor(arq => void enviarArquivo({ acao: "assinatura", documento: s.documento, assinadoEm: assinadoEm[s.documento] ?? "" }, arq), "Anexar documento assinado", `Arquivo assinado: ${nome}`)}</div>}
            </div>;
          })}
          {a.status === "PENDENTE" && <p className="text-xs text-muted-foreground">O documento assinado é registrado depois que o cadastro for enviado.</p>}
        </Bloco>
      </div>
    </div>

    {dados && <EditorRh titulo="Corrigir dados do candidato" descricao="Deixe o CPF em branco para manter o atual." fechar={() => setDados(null)} salvar={async () => { const r = await salvarDadosAdmissaoAction(a.id, a.versao, dados); return "erro" in r ? { erro: r.erro } : {}; }}>
      <CamposCandidato dados={dados} mudar={setDados} secoes={["dados", "endereco", "identidade", "banco", "emergencia"]} exigirTitulo={exigirTitulo} />
    </EditorRh>}
    {vaga && <EditorRh titulo="Alterar vaga e jornada" descricao="Mudar cargo, salário, contrato, data ou jornada abre revisão nova do contrato para assinatura." fechar={() => setVaga(null)} salvar={async () => {
      const r = await atualizarVagaAction(a.id, a.versao, { cargoId: vaga.cargoId, salarioCentavos: centavosDaVaga(vaga), tipoContrato: vaga.tipoContrato, dataAdmissao: vaga.dataAdmissao, jornada: vaga.jornada }); return "erro" in r ? { erro: r.erro } : {};
    }}><CamposVaga vaga={vaga} mudar={setVaga} cargos={cargos} /></EditorRh>}
    {motivo && <Dialog open onOpenChange={aberto => { if (!aberto && !ocupado) setMotivo(null); }}><DialogContent className="sm:max-w-lg">
      <DialogHeader><DialogTitle>{motivo.acao === "cancelar" ? "Cancelar admissão" : "Dispensar ASO"}</DialogTitle>
        <DialogDescription>{motivo.acao === "cancelar" ? "O link para de funcionar na hora e todos os arquivos enviados são apagados. Esta ação não pode ser desfeita." : "A dispensa cobre só a falta do exame e fica registrada com o seu nome. ASO inapto não se dispensa."}</DialogDescription></DialogHeader>
      <Campo nome="Motivo (pelo menos 10 caracteres)"><Textarea maxLength={500} value={motivo.texto} onChange={e => setMotivo({ ...motivo, texto: e.target.value })} /></Campo>
      <DialogFooter><Button variant="outline" disabled={ocupado} onClick={() => setMotivo(null)}>Voltar</Button>
        <Button variant={motivo.acao === "cancelar" ? "saida" : "entrada"} disabled={ocupado || motivo.texto.trim().length < 10} onClick={async () => { if (await executar(() => motivo.acao === "cancelar" ? cancelarAdmissaoAction(a.id, motivo.texto) : dispensarAsoAction(a.id, motivo.texto, false))) setMotivo(null); }}>{motivo.acao === "cancelar" ? "Cancelar admissão" : "Confirmar dispensa"}</Button></DialogFooter>
    </DialogContent></Dialog>}
    {entrega && <LinkGerado entrega={entrega} fechar={() => setEntrega(null)} />}
  </div>;
}
