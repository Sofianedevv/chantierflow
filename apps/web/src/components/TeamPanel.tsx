"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { createCollaboratorSchema, type AuthUser, type CreateCollaboratorInput } from "@chantierflow/shared";
import { Drawer } from "@/components/Drawer";
import { Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/hooks/useToast";
import { api } from "@/lib/api";

export function TeamPanel() {
  const { data: team, reload } = useApi<AuthUser[]>("/team");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const { toast, notify } = useToast();
  const { register, handleSubmit, reset, formState } = useForm<CreateCollaboratorInput>({ resolver: zodResolver(createCollaboratorSchema) });

  const invite = handleSubmit(async (v) => {
    setError(undefined);
    try {
      await api("/team/collaborators", { json: v });
      reset();
      reload();
      setOpen(false);
      notify({ text: `${v.name} peut se connecter à la vue terrain` });
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Équipe</h1>
          <p className="mt-1 text-slate-600">Les collaborateurs accèdent à la vue terrain, sans aucun montant</p>
        </div>
        <button type="button" className="btn btn-primary shrink-0" onClick={() => setOpen(true)}><UserPlus className="size-4.5" /> Inviter</button>
      </header>
      {!team && <Loading rows={2} />}
      {team && (
        <ul className="card divide-y divide-slate-100 p-0">
          {team.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <span className="min-w-0">
                <span className="block font-medium">{u.name}</span>
                <span className="block truncate text-sm text-slate-700">{u.email}</span>
              </span>
              <StatusBadge tone={u.role === "OWNER" ? "indigo" : "amber"}>{u.role === "OWNER" ? "Patron" : "Collaborateur"}</StatusBadge>
            </li>
          ))}
        </ul>
      )}

      <Drawer open={open} onClose={() => setOpen(false)} title="Inviter un collaborateur">
        <form onSubmit={invite} className="flex flex-col gap-4" noValidate>
          {(["name", "email", "password"] as const).map((field) => (
            <div key={field}>
              <label className="label" htmlFor={`team-${field}`}>{{ name: "Nom", email: "Email", password: "Mot de passe provisoire" }[field]}</label>
              <input id={`team-${field}`} className="input" type={field === "name" ? "text" : field} {...register(field)} />
              {formState.errors[field] && <p className="mt-1 text-sm text-red-700">{formState.errors[field].message}</p>}
            </div>
          ))}
          <button className="btn btn-primary" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Ajouter à l&apos;équipe</button>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </form>
      </Drawer>
      {toast}
    </div>
  );
}
