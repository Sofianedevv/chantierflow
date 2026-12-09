-- Copie figée des informations entreprise / client / lignes au moment de l'émission.
-- shortcut: les factures existantes (seed de dev uniquement) reçoivent un snapshot vide ; re-seeder pour avoir leur PDF.
ALTER TABLE "invoices" ADD COLUMN "snapshot" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "invoices" ALTER COLUMN "snapshot" DROP DEFAULT;

-- Une facture émise est immuable : seuls le statut de paiement et l'échéance peuvent évoluer.
CREATE FUNCTION "invoices_prevent_issued_changes"() RETURNS trigger AS $$
BEGIN
  IF (NEW."organization_id", NEW."quote_id", NEW."number", NEW."total_ht_cents", NEW."total_vat_cents",
      NEW."total_ttc_cents", NEW."deposit_paid_cents", NEW."amount_due_cents", NEW."issued_at", NEW."snapshot")
     IS DISTINCT FROM
     (OLD."organization_id", OLD."quote_id", OLD."number", OLD."total_ht_cents", OLD."total_vat_cents",
      OLD."total_ttc_cents", OLD."deposit_paid_cents", OLD."amount_due_cents", OLD."issued_at", OLD."snapshot")
  THEN
    RAISE EXCEPTION 'Facture % émise : son contenu ne peut plus être modifié', OLD."id"
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invoices_immutable"
  BEFORE UPDATE ON "invoices"
  FOR EACH ROW EXECUTE FUNCTION "invoices_prevent_issued_changes"();
