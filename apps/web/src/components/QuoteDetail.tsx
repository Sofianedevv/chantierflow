"use client";
import { use } from "react";
import { QuoteActions, QuoteEditor } from "@/components/QuoteEditor";
import { useApi } from "@/hooks/useApi";
import type { Quote } from "@/lib/types";

export function QuoteDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: quote, error, reload } = useApi<Quote>(`/quotes/${id}`);
  if (error) return <p role="alert" className="text-red-700">{error}</p>;
  if (!quote) return <p className="text-stone-500">Chargement…</p>;
  return (
    <>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">{quote.title}</h1>
      <p className="mb-6 text-stone-500">{quote.client.name}</p>
      <QuoteActions quote={quote} onChange={reload} />
      {/* key : le formulaire repart des valeurs enregistrées après chaque rechargement */}
      <QuoteEditor key={JSON.stringify(quote)} quote={quote} onChange={reload} />
    </>
  );
}
