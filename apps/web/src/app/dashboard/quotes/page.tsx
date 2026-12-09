"use client";
import { useState } from "react";
import { quoteStatusSchema, type QuoteStatus } from "@chantierflow/shared";
import { InvoiceTable } from "@/components/InvoiceTable";
import { NewQuoteButton, QuoteTable } from "@/components/QuoteTable";
import { Empty, ErrorNote, Loading } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { quoteStatusLabels } from "@/lib/labels";
import type { Invoice, Quote } from "@/lib/types";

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
          <InvoiceTable invoices={invoices} />
        </section>
      )}
    </div>
  );
}
