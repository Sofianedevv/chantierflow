"use client";
import Link from "next/link";
import { quoteStatusSchema } from "@chantierflow/shared";
import { Empty, ErrorNote, Loading, StatusDot } from "@/components/States";
import { TeamPanel } from "@/components/TeamPanel";
import { useApi } from "@/hooks/useApi";
import { eur } from "@/lib/api";
import { quoteStatusLabels, quoteStatusTones } from "@/lib/labels";
import type { Quote } from "@/lib/types";

const total = (quotes: Quote[]) => eur(quotes.reduce((s, q) => s + q.totalTtcCents, 0));

export default function DashboardPage() {
  const { data: quotes, error } = useApi<Quote[]>("/quotes");
  const newQuote = <Link href="/dashboard/quotes/new" className="btn btn-primary shrink-0">Nouveau devis</Link>;

  return (
    <div className="flex flex-col gap-12">
      <section className="flex flex-col gap-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Devis et chantiers</h1>
            {quotes && <p className="mt-1 text-sm text-stone-500 tabular-nums">{quotes.length} devis · {total(quotes)} TTC</p>}
          </div>
          {newQuote}
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        {!quotes && !error && <Loading rows={2} />}
        {quotes?.length === 0 && (
          <Empty title="Aucun devis pour l'instant">
            <p className="max-w-sm text-sm text-stone-500">Chaque devis apparaîtra ici et avancera d&apos;une colonne à chaque étape, jusqu&apos;au paiement</p>
            {newQuote}
          </Empty>
        )}
        {!!quotes?.length && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {quoteStatusSchema.options.map((status) => {
              const group = quotes.filter((q) => q.status === status);
              return (
                // Colonnes vides masquées sur mobile : la pile reste courte.
                <div key={status} className={`flex-col gap-2 rounded-xl bg-stone-100 p-3 ${group.length ? "flex" : "hidden sm:flex"}`}>
                  <div className="flex items-center gap-2 px-1">
                    <StatusDot tone={quoteStatusTones[status]} />
                    <h2 className="text-sm font-medium text-stone-700">{quoteStatusLabels[status]}</h2>
                    <span className="ml-auto text-sm text-stone-500 tabular-nums">{group.length}</span>
                  </div>
                  {group.length ? (
                    <p className="px-1 text-xs text-stone-500 tabular-nums">{total(group)} TTC</p>
                  ) : (
                    <p className="px-1 py-4 text-sm text-stone-500">Aucun devis</p>
                  )}
                  {group.map((q) => (
                    <Link
                      key={q.id}
                      href={`/dashboard/quotes/${q.id}`}
                      className="card p-3 transition-colors hover:border-stone-400 focus-visible:outline-2 focus-visible:outline-amber-600"
                    >
                      <p className="font-medium leading-snug">{q.title}</p>
                      <p className="text-sm text-stone-500">{q.client.name}</p>
                      <p className="mt-2 text-sm font-medium tabular-nums">{eur(q.totalTtcCents)}</p>
                    </Link>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </section>
      <TeamPanel />
    </div>
  );
}
