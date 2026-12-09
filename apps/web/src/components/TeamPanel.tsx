"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { createCollaboratorSchema, type AuthUser, type CreateCollaboratorInput } from "@chantierflow/shared";
import { Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

export function TeamPanel() {
  const { data: team, reload } = useApi<AuthUser[]>("/team");
  const [error, setError] = useState<string>();
  const { register, handleSubmit, reset, formState } = useForm<CreateCollaboratorInput>({ resolver: zodResolver(createCollaboratorSchema) });

  const invite = handleSubmit(async (v) => {
    setError(undefined);
    try {
      await api("/team/collaborators", { json: v });
      reset();
      reload();
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <section className="grid gap-6 lg:grid-cols-2">
      <div>
        <h2 className="mb-3 text-lg font-semibold">Équipe</h2>
        {!team && <Loading rows={2} />}
        <ul className={`card divide-y divide-stone-100 p-0 ${team ? "" : "hidden"}`}>
          {team?.map((u) => (
            <li key={u.id} className="flex items-center justify-between px-4 py-3">
              <span>
                {u.name} <span className="block text-sm text-stone-500">{u.email}</span>
              </span>
              <span className="text-sm text-stone-600">{u.role === "OWNER" ? "Gérant" : "Collaborateur"}</span>
            </li>
          ))}
        </ul>
      </div>
      <form onSubmit={invite} className="card flex flex-col gap-3" noValidate>
        <h2 className="text-lg font-semibold">Inviter un collaborateur</h2>
        <p className="text-sm text-stone-500">Accès à la vue terrain uniquement, sans aucun montant</p>
        {(["name", "email", "password"] as const).map((field) => (
          <div key={field}>
            <label className="label" htmlFor={`team-${field}`}>{{ name: "Nom", email: "Email", password: "Mot de passe provisoire" }[field]}</label>
            <input id={`team-${field}`} className="input" type={field === "name" ? "text" : field} {...register(field)} />
            {formState.errors[field] && <p className="mt-1 text-sm text-red-700">{formState.errors[field].message}</p>}
          </div>
        ))}
        <button className="btn btn-primary" disabled={formState.isSubmitting}>Ajouter</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </form>
    </section>
  );
}
