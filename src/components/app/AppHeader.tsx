import { ThemeToggle } from './ThemeToggle'

export function AppHeader() {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between bg-primary px-4 text-primary-foreground">
      <div className="flex items-baseline gap-3">
        <span className="font-heading text-2xl font-bold tracking-wide uppercase">
          Netrunner
        </span>
        <span className="text-sm text-primary-foreground/75">Mapa · Sieć</span>
      </div>
      <ThemeToggle />
    </header>
  )
}
