import { Suspense } from "react";
import { Loading } from "@/components/States";
import { ClientPortal } from "@/components/ClientPortal";

export default function PortalPage({ params, searchParams }: PageProps<"/portal/[token]">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <Suspense fallback={<Loading />}>
        <ClientPortal params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
