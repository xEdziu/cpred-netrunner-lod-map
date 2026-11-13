import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Copy,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { ImportConflictDialog } from '@/components/app/ImportConflictDialog'
import { ImportErrorDialog } from '@/components/app/ImportErrorDialog'
import { ContextMenuHost, useLongPress, type MenuItem, type MenuPosition } from '@/components/context-menu'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { downloadTextFile } from '@/lib/download'
import { cn } from '@/lib/utils'
import { MAX_IMPORT_BYTES } from '@/model'
import type { LibraryCard } from '@/model'
import { useCyberdeckStore } from '@/store/cyberdeckStore'
import {
  DEFAULT_FILTER,
  EXPORT_FILE_NAME,
  FILTER_OPTIONS,
  describeImportSummary,
  filterCards,
  parseCyberdeckText,
  planImport,
  planRestore,
  type CardFilter,
  type ConflictResolution,
  type RestorePlan,
} from '../cardLogic'
import { CardEditor } from './CardEditor'
import { CardTile } from './CardTile'
import { DeleteCardDialog, ImageLightbox, RestoreBookDialog } from './CyberdeckDialogs'

interface OpenMenu {
  card: LibraryCard
  position: MenuPosition
  ignoreSelectMs: number
}

const TOUCH_GUARD_MS = 350

