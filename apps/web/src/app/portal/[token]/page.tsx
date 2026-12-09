import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/States";
import { ClientPortal } from "@/components/ClientPortal";

export const metadata: Metadata = { title: "Portail Client" };

export default function PortalPage({ params, searchParams }: PageProps<"/portal/[token]">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:py-12">
      <Suspense fallback={<Loading />}>
        <ClientPortal params={params} searchParams={searchParams} />
      </Suspense>
      <p className="mt-10 text-center text-xs text-slate-600">Document transmis via ChantierFlow</p>
    </main>
  );
}
