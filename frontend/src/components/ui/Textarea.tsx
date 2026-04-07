import { forwardRef, type TextareaHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, ...props },
  ref
) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'relative z-0 w-full rounded-lg border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-3 py-2 text-sm text-foreground outline-none shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.04)] transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/70 focus:z-[2] focus:border-[hsl(var(--primary)/0.34)] focus:bg-[hsl(var(--surface-soft)/0.74)] focus:ring-0 focus:ring-offset-0 focus:shadow-[0_0_0_1px_hsl(var(--primary)/0.2),0_0_0_3px_hsl(var(--primary)/0.08),inset_0_1px_0_0_hsl(var(--foreground)/0.04)] focus-visible:z-[2] focus-visible:border-[hsl(var(--primary)/0.34)] focus-visible:bg-[hsl(var(--surface-soft)/0.74)] focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:shadow-[0_0_0_1px_hsl(var(--primary)/0.2),0_0_0_3px_hsl(var(--primary)/0.08),inset_0_1px_0_0_hsl(var(--foreground)/0.04)]',
        className
      )}
      {...props}
    />
  )
})

export default Textarea
