"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import {
  LOGO_CONTENT_TYPES,
  MAX_LOGO_BYTES,
  organizationSettingsSchema,
  type AuthUser,
  type OrganizationSettingsFormValues,
  type OrganizationSettingsInput,
} from "@chantierflow/shared";
import { ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/hooks/useToast";
import { api } from "@/lib/api";
import type { Organization } from "@/lib/types";

type Upload = { key: string; url: string; headers: Record<string, string> };

export function OrganizationSettings() {
  const { data: me } = useApi<AuthUser>("/auth/me");
  const owner = me?.role === "OWNER";
  // Pas de requête pour un collaborateur : l'API répondrait 403.
  const { data, error } = useApi<Organization>(owner ? "/organization" : null);
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Entreprise</h1>
        <p className="mt-1 text-slate-600">Coordonnées, mentions légales et conditions de paiement imprimées sur vos devis et factures</p>
      </header>
      {!me ? (
        <Loading />
      ) : !owner ? (
        <p role="status" className="card text-slate-700">Ces paramètres sont réservés au gérant de l&apos;entreprise. Demandez-lui de les modifier si besoin.</p>
      ) : error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : data ? (
        <>
          <LogoSettings initialUrl={data.logoUrl} />
          <OrganizationSettingsForm organization={data} />
        </>
      ) : (
        <Loading />
      )}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-lg font-semibold text-slate-950">{title}</legend>
      {hint && <p className="-mt-2 text-sm text-slate-600">{hint}</p>}
      {children}
    </fieldset>
  );
}

