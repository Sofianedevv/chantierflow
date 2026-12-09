"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { signReceptionSchema, type SignReceptionInput } from "@chantierflow/shared";

/** Fin de travaux signée sur place, sur le téléphone de l'artisan : le client tape son nom et coche. */
export function ReceptionForm({ onSign, disabled }: { onSign: (body: SignReceptionInput) => Promise<unknown>; disabled: boolean }) {
  const [agreed, setAgreed] = useState(false);
  const { register, handleSubmit, formState } = useForm<SignReceptionInput>({ resolver: zodResolver(signReceptionSchema) });

  return (
    <form className="card flex flex-col gap-4" onSubmit={handleSubmit(onSign)} noValidate>
      <p className="text-sm text-slate-700">À remplir avec le client en fin de chantier. Une fois signé, le PV et le statut du chantier ne peuvent plus être modifiés.</p>
      <div>
        <label className="label" htmlFor="reserves">Réserves (laisser vide si aucune)</label>
        <textarea id="reserves" rows={3} className="input py-2 text-base" placeholder="Joint silicone de la douche à reprendre…" {...register("reserves")} />
        {formState.errors.reserves && <p className="mt-1 text-sm text-red-700">{formState.errors.reserves.message}</p>}
      </div>
      <div>
        <label className="label" htmlFor="clientSignerName">Nom du client signataire</label>
        <input id="clientSignerName" className="input text-base" autoComplete="off" {...register("clientSignerName")} />
        {formState.errors.clientSignerName && <p className="mt-1 text-sm text-red-700">Nom requis</p>}
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        Le client constate la fin des travaux et accepte la réception, avec les réserves indiquées.
      </label>
      <button className="btn btn-primary min-h-14 text-base" aria-busy={formState.isSubmitting} disabled={!agreed || disabled || formState.isSubmitting}>
        Signer le procès-verbal
      </button>
    </form>
  );
}
