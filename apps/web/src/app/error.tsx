"use client";
import Link from "next/link";
import { useEffect } from "react";
import { Logo } from "@/components/Logo";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-5 py-12">
      <title>Erreur | ChantierFlow</title>
      <Logo />
      <div role="alert">
        <h1 className="text-2xl font-bold sm:text-3xl">Une erreur inattendue est survenue</h1>
        <p className="mt-2 text-slate-600">Vos données n&apos;ont pas été modifiées. Réessayez, et si le problème persiste, revenez à l&apos;accueil.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={retry}>Réessayer</button>
        <Link href="/" className="btn">Retour à l&apos;accueil</Link>
      </div>
    </main>
  );
}
