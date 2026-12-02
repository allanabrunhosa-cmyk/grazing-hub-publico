-- AlterTable
ALTER TABLE "RhConfiguracao" ADD COLUMN     "tetoDiariaCentavos" INTEGER;

-- CreateTable
CREATE TABLE "RhFreelancer" (
    "id" TEXT NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "funcao" VARCHAR(60),
    "celular" VARCHAR(11),
    "chavePix" VARCHAR(160),
    "observacao" VARCHAR(240),
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhFreelancer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhQuadroDia" (
    "id" TEXT NOT NULL,
    "data" DATE NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'RASCUNHO',
    "totalCentavos" INTEGER NOT NULL DEFAULT 0,
    "pagoCentavos" INTEGER NOT NULL DEFAULT 0,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "confirmadoPorId" TEXT,
    "confirmadoEm" TIMESTAMP(3),
    "reabertoPorId" TEXT,
    "reabertoEm" TIMESTAMP(3),
    "motivoReabertura" VARCHAR(240),
    "janelaExtraAte" TIMESTAMP(3),
    "pagoEm" TIMESTAMP(3),
    "criadoPorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RhQuadroDia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RhQuadroItem" (
    "id" TEXT NOT NULL,
    "quadroId" TEXT NOT NULL,
    "freelancerId" TEXT NOT NULL,
    "nome" VARCHAR(120) NOT NULL,
    "chavePix" VARCHAR(160),
    "funcao" VARCHAR(60),
    "entrada" VARCHAR(5),
    "saida" VARCHAR(5),
    "diariaCentavos" INTEGER NOT NULL DEFAULT 0,
    "incluido" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "RhQuadroItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RhFreelancer_ativo_nome_idx" ON "RhFreelancer"("ativo", "nome");

-- CreateIndex
CREATE UNIQUE INDEX "RhQuadroDia_data_key" ON "RhQuadroDia"("data");

-- CreateIndex
CREATE INDEX "RhQuadroDia_status_idx" ON "RhQuadroDia"("status");

-- CreateIndex
CREATE UNIQUE INDEX "RhQuadroItem_quadroId_freelancerId_key" ON "RhQuadroItem"("quadroId", "freelancerId");

-- AddForeignKey
ALTER TABLE "RhQuadroItem" ADD CONSTRAINT "RhQuadroItem_quadroId_fkey" FOREIGN KEY ("quadroId") REFERENCES "RhQuadroDia"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RhQuadroItem" ADD CONSTRAINT "RhQuadroItem_freelancerId_fkey" FOREIGN KEY ("freelancerId") REFERENCES "RhFreelancer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Quadro pago não muda, nem fora da aplicação. Pagamento parcial só pode receber o restante.
CREATE FUNCTION rh_quadro_pago_protegido() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" = 'PAGO' THEN RAISE EXCEPTION 'Quadro pago não pode ser alterado.'; END IF;
  IF OLD."status" = 'PAGO_PARCIAL' AND (TG_OP = 'DELETE' OR NEW."totalCentavos" <> OLD."totalCentavos" OR NEW."data" <> OLD."data" OR NEW."status" NOT IN ('PAGO_PARCIAL', 'PAGO')) THEN
    RAISE EXCEPTION 'Quadro com pagamento parcial só recebe o restante.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "RhQuadroDia_pago_protegido" BEFORE UPDATE OR DELETE ON "RhQuadroDia" FOR EACH ROW EXECUTE FUNCTION rh_quadro_pago_protegido();

CREATE FUNCTION rh_quadro_item_pago_protegido() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "RhQuadroDia" q WHERE q."id" = COALESCE(NEW."quadroId", OLD."quadroId") AND q."status" IN ('PAGO', 'PAGO_PARCIAL')) THEN
    RAISE EXCEPTION 'Itens de quadro pago não podem ser alterados.';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "RhQuadroItem_pago_protegido" BEFORE INSERT OR UPDATE OR DELETE ON "RhQuadroItem" FOR EACH ROW EXECUTE FUNCTION rh_quadro_item_pago_protegido();
