import { Suspense } from "react";
import { Loading } from "@/components/States";
import { InterventionField } from "@/components/InterventionField";

export default function InterventionPage({ params }: PageProps<"/terrain/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <InterventionField params={params} />
    </Suspense>
  );
}
