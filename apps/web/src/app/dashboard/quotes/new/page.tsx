import { Suspense } from "react";
import { Loading } from "@/components/States";
import { QuoteEditor } from "@/components/QuoteEditor";

export default function NewQuotePage() {
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Nouveau devis</h1>
      {/* useFieldArray génère des ids aléatoires au rendu : pas de prérendu statique. */}
      <Suspense fallback={<Loading />}>
        <QuoteEditor />
      </Suspense>
    </>
  );
}
