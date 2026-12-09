import Link from "next/link";
import { Empty } from "@/components/States";

export default function NotFound() {
  return (
    <Empty title="Ce devis est introuvable ou a été supprimé">
      <Link href="/dashboard/quotes" className="btn btn-primary">Retour aux devis</Link>
    </Empty>
  );
}
