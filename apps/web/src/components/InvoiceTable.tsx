import Link from "next/link";
import { FileDown } from "lucide-react";
import { Empty, StatusBadge } from "@/components/States";
import { date, eur } from "@/lib/api";
import { invoiceBadge } from "@/lib/labels";
import type { Invoice } from "@/lib/types";

const Badge = ({ invoice }: { invoice: Invoice }) => {
  const { tone, label } = invoiceBadge(invoice);
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
};
// Un avoir vient en déduction : montant affiché en négatif.
const ttc = (i: Invoice) => eur(i.kind === "CREDIT_NOTE" ? -i.totalTtcCents : i.totalTtcCents);
const due = (i: Invoice) => (i.kind === "INVOICE" && i.status === "UNPAID" ? eur(i.amountDueCents) : "—");

/** Factures et avoirs ; chaque ligne mène à la fiche du devis, où se trouvent encaissement, relance et avoir. */
export function InvoiceTable({ invoices }: { invoices: Invoice[] }) {
  if (!invoices.length) return <Empty title="Aucune facture émise"><p className="text-sm text-slate-600">Convertissez un devis signé depuis sa fiche</p></Empty>;
  return (
    <div className="card overflow-hidden p-0">
      <ul className="divide-y divide-slate-100 md:hidden">
        {invoices.map((i) => (
          <li key={i.id} className="relative flex items-center gap-3 p-4 active:bg-slate-50">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex items-start justify-between gap-3">
                <Link href={`/dashboard/quotes/${i.quoteId}`} className="font-semibold tabular-nums after:absolute after:inset-0">{i.reference}</Link>
                <span className="shrink-0 font-semibold tabular-nums">{ttc(i)}</span>
              </span>
              <span className="flex items-center justify-between gap-3 text-sm text-slate-600">
                <span className="truncate">{i.quote.client.name}</span>
                <Badge invoice={i} />
              </span>
            </div>
            <a className="btn relative z-10 min-h-11 px-3" href={`/api/invoices/${i.id}/pdf`} download aria-label={`PDF ${i.reference}`}><FileDown className="size-5" /></a>
          </li>
        ))}
      </ul>
      <table className="data-table hidden md:table">
        <thead>
          <tr><th>Facture</th><th>Chantier</th><th>Statut</th><th>Échéance</th><th className="num">Reste dû</th><th className="num">Total TTC</th><th className="w-16"><span className="sr-only">Actions</span></th></tr>
        </thead>
        <tbody>
          {invoices.map((i) => (
            <tr key={i.id} className="relative transition-colors hover:bg-slate-50/80">
              <td className="font-semibold whitespace-nowrap text-slate-950 tabular-nums">
                <Link href={`/dashboard/quotes/${i.quoteId}`} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-brand-600">{i.reference}</Link>
              </td>
              <td className="text-slate-600">{i.quote.title} · {i.quote.client.name}</td>
              <td><Badge invoice={i} /></td>
              <td className="text-slate-600 tabular-nums">{i.kind === "INVOICE" ? date(i.dueAt) : "—"}</td>
              <td className="num">{due(i)}</td>
              <td className="num font-semibold text-slate-950">{ttc(i)}</td>
              <td className="py-1.5 text-right">
                <a className="relative z-10 inline-grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-950" href={`/api/invoices/${i.id}/pdf`} download aria-label={`PDF ${i.reference}`} title="PDF">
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
