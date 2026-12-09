-- CreateEnum
CREATE TYPE "EInvoiceStatus" AS ENUM ('NOT_APPLICABLE', 'READY', 'SUBMITTED', 'ACCEPTED');

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "e_invoice_flow_id" TEXT,
ADD COLUMN     "e_invoice_status" "EInvoiceStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
ADD COLUMN     "e_invoice_submitted_at" TIMESTAMP(3);

-- Factures déjà émises à un professionnel : à déposer sur la Plateforme Agréée (colonnes hors du trigger invoices_immutable).
UPDATE "invoices" SET "e_invoice_status" = 'READY' WHERE "snapshot"->'client'->>'type' = 'COMPANY' OR "snapshot"->'client'->>'siret' IS NOT NULL;
