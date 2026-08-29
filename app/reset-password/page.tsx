import { Suspense } from "react"
import { ResetForm } from "./reset-form"

export default function ResetPasswordPage() {
  return <Suspense fallback={<div className="min-h-screen bg-background" />}><ResetForm /></Suspense>
}
