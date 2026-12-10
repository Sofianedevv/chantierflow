"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { loginSchema, type AuthUser, type LoginInput } from "@telio/shared";
import { DemoButton } from "@/components/DemoButton";
import { GoogleButton } from "@/components/GoogleButton";
import { RegisterForm } from "@/components/RegisterForm";
import { api } from "@/lib/api";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [signup, setSignup] = useState(false);
  // Lien « Créer un compte » (/login#signup) : le hash n'existe que côté client, d'où l'effet après hydratation.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setSignup(location.hash === "#signup"), []);
  const { register, handleSubmit, formState } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  const enter = (user: AuthUser) => router.push(user.role === "OWNER" ? "/dashboard" : "/terrain");
  const run = (call: Promise<AuthUser>) => call.then(enter, (e: Error) => setError(e.message));

  return (
    <div className="flex flex-col gap-6">
      <div className="card flex flex-col gap-3 border-brand-100 bg-brand-50 p-5">
        <div>
          <h2 className="font-semibold">Visite express</h2>
          <p className="mt-1 text-sm text-slate-700">Compte artisan déjà rempli : devis, chantiers, photos et portail client. Aucune inscription.</p>
        </div>
        <DemoButton className="btn btn-primary btn-lg">Connexion Démo (1 clic)</DemoButton>
      </div>
      <div className="flex items-center gap-3 text-sm text-slate-600">
        <span className="h-px flex-1 bg-slate-300" /> ou avec votre compte <span className="h-px flex-1 bg-slate-300" />
      </div>
      <div role="group" aria-label="Mode" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium">
        {(["Connexion", "Créer un compte"] as const).map((label, i) => (
          <button key={label} type="button" aria-pressed={signup === (i === 1)} onClick={() => setSignup(i === 1)} className={`rounded-md py-2 ${signup === (i === 1) ? "bg-white shadow-sm" : "text-slate-600"}`}>
            {label}
          </button>
        ))}
      </div>
      {/* useSearchParams (erreur OAuth au retour) : seul ce bouton attend l'URL, le reste du formulaire est prérendu. */}
      <Suspense>
        <GoogleButton />
      </Suspense>
      <div className="flex items-center gap-3 text-sm text-slate-600">
        <span className="h-px flex-1 bg-slate-300" /> ou <span className="h-px flex-1 bg-slate-300" />
      </div>
      {signup ? <RegisterForm onDone={enter} /> : <form className="flex flex-col gap-4" onSubmit={handleSubmit((v) => run(api<AuthUser>("/auth/login", { json: v })))} noValidate>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" className="input" {...register("email")} />
          {formState.errors.email && <p className="mt-1 text-sm text-red-700">Email invalide</p>}
        </div>
        <div>
          <label className="label" htmlFor="password">Mot de passe</label>
          <input id="password" type="password" autoComplete="current-password" className="input" {...register("password")} />
          <Link href="/forgot-password" className="mt-1 inline-block text-sm text-slate-600 hover:text-slate-900 hover:underline">Mot de passe oublié ?</Link>
        </div>
        <button className="btn" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Se connecter</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </form>}
    </div>
  );
}
