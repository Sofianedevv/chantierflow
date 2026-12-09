"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { Copy, UserMinus, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { createInvitationSchema, type CreateInvitationInput, type Role } from "@chantierflow/shared";
import { Drawer } from "@/components/Drawer";
import { Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { useToast } from "@/hooks/useToast";
import { api, date } from "@/lib/api";
import type { AuthUser, Invitation } from "@/lib/types";

const roleLabels: Record<Role, string> = { OWNER: "Patron", COLLABORATOR: "Collaborateur" };
type Sent = { url: string; emailSent: boolean; email: string };

export function TeamPanel() {
  const { data: team, reload } = useApi<AuthUser[]>("/team");
  const { data: invitations, reload: reloadInvitations } = useApi<Invitation[]>("/team/invitations");
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<Sent>();
  const [error, setError] = useState<string>();
  const { toast, notify } = useToast();
  const { register, handleSubmit, reset, formState } = useForm<CreateInvitationInput>({
    resolver: zodResolver(createInvitationSchema),
    defaultValues: { role: "COLLABORATOR" },
  });

  const invite = handleSubmit(async (v) => {
    setError(undefined);
    try {
      const res = await api<{ url: string; emailSent: boolean }>("/team/invitations", { json: v });
      setSent({ ...res, email: v.email });
      reset();
      reloadInvitations();
    } catch (e) {
      setError((e as Error).message);
    }
  });

  const act = (action: () => Promise<unknown>, text: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    action().then(
      () => notify({ text }),
      (e: Error) => notify({ text: e.message, error: true }),
    ).finally(() => { reload(); reloadInvitations(); });
  };

  const copy = (url: string) =>
    navigator.clipboard.writeText(url).then(() => notify({ text: "Lien copié" }), () => notify({ text: "Copie impossible : sélectionnez le lien", error: true }));

  const close = () => { setOpen(false); setSent(undefined); setError(undefined); };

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
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <span className="min-w-0">
                <span className="block font-medium">{u.name}</span>
                <span className="block truncate text-sm text-slate-700">{u.email}</span>
              </span>
              <span className="flex items-center gap-2">
                <select
                  className="input w-auto"
                  aria-label={`Rôle de ${u.name}`}
                  value={u.role}
                  onChange={(e) => {
                    const role = e.target.value as Role;
                    act(() => api(`/team/members/${u.id}/role`, { method: "PATCH", json: { role } }), `${u.name} : ${roleLabels[role]}`);
                  }}
                >
                  {(Object.keys(roleLabels) as Role[]).map((r) => <option key={r} value={r}>{roleLabels[r]}</option>)}
                </select>
                <button
                  type="button"
                  className="btn min-h-11 px-3 text-red-700"
                  aria-label={`Retirer ${u.name} de l'équipe`}
                  title="Retirer de l'équipe"
                  onClick={() => act(() => api(`/team/members/${u.id}`, { method: "DELETE" }), `${u.name} a été retiré de l'équipe`, `Retirer ${u.name} de l'équipe ? Son accès est coupé immédiatement.`)}
                >
                  <UserMinus className="size-4.5" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {!!invitations?.length && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">Invitations en attente</h2>
          <ul className="card divide-y divide-slate-100 p-0">
            {invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{i.email}</span>
                  <span className="block text-sm text-slate-700">Expire le {date(i.expiresAt)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <StatusBadge tone={i.role === "OWNER" ? "indigo" : "amber"}>{roleLabels[i.role]}</StatusBadge>
                  <button
                    type="button"
                    className="btn min-h-11 px-3"
                    aria-label={`Annuler l'invitation de ${i.email}`}
                    title="Annuler l'invitation"
                    onClick={() => act(() => api(`/team/invitations/${i.id}`, { method: "DELETE" }), "Invitation annulée")}
                  >
                    <X className="size-4.5" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Drawer open={open} onClose={close} title="Inviter un membre">
        {sent ? (
          <div className="flex flex-col gap-4">
            <p role="status">
              {sent.emailSent ? `Invitation envoyée à ${sent.email}.` : `L'email n'a pas pu être envoyé : transmettez ce lien à ${sent.email}.`} Il est valable 7 jours et ne sert qu&apos;une fois.
            </p>
            <label className="label" htmlFor="invite-link">Lien d&apos;invitation</label>
            <input id="invite-link" className="input" readOnly value={sent.url} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn btn-primary" onClick={() => copy(sent.url)}><Copy className="size-4.5" /> Copier le lien</button>
            <button type="button" className="btn" onClick={() => setSent(undefined)}>Inviter quelqu&apos;un d&apos;autre</button>
          </div>
        ) : (
          <form onSubmit={invite} className="flex flex-col gap-4" noValidate>
            <div>
              <label className="label" htmlFor="team-email">Email</label>
              <input id="team-email" className="input" type="email" {...register("email")} />
              {formState.errors.email && <p className="mt-1 text-sm text-red-700">Email invalide</p>}
            </div>
            <div>
              <label className="label" htmlFor="team-role">Rôle</label>
              <select id="team-role" className="input" {...register("role")}>
                <option value="COLLABORATOR">Collaborateur : vue terrain, sans montants</option>
                <option value="OWNER">Patron : accès complet</option>
              </select>
            </div>
            <p className="text-sm text-slate-600">La personne reçoit un lien pour choisir elle-même son mot de passe.</p>
            <button className="btn btn-primary" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Envoyer l&apos;invitation</button>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          </form>
        )}
      </Drawer>
      {toast}
    </div>
  );
}
