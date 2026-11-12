import { cn } from '@/lib/utils'

type ViewPlaceholderProps = {
  title: string
  description: string
  net?: boolean
}

export function ViewPlaceholder({
  title,
  description,
  net = false,
}: ViewPlaceholderProps) {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="cut-corners w-full max-w-md bg-frame p-px">
        <div className="cut-corners bg-card p-8 text-card-foreground">
          <h2
            className={cn(
              'font-heading text-3xl font-bold tracking-wide uppercase',
              net ? 'text-net' : 'text-primary',
            )}
          >
            {title}
          </h2>
          <p className="mt-2 text-base">{description}</p>
        </div>
      </div>
    </div>
  )
}
