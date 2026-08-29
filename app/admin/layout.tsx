import type React from "react"
import { AppShell } from "@/components/app-shell"

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AppShell role="Admin">{children}</AppShell>
}
