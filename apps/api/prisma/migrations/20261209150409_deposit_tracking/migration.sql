-- CreateEnum
CREATE TYPE "DepositMethod" AS ENUM ('STRIPE', 'TRANSFER', 'CHECK', 'CASH');

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "deposit_method" "DepositMethod",
ADD COLUMN     "deposit_reference" TEXT;

-- Chantiers démarrés avant la création automatique de l'intervention : on la rattrape
-- pour que la liste des chantiers corresponde au statut IN_PROGRESS des devis.
INSERT INTO "interventions" ("id", "organization_id", "client_id", "quote_id", "scheduled_at", "started_at", "created_at", "updated_at")
SELECT gen_random_uuid(), q."organization_id", q."client_id", q."id", q."updated_at", q."updated_at", now(), now()
FROM "quotes" q
WHERE q."status" = 'IN_PROGRESS'
  AND NOT EXISTS (SELECT 1 FROM "interventions" i WHERE i."quote_id" = q."id");