/** Upload immédiat à la sélection (URL signée, puis vérification du contenu par l'API) ; l'aperçu est celui que l'API a accepté. */
function LogoSettings({ initialUrl }: { initialUrl: string | null }) {
  const { toast, notify } = useToast();
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<Organization>, done: string) => {
    setBusy(true);
    try {
      setUrl((await action()).logoUrl);
      notify({ text: done });
    } catch (e) {
      notify({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };

  const upload = (file: File) => {
    if (!(LOGO_CONTENT_TYPES as readonly string[]).includes(file.type) || file.size > MAX_LOGO_BYTES) {
      notify({ text: "Logo PNG ou JPEG de 2 Mo maximum", error: true });
      return;
    }
    void run(async () => {
      const target = await api<Upload>("/organization/logo/upload-url", { json: { contentType: file.type, size: file.size } });
      const put = await fetch(target.url, { method: "PUT", headers: target.headers, body: file });
      if (!put.ok) throw new Error("Envoi du logo impossible, réessayez");
      return api<Organization>("/organization/logo", { method: "PUT", json: { key: target.key } });
    }, "Logo enregistré");
  };

  return (
    <section className="card flex flex-col gap-4" aria-labelledby="logo-title">
      <div>
        <h2 id="logo-title" className="text-lg font-semibold text-slate-950">Logo</h2>
        <p className="text-sm text-slate-600">Affiché en tête de vos devis et factures et sur le portail client. PNG ou JPEG, 2 Mo maximum.</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid h-20 w-48 place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-2">
          {/* URL signée temporaire : <img> simple, comme les photos de chantier. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url ? <img src={url} alt="Logo actuel de l'entreprise" className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-slate-500">Aucun logo</span>}
        </div>
        <div className="flex gap-2">
          <label className="btn btn-primary cursor-pointer has-disabled:cursor-not-allowed has-disabled:opacity-60">
            {url ? "Remplacer" : "Ajouter un logo"}
            <input
              type="file"
              accept={LOGO_CONTENT_TYPES.join(",")}
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) upload(file);
              }}
            />
          </label>
          {url && (
            <button type="button" className="btn" disabled={busy} onClick={() => void run(() => api<Organization>("/organization/logo", { method: "DELETE" }), "Logo supprimé")}>
              Supprimer
            </button>
          )}
        </div>
      </div>
      {toast}
    </section>
  );
}

function OrganizationSettingsForm({ organization: o }: { organization: Organization }) {
  const { toast, notify } = useToast();
  const { register, handleSubmit, reset, formState } = useForm<OrganizationSettingsFormValues, unknown, OrganizationSettingsInput>({
    resolver: zodResolver(organizationSettingsSchema),
    defaultValues: {
      name: o.name,
      legalForm: o.legalForm ?? "",
      siret: o.siret ?? "",
      eInvoiceAddress: o.eInvoiceAddress ?? "",
      vatNumber: o.vatNumber ?? "",
      vatExempt: o.vatExempt,
      phone: o.phone ?? "",
      email: o.email ?? "",
      address: o.address ?? "",
      decennialInsurer: o.decennialInsurer ?? "",
      decennialPolicyNumber: o.decennialPolicyNumber ?? "",
      decennialCoverageZone: o.decennialCoverageZone ?? "",
      iban: o.iban ?? "",
      bic: o.bic ?? "",
      paymentTermDays: o.paymentTermDays,
      earlyPaymentDiscount: o.earlyPaymentDiscount ?? "",
      latePenaltyRate: o.latePenaltyRate ?? "",
      recoveryFeeEuros: o.recoveryFeeEuros,
    },
  });
  const { errors } = formState;

  const save = handleSubmit(async (body) => {
    try {
      const saved = await api<Organization>("/organization", { method: "PUT", json: body });
      // Valeurs normalisées par l'API (IBAN sans espaces…).
      reset({ ...body, iban: saved.iban ?? "", bic: saved.bic ?? "" });
      notify({ text: "Informations enregistrées" });
    } catch (e) {
      notify({ text: (e as Error).message, error: true });
    }
  });

  const fieldError = (message?: string) => message && <p className="mt-1 text-sm text-red-700">{message}</p>;
  return (
    <form onSubmit={save} className="card flex flex-col gap-6" noValidate>
      <Section title="Identité & mentions légales">
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <div>
            <label className="label" htmlFor="org-name">Raison sociale</label>
            <input id="org-name" className="input" autoComplete="organization" {...register("name")} />
            {fieldError(errors.name && "Raison sociale obligatoire")}
          </div>
          <div>
            <label className="label" htmlFor="org-legal-form">Forme juridique</label>
            <input id="org-legal-form" className="input" list="legal-forms" placeholder="EI, EURL, SASU…" {...register("legalForm")} />
            <datalist id="legal-forms">
              {["EI", "EI (micro-entreprise)", "EURL", "SARL", "SASU", "SAS"].map((f) => <option key={f} value={f} />)}
            </datalist>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="org-siret">SIRET</label>
            <input id="org-siret" className="input tabular-nums" inputMode="numeric" placeholder="14 chiffres" {...register("siret")} />
            {fieldError(errors.siret?.message)}
          </div>
          <div>
            <label className="label" htmlFor="org-vat">N° de TVA intracommunautaire</label>
            <input id="org-vat" className="input tabular-nums" placeholder="FR12345678901" {...register("vatNumber")} />
            {fieldError(errors.vatNumber?.message)}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="org-einvoice-address">Adresse de facturation électronique</label>
          <input id="org-einvoice-address" className="input tabular-nums" placeholder="Votre SIREN par défaut" aria-describedby="org-einvoice-address-hint" {...register("eInvoiceAddress")} />
          <p id="org-einvoice-address-hint" className="mt-1 text-sm text-slate-600">Celle que votre plateforme agréée a publiée dans l&apos;annuaire, si elle diffère de votre SIREN.</p>
          {fieldError(errors.eInvoiceAddress?.message)}
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4.5 accent-brand-600" {...register("vatExempt")} />
          <span>
            Franchise en base de TVA
            <span className="block text-slate-600">Vos documents sans TVA portent la mention « TVA non applicable, art. 293 B du CGI ».</span>
          </span>
        </label>
        <p className="text-sm font-medium text-slate-950">Assurance décennale <span className="font-normal text-slate-600">— obligatoire sur les devis et factures de travaux du bâtiment</span></p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="org-insurer">Assureur</label>
            <input id="org-insurer" className="input" {...register("decennialInsurer")} />
          </div>
          <div>
            <label className="label" htmlFor="org-policy">N° de contrat</label>
            <input id="org-policy" className="input tabular-nums" {...register("decennialPolicyNumber")} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="org-zone">Couverture géographique</label>
          <input id="org-zone" className="input" placeholder="France métropolitaine" {...register("decennialCoverageZone")} />
        </div>
      </Section>

      <hr className="border-slate-200" />
      <Section title="Coordonnées & portail client" hint="Affichées sur vos documents et sur le portail où vos clients signent leurs devis.">
        <div>
          <label className="label" htmlFor="org-address">Adresse du siège</label>
          <textarea id="org-address" rows={2} className="input" autoComplete="street-address" {...register("address")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="org-phone">Téléphone</label>
            <input id="org-phone" type="tel" className="input" {...register("phone")} />
          </div>
          <div>
            <label className="label" htmlFor="org-email">Email</label>
            <input id="org-email" type="email" className="input" {...register("email")} />
            {fieldError(errors.email && "Email invalide")}
          </div>
        </div>
      </Section>

      <hr className="border-slate-200" />
      <Section title="Coordonnées bancaires & conditions de paiement" hint="Appliquées aux nouvelles factures ; une facture émise garde les conditions de son émission.">
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
          <div>
            <label className="label" htmlFor="org-iban">IBAN</label>
            <input id="org-iban" className="input tabular-nums" placeholder="FR76 3000 6000 0112 3456 7890 189" {...register("iban")} />
            {fieldError(errors.iban?.message)}
          </div>
          <div>
            <label className="label" htmlFor="org-bic">BIC <span className="font-normal text-slate-600">(facultatif)</span></label>
            <input id="org-bic" className="input tabular-nums" {...register("bic")} />
            {fieldError(errors.bic?.message)}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="org-term">Délai de paiement (jours)</label>
            <input id="org-term" type="number" min={0} max={60} className="input tabular-nums" aria-describedby="org-term-hint" {...register("paymentTermDays", { valueAsNumber: true })} />
            <p id="org-term-hint" className="mt-1 text-sm text-slate-600">60 jours maximum entre professionnels.</p>
            {fieldError(errors.paymentTermDays?.message)}
          </div>
          <div>
            <label className="label" htmlFor="org-fee">Indemnité de recouvrement (€)</label>
            <input id="org-fee" type="number" min={40} className="input tabular-nums" aria-describedby="org-fee-hint" {...register("recoveryFeeEuros", { valueAsNumber: true })} />
            <p id="org-fee-hint" className="mt-1 text-sm text-slate-600">40 € minimum légal, clients professionnels.</p>
            {fieldError(errors.recoveryFeeEuros?.message)}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="org-discount">Escompte pour paiement anticipé</label>
          <input id="org-discount" className="input" placeholder="Vide : « Pas d’escompte pour règlement anticipé »" {...register("earlyPaymentDiscount")} />
        </div>
        <div>
          <label className="label" htmlFor="org-penalty">Taux des pénalités de retard</label>
          <input id="org-penalty" className="input" placeholder="Vide : taux BCE + 10 points (taux légal pour un particulier)" {...register("latePenaltyRate")} />
        </div>
      </Section>

      <button className="btn btn-primary self-start" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Enregistrer</button>
      {toast}
    </form>
  );
}
