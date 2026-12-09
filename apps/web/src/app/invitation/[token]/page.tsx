import type { Metadata } from "next";
import { Suspense } from "react";
import { InvitationForm } from "@/components/InvitationForm";
import { Logo } from "@/components/Logo";
import { Loading } from "@/components/States";

export const metadata: Metadata = { title: "Invitation" };

export default function InvitationPage({ params }: PageProps<"/invitation/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 px-5 py-12">
      <Logo />
      <Suspense fallback={<Loading />}>
        <InvitationForm params={params} />
      </Suspense>
    </main>
  );
}
