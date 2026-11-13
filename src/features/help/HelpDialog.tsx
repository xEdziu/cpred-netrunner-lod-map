import { CircleHelp, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { buildHelpSections, type HelpSection } from './helpContent'
import { useHelpStore } from './helpStore'
import { TUTORIAL_LINKS } from './tutorials'
import { useHelpShortcut } from './useHelpShortcut'

const SECTIONS: readonly HelpSection[] = buildHelpSections()

function Keys({ keys }: { keys: readonly string[] }) {
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      {keys.map((k, i) => (
        <span key={k} className="flex items-center gap-1.5">
          {i > 0 && <span className="text-xs text-muted-foreground">lub</span>}
          <kbd className="border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{k}</kbd>
        </span>
      ))}
    </span>
  )
}

/** Links to the PDF tutorials (open in a new tab). */
export function TutorialLinks() {
  return (
    <section aria-labelledby="help-poradniki" className="flex flex-col gap-2" data-testid="tutorial-links">
      <h3 id="help-poradniki" className="border-b pb-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">
        Poradniki
      </h3>
      <div className="flex flex-col gap-2 sm:flex-row">
        {TUTORIAL_LINKS.map((link) => (
          <Button key={link.id} asChild variant="outline" className="h-9 flex-1 justify-start gap-2 px-3 pointer-coarse:h-11">
            <a href={link.href} target="_blank" rel="noopener noreferrer">
              <FileText data-icon="inline-start" />
              {link.label}
            </a>
          </Button>
        ))}
      </div>
    </section>
  )
}

/** The grouped list of bindings and gestures. */
export function HelpBody() {
  return (
    <div className="flex flex-col gap-5" data-testid="help-body">
      <TutorialLinks />
      {SECTIONS.map((section) => (
        <section key={section.title} aria-labelledby={`help-${section.title}`} className="flex flex-col gap-1">
          <h3
            id={`help-${section.title}`}
            className="border-b pb-1 font-heading text-sm tracking-wide text-muted-foreground uppercase"
          >
            {section.title}
          </h3>
          <dl className="flex flex-col">
            {section.entries.map((entry) => (
              <div
                key={entry.id}
                data-help-entry={entry.id}
                className="flex flex-col gap-1 border-b border-border/50 py-1.5 sm:grid sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-3"
              >
                <dt>
                  <Keys keys={entry.keys} />
                </dt>
                <dd className="text-sm">{entry.description}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}

/** "Skróty i pomoc": a dialog on desktop, a bottom sheet on phones. */
export function HelpDialog() {
  const open = useHelpStore((s) => s.open)
  const setOpen = useHelpStore((s) => s.setOpen)
  const isMd = useMediaQuery('(min-width: 768px)')
  useHelpShortcut()
  if (!isMd) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] gap-0 overflow-y-auto p-3 pb-6">
          <SheetHeader className="p-0 pb-3">
            <SheetTitle className="font-heading uppercase">Skróty i pomoc</SheetTitle>
            <SheetDescription>Skróty klawiszowe, modyfikatory i gesty.</SheetDescription>
          </SheetHeader>
          <HelpBody />
        </SheetContent>
      </Sheet>
    )
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[85dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl uppercase">Skróty i pomoc</DialogTitle>
          <DialogDescription>Skróty klawiszowe, modyfikatory i gesty. Okno otwiera klawisz ?.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <HelpBody />
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Header button that opens the help. */
export function HelpButton({ className }: { className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Pomoc"
          aria-keyshortcuts="?"
          className={className}
          onClick={() => useHelpStore.getState().setOpen(true)}
        >
          <CircleHelp />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Skróty i pomoc (?)</TooltipContent>
    </Tooltip>
  )
}
