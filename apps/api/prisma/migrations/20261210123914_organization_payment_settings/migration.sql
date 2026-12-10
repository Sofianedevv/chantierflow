-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "bic" TEXT,
ADD COLUMN     "early_payment_discount" TEXT,
ADD COLUMN     "iban" TEXT,
ADD COLUMN     "late_penalty_rate" TEXT,
ADD COLUMN     "logo_key" TEXT,
ADD COLUMN     "payment_term_days" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "recovery_fee_euros" INTEGER NOT NULL DEFAULT 40;
