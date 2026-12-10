"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { use, useState } from "react";
import { useForm } from "react-hook-form";
import { resetPasswordSchema, type ResetPasswordInput } from "@chantierflow/shared";
import { ErrorNote } from "@/components/States";
import { api } from "@/lib/api";

export function ResetPasswordForm({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = use(searchParams);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string>();
  const { register, handleSubmit, formState } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    values: { token: typeof token === "string" ? token : "", newPassword: "" },
  });

  const submit = handleSubmit(async (v) => {
    setError(undefined);
    try {
      await api("/auth/reset-password", { json: v });
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    }
  });

  if (typeof token !== "string" || !token) {
    return <ErrorNote>Lien de réinitialisation invalide. <Link href="/forgot-password" className="font-medium underline">Demander un nouveau lien</Link></ErrorNote>;
  }

  if (done) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">Mot de passe modifié</h1>
        <p className="text-slate-700">Vous pouvez vous connecter avec votre nouveau mot de passe.</p>
        <Link href="/login" className="btn btn-primary">Se connecter</Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Nouveau mot de passe</h1>
      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <div>
          <label className="label" htmlFor="newPassword">Mot de passe</label>
          <input id="newPassword" type="password" autoComplete="new-password" className="input" {...register("newPassword")} />
          {formState.errors.newPassword && <p className="mt-1 text-sm text-red-700">8 caractères minimum</p>}
        </div>
        <button className="btn btn-primary" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Enregistrer</button>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}. <Link href="/forgot-password" className="font-medium underline">Demander un nouveau lien</Link>
          </p>
        )}
      </form>
    </div>
  );
}
