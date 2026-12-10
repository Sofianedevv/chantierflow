"use client";
import Link from "next/link";
import { ArrowRight, HardHat, Receipt, Send, Wallet } from "lucide-react";
import { canTransitionQuote, type QuoteStatus } from "@telio/shared";
import { EmailVerificationBanner } from "@/components/EmailVerificationBanner";
import { NewQuoteButton, QuoteTable } from "@/components/QuoteTable";
import { Empty, ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { eur } from "@/lib/api";
import type { Invoice, Organization, Quote } from "@/lib/types";

const sum = (quotes: Quote[], cents: (q: Quote) => number = (q) => q.totalTtcCents) => quotes.reduce((s, q) => s + cents(q), 0);
const isIn = (...statuses: QuoteStatus[]) => (q: Quote) => statuses.includes(q.status);
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

function Kpis({ quotes }: { quotes: Quote[] }) {
  const pending = quotes.filter(isIn("SENT"));
  const active = quotes.filter(isIn("IN_PROGRESS"));
  // Même règle que le bouton « Démarrer le chantier » : un devis signé dont l'acompte est attendu n'est pas à démarrer.
  const toStart = quotes.filter((q) => canTransitionQuote(q.status, "IN_PROGRESS", q));
  const awaitingDeposit = quotes.filter((q) => q.status === "SIGNED" && q.depositCents > 0);
  const invoiced = quotes.filter(isIn("INVOICED", "PAID"));
  const paid = quotes.filter(isIn("PAID"));
  // Encaissé : devis soldés en entier, plus les acomptes déjà réglés sur les autres.
  const deposits = quotes.filter((q) => q.status !== "PAID" && q.depositPaidAt);
  const kpis = [
    { label: "Devis en attente", value: eur(sum(pending)), hint: `${plural(pending.length, "envoyé")}, à signer`, icon: Send, tone: "bg-sky-50 text-sky-700" },
    { label: "Chantiers actifs", value: String(active.length), hint: `${plural(toStart.length, "signé")} à démarrer${awaitingDeposit.length ? `, ${awaitingDeposit.length} en attente d'acompte` : ""}`, icon: HardHat, tone: "bg-amber-50 text-amber-600" },
    { label: "Facturé TTC", value: eur(sum(invoiced)), hint: plural(invoiced.length, "facture"), icon: Receipt, tone: "bg-brand-50 text-brand-600" },
    { label: "Encaissé TTC", value: eur(sum(paid) + sum(deposits, (q) => q.depositCents)), hint: `dont ${plural(deposits.length, "acompte")}`, icon: Wallet, tone: "bg-emerald-50 text-emerald-700" },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {kpis.map((k) => (
        <div key={k.label} className="card flex flex-col gap-3 p-4 sm:p-5">
          {/* Mobile : icône au-dessus du libellé, pour que les libellés longs ne s'enroulent pas autour. */}
          <div className="flex flex-col-reverse items-start gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
            <dt className="text-sm font-medium text-slate-600">{k.label}</dt>
            <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${k.tone}`}><k.icon className="size-4.5" /></span>
          </div>
          <dd className="text-2xl font-bold tracking-tight text-slate-950 tabular-nums">{k.value}</dd>
          <dd className="-mt-2 text-sm text-slate-500 tabular-nums">{k.hint}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function DashboardPage() {
  const { data: quotes, error } = useApi<Quote[]>("/quotes");
  const { data: invoices } = useApi<Invoice[]>("/invoices");
  const { data: org } = useApi<Organization>("/organization");

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Tableau de bord</h1>
          <p className="mt-1 text-slate-600">Vos devis et chantiers, de la rédaction au paiement</p>
        </div>
        <NewQuoteButton />
      </header>
      <EmailVerificationBanner />
      {org && !org.siret && (
        <p className="card flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Complétez le SIRET de {org.name} : il figure obligatoirement sur vos devis et factures.
          <Link href="/dashboard/settings" className="inline-flex items-center gap-1 font-semibold text-amber-900 underline underline-offset-2">
            Paramètres de l&apos;entreprise <ArrowRight className="size-4" />
          </Link>
        </p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {!quotes && !error && <Loading rows={3} />}
      {quotes && <Kpis quotes={quotes} />}
      {quotes?.length === 0 && (
        <Empty title="Aucun devis pour l'instant">
          <p className="max-w-sm text-sm text-slate-600">Chaque devis apparaîtra ici avec son statut, jusqu&apos;au paiement</p>
          <NewQuoteButton />
        </Empty>
      )}
      {!!quotes?.length && (
        <section className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold">Derniers devis</h2>
            <Link href="/dashboard/quotes" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">
              Tout voir <ArrowRight className="size-4" />
            </Link>
          </div>
          <QuoteTable quotes={quotes.slice(0, 6)} invoices={invoices} />
        </section>
      )}
    </div>
  );
}
