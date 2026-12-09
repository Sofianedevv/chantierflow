import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "Page introuvable" };

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-5 py-12">
      <Link href="/" aria-label="ChantierFlow, accueil" className="self-start"><Logo /></Link>
      <div>
        <p className="text-sm font-semibold text-brand-600 tabular-nums">Erreur 404</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Cette page est introuvable</h1>
        <p className="mt-2 text-slate-600">Le lien est peut-être erroné, ou la page a été déplacée ou supprimée.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/dashboard" className="btn btn-primary">Tableau de bord</Link>
        <Link href="/" className="btn">Accueil</Link>
      </div>
    </main>
  );
}
