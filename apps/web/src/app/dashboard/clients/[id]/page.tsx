import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientDetail } from "@/components/ClientDetail";
import { Loading } from "@/components/States";

export const metadata: Metadata = { title: "Client" };

export default function ClientPage({ params }: PageProps<"/dashboard/clients/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ClientDetail params={params} />
    </Suspense>
  );
}
