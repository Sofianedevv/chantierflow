import type { Metadata } from "next";
import { Suspense } from "react";
import { Logo } from "@/components/Logo";
import { ResetPasswordForm } from "@/components/ResetPasswordForm";
import { Loading } from "@/components/States";

// Le token est dans l'URL : ne pas le transmettre aux sites liés.
export const metadata: Metadata = { title: "Nouveau mot de passe", referrer: "no-referrer" };

export default function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 px-5 py-12">
      <Logo />
      <Suspense fallback={<Loading rows={1} />}>
        <ResetPasswordForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
