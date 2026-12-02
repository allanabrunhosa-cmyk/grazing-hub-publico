-- Módulo de RH: colaboradores, admissão por link, escalas, folgas e desligamentos.
-- Aditiva: só cria tabelas e índices novos; nenhuma tabela existente é alterada.

-- CreateTable
CREATE TABLE "RhConfiguracao" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "exigirTituloEleitor" BOOLEAN NOT NULL DEFAULT true,
    "diasAnonimizar" INTEGER NOT NULL DEFAULT 30,
    "diasRetroativosAdmissao" INTEGER NOT NULL DEFAULT 10,
    "regraPrazoRescisao" JSONB NOT NULL DEFAULT '{"dias":10,"contagem":"CORRIDOS","diaSemExpediente":"MANTER"}',
    "aceitaAusenciaSelfie" BOOLEAN NOT NULL DEFAULT true,
    "aceitaAusenciaLocal" BOOLEAN NOT NULL DEFAULT true,
    "clinicaAso" VARCHAR(160),
    "emailContador" VARCHAR(160),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhConfiguracao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhCargo" (
    "id" TEXT NOT NULL,
    "nome" VARCHAR(80) NOT NULL,
    "setor" VARCHAR(60) NOT NULL,
    "exigeRegulamento" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhCargo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhColaborador" (
    "id" TEXT NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "cpf" VARCHAR(11),
    "email" VARCHAR(160),
    "celular" VARCHAR(11),
    "cargoId" TEXT,
    "salarioCentavos" INTEGER,
    "tipoContrato" VARCHAR(30),
    "dataAdmissao" DATE,
    "dataDesligamento" DATE,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ATIVO',
    "dados" JSONB NOT NULL DEFAULT '{}',
    "usuarioId" TEXT,
    "observacao" VARCHAR(500),
    "versao" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhColaborador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhAdmissao" (
    "id" TEXT NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
    "versao" INTEGER NOT NULL DEFAULT 1,
    "nome" VARCHAR(120) NOT NULL,
    "celular" VARCHAR(11) NOT NULL,
    "email" VARCHAR(160),
    "cpf" VARCHAR(11),
    "cargoId" TEXT NOT NULL,
    "salarioCentavos" INTEGER NOT NULL,
    "tipoContrato" VARCHAR(30) NOT NULL,
    "dataAdmissao" DATE NOT NULL,
    "jornada" JSONB NOT NULL,
    "dados" JSONB NOT NULL DEFAULT '{}',
    "preenchidoEm" TIMESTAMP(3),
    "preenchidoPor" VARCHAR(12),
    "concluidoEm" TIMESTAMP(3),
    "canceladoEm" TIMESTAMP(3),
    "motivoCancelamento" VARCHAR(500),
    "anonimizarEm" TIMESTAMP(3),
    "anonimizadoEm" TIMESTAMP(3),
    "colaboradorId" TEXT,
    "criadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhAdmissao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhLinkAdmissao" (
    "id" TEXT NOT NULL,
    "admissaoId" TEXT NOT NULL,
    "finalidade" VARCHAR(30) NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "usadoEm" TIMESTAMP(3),
    "revogadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhLinkAdmissao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhArquivoAdmissao" (
    "id" TEXT NOT NULL,
    "admissaoId" TEXT NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "nome" VARCHAR(160) NOT NULL,
    "mime" VARCHAR(40) NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "dados" BYTEA,
    "origem" VARCHAR(10) NOT NULL,
    "enviadoPorId" TEXT,
    "apagadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhArquivoAdmissao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhAsoAdmissao" (
    "id" TEXT NOT NULL,
    "admissaoId" TEXT NOT NULL,
    "arquivoId" TEXT NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "dataExame" DATE NOT NULL,
    "dataValidade" DATE,
    "apto" BOOLEAN NOT NULL,
    "conferidoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhAsoAdmissao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhDispensaAso" (
    "id" TEXT NOT NULL,
    "admissaoId" TEXT NOT NULL,
    "autorizadoPorId" TEXT NOT NULL,
    "motivo" VARCHAR(500) NOT NULL,
    "revogadaEm" TIMESTAMP(3),
    "revogadaPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhDispensaAso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhAssinaturaAdmissao" (
    "id" TEXT NOT NULL,
    "admissaoId" TEXT NOT NULL,
    "documento" VARCHAR(12) NOT NULL,
    "revisaoAtual" INTEGER NOT NULL DEFAULT 1,
    "revisaoAssinada" INTEGER,
    "arquivoId" TEXT,
    "assinadoEm" DATE,
    "hashAssinatura" VARCHAR(64),
    "registradoPorId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhAssinaturaAdmissao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhEventoAdmissao" (
    "id" TEXT NOT NULL,
    "admissaoId" TEXT NOT NULL,
    "operacaoId" VARCHAR(80),
    "tipo" VARCHAR(40) NOT NULL,
    "atorId" TEXT,
    "atorNome" VARCHAR(120),
    "resumo" VARCHAR(240) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhEventoAdmissao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhRegraEscala" (
    "id" TEXT NOT NULL,
    "colaboradorId" TEXT NOT NULL,
    "tipo" VARCHAR(8) NOT NULL,
    "horaEntrada" VARCHAR(5),
    "horaSaida" VARCHAR(5),
    "intervaloMin" INTEGER,
    "folgaFixa" INTEGER,
    "folgaFixa2" INTEGER,
    "domingoACada" INTEGER,
    "ancoraDomingo" DATE,
    "semanasDomingo" INTEGER[],
    "inicio12x36" VARCHAR(10),
    "acordo12x36" VARCHAR(160),
    "vigenteDesde" DATE NOT NULL,
    "criadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhRegraEscala_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhDiaEscala" (
    "id" TEXT NOT NULL,
    "colaboradorId" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "tipo" VARCHAR(10) NOT NULL,
    "horaEntrada" VARCHAR(5),
    "horaSaida" VARCHAR(5),
    "origem" VARCHAR(6) NOT NULL,
    "feriado" VARCHAR(80),
    "nota" VARCHAR(240),
    "conferir" VARCHAR(240),
    "versao" INTEGER NOT NULL DEFAULT 1,
    "atualizadoPorId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhDiaEscala_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhFeriado" (
    "id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "nome" VARCHAR(80) NOT NULL,
    "tipo" VARCHAR(10) NOT NULL,
    "empresaFecha" BOOLEAN NOT NULL DEFAULT false,
    "criadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhFeriado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhAusencia" (
    "id" TEXT NOT NULL,
    "colaboradorId" TEXT NOT NULL,
    "tipo" VARCHAR(12) NOT NULL,
    "inicio" DATE NOT NULL,
    "fim" DATE NOT NULL,
    "observacao" VARCHAR(240),
    "criadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhAusencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhPedidoFolga" (
    "id" TEXT NOT NULL,
    "colaboradorId" TEXT NOT NULL,
    "tipo" VARCHAR(14) NOT NULL,
    "inicio" DATE NOT NULL,
    "fim" DATE NOT NULL,
    "minutos" INTEGER,
    "status" VARCHAR(10) NOT NULL DEFAULT 'PENDENTE',
    "observacao" VARCHAR(240),
    "creditoFeriadoId" TEXT,
    "motivoRecusa" VARCHAR(240),
    "decididoPorId" TEXT,
    "decididoEm" TIMESTAMP(3),
    "criadoPorId" TEXT NOT NULL,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhPedidoFolga_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhBancoHorasLancamento" (
    "id" TEXT NOT NULL,
    "colaboradorId" TEXT NOT NULL,
    "minutos" INTEGER NOT NULL,
    "motivo" VARCHAR(240) NOT NULL,
    "pedidoFolgaId" TEXT,
    "criadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhBancoHorasLancamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhCreditoFeriado" (
    "id" TEXT NOT NULL,
    "colaboradorId" TEXT NOT NULL,
    "feriadoData" DATE NOT NULL,
    "feriadoNome" VARCHAR(80) NOT NULL,
    "status" VARCHAR(22) NOT NULL DEFAULT 'PENDENTE_CONFERENCIA',
    "conferidoPorId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhCreditoFeriado_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhDesligamento" (
    "id" TEXT NOT NULL,
    "colaboradorId" TEXT NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "cpf" VARCHAR(11),
    "cargo" VARCHAR(80),
    "statusAnterior" VARCHAR(20) NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "tipoAviso" VARCHAR(12),
    "diasAviso" INTEGER,
    "inicioAviso" DATE,
    "dataDesligamento" DATE,
    "motivo" VARCHAR(500),
    "justaCausa" JSONB,
    "valorLiquidoCentavos" INTEGER,
    "multaFgtsCentavos" INTEGER,
    "prazoInformado" DATE,
    "chavePix" VARCHAR(160),
    "etapa" VARCHAR(26) NOT NULL DEFAULT 'DADOS_INICIAIS',
    "versao" INTEGER NOT NULL DEFAULT 1,
    "pedidoContadorEm" TIMESTAMP(3),
    "pedidoContadorCanal" VARCHAR(20),
    "pedidoContadorPorId" TEXT,
    "acessoRevogarApos" DATE,
    "acessoExcecaoMotivo" VARCHAR(240),
    "acessoRevogadoEm" TIMESTAMP(3),
    "vinculoEncerradoEm" TIMESTAMP(3),
    "pagoEm" TIMESTAMP(3),
    "canceladoEm" TIMESTAMP(3),
    "motivoCancelamento" VARCHAR(500),
    "criadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhDesligamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhAnexoDesligamento" (
    "id" TEXT NOT NULL,
    "desligamentoId" TEXT NOT NULL,
    "chave" VARCHAR(30) NOT NULL,
    "nome" VARCHAR(160) NOT NULL,
    "mime" VARCHAR(40) NOT NULL,
    "tamanho" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "dados" BYTEA NOT NULL,
    "enviadoPorId" TEXT NOT NULL,
    "removidoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhAnexoDesligamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhEntregaDesligamento" (
    "id" TEXT NOT NULL,
    "desligamentoId" TEXT NOT NULL,
    "documentos" JSONB NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "enviadoEm" TIMESTAMP(3),
    "revogadoEm" TIMESTAMP(3),
    "codigoHash" VARCHAR(64),
    "codigoExpiraEm" TIMESTAMP(3),
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "codigosEnviados" INTEGER NOT NULL DEFAULT 0,
    "verificadoEm" TIMESTAMP(3),
    "sessaoHash" VARCHAR(64),
    "sessaoExpiraEm" TIMESTAMP(3),
    "assinadoEm" TIMESTAMP(3),
    "evidencia" JSONB,
    "reciboHash" VARCHAR(64),
    "versaoRecibo" INTEGER,
    "selfie" BYTEA,
    "selfieMime" VARCHAR(40),
    "criadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhEntregaDesligamento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhEventoDesligamento" (
    "id" TEXT NOT NULL,
    "desligamentoId" TEXT NOT NULL,
    "operacaoId" VARCHAR(80),
    "tipo" VARCHAR(40) NOT NULL,
    "atorId" TEXT,
    "atorNome" VARCHAR(120),
    "resumo" VARCHAR(240) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RhEventoDesligamento_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RhCargo_nome_key" ON "RhCargo"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "RhColaborador_usuarioId_key" ON "RhColaborador"("usuarioId");

-- CreateIndex
CREATE INDEX "RhColaborador_status_idx" ON "RhColaborador"("status");

-- CreateIndex
CREATE INDEX "RhColaborador_cpf_idx" ON "RhColaborador"("cpf");

-- CreateIndex
CREATE UNIQUE INDEX "RhAdmissao_colaboradorId_key" ON "RhAdmissao"("colaboradorId");

-- CreateIndex
CREATE INDEX "RhAdmissao_status_idx" ON "RhAdmissao"("status");

-- CreateIndex
CREATE UNIQUE INDEX "RhLinkAdmissao_tokenHash_key" ON "RhLinkAdmissao"("tokenHash");

-- CreateIndex
CREATE INDEX "RhLinkAdmissao_admissaoId_idx" ON "RhLinkAdmissao"("admissaoId");

-- CreateIndex
CREATE INDEX "RhArquivoAdmissao_admissaoId_tipo_idx" ON "RhArquivoAdmissao"("admissaoId", "tipo");

-- CreateIndex
CREATE INDEX "RhAsoAdmissao_admissaoId_createdAt_idx" ON "RhAsoAdmissao"("admissaoId", "createdAt");

-- CreateIndex
CREATE INDEX "RhDispensaAso_admissaoId_idx" ON "RhDispensaAso"("admissaoId");

-- CreateIndex
CREATE UNIQUE INDEX "RhAssinaturaAdmissao_admissaoId_documento_key" ON "RhAssinaturaAdmissao"("admissaoId", "documento");

-- CreateIndex
CREATE UNIQUE INDEX "RhEventoAdmissao_operacaoId_key" ON "RhEventoAdmissao"("operacaoId");

-- CreateIndex
CREATE INDEX "RhEventoAdmissao_admissaoId_createdAt_idx" ON "RhEventoAdmissao"("admissaoId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RhRegraEscala_colaboradorId_vigenteDesde_key" ON "RhRegraEscala"("colaboradorId", "vigenteDesde");

-- CreateIndex
CREATE INDEX "RhDiaEscala_data_idx" ON "RhDiaEscala"("data");

-- CreateIndex
CREATE UNIQUE INDEX "RhDiaEscala_colaboradorId_data_key" ON "RhDiaEscala"("colaboradorId", "data");

-- CreateIndex
CREATE UNIQUE INDEX "RhFeriado_data_key" ON "RhFeriado"("data");

-- CreateIndex
CREATE INDEX "RhAusencia_colaboradorId_inicio_idx" ON "RhAusencia"("colaboradorId", "inicio");

-- CreateIndex
CREATE UNIQUE INDEX "RhPedidoFolga_creditoFeriadoId_key" ON "RhPedidoFolga"("creditoFeriadoId");

-- CreateIndex
CREATE INDEX "RhPedidoFolga_colaboradorId_inicio_idx" ON "RhPedidoFolga"("colaboradorId", "inicio");

-- CreateIndex
CREATE INDEX "RhPedidoFolga_status_idx" ON "RhPedidoFolga"("status");

-- CreateIndex
CREATE UNIQUE INDEX "RhBancoHorasLancamento_pedidoFolgaId_key" ON "RhBancoHorasLancamento"("pedidoFolgaId");

-- CreateIndex
CREATE INDEX "RhBancoHorasLancamento_colaboradorId_idx" ON "RhBancoHorasLancamento"("colaboradorId");

-- CreateIndex
CREATE UNIQUE INDEX "RhCreditoFeriado_colaboradorId_feriadoData_key" ON "RhCreditoFeriado"("colaboradorId", "feriadoData");

-- CreateIndex
CREATE INDEX "RhDesligamento_etapa_idx" ON "RhDesligamento"("etapa");

-- CreateIndex
CREATE INDEX "RhDesligamento_colaboradorId_idx" ON "RhDesligamento"("colaboradorId");

-- CreateIndex
CREATE INDEX "RhAnexoDesligamento_desligamentoId_chave_idx" ON "RhAnexoDesligamento"("desligamentoId", "chave");

-- CreateIndex
CREATE UNIQUE INDEX "RhEntregaDesligamento_tokenHash_key" ON "RhEntregaDesligamento"("tokenHash");

-- CreateIndex
CREATE INDEX "RhEntregaDesligamento_desligamentoId_idx" ON "RhEntregaDesligamento"("desligamentoId");

-- CreateIndex
CREATE UNIQUE INDEX "RhEventoDesligamento_operacaoId_key" ON "RhEventoDesligamento"("operacaoId");

-- CreateIndex
CREATE INDEX "RhEventoDesligamento_desligamentoId_createdAt_idx" ON "RhEventoDesligamento"("desligamentoId", "createdAt");

-- AddForeignKey
ALTER TABLE "RhColaborador" ADD CONSTRAINT "RhColaborador_cargoId_fkey" FOREIGN KEY ("cargoId") REFERENCES "RhCargo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhAdmissao" ADD CONSTRAINT "RhAdmissao_cargoId_fkey" FOREIGN KEY ("cargoId") REFERENCES "RhCargo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhLinkAdmissao" ADD CONSTRAINT "RhLinkAdmissao_admissaoId_fkey" FOREIGN KEY ("admissaoId") REFERENCES "RhAdmissao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhArquivoAdmissao" ADD CONSTRAINT "RhArquivoAdmissao_admissaoId_fkey" FOREIGN KEY ("admissaoId") REFERENCES "RhAdmissao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhAsoAdmissao" ADD CONSTRAINT "RhAsoAdmissao_admissaoId_fkey" FOREIGN KEY ("admissaoId") REFERENCES "RhAdmissao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhDispensaAso" ADD CONSTRAINT "RhDispensaAso_admissaoId_fkey" FOREIGN KEY ("admissaoId") REFERENCES "RhAdmissao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhAssinaturaAdmissao" ADD CONSTRAINT "RhAssinaturaAdmissao_admissaoId_fkey" FOREIGN KEY ("admissaoId") REFERENCES "RhAdmissao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhEventoAdmissao" ADD CONSTRAINT "RhEventoAdmissao_admissaoId_fkey" FOREIGN KEY ("admissaoId") REFERENCES "RhAdmissao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhRegraEscala" ADD CONSTRAINT "RhRegraEscala_colaboradorId_fkey" FOREIGN KEY ("colaboradorId") REFERENCES "RhColaborador"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhDiaEscala" ADD CONSTRAINT "RhDiaEscala_colaboradorId_fkey" FOREIGN KEY ("colaboradorId") REFERENCES "RhColaborador"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhAusencia" ADD CONSTRAINT "RhAusencia_colaboradorId_fkey" FOREIGN KEY ("colaboradorId") REFERENCES "RhColaborador"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhPedidoFolga" ADD CONSTRAINT "RhPedidoFolga_colaboradorId_fkey" FOREIGN KEY ("colaboradorId") REFERENCES "RhColaborador"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhBancoHorasLancamento" ADD CONSTRAINT "RhBancoHorasLancamento_colaboradorId_fkey" FOREIGN KEY ("colaboradorId") REFERENCES "RhColaborador"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhCreditoFeriado" ADD CONSTRAINT "RhCreditoFeriado_colaboradorId_fkey" FOREIGN KEY ("colaboradorId") REFERENCES "RhColaborador"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhDesligamento" ADD CONSTRAINT "RhDesligamento_colaboradorId_fkey" FOREIGN KEY ("colaboradorId") REFERENCES "RhColaborador"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhAnexoDesligamento" ADD CONSTRAINT "RhAnexoDesligamento_desligamentoId_fkey" FOREIGN KEY ("desligamentoId") REFERENCES "RhDesligamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhEntregaDesligamento" ADD CONSTRAINT "RhEntregaDesligamento_desligamentoId_fkey" FOREIGN KEY ("desligamentoId") REFERENCES "RhDesligamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhEventoDesligamento" ADD CONSTRAINT "RhEventoDesligamento_desligamentoId_fkey" FOREIGN KEY ("desligamentoId") REFERENCES "RhDesligamento"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Um CPF por vínculo vigente: desligado com o mesmo CPF é recontratação e passa.
CREATE UNIQUE INDEX "RhColaborador_cpf_vigente_key" ON "RhColaborador"("cpf") WHERE "cpf" IS NOT NULL AND "status" <> 'DESLIGADO';
-- Um link ativo por admissão e finalidade.
CREATE UNIQUE INDEX "RhLinkAdmissao_ativo_key" ON "RhLinkAdmissao"("admissaoId", "finalidade") WHERE "usadoEm" IS NULL AND "revogadoEm" IS NULL;
-- Um processo de desligamento não cancelado por colaborador.
CREATE UNIQUE INDEX "RhDesligamento_colaborador_aberto_key" ON "RhDesligamento"("colaboradorId") WHERE "etapa" <> 'CANCELADO';

-- Trilhas de eventos são append-only também fora da aplicação.
CREATE FUNCTION rh_evento_imutavel() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Eventos do RH são somente inclusão.';
END $$;
CREATE TRIGGER "RhEventoAdmissao_imutavel" BEFORE UPDATE ON "RhEventoAdmissao" FOR EACH ROW EXECUTE FUNCTION rh_evento_imutavel();
CREATE TRIGGER "RhEventoDesligamento_imutavel" BEFORE UPDATE OR DELETE ON "RhEventoDesligamento" FOR EACH ROW EXECUTE FUNCTION rh_evento_imutavel();
CREATE TRIGGER "RhBancoHorasLancamento_imutavel" BEFORE UPDATE ON "RhBancoHorasLancamento" FOR EACH ROW EXECUTE FUNCTION rh_evento_imutavel();
