-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "decennial_coverage_zone" TEXT,
ADD COLUMN     "decennial_insurer" TEXT,
ADD COLUMN     "decennial_policy_number" TEXT,
ADD COLUMN     "legal_form" TEXT,
ADD COLUMN     "vat_exempt" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vat_number" TEXT;
