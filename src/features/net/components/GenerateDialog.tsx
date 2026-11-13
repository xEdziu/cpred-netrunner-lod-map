import { useMemo, useState } from 'react'
import { Dices, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/utils'
import { DIFFICULTIES, DIFFICULTY_DV, DIFFICULTY_LABELS } from '@/model'
import type { Card, Difficulty, Scene } from '@/model'
import { pluralPl } from '../../map/panels/numberInput'
import { BOOK_CARDS } from '../../cyberdeck/seedCards'
import { contentSummary } from '../contentMeta'
import { generateArchitecture, type GeneratedArchitecture } from '../generator/generate'
import { randomSeed } from '../generator/rng'
import { maxBranchesFor } from '../generator/shape'
import { applyGeneratedArchitecture, deleteImpact, hasArchitecture } from '../netActions'
import { useNetEditorStore } from '../netEditorStore'
import { MAX_FLOORS, MIN_FLOORS, netHints } from '../netHints'
import { bottomFloorId, buildTree, layoutTree } from '../netTree'

const selectClass =
  'h-8 border border-input bg-background px-2 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 md:text-sm'

type Mode = 'roll' | 'fixed'

function ModeField({
  label,
  rollLabel,
  mode,
  onMode,
  value,
  onValue,
  min,
  max,
}: {
  label: string
  rollLabel: string
  mode: Mode
  onMode: (mode: Mode) => void
  value: string
  onValue: (value: string) => void
  min: number
  max: number
}) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <select
          aria-label={label}
          value={mode}
          onChange={(e) => onMode(e.target.value as Mode)}
          className={cn(selectClass, 'min-w-0 flex-1')}
        >
          <option value="roll" className="bg-background text-foreground">
            {rollLabel}
          </option>
          <option value="fixed" className="bg-background text-foreground">
            Ustaw ręcznie
          </option>
        </select>
        {mode === 'fixed' && (
          <Input
            type="number"
            inputMode="numeric"
            aria-label={`${label} — liczba`}
            min={min}
            max={max}
            value={value}
            onChange={(e) => onValue(e.target.value)}
            className="w-20 pointer-coarse:h-11"
          />
        )}
      </div>
    </div>
  )
}

const clampInt = (text: string, min: number, max: number, fallback: number): number => {
  const n = Math.round(Number(text))
  return Number.isFinite(n) && text.trim() !== '' ? Math.min(max, Math.max(min, n)) : fallback
}

