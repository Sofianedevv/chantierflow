"use client";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";

export function LogoutButton() {
  const router = useRouter();
  return (
    <button className="text-sm text-stone-600 hover:text-stone-900" onClick={() => api("/auth/logout", { method: "POST" }).finally(() => router.push("/"))}>
      Déconnexion
    </button>
  );
}
