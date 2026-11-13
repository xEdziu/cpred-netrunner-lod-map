import { useEffect, useMemo, useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { downloadBlob } from '@/lib/download'
import { selectionOf, describeExport, sceneOf, type ExportContext } from './plan'
import { ExportForm } from './ExportForm'
import { ExportPreviewPane } from './ExportPreviewPane'
import { useExportStore } from './exportStore'
import { loadFonts } from './fonts'
import { runExport } from './job'
import type { FontData } from './svg/constants'
import { useExportContext } from './useExportContext'

const TITLE = 'Eksport graficzny'
const DESCRIPTION = 'Zapisz mapę lub architekturę Sieci jako obraz PNG, SVG albo PDF do druku.'

function ExportBody({ ctx, onClose }: { ctx: ExportContext; onClose: () => void }) {
  const settings = useExportStore((s) => s.settings)
  const patch = useExportStore((s) => s.patch)
  const [fonts, setFonts] = useState<FontData | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    loadFonts()
      .then((f) => alive && setFonts(f))
      .catch(() => undefined) // the export reports a font failure itself
    return () => {
      alive = false
    }
  }, [])

  const scene = sceneOf(ctx.project, settings.sceneId)
  const description = useMemo(() => describeExport(settings, ctx), [settings, ctx])
  const selectionCount = useMemo(() => selectionOf(scene, ctx.selectionIds).length, [scene, ctx.selectionIds])
  const error = description.prepared.error

  const exportNow = async (): Promise<void> => {
    setBusy(true)
    try {
      const output = await runExport(settings, ctx)
      downloadBlob(output.blob, output.fileName)
      toast.success(`Zapisano ${output.fileName}.`)
      for (const note of output.notes) toast.info(note)
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Eksport nie powiódł się.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto px-1 py-1 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <ExportForm
          settings={settings}
          scenes={ctx.project.scenes}
          scene={scene}
          description={description}
          selectionCount={selectionCount}
          hasViewport={ctx.viewport !== null}
          onChange={patch}
        />
        <div className="md:sticky md:top-0 md:self-start">
          <ExportPreviewPane settings={settings} ctx={ctx} fonts={fonts} error={error} />
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
        <Button variant="outline" className="pointer-coarse:h-11" onClick={onClose}>
          Anuluj
        </Button>
        <Button className="pointer-coarse:h-11" disabled={busy || error !== null} onClick={() => void exportNow()}>
          {busy ? <LoaderCircle className="animate-spin" data-icon="inline-start" /> : <Download data-icon="inline-start" />}
          {busy ? 'Eksportuję…' : 'Eksportuj'}
        </Button>
      </div>
    </>
  )
}

function OpenExportDialog() {
  const closeDialog = useExportStore((s) => s.closeDialog)
  const isMd = useMediaQuery('(min-width: 768px)')
  const ctx = useExportContext()
  if (!ctx) return null
  const onOpenChange = (next: boolean): void => {
    if (!next) closeDialog()
  }

  if (isMd) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-4xl" data-testid="export-dialog">
          <DialogHeader>
            <DialogTitle>{TITLE}</DialogTitle>
            <DialogDescription>{DESCRIPTION}</DialogDescription>
          </DialogHeader>
          <ExportBody ctx={ctx} onClose={closeDialog} />
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[92dvh] gap-2 p-4 data-[side=bottom]:h-[92dvh]" data-testid="export-dialog">
        <SheetHeader className="p-0">
          <SheetTitle>{TITLE}</SheetTitle>
          <SheetDescription>{DESCRIPTION}</SheetDescription>
        </SheetHeader>
        <ExportBody ctx={ctx} onClose={closeDialog} />
      </SheetContent>
    </Sheet>
  )
}

/** „Eksport graficzny…”: one dialog on desktop, a bottom sheet on phones. Opened through useExportStore. */
export function ExportDialog() {
  const open = useExportStore((s) => s.open)
  // the live map state is only subscribed to while the dialog is open
  return open ? <OpenExportDialog /> : null
}
