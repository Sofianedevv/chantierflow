import { AppShell } from "@/components/AppShell";

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return <AppShell home="/dashboard">{children}</AppShell>;
}
