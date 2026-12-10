"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@chantierflow/shared";
import { api } from "@/lib/api";

export function ForgotPasswordForm() {
  const [sent, setSent] = useState<string>();
  const [error, setError] = useState<string>();
  const { register, handleSubmit, formState } = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });

  const submit = handleSubmit(async (v) => {
    setError(undefined);
    try {
      setSent((await api<{ message: string }>("/auth/forgot-password", { json: v })).message);
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Mot de passe oublié</h1>
        <p className="mt-1 text-slate-700">Indiquez l&apos;email de votre compte : nous vous enverrons un lien pour en choisir un nouveau.</p>
      </div>
      {sent ? (
        <p role="status" className="rounded-lg border border-brand-100 bg-brand-50 p-3 text-sm">{sent}. Pensez à vérifier vos indésirables ; le lien est valable 1 heure.</p>
      ) : (
        <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" className="input" {...register("email")} />
            {formState.errors.email && <p className="mt-1 text-sm text-red-700">Email invalide</p>}
          </div>
          <button className="btn btn-primary" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Envoyer le lien</button>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </form>
      )}
      <Link href="/login" className="text-sm font-medium text-brand-700 hover:underline">Retour à la connexion</Link>
    </div>
  );
}
