import { LoginForm } from "@/components/LoginForm";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 px-5 py-12">
      <div>
        <p className="text-sm font-semibold text-amber-700">ChantierFlow</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Devis, chantiers et factures, du bureau au terrain.</h1>
      </div>
      <LoginForm />
    </main>
  );
}
