"use client";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { use } from "react";
import { QuoteActions, QuoteEditor } from "@/components/QuoteEditor";
import { ErrorNote, Loading, StatusBadge } from "@/components/States";
import { useApi } from "@/hooks/useApi";
import { date } from "@/lib/api";
import { quoteStatusLabels, quoteStatusTones } from "@/lib/labels";
import type { Organization, Quote } from "@/lib/types";

export function QuoteDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: quote, error, reload } = useApi<Quote>(`/quotes/${id}`);
  const { data: org } = useApi<Organization>("/organization");
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!quote) return <Loading />;
  return (
    <div className="flex flex-col gap-6">
      {/* Données chargées côté client : React place ce <title> dans le <head>, à la place du titre statique. */}
      <title>{`Devis « ${quote.title} » | ChantierFlow`}</title>
      <header>
        <Link href="/dashboard/quotes" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-950"><ArrowLeft className="size-4" /> Devis &amp; Factures</Link>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{quote.title}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-slate-600">
          <StatusBadge tone={quoteStatusTones[quote.status]}>{quoteStatusLabels[quote.status]}</StatusBadge>
          {quote.client.name}
        </p>
        {quote.status === "DECLINED" && quote.declinedAt && (
          <p role="status" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            Refusé le {date(quote.declinedAt)}{quote.declineReason ? <> · Motif du client : « {quote.declineReason} »</> : null}
          </p>
        )}
        {org && !(org.decennialInsurer && org.decennialPolicyNumber) && (
          <p className="mt-4 text-sm text-amber-800">
            Assurance décennale non renseignée : elle doit figurer sur vos devis et factures.{" "}
            <Link href="/dashboard/settings" className="font-medium underline underline-offset-2">Compléter</Link>
          </p>
        )}
      </header>
      {/* key : le formulaire repart des valeurs enregistrées après chaque rechargement */}
      <QuoteEditor key={JSON.stringify(quote)} quote={quote} onChange={reload} actions={<QuoteActions quote={quote} onChange={reload} />} />
    </div>
  );
}
