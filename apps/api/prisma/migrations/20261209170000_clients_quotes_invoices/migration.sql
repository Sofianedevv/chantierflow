-- CreateEnum
CREATE TYPE "InvoiceKind" AS ENUM ('INVOICE', 'CREDIT_NOTE');

-- CreateEnum
CREATE TYPE "ClientType" AS ENUM ('INDIVIDUAL', 'COMPANY');

-- AlterEnum
ALTER TYPE "InvoiceStatus" ADD VALUE 'CANCELLED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "QuoteStatus" ADD VALUE 'DECLINED';
ALTER TYPE "QuoteStatus" ADD VALUE 'CANCELLED';

-- DropIndex
DROP INDEX "invoices_organization_id_number_key";

-- DropIndex
DROP INDEX "invoices_quote_id_organization_id_key";

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "siret" TEXT,
ADD COLUMN     "type" "ClientType" NOT NULL DEFAULT 'INDIVIDUAL';

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "credited_invoice_id" TEXT,
ADD COLUMN     "kind" "InvoiceKind" NOT NULL DEFAULT 'INVOICE',
ADD COLUMN     "last_reminder_at" TIMESTAMP(3),
ADD COLUMN     "payment_method" "DepositMethod",
ADD COLUMN     "payment_reference" TEXT,
ADD COLUMN     "reminder_count" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "credit_note_sequence" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "service_catalog_items" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "type" "QuoteItemType" NOT NULL,
    "label" TEXT NOT NULL,
    "unit_price_cents" INTEGER NOT NULL,
    "vat_rate_bp" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_catalog_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_catalog_items_organization_id_label_idx" ON "service_catalog_items"("organization_id", "label");

-- CreateIndex
CREATE INDEX "invoices_quote_id_idx" ON "invoices"("quote_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_id_organization_id_key" ON "invoices"("id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_credited_invoice_id_organization_id_key" ON "invoices"("credited_invoice_id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_organization_id_kind_number_key" ON "invoices"("organization_id", "kind", "number");

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_credited_invoice_id_organization_id_fkey" FOREIGN KEY ("credited_invoice_id", "organization_id") REFERENCES "invoices"("id", "organization_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_catalog_items" ADD CONSTRAINT "service_catalog_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Contraintes métier non exprimables dans schema.prisma
ALTER TABLE "clients"
  ADD CONSTRAINT "clients_siret_check" CHECK (
    ("type" = 'COMPANY') = ("siret" IS NOT NULL) AND ("siret" IS NULL OR "siret" ~ '^\d{14}$')
  );

ALTER TABLE "service_catalog_items"
  ADD CONSTRAINT "service_catalog_items_values_check" CHECK ("unit_price_cents" >= 0 AND "vat_rate_bp" BETWEEN 0 AND 10000);

ALTER TABLE "organizations"
  ADD CONSTRAINT "organizations_credit_note_sequence_check" CHECK ("credit_note_sequence" >= 0);

-- Un avoir annule toujours une facture ; une facture n'en référence jamais.
ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_credit_note_check" CHECK (("kind" = 'CREDIT_NOTE') = ("credited_invoice_id" IS NOT NULL)),
  ADD CONSTRAINT "invoices_reminder_count_check" CHECK ("reminder_count" >= 0);

-- Le type et la facture annulée font partie du contenu émis : immuables comme le reste.
CREATE OR REPLACE FUNCTION "invoices_prevent_issued_changes"() RETURNS trigger AS $$
BEGIN
  IF (NEW."organization_id", NEW."quote_id", NEW."kind", NEW."credited_invoice_id", NEW."number", NEW."total_ht_cents",
      NEW."total_vat_cents", NEW."total_ttc_cents", NEW."deposit_paid_cents", NEW."amount_due_cents", NEW."issued_at", NEW."snapshot")
     IS DISTINCT FROM
     (OLD."organization_id", OLD."quote_id", OLD."kind", OLD."credited_invoice_id", OLD."number", OLD."total_ht_cents",
      OLD."total_vat_cents", OLD."total_ttc_cents", OLD."deposit_paid_cents", OLD."amount_due_cents", OLD."issued_at", OLD."snapshot")
  THEN
    RAISE EXCEPTION 'Facture % émise : son contenu ne peut plus être modifié', OLD."id"
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
