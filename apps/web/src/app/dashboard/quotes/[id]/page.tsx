import { Suspense } from "react";
import { QuoteDetail } from "@/components/QuoteDetail";

export default function QuotePage({ params }: PageProps<"/dashboard/quotes/[id]">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Chargement…</p>}>
      <QuoteDetail params={params} />
    </Suspense>
  );
}
