import { Empty } from "@/components/States";

// Pas de bouton : le client n'a pas de compte, seul l'artisan peut renvoyer un lien.
export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:py-12">
      <Empty title="Ce lien est invalide ou a expiré">
        <p className="max-w-sm text-sm text-slate-600">Demandez à votre artisan de vous renvoyer le devis par email.</p>
      </Empty>
    </main>
  );
}
