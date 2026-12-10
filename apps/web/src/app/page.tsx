import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Calculator, Camera, CreditCard, FilePen, FileText, HardHat, Lock, Play, Receipt, Send, ShieldCheck, Signature, Smartphone, Users, Wallet } from "lucide-react";
import { DemoButton } from "@/components/DemoButton";
import { HeroPreview } from "@/components/HeroPreview";
import { Logo } from "@/components/Logo";
import { MobileNav } from "@/components/MobileNav";
import { ScrollReveal } from "@/components/ScrollReveal";
import { quoteStatusLabels } from "@/lib/labels";

export const metadata: Metadata = {
  title: "Telio · Devis, suivi de chantier et facturation pour artisans",
  description: "Devis signés en 2 minutes, chantiers suivis depuis le terrain, acompte encaissé via Stripe.",
};

const nav = [
  { href: "#fonctionnalites", label: "Fonctionnalités" },
  { href: "#portail", label: "Portail Client" },
  { href: "#flux", label: "Cycle métier" },
  { href: "#demo", label: "Démo" },
];

const flow = [
  { status: "DRAFT", icon: FilePen, text: "Lignes, remises et TVA calculées au centime" },
  { status: "SENT", icon: Send, text: "Lien sécurisé envoyé au client par email" },
  { status: "SIGNED", icon: Signature, text: "Signature en ligne, acompte Stripe proposé" },
  { status: "IN_PROGRESS", icon: HardHat, text: "Interventions, notes et photos depuis le terrain" },
  { status: "INVOICED", icon: Receipt, text: "Facture générée depuis le devis, en PDF" },
  { status: "PAID", icon: Wallet, text: "Solde encaissé, chantier clôturé" },
] as const;

// Rang dans le décalage (stagger) des apparitions au scroll, lu par [data-reveal] dans globals.css.
const stagger = (i: number) => ({ "--i": i }) as CSSProperties;

const footerNav = [
  { href: "#fonctionnalites", label: "Fonctionnalités" },
  { href: "#portail", label: "Portail client" },
  { href: "#flux", label: "Comment ça marche" },
];

const legal = [
  { href: "/legal#mentions-legales", label: "Mentions légales" },
  { href: "/legal#confidentialite", label: "Confidentialité" },
  { href: "/legal#cgu", label: "CGU" },
];

