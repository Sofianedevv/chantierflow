import { Suspense } from "react";
import { InterventionField } from "@/components/InterventionField";

export default function InterventionPage({ params }: PageProps<"/terrain/[id]">) {
  return (
    <Suspense fallback={<p className="text-stone-500">Chargement…</p>}>
      <InterventionField params={params} />
    </Suspense>
  );
}
