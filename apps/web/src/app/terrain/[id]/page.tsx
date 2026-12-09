import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/States";
import { InterventionField } from "@/components/InterventionField";

export const metadata: Metadata = { title: "Chantier" };

export default function InterventionPage({ params }: PageProps<"/terrain/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <InterventionField params={params} />
    </Suspense>
  );
}
