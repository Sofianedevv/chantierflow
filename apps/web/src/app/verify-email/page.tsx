import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { Loading } from "@/components/States";
import { VerifyEmail } from "@/components/VerifyEmail";

// Le token est dans l'URL : ne pas le transmettre aux sites liés.
export const metadata: Metadata = { title: "Confirmation de l'adresse email", referrer: "no-referrer" };

export default function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 px-5 py-12">
      <Logo />
      <Suspense fallback={<Loading rows={1} />}>
        <VerifyEmail searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