export function CyberdeckView() {
  const cards = useCyberdeckStore((s) => s.cards)
  const status = useCyberdeckStore((s) => s.status)
  const loadError = useCyberdeckStore((s) => s.loadError)
  const invalid = useCyberdeckStore((s) => s.invalid)

  const [filter, setFilter] = useState<CardFilter>(DEFAULT_FILTER)
  const [editing, setEditing] = useState<LibraryCard | null | undefined>(undefined)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const [lightbox, setLightbox] = useState<LibraryCard | null>(null)
  const [deleting, setDeleting] = useState<LibraryCard | null>(null)
  const [restorePlan, setRestorePlan] = useState<RestorePlan | null>(null)
  const [importErrors, setImportErrors] = useState<string[] | null>(null)
  const [pendingImport, setPendingImport] = useState<LibraryCard[] | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void useCyberdeckStore.getState().load()
  }, [])

  const visible = useMemo(() => filterCards(cards, filter), [cards, filter])
  const hiddenCount = useMemo(() => cards.filter((c) => c.hidden).length, [cards])
  const filtered = filter.query.trim() !== '' || filter.type !== 'all'

  /* ---------------------------------------------------------------- menu */

  const openMenu = (card: LibraryCard, position: MenuPosition, viaTouch = false) => {
    setMenu({ card, position, ignoreSelectMs: viaTouch ? TOUCH_GUARD_MS : 0 })
  }

  useLongPress(gridRef, {
    onLongPress: (point) => {
      const el = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-card-id]')
      const card = cards.find((c) => c.id === el?.dataset.cardId)
      if (card) openMenu(card, { x: point.x, y: point.y }, true)
    },
  })

  const menuItems = (card: LibraryCard): MenuItem[] => [
    { id: 'edit', label: 'Edytuj', icon: Pencil, onSelect: () => setEditing(card) },
    {
      id: 'duplicate',
      label: 'Duplikuj',
      icon: Copy,
      onSelect: () => {
        void useCyberdeckStore.getState().duplicate(card.id).then((copy) => {
          if (copy) toast.success(`Utworzono kopię: ${copy.name}`)
        })
      },
    },
    {
      id: 'hide',
      label: card.hidden ? 'Pokaż' : 'Ukryj',
      icon: card.hidden ? Eye : EyeOff,
      onSelect: () => void useCyberdeckStore.getState().setHidden(card.id, !card.hidden),
    },
    { type: 'separator' },
    { id: 'delete', label: 'Usuń…', icon: Trash2, destructive: true, onSelect: () => setDeleting(card) },
  ]

  /* ---------------------------------------------------------------- toolbar actions */

  const exportCards = (onlyFiltered: boolean) => {
    const ids = onlyFiltered ? visible.map((c) => c.id) : undefined
    const text = useCyberdeckStore.getState().exportCards(ids)
    downloadTextFile(text, EXPORT_FILE_NAME)
    toast.success(`Wyeksportowano karty: ${ids ? ids.length : cards.length}`)
  }

  const askRestore = () => {
    const plan = planRestore(cards, new Date().toISOString())
    if (plan.missing.length + plan.edited.length === 0) {
      toast.info('Wszystkie karty z podręcznika są w oryginalnym stanie.')
      return
    }
    setRestorePlan(plan)
  }

  const finishImport = async (incoming: readonly LibraryCard[], resolution: ConflictResolution) => {
    const summary = await useCyberdeckStore.getState().importCards(incoming, resolution)
    if (summary) toast.success(describeImportSummary(summary))
  }

  const onFilePicked = async (file: File) => {
    if (file.size > MAX_IMPORT_BYTES) {
      setImportErrors([`Plik jest za duży (limit ${MAX_IMPORT_BYTES / 1024 / 1024} MB).`])
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      setImportErrors(['Nie udało się odczytać pliku.'])
      return
    }
    const parsed = parseCyberdeckText(text)
    if (!parsed.ok) {
      setImportErrors(parsed.errors)
      return
    }
    const plan = planImport(useCyberdeckStore.getState().cards, parsed.cards)
    if (plan.conflicts.length > 0) setPendingImport(parsed.cards)
    else await finishImport(parsed.cards, 'skip')
  }

  /* ---------------------------------------------------------------- render */

  if (status === 'loading') {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center font-heading text-xl tracking-wide uppercase" role="status">
        Wczytywanie kart…
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="font-heading text-xl tracking-wide uppercase">Nie można otworzyć biblioteki kart</p>
        <p className="max-w-md text-sm text-muted-foreground">{loadError}</p>
        <Button className="h-8 pointer-coarse:h-11" onClick={() => void useCyberdeckStore.getState().load()}>
          Spróbuj ponownie
        </Button>
      </div>
    )
  }

  const conflictCards = pendingImport
    ? planImport(cards, pendingImport).conflicts
    : null

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-2 border-b bg-card p-3">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Szukaj kart"
              placeholder="Szukaj: nazwa, podtyp, efekt"
              value={filter.query}
              onChange={(e) => setFilter({ ...filter, query: e.target.value })}
              className="pl-8 pointer-coarse:h-11"
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button className="h-8 pointer-coarse:h-11" onClick={() => setEditing(null)}>
              <Plus aria-hidden="true" />
              Nowa karta
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Więcej działań biblioteki" className="pointer-coarse:size-11">
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-60">
                <DropdownMenuItem className="pointer-coarse:min-h-11" onSelect={() => fileInput.current?.click()}>
                  <Upload /> Importuj karty…
                </DropdownMenuItem>
                <DropdownMenuItem className="pointer-coarse:min-h-11" onSelect={() => exportCards(false)}>
                  <Download /> Eksportuj wszystkie karty
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="pointer-coarse:min-h-11"
                  disabled={visible.length === 0}
                  onSelect={() => exportCards(true)}
                >
                  <Download /> Eksportuj tylko widoczne w filtrze
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="pointer-coarse:min-h-11" onSelect={askRestore}>
                  <RotateCcw /> Przywróć karty z podręcznika…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label="Typ karty" className="flex min-w-0 flex-wrap gap-1.5">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={filter.type === opt.value}
                onClick={() => setFilter({ ...filter, type: opt.value })}
                className={cn(
                  'h-8 shrink-0 border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11',
                  filter.type === opt.value ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={filter.showHidden}
            onClick={() => setFilter({ ...filter, showHidden: !filter.showHidden })}
            className={cn(
              'flex h-8 shrink-0 items-center gap-1.5 border px-3 sm:ml-auto text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11',
              filter.showHidden ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
            )}
          >
            {filter.showHidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
            Pokaż ukryte{hiddenCount > 0 ? ` (${hiddenCount})` : ''}
          </button>
        </div>
        {invalid.length > 0 && (
          <p role="status" className="border-l-2 border-primary pl-2 text-sm">
            Pominięto uszkodzone karty w pamięci przeglądarki: {invalid.length}. Szczegóły w konsoli.
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
        {visible.length === 0 ? (
          <EmptyState
            libraryEmpty={cards.length === 0}
            filtered={filtered || (!filter.showHidden && hiddenCount > 0)}
            onClear={() => setFilter({ ...DEFAULT_FILTER, showHidden: filter.showHidden })}
            onNew={() => setEditing(null)}
            onRestore={askRestore}
          />
        ) : (
          <div
            ref={gridRef}
            aria-label="Karty"
            onContextMenu={(e) => {
              const el = (e.target as Element).closest<HTMLElement>('[data-card-id]')
              const card = cards.find((c) => c.id === el?.dataset.cardId)
              if (!card) return
              e.preventDefault()
              openMenu(card, { x: e.clientX, y: e.clientY })
            }}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
          >
            {visible.map((card) => (
              <CardTile key={card.id} card={card} onOpenMenu={(c, at) => openMenu(c, at)} onOpenImage={setLightbox} />
            ))}
          </div>
        )}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        tabIndex={-1}
        aria-label="Plik z kartami do zaimportowania"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void onFilePicked(file)
        }}
      />

      <ContextMenuHost
        position={menu?.position ?? null}
        items={menu ? menuItems(menu.card) : []}
        ignoreSelectMs={menu?.ignoreSelectMs}
        onClose={() => setMenu(null)}
        aria-label="Akcje karty"
      />
      <CardEditor
        target={editing}
        onClose={() => setEditing(undefined)}
        onSave={(card) => useCyberdeckStore.getState().upsert(card)}
      />
      <ImageLightbox card={lightbox} onClose={() => setLightbox(null)} />
      <DeleteCardDialog
        card={deleting}
        onCancel={() => setDeleting(null)}
        onConfirm={(card) => {
          setDeleting(null)
          void useCyberdeckStore.getState().remove(card.id)
        }}
      />
      <RestoreBookDialog
        plan={restorePlan}
        onCancel={() => setRestorePlan(null)}
        onConfirm={() => {
          setRestorePlan(null)
          void useCyberdeckStore
            .getState()
            .restoreBookCards()
            .then((n) => n > 0 && toast.success(`Przywrócono karty z podręcznika: ${n}`))
        }}
      />
      <ImportConflictDialog
        conflicts={conflictCards}
        onCancel={() => setPendingImport(null)}
        onResolve={(resolution) => {
          const incoming = pendingImport
          setPendingImport(null)
          if (incoming) void finishImport(incoming, resolution)
        }}
      />
      <ImportErrorDialog
        errors={importErrors}
        description="Biblioteka kart pozostała bez zmian."
        onClose={() => setImportErrors(null)}
      />
    </div>
  )
}

function EmptyState({
  libraryEmpty,
  filtered,
  onClear,
  onNew,
  onRestore,
}: {
  libraryEmpty: boolean
  filtered: boolean
  onClear: () => void
  onNew: () => void
  onRestore: () => void
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-12 text-center">
      <p className="font-heading text-xl tracking-wide uppercase">
        {libraryEmpty ? 'Biblioteka jest pusta' : 'Brak pasujących kart'}
      </p>
      <p className="text-sm text-muted-foreground">
        {libraryEmpty
          ? 'Dodaj własną kartę albo przywróć karty z podręcznika.'
          : 'Zmień wyszukiwanie lub filtr. Ukryte karty pokaże przełącznik „Pokaż ukryte”.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {filtered && !libraryEmpty && (
          <Button variant="outline" className="h-8 pointer-coarse:h-11" onClick={onClear}>
            Wyczyść filtry
          </Button>
        )}
        {libraryEmpty && (
          <>
            <Button className="h-8 pointer-coarse:h-11" onClick={onNew}>
              <Plus aria-hidden="true" />
              Nowa karta
            </Button>
            <Button variant="outline" className="h-8 pointer-coarse:h-11" onClick={onRestore}>
              Przywróć karty z podręcznika…
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
