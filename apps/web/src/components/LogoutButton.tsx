"use client";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

export function LogoutButton({ className = "btn btn-ghost" }: { className?: string }) {
  const router = useRouter();
  return (
    <button type="button" className={className} onClick={() => api("/auth/logout", { method: "POST" }).finally(() => router.push("/"))}>
      Déconnexion
    </button>
  );
}
