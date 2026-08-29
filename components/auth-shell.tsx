import type { ReactNode } from "react"
import { ExternalLink, GraduationCap, ShieldCheck, LineChart } from "lucide-react"
import { Brand } from "@/components/brand"

const highlights = [
  {
    icon: GraduationCap,
    title: "Academic Marks Management",
    description: "Record, review and publish student marks across programs in one place.",
  },
  {
    icon: LineChart,
    title: "Insightful Reports",
    description: "Track performance with class-wise and subject-wise analytics.",
  },
  {
    icon: ShieldCheck,
    title: "Secure & Role-based",
    description: "Separate access for administrators and teaching staff.",
  },
]

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      {/* Brand / marketing panel */}
      <section className="relative hidden flex-col justify-between bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <Brand invert />

        <div className="max-w-md">
          <h2 className="text-balance text-3xl font-semibold leading-tight">
            Welcome to the AIAIMS Learning Management System
          </h2>
          <p className="mt-3 text-pretty text-sm leading-relaxed text-sidebar-foreground/70">
            Sign in to manage academics, student records and marks for Anjuman-I-Islam&apos;s
            institutions.
          </p>

          <ul className="mt-8 flex flex-col gap-5">
            {highlights.map((item) => (
              <li key={item.title} className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary/15 text-sidebar-primary-foreground">
                  <item.icon className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-medium">{item.title}</p>
                  <p className="text-xs leading-relaxed text-sidebar-foreground/60">
                    {item.description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex items-center justify-between gap-4">
          <a
            href="https://aiaims.edu.in"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-sidebar-foreground/80 transition-colors hover:text-sidebar-foreground"
          >
            aiaims.edu.in
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
          <p className="text-xs text-sidebar-foreground/50">-Affan Haxor</p>
        </div>
      </section>

      {/* Form panel */}
      <section className="flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Brand />
          </div>
          {children}
        </div>
      </section>
    </main>
  )
}
