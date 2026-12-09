"use client";
import Link from "next/link";
import { quoteStatusSchema } from "@chantierflow/shared";
import { TeamPanel } from "@/components/TeamPanel";
import { useApi } from "@/hooks/useApi";
import { eur } from "@/lib/api";
import { quoteStatusLabels } from "@/lib/labels";
import type { Quote } from "@/lib/types";

export default function DashboardPage() {
  const { data: quotes, error } = useApi<Quote[]>("/quotes");

  return (
    <div className="flex flex-col gap-10">
      <section>
        <div className="mb-4 flex items-center justify-between gap-4">
          <h1 className="text-2xl font-semibold tracking-tight">Devis et chantiers</h1>
          <Link href="/dashboard/quotes/new" className="btn btn-primary">Nouveau devis</Link>
        </div>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {!quotes && !error && <p className="text-stone-500">Chargement…</p>}
        {quotes && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {quoteStatusSchema.options.map((status) => {
              const group = quotes.filter((q) => q.status === status);
              return (
                <div key={status} className="flex flex-col gap-2 rounded-xl bg-stone-100 p-3">
                  <h2 className="flex justify-between text-sm font-semibold text-stone-700">
                    {quoteStatusLabels[status]} <span className="text-stone-500">{group.length}</span>
                  </h2>
                  <p className="text-xs text-stone-500 tabular-nums">{eur(group.reduce((s, q) => s + q.totalTtcCents, 0))} TTC</p>
                  {group.map((q) => (
                    <Link key={q.id} href={`/dashboard/quotes/${q.id}`} className="card p-3 hover:border-stone-400">
                      <p className="font-medium leading-snug">{q.title}</p>
                      <p className="text-sm text-stone-500">{q.client.name}</p>
                      <p className="mt-1 text-sm tabular-nums">{eur(q.totalTtcCents)}</p>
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
