"use client";
import Link from "next/link";
import { use } from "react";
import { QuoteActions, QuoteEditor } from "@/components/QuoteEditor";
import { ErrorNote, Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { quoteStatusLabels, quoteStatusTones } from "@/lib/labels";
import type { Quote } from "@/lib/types";

export function QuoteDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: quote, error, reload } = useApi<Quote>(`/quotes/${id}`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!quote) return <Loading />;
  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <Link href="/dashboard" className="text-sm text-slate-700 transition-colors hover:text-slate-900">← Tableau de bord</Link>
          <h1 className="mt-2 text-2xl font-semibold sm:text-3xl">{quote.title}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-slate-700">
            <StatusBadge tone={quoteStatusTones[quote.status]}>{quoteStatusLabels[quote.status]}</StatusBadge>
            {quote.client.name}
          </p>
        </div>
        <QuoteActions quote={quote} onChange={reload} />
      </header>
      {/* key : le formulaire repart des valeurs enregistrées après chaque rechargement */}
      <QuoteEditor key={JSON.stringify(quote)} quote={quote} onChange={reload} />
    </div>
  );
}
