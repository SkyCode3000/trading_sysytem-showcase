import { ShieldCheck } from 'lucide-react'

export default function AdminAccessDenied() {
  return (
    <main className="flex-1 overflow-y-auto px-4 pb-6">
      <div className="mx-auto mt-8 max-w-2xl rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] p-6">
        <div className="flex items-center gap-3 text-lg font-semibold text-foreground">
          <ShieldCheck size={20} className="text-primary" />
          Admin access required
        </div>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Your account does not have user administration or audit permissions.
        </p>
      </div>
    </main>
  )
}
