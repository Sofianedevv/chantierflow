import { Suspense } from "react";
import { ClientDetail } from "@/components/ClientDetail";
import { Loading } from "@/components/States";

export default function ClientPage({ params }: PageProps<"/dashboard/clients/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ClientDetail params={params} />
    </Suspense>
  );
}
