import { Maximize, Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface ZoomControlsProps {
  /** Zoom multiplier (1 = 100%). */
  zoom: number
  onZoomIn: () => void
  onZoomOut: () => void
  onReset: () => void
  onFit: () => void
  label?: string
}

const square = 'size-9 pointer-coarse:size-11'

export function ZoomControls({ zoom, onZoomIn, onZoomOut, onReset, onFit, label = 'Powiększenie mapy' }: ZoomControlsProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="absolute right-3 bottom-3 flex gap-px border border-border bg-border"
      data-map-ui
    >
      <Button variant="secondary" className={square} aria-label="Pomniejsz" title="Pomniejsz" onClick={onZoomOut}>
        <Minus />
      </Button>
      <Button
        variant="secondary"
        className="h-9 min-w-14 px-2 tabular-nums pointer-coarse:h-11 pointer-coarse:min-w-16"
        aria-label="Zresetuj powiększenie do 100%"
        title="Zresetuj do 100%"
        onClick={onReset}
      >
        {Math.round(zoom * 100)}%
      </Button>
      <Button variant="secondary" className={square} aria-label="Powiększ" title="Powiększ" onClick={onZoomIn}>
        <Plus />
      </Button>
      <Button
        variant="secondary"
        className="h-9 px-2.5 pointer-coarse:h-11"
        aria-label="Dopasuj widok do zawartości"
        title="Dopasuj widok do zawartości"
        onClick={onFit}
      >
        <Maximize data-icon="inline-start" />
        Dopasuj
      </Button>
    </div>
  )
}
