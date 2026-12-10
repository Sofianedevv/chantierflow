"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { ErrorNote, Loading } from "@/components/States";
import { api } from "@/lib/api";

/** Confirme l'adresse dès l'ouverture du lien reçu par email. */
export function VerifyEmail({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = use(searchParams);
  const valid = typeof token === "string" && !!token;
  const [state, setState] = useState<"pending" | "done" | string>("pending");
  // Lien à usage unique : le double effet du mode strict ne doit pas l'envoyer deux fois.
  const sent = useRef(false);

  useEffect(() => {
    if (!valid || sent.current) return;
    sent.current = true;
    api("/auth/verify-email", { json: { token } }).then(() => setState("done"), (e: Error) => setState(e.message));
  }, [valid, token]);

  if (!valid || (state !== "pending" && state !== "done")) {
    return (
      <ErrorNote>
        {valid ? state : "Lien de confirmation invalide"}. Connectez-vous pour recevoir un nouveau lien depuis le tableau de bord.{" "}
        <Link href="/login" className="font-medium underline">Se connecter</Link>
      </ErrorNote>
    );
  }
  if (state === "pending") return <Loading rows={1} />;
  return (
    <div role="status" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Adresse email confirmée</h1>
      <p className="text-slate-700">Merci ! Votre compte Telio est entièrement activé.</p>
      <Link href="/dashboard" className="btn btn-primary">Accéder au tableau de bord</Link>
    </div>
  );
}
