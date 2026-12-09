import { Suspense } from "react";
import { Loading } from "@/components/States";
import { QuoteDetail } from "@/components/QuoteDetail";

export default function QuotePage({ params }: PageProps<"/dashboard/quotes/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <QuoteDetail params={params} />
    </Suspense>
  );
}
