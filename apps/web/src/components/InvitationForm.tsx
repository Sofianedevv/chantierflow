"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { useForm } from "react-hook-form";
import { acceptInvitationSchema, type AcceptInvitationInput, type AuthUser } from "@chantierflow/shared";
import { ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

type Invitation = { email: string; role: AuthUser["role"]; organization: { name: string } };

/** L'invité choisit son nom et son mot de passe ; l'API ouvre aussitôt sa session. */
export function InvitationForm({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const { data: invitation, error: loadError } = useApi<Invitation>(`/auth/invitations/${token}`);
  const [error, setError] = useState<string>();
  const { register, handleSubmit, formState } = useForm<AcceptInvitationInput>({ resolver: zodResolver(acceptInvitationSchema) });

  const accept = handleSubmit(async (v) => {
    setError(undefined);
    try {
      const user = await api<AuthUser>(`/auth/invitations/${token}/accept`, { json: v });
      router.push(user.role === "OWNER" ? "/dashboard" : "/terrain");
    } catch (e) {
      setError((e as Error).message);
    }
  });

  if (loadError) return <ErrorNote>{loadError}. Demandez une nouvelle invitation à votre patron.</ErrorNote>;
  if (!invitation) return <Loading />;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Rejoindre {invitation.organization.name}</h1>
        <p className="mt-1 text-slate-700">
          Compte {invitation.role === "OWNER" ? "patron" : "collaborateur"} pour <span className="font-medium">{invitation.email}</span>
        </p>
      </div>
      <form className="flex flex-col gap-4" onSubmit={accept} noValidate>
        <div>
          <label className="label" htmlFor="name">Votre nom</label>
          <input id="name" autoComplete="name" className="input" {...register("name")} />
          {formState.errors.name && <p className="mt-1 text-sm text-red-700">Nom requis</p>}
        </div>
        <div>
          <label className="label" htmlFor="password">Mot de passe</label>
          <input id="password" type="password" autoComplete="new-password" className="input" {...register("password")} />
          {formState.errors.password && <p className="mt-1 text-sm text-red-700">8 caractères minimum</p>}
        </div>
        <button className="btn btn-primary" aria-busy={formState.isSubmitting} disabled={formState.isSubmitting}>Créer mon compte</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </form>
    </div>
  );
}
