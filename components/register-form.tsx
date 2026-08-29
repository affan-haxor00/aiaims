"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { Check, CheckCircle2, ChevronsUpDown, Loader2, X } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { apiFetch } from "@/lib/client"

const initial = {
  fullName: "",
  email: "",
  mobile: "",
  employeeId: "",
  department: "",
  qualification: "",
  password: "",
  confirmPassword: "",
}

export function RegisterForm({ specializations = [] }: { specializations?: string[] }) {
  const [form, setForm] = useState(initial)
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const selectedDepartments = form.department ? form.department.split(",").map((d) => d.trim()).filter(Boolean) : []

  function update(key: keyof typeof initial) {
    return (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }))
  }

  function toggleDepartment(name: string) {
    setForm((f) => {
      const current = f.department ? f.department.split(",").map((d) => d.trim()).filter(Boolean) : []
      const next = current.includes(name) ? current.filter((d) => d !== name) : [...current, name]
      return { ...f, department: next.join(", ") }
    })
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (form.password !== form.confirmPassword) {
      toast.error("Passwords do not match")
      return
    }
    setLoading(true)
    const res = await apiFetch<{ message: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(form),
    })
    setLoading(false)
    if (!res.ok) {
      toast.error(res.error || "Registration failed")
      return
    }
    setSubmitted(true)
  }

  if (submitted) {
    return (
      <Card className="border-border/70 shadow-sm">
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <CheckCircle2 className="size-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Registration submitted</h2>
            <p className="text-pretty text-sm text-muted-foreground">
              Registration submitted successfully. Please wait for Admin approval before you can log in.
            </p>
          </div>
          <Link href="/login" className={cn(buttonVariants(), "mt-2 w-full")}>Back to login</Link>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Register as Staff</CardTitle>
        <CardDescription>Your account will be reviewed by an administrator.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="fullName">Full Name</Label>
            <Input id="fullName" value={form.fullName} onChange={update("fullName")} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={form.email} onChange={update("email")} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="mobile">Mobile</Label>
              <Input id="mobile" value={form.mobile} onChange={update("mobile")} required />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="employeeId">Employee ID</Label>
              <Input id="employeeId" value={form.employeeId} onChange={update("employeeId")} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="department">Specialization</Label>
              <SpecializationSelect
                options={specializations}
                selected={selectedDepartments}
                onToggle={toggleDepartment}
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="qualification">Qualification</Label>
            <Input id="qualification" value={form.qualification} onChange={update("qualification")} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={update("password")}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={update("confirmPassword")}
                required
              />
            </div>
          </div>
          <Button type="submit" className="mt-2 w-full" disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Submit registration
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  )
}

function SpecializationSelect({
  options,
  selected,
  onToggle,
}: {
  options: string[]
  selected: string[]
  onToggle: (name: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onClick)
    return () => document.removeEventListener("mousedown", onClick)
  }, [])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex min-h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-left text-sm shadow-sm",
          "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1",
        )}
      >
        <span className="flex flex-1 flex-wrap gap-1">
          {selected.length === 0 ? (
            <span className="text-muted-foreground">Select specializations</span>
          ) : (
            selected.map((name) => (
              <span
                key={name}
                className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-0.5 text-xs text-accent-foreground"
              >
                {name}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label={`Remove ${name}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggle(name)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      e.stopPropagation()
                      onToggle(name)
                    }
                  }}
                  className="rounded-sm hover:bg-accent-foreground/10"
                >
                  <X className="size-3" aria-hidden="true" />
                </span>
              </span>
            ))
          )}
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {options.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No specializations available.</p>
          ) : (
            options.map((name) => {
              const isSelected = selected.includes(name)
              return (
                <button
                  key={name}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => onToggle(name)}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-muted"
                >
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-sm border border-primary",
                      isSelected ? "bg-primary text-primary-foreground" : "opacity-70",
                    )}
                  >
                    {isSelected && <Check className="size-3" aria-hidden="true" />}
                  </span>
                  <span>{name}</span>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
