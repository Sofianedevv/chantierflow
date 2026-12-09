import Link from "next/link";
import { Logo } from "@/components/Logo";
import { Empty } from "@/components/States";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 px-5 py-12">
      <Logo />
      <Empty title="Cette invitation est invalide ou a expiré">
        <p className="text-sm text-slate-600">Demandez à votre responsable de vous en envoyer une nouvelle.</p>
        <Link href="/login" className="btn btn-primary">Se connecter</Link>
      </Empty>
    </main>
  );
}
