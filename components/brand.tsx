import Image from "next/image"
import { cn } from "@/lib/utils"

export function Brand({
  className,
  subtitle = true,
  invert = false,
}: {
  className?: string
  subtitle?: boolean
  invert?: boolean
}) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1 ring-1 ring-black/5">
        <Image
          src="/images/aiaims-logo.png"
          alt="AIAIMS logo"
          width={40}
          height={40}
          priority
          className="size-full object-contain"
        />
      </div>
      <div className="leading-tight">
        <p className={cn("text-lg font-semibold tracking-tight", invert && "text-sidebar-foreground")}>
          AIAIMS ERP
        </p>
        {subtitle && (
          <p className={cn("text-xs", invert ? "text-sidebar-foreground/70" : "text-muted-foreground")}>
            Academic Marks Management System
          </p>
        )}
      </div>
    </div>
  )
}
