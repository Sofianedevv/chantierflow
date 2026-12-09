"use client";
import Link from "next/link";
import { useState } from "react";
import { quoteStatusSchema, type QuoteStatus } from "@chantierflow/shared";
import { Empty, ErrorNote, Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { date, eur } from "@/lib/api";
import { quoteStatusLabels, quoteStatusTones } from "@/lib/labels";
import type { Quote } from "@/lib/types";

const sum = (quotes: Quote[], cents: (q: Quote) => number = (q) => q.totalTtcCents) => quotes.reduce((s, q) => s + cents(q), 0);
const isIn = (...statuses: QuoteStatus[]) => (q: Quote) => statuses.includes(q.status);

function Kpis({ quotes }: { quotes: Quote[] }) {
  const pending = quotes.filter(isIn("SENT"));
  const active = quotes.filter(isIn("IN_PROGRESS"));
  const toStart = quotes.filter(isIn("SIGNED", "DEPOSIT_PAID"));
  const invoiced = quotes.filter(isIn("INVOICED", "PAID"));
  const paid = quotes.filter(isIn("PAID"));
  // Encaissé : devis soldés en entier, plus les acomptes déjà réglés sur les autres.
  const deposits = quotes.filter((q) => q.status !== "PAID" && q.depositPaidAt);
  const kpis = [
    { label: "Devis en attente", value: eur(sum(pending)), hint: `${pending.length} envoyé${pending.length > 1 ? "s" : ""}, à signer` },
    { label: "Chantiers actifs", value: String(active.length), hint: `${toStart.length} signé${toStart.length > 1 ? "s" : ""} à démarrer` },
    { label: "Facturé TTC", value: eur(sum(invoiced)), hint: `${invoiced.length} facture${invoiced.length > 1 ? "s" : ""}` },
    { label: "Encaissé TTC", value: eur(sum(paid) + sum(deposits, (q) => q.depositCents)), hint: `dont ${deposits.length} acompte${deposits.length > 1 ? "s" : ""}` },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {kpis.map((k) => (
        <div key={k.label} className="card flex flex-col gap-1">
          <dt className="text-sm font-medium text-slate-700">{k.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums text-slate-950">{k.value}</dd>
          <dd className="text-sm text-slate-600 tabular-nums">{k.hint}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function DashboardPage() {
  const { data: quotes, error } = useApi<Quote[]>("/quotes");
  const [filter, setFilter] = useState<QuoteStatus>();
  const newQuote = <Link href="/dashboard/quotes/new" className="btn btn-primary shrink-0 max-sm:min-h-12">Nouveau devis</Link>;
  const shown = quotes?.filter((q) => !filter || q.status === filter);
  const chip = "btn min-h-9 rounded-full px-3 text-sm aria-pressed:border-slate-900 aria-pressed:bg-slate-900 aria-pressed:text-white";

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Tableau de bord</h1>
          <p className="mt-1 text-slate-700">Vos devis et chantiers, de la rédaction au paiement</p>
        </div>
        {newQuote}
      </header>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!quotes && !error && <Loading rows={3} />}
      {quotes && <Kpis quotes={quotes} />}
      {quotes?.length === 0 && (
        <Empty title="Aucun devis pour l'instant">
          <p className="max-w-sm text-sm text-slate-700">Chaque devis apparaîtra ici avec son statut, jusqu&apos;au paiement</p>
          {newQuote}
        </Empty>
      )}
      {!!quotes?.length && shown && (
        <section className="flex flex-col gap-4">
          <div role="group" aria-label="Filtrer par statut" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
            <button type="button" className={chip} aria-pressed={!filter} onClick={() => setFilter(undefined)}>
              Tous <span className="tabular-nums opacity-70">{quotes.length}</span>
            </button>
            {quoteStatusSchema.options.map((s) => {
              const n = quotes.filter((q) => q.status === s).length;
              return n > 0 && (
                <button key={s} type="button" className={chip} aria-pressed={filter === s} onClick={() => setFilter(s)}>
                  {quoteStatusLabels[s]} <span className="tabular-nums opacity-70">{n}</span>
                </button>
              );
            })}
          </div>

          <div className="card overflow-hidden p-0">
            {/* Mobile : une ligne par devis, empilée ; tableau à partir de sm. */}
            <ul className="divide-y divide-slate-100 sm:hidden">
              {shown.map((q) => (
                <li key={q.id}>
                  <Link href={`/dashboard/quotes/${q.id}`} className="flex flex-col gap-1 p-4 active:bg-slate-50">
                    <span className="flex items-start justify-between gap-3">
                      <span className="font-medium leading-snug">{q.title}</span>
                      <span className="shrink-0 font-semibold tabular-nums">{eur(q.totalTtcCents)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-3 text-sm text-slate-700">
                      {q.client.name}
                      <StatusBadge tone={quoteStatusTones[q.status]}>{quoteStatusLabels[q.status]}</StatusBadge>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <table className="data-table hidden sm:table">
              <thead>
                <tr><th>Devis</th><th>Client</th><th>Statut</th><th>Validité</th><th className="num">Total TTC</th></tr>
              </thead>
              <tbody>
                {shown.map((q) => (
                  <tr key={q.id} className="relative hover:bg-slate-50">
                    <td className="font-medium">
                      {/* Lien étendu à toute la ligne via after:inset-0 */}
                      <Link href={`/dashboard/quotes/${q.id}`} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-600">{q.title}</Link>
                    </td>
                    <td className="text-slate-700">{q.client.name}</td>
                    <td><StatusBadge tone={quoteStatusTones[q.status]}>{quoteStatusLabels[q.status]}</StatusBadge></td>
                    <td className="text-slate-700 tabular-nums">{date(q.validUntil)}</td>
                    <td className="num font-semibold">{eur(q.totalTtcCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
