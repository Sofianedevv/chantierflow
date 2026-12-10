import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "Informations légales" };

// shortcut: l'identité légale de l'éditeur (forme, SIREN, siège, directeur de publication) et l'hébergeur restent à compléter avant la mise en production (LCEN art. 6).
export default function LegalPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-12 px-5 py-12">
      <Link href="/" aria-label="Telio, accueil" className="self-start"><Logo /></Link>

      <section id="mentions-legales" className="scroll-mt-8">
        <h1 className="text-2xl font-semibold">Mentions légales</h1>
        <p className="mt-3 text-slate-700">Ce site et le logiciel Telio sont édités par Telio.</p>
      </section>

      <section id="confidentialite" className="scroll-mt-8">
        <h2 className="text-xl font-semibold">Confidentialité</h2>
        <div className="mt-3 flex flex-col gap-3 text-slate-700">
          <p>Telio traite les données nécessaires au service : compte utilisateur (nom, e-mail), fiches clients, devis, factures, interventions et photos de chantier. Elles servent uniquement à fournir le service et ne sont ni revendues ni utilisées à des fins publicitaires.</p>
          <p>Prestataires impliqués : Stripe pour le paiement des acomptes, Resend pour l&apos;envoi des e-mails, et Google si vous choisissez la connexion avec un compte Google.</p>
          <p>Cookies : un cookie de session (connexion) et, lors d&apos;une connexion Google, un cookie temporaire de sécurité. Aucun cookie publicitaire ni de mesure d&apos;audience.</p>
          <p>Les comptes de démonstration expirent après 24 heures, puis sont supprimés avec leurs données. Vous pouvez demander à l&apos;éditeur l&apos;accès, la rectification ou la suppression de vos données conformément au RGPD.</p>
        </div>
      </section>

      <section id="cgu" className="scroll-mt-8">
        <h2 className="text-xl font-semibold">Conditions générales d&apos;utilisation</h2>
        <div className="mt-3 flex flex-col gap-3 text-slate-700">
          <p>Telio est un logiciel de gestion destiné aux professionnels du bâtiment. L&apos;utilisateur reste responsable du contenu de ses devis et factures, notamment des mentions légales, des taux de TVA et des montants qu&apos;il saisit.</p>
          <p>L&apos;accès au compte est personnel : l&apos;utilisateur protège ses identifiants et le titulaire du compte gère les accès de son équipe.</p>
        </div>
      </section>
    </main>
  );
}
