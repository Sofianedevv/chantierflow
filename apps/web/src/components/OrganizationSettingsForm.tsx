"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { organizationSettingsSchema, type OrganizationSettingsFormValues, type OrganizationSettingsInput } from "@chantierflow/shared";
import { ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/hooks/useToast";
import { api } from "@/lib/api";
import type { Organization } from "@/lib/types";

export function OrganizationSettings() {
  const { data, error } = useApi<Organization>("/organization");
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold sm:text-3xl">Entreprise</h1>
        <p className="mt-1 text-slate-600">Coordonnées et mentions légales imprimées sur vos devis et factures</p>
      </header>
      {error ? <ErrorNote>{error}</ErrorNote> : data ? <OrganizationSettingsForm organization={data} /> : <Loading />}
    </div>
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
    },
  });
  const { errors } = formState;

  const save = handleSubmit(async (body) => {
    try {
      await api<Organization>("/organization", { method: "PUT", json: body });
      reset(body);
      notify({ text: "Informations enregistrées" });
    } catch (e) {
      notify({ text: (e as Error).message, error: true });
    }
  });

  const fieldError = (message?: string) => message && <p className="mt-1 text-sm text-red-700">{message}</p>;
  return (
    <form onSubmit={save} className="card flex flex-col gap-5" noValidate>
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
      <hr className="border-slate-200" />
      <fieldset className="flex flex-col gap-4">
        <legend className="text-lg font-semibold text-slate-950">Assurance décennale</legend>
        <p className="text-sm text-slate-600">Obligatoire sur les devis et factures de travaux du bâtiment.</p>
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
      </fieldset>
      <button className="btn btn-primary self-start" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Enregistrer</button>
      {toast}
    </form>
  );
}
