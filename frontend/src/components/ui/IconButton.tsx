import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ReactNode
}

export default function IconButton({ icon, className, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground disabled:opacity-50',
        className
      )}
      {...props}
    >
      {icon}
    </button>
  )
}
