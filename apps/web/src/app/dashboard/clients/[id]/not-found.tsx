import Link from "next/link";
import { Empty } from "@/components/States";

export default function NotFound() {
  return (
    <Empty title="Ce client est introuvable ou a été supprimé">
      <Link href="/dashboard/clients" className="btn btn-primary">Retour aux clients</Link>
    </Empty>
  );
}
