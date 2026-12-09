import Link from "next/link";
import { ChevronRight, FileDown, Plus, Receipt } from "lucide-react";
import { StatusBadge } from "@/components/States";
import { date, eur } from "@/lib/api";
import { quoteStatusLabels, quoteStatusTones } from "@/lib/labels";
import type { Invoice, Quote } from "@/lib/types";

export function NewQuoteButton() {
  return (
    <Link href="/dashboard/quotes/new" className="btn btn-primary shrink-0">
      <Plus className="size-4.5" /> Nouveau devis
    </Link>
  );
}

const iconBtn = "relative z-10 grid size-9 place-items-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-brand-600";

/** Actions de ligne : PDF du devis, et de la facture une fois émise. Au-dessus du lien étendu de la ligne (z-10). */
function RowActions({ quote, invoice }: { quote: Quote; invoice?: Invoice }) {
  return (
    <span className="flex items-center justify-end gap-1">
      {invoice && (
        <a className={iconBtn} href={`/api/invoices/${invoice.id}/pdf`} download aria-label={`PDF de la facture ${invoice.reference}`} title={`Facture ${invoice.reference}`}>
          <Receipt className="size-4.5" />
        </a>
      )}
      <a className={iconBtn} href={`/api/quotes/${quote.id}/pdf`} download aria-label={`PDF du devis ${quote.title}`} title="PDF du devis">
        <FileDown className="size-4.5" />
      </a>
    </span>
  );
}

/** Devis en tableau dès 768 px, en cartes empilées en dessous. */
export function QuoteTable({ quotes, invoices }: { quotes: Quote[]; invoices?: Invoice[] }) {
  // Facture en cours du devis (pas un avoir ni une facture annulée).
  const invoiceOf = (q: Quote) => invoices?.find((i) => i.quoteId === q.id && i.kind === "INVOICE" && i.status !== "CANCELLED");
  return (
    <div className="card overflow-hidden p-0">
      <ul className="divide-y divide-slate-100 md:hidden">
        {quotes.map((q) => (
          <li key={q.id} className="relative flex items-center gap-3 p-4 active:bg-slate-50">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex items-start justify-between gap-3">
                <Link href={`/dashboard/quotes/${q.id}`} className="font-semibold leading-snug after:absolute after:inset-0">{q.title}</Link>
                <span className="shrink-0 font-semibold tabular-nums">{eur(q.totalTtcCents)}</span>
              </span>
              <span className="flex items-center justify-between gap-3 text-sm text-slate-600">
                <span className="truncate">{q.client.name}</span>
                <StatusBadge tone={quoteStatusTones[q.status]}>{quoteStatusLabels[q.status]}</StatusBadge>
              </span>
            </div>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-slate-400" />
          </li>
        ))}
      </ul>
      <table className="data-table hidden md:table">
        <thead>
          <tr><th>Devis</th><th>Client</th><th>Statut</th><th>Validité</th><th className="num">Total TTC</th><th className="w-24"><span className="sr-only">Actions</span></th></tr>
        </thead>
        <tbody>
          {quotes.map((q) => (
            <tr key={q.id} className="relative transition-colors hover:bg-slate-50/80">
              <td className="font-semibold text-slate-950">
                {/* Lien étendu à toute la ligne via after:inset-0 */}
                <Link href={`/dashboard/quotes/${q.id}`} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-600">{q.title}</Link>
              </td>
              <td className="text-slate-600">{q.client.name}</td>
              <td><StatusBadge tone={quoteStatusTones[q.status]}>{quoteStatusLabels[q.status]}</StatusBadge></td>
              <td className="text-slate-600 tabular-nums">{date(q.validUntil)}</td>
              <td className="num font-semibold text-slate-950">{eur(q.totalTtcCents)}</td>
              <td className="py-1.5"><RowActions quote={q} invoice={invoiceOf(q)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