function Kicker({ icon: Icon, amber = false }: { icon: typeof Lock; amber?: boolean }) {
  return (
    <span className={`grid size-10 place-items-center rounded-xl ${amber ? "bg-amber-50 text-amber-600" : "bg-brand-50 text-brand-600"}`}>
      <Icon className="size-5" />
    </span>
  );
}

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <div aria-hidden className="scroll-progress" />
      <ScrollReveal />
      {/* Sans JavaScript, rien ne doit rester masqué. */}
      <noscript><style>{"[data-reveal]{opacity:1!important;translate:none!important}"}</style></noscript>
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-slate-50/75 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-5 sm:gap-6">
          <Link href="/" aria-label="Telio, accueil"><Logo /></Link>
          <nav aria-label="Sections" className="hidden gap-1 lg:flex">
            {nav.map((n) => (
              <a key={n.href} href={n.href} className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200/60 hover:text-slate-950">{n.label}</a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className="btn btn-ghost hidden sm:inline-flex">Se connecter</Link>
            <DemoButton className="btn btn-primary whitespace-nowrap max-sm:px-3 max-sm:text-sm">Tester la démo<span className="hidden sm:inline">(1&nbsp;clic)</span></DemoButton>
            <MobileNav links={nav} />
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-16 px-5 pt-16 pb-16 sm:pb-36 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div>
            <span className="badge bg-white text-slate-700 ring-slate-200">
              <HardHat className="size-3.5 text-amber-600" /> Conçu pour plombiers, électriciens &amp; rénovateurs
            </span>
            <h1 className="mt-6 text-4xl leading-[1.05] font-extrabold sm:text-5xl lg:text-6xl">
              Devis signés en <span className="text-brand-600 tabular-nums">2</span> minutes, chantiers suivis depuis le terrain.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-slate-600">
              Telio réunit devis, signature électronique, acompte en ligne, photos de chantier et facturation. Une seule app, du bureau à la camionnette.
            </p>
            <div id="demo" className="mt-8 flex scroll-mt-24 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:[&_.btn]:whitespace-nowrap">
              <div className="flex flex-col gap-2 max-sm:[&_.btn]:w-full">
                <DemoButton className="btn btn-primary btn-lg text-center max-sm:px-4 max-sm:text-base">
                  <Play className="size-5 shrink-0" /> Lancer la Démo Interactive (1&nbsp;clic)
                </DemoButton>
              </div>
              <a href="#flux" className="btn btn-lg">Voir comment ça marche <ArrowRight className="size-5" /></a>
            </div>
            <p className="mt-4 text-sm text-slate-500">Compte artisan pré-rempli, aucune inscription.</p>
          </div>
          <div className="parallax"><HeroPreview /></div>
        </section>

        {/* Bento */}
        <section id="fonctionnalites" className="scroll-mt-20 border-t border-slate-200 bg-white py-24">
          <div className="mx-auto max-w-6xl px-5">
            <h2 data-reveal className="max-w-2xl text-3xl font-extrabold sm:text-4xl">Quatre piliers, zéro paperasse</h2>
            <p data-reveal style={stagger(1)} className="mt-3 max-w-2xl text-slate-600">Chaque brique est pensée pour un artisan seul ou une petite équipe, sans formation.</p>

            <div className="mt-12 grid gap-4 md:grid-cols-6">
              <article data-reveal style={stagger(0)} className="card flex flex-col gap-4 bg-slate-50 p-6 md:col-span-4">
                <Kicker icon={Calculator} />
                <div>
                  <h3 className="text-xl font-bold">Devis &amp; facturation en 1 clic</h3>
                  <p className="mt-1 text-slate-600">Montants en centimes, TVA 5,5 / 10 / 20 % arrondie par taux : aucun écart d&apos;arrondi entre devis, facture et PDF.</p>
                </div>
                <div className="mt-auto grid grid-cols-3 gap-2 text-sm tabular-nums">
                  {[["TVA 5,5 %", "42,90 €"], ["TVA 10 %", "171,60 €"], ["TVA 20 %", "84,00 €"]].map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <p className="text-xs text-slate-500">{k}</p>
                      <p className="font-semibold text-slate-950">{v}</p>
                    </div>
                  ))}
                </div>
                <p className="flex items-center gap-2 text-sm font-medium text-slate-700"><FileText className="size-4 text-brand-600" /> PDF généré côté serveur, figé à l&apos;envoi</p>
              </article>

              <article id="portail" data-reveal style={stagger(1)} className="card flex scroll-mt-24 flex-col gap-4 p-6 md:col-span-2">
                <Kicker icon={Lock} />
                <div>
                  <h3 className="text-xl font-bold">Portail client sans mot de passe</h3>
                  <p className="mt-1 text-slate-600">Un lien signé et limité dans le temps : le client consulte, signe en ligne et règle.</p>
                </div>
                <div className="mt-auto rounded-lg border border-dashed border-slate-300 p-3">
                  <p className="text-xs text-slate-500">Signé par</p>
                  <p className="font-[cursive] text-2xl text-slate-900">C. Garnier</p>
                </div>
              </article>

              <article data-reveal style={stagger(2)} className="card flex flex-col gap-4 p-6 md:col-span-2">
                <Kicker icon={Smartphone} amber />
                <div>
                  <h3 className="text-xl font-bold">Suivi terrain mobile-first</h3>
                  <p className="mt-1 text-slate-600">Photos avant/après compressées sur le téléphone, notes d&apos;intervention, boutons à portée de pouce.</p>
                </div>
                <ul className="mt-auto flex flex-col gap-2 text-sm">
                  <li className="flex items-center gap-2"><Camera className="size-4 text-amber-600" /> Photos horodatées par chantier</li>
                  <li className="flex items-center gap-2"><Users className="size-4 text-amber-600" /> Apprenti et collaborateur : accès restreint</li>
                </ul>
              </article>

              <article data-reveal style={stagger(3)} className="card flex flex-col gap-4 bg-slate-950 p-6 text-slate-300 md:col-span-4">
                <span className="grid size-10 place-items-center rounded-xl bg-white/10 text-white"><CreditCard className="size-5" /></span>
                <div>
                  <h3 className="text-xl font-bold text-white">Acompte Stripe instantané</h3>
                  <p className="mt-1">Dès la signature, le client paie 30 % par carte. Le webhook idempotent passe le devis en « Acompte payé » sans double encaissement.</p>
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="rounded-lg bg-white/10 px-3 py-2 text-sm">Total TTC <span className="font-semibold text-white">2 391,60 €</span></span>
                  <ArrowRight className="size-4" />
                  <span className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white">Acompte 30 % · 717,48 €</span>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Flux métier */}
        <section id="flux" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24">
          <h2 data-reveal className="text-3xl font-extrabold sm:text-4xl">Un cycle strict, du brouillon au paiement</h2>
          <p data-reveal style={stagger(1)} className="mt-3 max-w-2xl text-slate-600">Chaque devis suit les mêmes étapes, dans le même ordre : impossible de facturer un devis non signé.</p>
          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-6 lg:gap-0">
            {flow.map(({ status, icon: Icon, text }, i) => (
              <li key={status} data-reveal style={stagger(i)} className="relative flex gap-4 lg:flex-col lg:pr-4">
                {/* Trait de liaison entre les étapes, sur la frise horizontale */}
                {i < flow.length - 1 && <span aria-hidden className="absolute top-5 left-12 hidden h-px w-[calc(100%-3rem)] bg-slate-300 lg:block" />}
                <span className={`relative grid size-10 shrink-0 place-items-center rounded-full border ${status === "IN_PROGRESS" ? "border-amber-200 bg-amber-50 text-amber-600" : status === "PAID" ? "border-brand-600 bg-brand-600 text-white" : "border-slate-200 bg-white text-brand-600"}`}>
                  <Icon className="size-5" />
                </span>
                <div>
                  <p className="text-xs font-semibold text-slate-500 tabular-nums">Étape {i + 1}</p>
                  <h3 className="font-bold">{quoteStatusLabels[status]}</h3>
                  <p className="mt-1 text-sm text-slate-600">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 md:grid-cols-[2fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-sm text-sm text-slate-600">Le logiciel de devis, suivi de chantier et facturation électronique pensé pour les artisans du bâtiment.</p>
            <span className="badge mt-4 bg-slate-50 text-slate-700 ring-slate-200"><ShieldCheck className="size-3.5 text-brand-600" /> Conforme Factur-X EN 16931</span>
          </div>
          <nav aria-label="Produit">
            <h2 className="text-sm font-semibold text-slate-950">Produit</h2>
            <ul className="mt-3 flex flex-col gap-2 text-sm text-slate-600">
              {footerNav.map((n) => (
                <li key={n.href}><a href={n.href} className="hover:text-slate-950">{n.label}</a></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Accès">
            <h2 className="text-sm font-semibold text-slate-950">Accès</h2>
            <ul className="mt-3 flex flex-col items-start gap-2 text-sm text-slate-600">
              <li><Link href="/login" className="hover:text-slate-950">Se connecter</Link></li>
              <li><Link href="/login#signup" className="hover:text-slate-950">Créer un compte</Link></li>
              <li><DemoButton className="hover:text-slate-950">Essayer la démo</DemoButton></li>
            </ul>
          </nav>
        </div>
        <div className="border-t border-slate-200">
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
            <p>© 2026 Telio. Tous droits réservés.</p>
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {legal.map((l) => (
                <li key={l.href}><Link href={l.href} className="hover:text-slate-950">{l.label}</Link></li>
              ))}
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
