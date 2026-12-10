"use client";
import { MailCheck } from "lucide-react";
import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import type { AuthUser } from "@/lib/types";

/** Visible tant que l'adresse n'est pas confirmée (jamais en démo ni avec Google : confirmées d'office). */
export function EmailVerificationBanner() {
  const { data: me } = useApi<AuthUser>("/auth/me");
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  if (!me || me.emailVerifiedAt) return null;

  const resend = () => {
    setBusy(true);
    api("/auth/resend-verification", { method: "POST" })
      .then(() => setStatus({ text: `Email envoyé à ${me.email}` }), (e: Error) => setStatus({ text: e.message, error: true }))
      .finally(() => setBusy(false));
  };

  return (
    <div className="card flex flex-wrap items-center justify-between gap-3 border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
      <p className="flex items-center gap-2">
        <MailCheck className="size-4.5 shrink-0" aria-hidden />
        Confirmez votre adresse {me.email} avec le lien reçu par email.
      </p>
      {status ? (
        <p role={status.error ? "alert" : "status"} className={status.error ? "font-medium text-red-700" : "font-medium"}>{status.text}</p>
      ) : (
        <button type="button" className="font-semibold underline underline-offset-2" aria-busy={busy} disabled={busy} onClick={resend}>
          Renvoyer l&apos;email
        </button>
      )}
    </div>
  );
}
