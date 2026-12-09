-- CreateEnum
CREATE TYPE "Role" AS ENUM ('OWNER', 'COLLABORATOR');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('DRAFT', 'SENT', 'SIGNED', 'DEPOSIT_PAID', 'IN_PROGRESS', 'INVOICED', 'PAID');

-- CreateEnum
CREATE TYPE "QuoteItemType" AS ENUM ('LABOR', 'MATERIAL');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('UNPAID', 'PAID');

-- CreateEnum
CREATE TYPE "PhotoType" AS ENUM ('BEFORE', 'AFTER');

-- CreateTable
CREATE TABLE "organizations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "siret" TEXT,
    "invoice_sequence" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'COLLABORATOR',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'DRAFT',
    "global_discount_bp" INTEGER NOT NULL DEFAULT 0,
    "deposit_rate_bp" INTEGER NOT NULL DEFAULT 3000,
    "subtotal_ht_cents" INTEGER NOT NULL DEFAULT 0,
    "total_ht_cents" INTEGER NOT NULL DEFAULT 0,
    "total_vat_cents" INTEGER NOT NULL DEFAULT 0,
    "total_ttc_cents" INTEGER NOT NULL DEFAULT 0,
    "deposit_cents" INTEGER NOT NULL DEFAULT 0,
    "valid_until" TIMESTAMP(3),
    "sent_at" TIMESTAMP(3),
    "signed_at" TIMESTAMP(3),
    "deposit_paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_items" (
    "id" TEXT NOT NULL,
    "quote_id" TEXT NOT NULL,
    "type" "QuoteItemType" NOT NULL,
    "label" TEXT NOT NULL,
    "quantity_milli" INTEGER NOT NULL,
    "unit_price_cents" INTEGER NOT NULL,
    "vat_rate_bp" INTEGER NOT NULL,
    "discount_bp" INTEGER NOT NULL DEFAULT 0,
    "total_ht_cents" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "quote_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "quote_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'UNPAID',
    "total_ht_cents" INTEGER NOT NULL,
    "total_vat_cents" INTEGER NOT NULL,
    "total_ttc_cents" INTEGER NOT NULL,
    "deposit_paid_cents" INTEGER NOT NULL DEFAULT 0,
    "amount_due_cents" INTEGER NOT NULL,
    "issued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMP(3),
    "paid_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interventions" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "quote_id" TEXT,
    "scheduled_at" TIMESTAMP(3),
    "started_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intervention_photos" (
    "id" TEXT NOT NULL,
    "intervention_id" TEXT NOT NULL,
    "type" "PhotoType" NOT NULL,
    "storage_key" TEXT NOT NULL,
    "caption" TEXT,
    "taken_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intervention_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signed_tokens" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "quote_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "last_used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signed_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_siret_key" ON "organizations"("siret");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_organization_id_idx" ON "users"("organization_id");

-- CreateIndex
CREATE INDEX "clients_organization_id_name_idx" ON "clients"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "clients_id_organization_id_key" ON "clients"("id", "organization_id");

-- CreateIndex
CREATE INDEX "quotes_organization_id_status_idx" ON "quotes"("organization_id", "status");

-- CreateIndex
CREATE INDEX "quotes_client_id_idx" ON "quotes"("client_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_id_organization_id_key" ON "quotes"("id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "quote_items_quote_id_position_key" ON "quote_items"("quote_id", "position");

-- CreateIndex
CREATE INDEX "invoices_organization_id_status_idx" ON "invoices"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_quote_id_organization_id_key" ON "invoices"("quote_id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_organization_id_number_key" ON "invoices"("organization_id", "number");

-- CreateIndex
CREATE INDEX "interventions_organization_id_scheduled_at_idx" ON "interventions"("organization_id", "scheduled_at");

-- CreateIndex
CREATE INDEX "interventions_client_id_idx" ON "interventions"("client_id");

-- CreateIndex
CREATE INDEX "interventions_quote_id_idx" ON "interventions"("quote_id");

-- CreateIndex
CREATE UNIQUE INDEX "intervention_photos_storage_key_key" ON "intervention_photos"("storage_key");

-- CreateIndex
CREATE INDEX "intervention_photos_intervention_id_type_idx" ON "intervention_photos"("intervention_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "signed_tokens_token_hash_key" ON "signed_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "signed_tokens_quote_id_idx" ON "signed_tokens"("quote_id");

-- CreateIndex
CREATE INDEX "signed_tokens_organization_id_expires_at_idx" ON "signed_tokens"("organization_id", "expires_at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_client_id_organization_id_fkey" FOREIGN KEY ("client_id", "organization_id") REFERENCES "clients"("id", "organization_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_items" ADD CONSTRAINT "quote_items_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_quote_id_organization_id_fkey" FOREIGN KEY ("quote_id", "organization_id") REFERENCES "quotes"("id", "organization_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_client_id_organization_id_fkey" FOREIGN KEY ("client_id", "organization_id") REFERENCES "clients"("id", "organization_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_quote_id_organization_id_fkey" FOREIGN KEY ("quote_id", "organization_id") REFERENCES "quotes"("id", "organization_id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_photos" ADD CONSTRAINT "intervention_photos_intervention_id_fkey" FOREIGN KEY ("intervention_id") REFERENCES "interventions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signed_tokens" ADD CONSTRAINT "signed_tokens_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signed_tokens" ADD CONSTRAINT "signed_tokens_quote_id_organization_id_fkey" FOREIGN KEY ("quote_id", "organization_id") REFERENCES "quotes"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Contraintes métier non exprimables dans schema.prisma
ALTER TABLE "quotes"
  ADD CONSTRAINT "quotes_rates_check" CHECK ("global_discount_bp" BETWEEN 0 AND 10000 AND "deposit_rate_bp" BETWEEN 0 AND 10000),
  ADD CONSTRAINT "quotes_amounts_check" CHECK (
    "subtotal_ht_cents" >= 0 AND "total_ht_cents" >= 0 AND "total_vat_cents" >= 0
    AND "total_ttc_cents" = "total_ht_cents" + "total_vat_cents"
    AND "deposit_cents" BETWEEN 0 AND "total_ttc_cents"
  );

ALTER TABLE "quote_items"
  ADD CONSTRAINT "quote_items_values_check" CHECK (
    "quantity_milli" > 0 AND "unit_price_cents" >= 0 AND "total_ht_cents" >= 0 AND "position" >= 0
    AND "vat_rate_bp" BETWEEN 0 AND 10000 AND "discount_bp" BETWEEN 0 AND 10000
  );

ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_amounts_check" CHECK (
    "number" > 0 AND "total_ht_cents" >= 0 AND "total_vat_cents" >= 0
    AND "total_ttc_cents" = "total_ht_cents" + "total_vat_cents"
    AND "deposit_paid_cents" BETWEEN 0 AND "total_ttc_cents"
    AND "amount_due_cents" = "total_ttc_cents" - "deposit_paid_cents"
  ),
  ADD CONSTRAINT "invoices_paid_at_check" CHECK (("status" = 'PAID') = ("paid_at" IS NOT NULL));

ALTER TABLE "organizations"
  ADD CONSTRAINT "organizations_invoice_sequence_check" CHECK ("invoice_sequence" >= 0);

ALTER TABLE "signed_tokens"
  ADD CONSTRAINT "signed_tokens_expiry_check" CHECK ("expires_at" > "created_at");
