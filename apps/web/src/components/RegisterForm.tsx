"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { registerSchema, type AuthUser, type RegisterInput } from "@chantierflow/shared";
import { api } from "@/lib/api";

/** Crée l'entreprise et son compte patron ; l'API ouvre aussitôt la session. */
export function RegisterForm({ onDone }: { onDone: (user: AuthUser) => void }) {
  const [error, setError] = useState<string>();
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });

  const submit = handleSubmit(async (v) => {
    setError(undefined);
    try {
      onDone(await api<AuthUser>("/auth/register", { json: v }));
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <div>
        <label className="label" htmlFor="organizationName">Nom de l&apos;entreprise</label>
        <input id="organizationName" autoComplete="organization" className="input" {...register("organizationName")} />
        {errors.organizationName && <p className="mt-1 text-sm text-red-700">Nom de l&apos;entreprise requis</p>}
      </div>
      <div>
        <label className="label" htmlFor="siret">SIRET <span className="font-normal text-slate-600">(facultatif)</span></label>
        <input id="siret" inputMode="numeric" className="input" {...register("siret", { setValueAs: (v: string) => v.replace(/\s/g, "") || undefined })} />
        {errors.siret && <p className="mt-1 text-sm text-red-700">14 chiffres</p>}
      </div>
      <div>
        <label className="label" htmlFor="name">Votre nom</label>
        <input id="name" autoComplete="name" className="input" {...register("name")} />
        {errors.name && <p className="mt-1 text-sm text-red-700">Nom requis</p>}
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="email" className="input" {...register("email")} />
        {errors.email && <p className="mt-1 text-sm text-red-700">Email invalide</p>}
      </div>
      <div>
        <label className="label" htmlFor="password">Mot de passe</label>
        <input id="password" type="password" autoComplete="new-password" className="input" {...register("password")} />
        {errors.password && <p className="mt-1 text-sm text-red-700">8 caractères minimum</p>}
      </div>
      <button className="btn btn-primary" aria-busy={isSubmitting} disabled={isSubmitting}>Créer mon compte</button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
