import Link from "next/link";
import { Empty } from "@/components/States";

export default function NotFound() {
  return (
    <Empty title="Ce chantier est introuvable ou a été supprimé">
      <Link href="/terrain" className="btn btn-primary">Retour à mes chantiers</Link>
    </Empty>
  );
}
