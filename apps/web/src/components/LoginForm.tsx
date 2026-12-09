"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { loginSchema, type AuthUser, type LoginInput } from "@chantierflow/shared";
import { api } from "@/lib/api";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [demoBusy, setDemoBusy] = useState(false);
  const { register, handleSubmit, formState } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  const enter = (user: AuthUser) => router.push(user.role === "OWNER" ? "/dashboard" : "/terrain");
  const run = (call: Promise<AuthUser>) => call.then(enter, (e: Error) => setError(e.message));
  const demo = () => {
    setDemoBusy(true);
    // En cas de succès le bouton reste en chargement jusqu'à l'arrivée sur le tableau de bord.
    api<AuthUser>("/auth/demo", { method: "POST" }).then(enter, (e: Error) => {
      setError(e.message);
      setDemoBusy(false);
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="card flex flex-col gap-3 border-brand-100 bg-brand-50 p-5">
        <div>
          <h2 className="font-semibold">Visite express</h2>
          <p className="mt-1 text-sm text-slate-700">Compte artisan déjà rempli : devis, chantiers, photos et portail client. Aucune inscription.</p>
        </div>
        <button type="button" className="btn btn-primary btn-lg" aria-busy={demoBusy} onClick={demo}>
          Connexion Démo (1 clic)
        </button>
      </div>
      <div className="flex items-center gap-3 text-sm text-slate-600">
        <span className="h-px flex-1 bg-slate-300" /> ou avec votre compte <span className="h-px flex-1 bg-slate-300" />
      </div>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit((v) => run(api<AuthUser>("/auth/login", { json: v })))} noValidate>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" className="input" {...register("email")} />
          {formState.errors.email && <p className="mt-1 text-sm text-red-700">Email invalide</p>}
        </div>
        <div>
          <label className="label" htmlFor="password">Mot de passe</label>
          <input id="password" type="password" autoComplete="current-password" className="input" {...register("password")} />
        </div>
        <button className="btn" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Se connecter</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </form>
    </div>
  );
}
