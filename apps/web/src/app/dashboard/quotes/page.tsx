"use client";
import { useState } from "react";
import { FileDown } from "lucide-react";
import { quoteStatusSchema, type QuoteStatus } from "@chantierflow/shared";
import { NewQuoteButton, QuoteTable } from "@/components/QuoteTable";
import { Empty, ErrorNote, Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { date, eur } from "@/lib/api";
import { invoiceStatusLabels, invoiceStatusTones, quoteStatusLabels } from "@/lib/labels";
import type { Invoice, Quote } from "@/lib/types";

function Invoices({ invoices }: { invoices: Invoice[] }) {
  if (!invoices.length) return <Empty title="Aucune facture émise"><p className="text-sm text-slate-600">Convertissez un chantier en cours depuis sa fiche devis</p></Empty>;
  return (
    <div className="card overflow-hidden p-0">
      <ul className="divide-y divide-slate-100 md:hidden">
        {invoices.map((i) => (
          <li key={i.id} className="flex items-center gap-3 p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex items-start justify-between gap-3">
                <span className="font-semibold tabular-nums">{i.reference}</span>
                <span className="shrink-0 font-semibold tabular-nums">{eur(i.totalTtcCents)}</span>
              </span>
              <span className="flex items-center justify-between gap-3 text-sm text-slate-600">
                <span className="truncate">{i.quote.client.name}</span>
                <StatusBadge tone={invoiceStatusTones[i.status]}>{invoiceStatusLabels[i.status]}</StatusBadge>
              </span>
            </div>
            <a className="btn min-h-11 px-3" href={`/api/invoices/${i.id}/pdf`} download aria-label={`PDF de la facture ${i.reference}`}><FileDown className="size-5" /></a>
          </li>
        ))}
      </ul>
      <table className="data-table hidden md:table">
        <thead>
          <tr><th>Facture</th><th>Chantier</th><th>Statut</th><th>Échéance</th><th className="num">Reste dû</th><th className="num">Total TTC</th><th className="w-16"><span className="sr-only">Actions</span></th></tr>
        </thead>
        <tbody>
          {invoices.map((i) => (
            <tr key={i.id} className="transition-colors hover:bg-slate-50/80">
              <td className="font-semibold whitespace-nowrap text-slate-950 tabular-nums">{i.reference}</td>
              <td className="text-slate-600">{i.quote.title} · {i.quote.client.name}</td>
              <td><StatusBadge tone={invoiceStatusTones[i.status]}>{invoiceStatusLabels[i.status]}</StatusBadge></td>
              <td className="text-slate-600 tabular-nums">{date(i.dueAt)}</td>
              <td className="num">{i.status === "PAID" ? "—" : eur(i.amountDueCents)}</td>
              <td className="num font-semibold text-slate-950">{eur(i.totalTtcCents)}</td>
              <td className="py-1.5 text-right">
                <a className="inline-grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-950" href={`/api/invoices/${i.id}/pdf`} download aria-label={`PDF de la facture ${i.reference}`} title="PDF de la facture">
                  <FileDown className="size-4.5" />
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function QuotesPage() {
  const { data: quotes, error } = useApi<Quote[]>("/quotes");
  const { data: invoices } = useApi<Invoice[]>("/invoices");
  const [filter, setFilter] = useState<QuoteStatus>();
  const shown = quotes?.filter((q) => !filter || q.status === filter);
  const chip = "btn min-h-9 rounded-full px-3 text-sm aria-pressed:border-brand-600 aria-pressed:bg-brand-600 aria-pressed:text-white";

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Devis &amp; Factures</h1>
          <p className="mt-1 text-slate-600">Tous vos documents commerciaux, du brouillon à l&apos;encaissement</p>
        </div>
        <NewQuoteButton />
      </header>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!quotes && !error && <Loading rows={3} />}
      {quotes?.length === 0 && <Empty title="Aucun devis pour l'instant"><NewQuoteButton /></Empty>}
      {!!quotes?.length && shown && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-bold">Devis <span className="font-medium text-slate-500 tabular-nums">{quotes.length}</span></h2>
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
          <QuoteTable quotes={shown} invoices={invoices} />
        </section>
      )}
      {invoices && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-bold">Factures <span className="font-medium text-slate-500 tabular-nums">{invoices.length}</span></h2>
          <Invoices invoices={invoices} />
        </section>
      )}
    </div>
  );
}
