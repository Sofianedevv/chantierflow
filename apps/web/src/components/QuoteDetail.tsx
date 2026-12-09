"use client";
import Link from "next/link";
import { use } from "react";
import { QuoteActions, QuoteEditor } from "@/components/QuoteEditor";
import { ErrorNote, Loading, StatusDot } from "@/components/States";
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
      <header>
        <Link href="/dashboard" className="text-sm text-stone-500 transition-colors hover:text-stone-900">← Devis et chantiers</Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{quote.title}</h1>
        <p className="mt-1 flex items-center gap-2 text-stone-600">
          {quote.client.name}
          <span className="text-stone-300">·</span>
          <StatusDot tone={quoteStatusTones[quote.status]} />
          {quoteStatusLabels[quote.status]}
        </p>
      </header>
      <QuoteActions quote={quote} onChange={reload} />
      {/* key : le formulaire repart des valeurs enregistrées après chaque rechargement */}
      <QuoteEditor key={JSON.stringify(quote)} quote={quote} onChange={reload} />
    </div>
  );
}
