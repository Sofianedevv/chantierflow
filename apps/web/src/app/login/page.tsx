import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/LoginForm";
import { Logo } from "@/components/Logo";

const steps = ["Devis chiffré en quelques minutes, TVA et acompte calculés", "Signature électronique et acompte payé en ligne par le client", "Photos avant/après et statut du chantier depuis le téléphone"];

export const metadata: Metadata = { title: "Connexion" };

export default function LoginPage() {
  return (
    <div className="grid flex-1 lg:grid-cols-2">
      <section className="hidden flex-col justify-between bg-slate-900 p-12 text-slate-300 lg:flex">
        <Link href="/" aria-label="ChantierFlow, accueil"><Logo inverted /></Link>
        <div className="max-w-md">
          <h1 className="text-4xl font-semibold text-white">Du devis à l&apos;encaissement, sans paperasse</h1>
          <ol className="mt-8 flex flex-col gap-4">
            {steps.map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-semibold text-white tabular-nums">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        </div>
        <p className="text-sm text-slate-400">Pour les artisans du bâtiment et leurs équipes</p>
      </section>
      <main className="mx-auto flex w-full max-w-sm flex-col justify-center gap-8 px-5 py-12">
        <div className="lg:hidden">
          <Logo />
          <h1 className="mt-6 text-2xl font-semibold">Du devis à l&apos;encaissement, sans paperasse</h1>
        </div>
        <LoginForm />
      </main>
    </div>
  );
}
