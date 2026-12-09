"use client";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { AuthUser } from "@chantierflow/shared";
import { api } from "@/lib/api";

/** Connexion au compte de démonstration, puis redirection selon le rôle. */
export function DemoButton({ className = "btn btn-primary", children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const demo = () => {
    setBusy(true);
    setError(undefined);
    // En cas de succès le bouton reste en chargement jusqu'à l'arrivée sur le tableau de bord.
    api<AuthUser>("/auth/demo", { method: "POST" }).then(
      (user) => router.push(user.role === "OWNER" ? "/dashboard" : "/terrain"),
      (e: Error) => {
        setError(e.message);
        setBusy(false);
      },
    );
  };
  return (
    <>
      <button type="button" className={className} aria-busy={busy} onClick={demo}>
        {children}
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </>
  );
}
