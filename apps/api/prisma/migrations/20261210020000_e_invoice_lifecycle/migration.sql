-- AlterEnum
ALTER TYPE "EInvoiceStatus" ADD VALUE 'APPROVED';
ALTER TYPE "EInvoiceStatus" ADD VALUE 'DISPUTED';
ALTER TYPE "EInvoiceStatus" ADD VALUE 'REFUSED';
ALTER TYPE "EInvoiceStatus" ADD VALUE 'ERROR';

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "e_invoice_status_reason" TEXT;