function Preview({ result }: { result: GeneratedArchitecture }) {
  const layout = useMemo(() => layoutTree(result.net), [result])
  const byId = useMemo(() => new Map(result.net.floors.map((f) => [f.id, f])), [result])
  const bottom = useMemo(() => bottomFloorId(buildTree(result.net)), [result])
  const hints = useMemo(() => netHints(result.net), [result])
  return (
    <div className="flex flex-col gap-3" data-testid="generate-preview">
      <p className="text-sm font-medium">
        {result.net.floors.length} {pluralPl(result.net.floors.length, 'piętro', 'piętra', 'pięter')}, seed{' '}
        <code className="font-mono">{result.seed}</code>
      </p>
      <ol className="flex flex-col border border-border" aria-label="Podgląd architektury">
        {layout.nodes.map((node) => {
          const floor = byId.get(node.id)
          return (
            <li
              key={node.id}
              className={cn(
                'flex gap-3 border-b border-border px-3 py-1.5 text-sm last:border-b-0',
                node.letter !== null && 'border-l-2 border-l-primary pl-4',
              )}
            >
              <span className="w-8 shrink-0 font-semibold tabular-nums">{node.label}</span>
              <span className="min-w-0 flex-1">
                {floor?.contents.map((c) => contentSummary(c, BOOK_CARDS as readonly Card[])).join(', ')}
                {node.id === bottom && <span className="ml-2 text-xs text-muted-foreground">(dno)</span>}
              </span>
            </li>
          )
        })}
      </ol>
      <details className="text-sm">
        <summary className="cursor-pointer py-1 text-muted-foreground pointer-coarse:min-h-11 pointer-coarse:py-3">
          Dziennik rzutów ({result.log.length})
        </summary>
        <ul className="mt-1 flex flex-col gap-0.5 text-xs" data-testid="generate-log">
          {result.log.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </details>
      {hints.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground" aria-label="Uwagi do wyniku">
          {hints.map((h) => (
            <li key={h.id}>{h.message}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

function GenerateForm({ scene, onClose }: { scene: Scene; onClose: () => void }) {
  const [difficulty, setDifficulty] = useState<Difficulty>(scene.net.difficulty)
  const [floorsMode, setFloorsMode] = useState<Mode>('roll')
  const [floorsText, setFloorsText] = useState('10')
  const [branchesMode, setBranchesMode] = useState<Mode>('roll')
  const [branchesText, setBranchesText] = useState('1')
  const [seed, setSeed] = useState(() => randomSeed())
  const [result, setResult] = useState<GeneratedArchitecture | null>(null)
  const [confirming, setConfirming] = useState(false)

  const floors = floorsMode === 'fixed' ? clampInt(floorsText, MIN_FLOORS, MAX_FLOORS, 10) : undefined
  const branchMax = floors !== undefined ? maxBranchesFor(floors) : 13
  const branches = branchesMode === 'fixed' ? clampInt(branchesText, 0, branchMax, 0) : undefined

  const roll = (nextSeed: string) => {
    const s = nextSeed.trim() || randomSeed()
    setSeed(s)
    setResult(generateArchitecture({ seed: s, difficulty, floors, branches }))
  }
  const invalidate = <T,>(set: (v: T) => void) => (v: T) => {
    set(v)
    setResult(null)
  }

  const apply = () => {
    if (!result) return
    if (!applyGeneratedArchitecture(result, { replace: true })) {
      toast.error('Nie udało się zastosować architektury')
      return
    }
    useNetEditorStore.getState().selectFloor(null)
    toast.success('Wygenerowano architekturę', { description: `Seed: ${result.seed} (ten sam seed odtworzy wynik)` })
    onClose()
  }

  const existing = hasArchitecture(scene)
  const impact = useMemo(() => {
    const total = { floors: 0, contents: 0, devices: 0, encounterEntries: 0 }
    for (const root of buildTree(scene.net).roots) {
      const i = deleteImpact(scene, root, 'subtree')
      total.floors += i.floors
      total.contents += i.contents
      total.devices += i.devices
      total.encounterEntries += i.encounterEntries
    }
    return total
  }, [scene])

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 py-1">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            roll(seed)
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs font-medium text-muted-foreground">Poziom trudności</span>
            <select
              aria-label="Poziom trudności generatora"
              value={difficulty}
              onChange={(e) => invalidate(setDifficulty)(e.target.value as Difficulty)}
              className={selectClass}
            >
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d} className="bg-background text-foreground">
                  {DIFFICULTY_LABELS[d]} (PT {DIFFICULTY_DV[d]})
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ModeField
              label="Piętra"
              rollLabel="Rzut 3k6"
              mode={floorsMode}
              onMode={invalidate(setFloorsMode)}
              value={floorsText}
              onValue={invalidate(setFloorsText)}
              min={MIN_FLOORS}
              max={MAX_FLOORS}
            />
            <ModeField
              label="Odgałęzienia"
              rollLabel="Rzut 1k10"
              mode={branchesMode}
              onMode={invalidate(setBranchesMode)}
              value={branchesText}
              onValue={invalidate(setBranchesText)}
              min={0}
              max={branchMax}
            />
          </div>
          <div className="flex flex-col gap-1 text-sm">
            <label htmlFor="generate-seed" className="text-xs font-medium text-muted-foreground">
              Seed
            </label>
            <div className="flex gap-2">
              <Input
                id="generate-seed"
                value={seed}
                onChange={(e) => invalidate(setSeed)(e.target.value)}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="min-w-0 flex-1 font-mono pointer-coarse:h-11"
              />
              <Button
                type="button"
                variant="outline"
                className="pointer-coarse:h-11"
                onClick={() => {
                  setSeed(randomSeed())
                  setResult(null)
                }}
              >
                <RefreshCw data-icon="inline-start" />
                Nowy
              </Button>
            </div>
          </div>
          <Button type="submit" className="pointer-coarse:h-11">
            <Dices data-icon="inline-start" />
            Losuj
          </Button>
        </form>
        {result ? (
          <Preview result={result} />
        ) : (
          <p className="text-sm text-muted-foreground">Ustaw parametry i wybierz „Losuj”, aby zobaczyć podgląd.</p>
        )}
        <p className="text-xs text-muted-foreground">
          Krok 3: dopasuj Architekturę do świata — nazwij pliki i węzły, dodaj Demona, jeśli węzły obsługują systemy
          obronne (w razie wątpliwości: Diablik).
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
        <Button variant="outline" className="pointer-coarse:h-11" onClick={onClose}>
          Anuluj
        </Button>
        <Button
          className="pointer-coarse:h-11"
          disabled={!result}
          onClick={() => (existing ? setConfirming(true) : apply())}
        >
          Zastosuj
        </Button>
      </div>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Zastąpić obecną architekturę ({impact.floors} {pluralPl(impact.floors, 'piętro', 'piętra', 'pięter')})?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Zostanie usunięte {impact.contents}{' '}
              {pluralPl(impact.contents, 'element zawartości', 'elementy zawartości', 'elementów zawartości')}, a także{' '}
              {impact.encounterEntries} {pluralPl(impact.encounterEntries, 'wpis w walce', 'wpisy w walce', 'wpisów w walce')}{' '}
              i {impact.devices} {pluralPl(impact.devices, 'powiązanie urządzenia', 'powiązania urządzeń', 'powiązań urządzeń')}{' '}
              wskazujących na stare piętra. Można to cofnąć (Ctrl+Z).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="pointer-coarse:h-11">Anuluj</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="pointer-coarse:h-11"
              onClick={() => {
                setConfirming(false)
                apply()
              }}
            >
              Zastąp
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** „Generuj…”: rolls an Architecture with the rulebook tables, previews it and applies it. */
export function GenerateDialog({ scene }: { scene: Scene }) {
  const open = useNetEditorStore((s) => s.generateOpen)
  const setOpen = useNetEditorStore((s) => s.setGenerateOpen)
  const isMd = useMediaQuery('(min-width: 768px)')
  const close = () => setOpen(false)
  const title = 'Generator architektury'
  const description = 'Losowanie według tabel z podręcznika (s. 210–211).'

  if (isMd) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {open && <GenerateForm scene={scene} onClose={close} />}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="bottom" className="max-h-[92dvh] gap-2 p-4 data-[side=bottom]:h-[92dvh]">
        <SheetHeader className="p-0">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        {open && <GenerateForm scene={scene} onClose={close} />}
      </SheetContent>
    </Sheet>
  )
}
