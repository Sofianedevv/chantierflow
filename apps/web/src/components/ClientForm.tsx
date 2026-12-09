"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { clientInputSchema, clientTypeSchema, type ClientFormValues, type ClientInput } from "@chantierflow/shared";
import { api } from "@/lib/api";
import { clientTypeLabels } from "@/lib/labels";
import type { Client } from "@/lib/types";

/** Création (sans `client`) ou modification d'un client ; `onSaved` reçoit le client enregistré. */
export function ClientForm({ client, onSaved }: { client?: Client; onSaved: (client: Client) => void }) {
  const [error, setError] = useState<string>();
  const { register, handleSubmit, control, formState } = useForm<ClientFormValues, unknown, ClientInput>({
    resolver: zodResolver(clientInputSchema),
    defaultValues: {
      type: client?.type ?? "INDIVIDUAL",
      name: client?.name ?? "",
      siret: client?.siret ?? "",
      email: client?.email ?? "",
      phone: client?.phone ?? "",
      address: client?.address ?? "",
    },
  });
  const isCompany = useWatch({ control, name: "type" }) === "COMPANY";
  const { errors } = formState;

  const save = handleSubmit(async (body) => {
    setError(undefined);
    try {
      onSaved(await api<Client>(client ? `/clients/${client.id}` : "/clients", { method: client ? "PATCH" : "POST", json: body }));
    } catch (e) {
      setError((e as Error).message);
    }
  });

  const fieldError = (message?: string) => message && <p className="mt-1 text-sm text-red-700">{message}</p>;
  return (
    <form onSubmit={save} className="flex flex-col gap-4" noValidate>
      <fieldset className="flex gap-2">
        <legend className="label">Type de client</legend>
        {clientTypeSchema.options.map((t) => (
          <label key={t} className="btn flex-1 has-checked:border-brand-600 has-checked:bg-brand-50 has-checked:text-brand-800 has-focus-visible:outline-2 has-focus-visible:outline-brand-600">
            <input type="radio" value={t} className="sr-only" {...register("type")} />
            {clientTypeLabels[t]}
          </label>
        ))}
      </fieldset>
      <div>
        <label className="label" htmlFor="client-name">{isCompany ? "Raison sociale" : "Nom"}</label>
        <input id="client-name" className="input" autoComplete="off" {...register("name")} />
        {fieldError(errors.name && "Nom obligatoire")}
      </div>
      {isCompany && (
        <div>
          <label className="label" htmlFor="client-siret">SIRET</label>
          <input id="client-siret" className="input tabular-nums" inputMode="numeric" placeholder="14 chiffres" {...register("siret")} />
          {fieldError(errors.siret?.message)}
        </div>
      )}
      <div>
        <label className="label" htmlFor="client-email">Email</label>
        <input id="client-email" type="email" className="input" {...register("email")} />
        {fieldError(errors.email && "Email invalide")}
      </div>
      <div>
        <label className="label" htmlFor="client-phone">Téléphone</label>
        <input id="client-phone" type="tel" className="input" {...register("phone")} />
      </div>
      <div>
        <label className="label" htmlFor="client-address">Adresse</label>
        <textarea id="client-address" rows={2} className="input" {...register("address")} />
      </div>
      <button className="btn btn-primary" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>
        {client ? "Enregistrer" : "Créer le client"}
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
