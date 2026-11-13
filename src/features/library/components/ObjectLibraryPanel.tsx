import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Ellipsis, Pencil, Search, Shapes, Trash2, Upload, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { ImportConflictDialog } from '@/components/app/ImportConflictDialog'
import { ImportErrorDialog } from '@/components/app/ImportErrorDialog'
import { ContextMenuHost, useLongPress, type MenuItem, type MenuPosition } from '@/components/context-menu'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { downloadTextFile } from '@/lib/download'
import type { ConflictResolution } from '@/lib/importMerge'
import { cn } from '@/lib/utils'
import { DEFAULT_MAP_BACKGROUND, MAX_IMPORT_BYTES, OBJECT_LIBRARY_FILE_NAME } from '@/model'
import type { LibraryObject } from '@/model'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useObjectLibraryStore } from '@/store/objectLibraryStore'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../../map/editorStore'
import {
  DEFAULT_OBJECT_FILTER,
  allObjectTags,
  describeObjectImportSummary,
  filterObjects,
  formatObjectSize,
  parseObjectLibraryText,
  planObjectImport,
  type ObjectFilter,
} from '../objectLogic'
import { insertObject } from '../objectCommands'
import { OBJECT_DRAG_TYPE } from '../useObjectDrop'
import { DeleteObjectDialog, EditObjectDialog } from './ObjectDialogs'

interface OpenMenu {
  object: LibraryObject
  position: MenuPosition
  ignoreSelectMs: number
}

const TOUCH_GUARD_MS = 350
const EMPTY_TEXT =
  'Biblioteka jest pusta. Zaznacz obiekty na mapie i wybierz »Dodaj do biblioteki…« z menu kontekstowego.'

/** „Biblioteka”: the GM's global objects; click / drag inserts them into the active scene. */
export function ObjectLibraryPanel() {
  const objects = useObjectLibraryStore((s) => s.objects)
  const status = useObjectLibraryStore((s) => s.status)
  const loadError = useObjectLibraryStore((s) => s.loadError)
  const invalid = useObjectLibraryStore((s) => s.invalid)
  const hasProject = useProjectStore((s) => s.project !== null)
  const isLg = useMediaQuery('(min-width: 1024px)')
  const finePointer = useMediaQuery('(pointer: fine)')

  const [filter, setFilter] = useState<ObjectFilter>(DEFAULT_OBJECT_FILTER)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const [editing, setEditing] = useState<LibraryObject | null>(null)
  const [deleting, setDeleting] = useState<LibraryObject | null>(null)
  const [importErrors, setImportErrors] = useState<string[] | null>(null)
  const [pendingImport, setPendingImport] = useState<LibraryObject[] | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void useObjectLibraryStore.getState().load()
  }, [])

  const visible = useMemo(() => filterObjects(objects, filter), [objects, filter])
  const tags = useMemo(() => allObjectTags(objects), [objects])
  const filtered = filter.query.trim() !== '' || filter.tags.length > 0

  /* ---------------------------------------------------------------- actions */

  const insert = (object: LibraryObject) => {
    const ids = insertObject(object)
    // below lg the panel is a sheet covering the map: get out of the way
    if (ids.length > 0 && !isLg) useEditorStore.getState().setPanelOpen(false)
  }

  const openMenu = (object: LibraryObject, position: MenuPosition, viaTouch = false) => {
    setMenu({ object, position, ignoreSelectMs: viaTouch ? TOUCH_GUARD_MS : 0 })
  }

  useLongPress(listRef, {
    onLongPress: (point) => {
      const el = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[data-object-id]')
      const object = objects.find((o) => o.id === el?.dataset.objectId)
      if (object) openMenu(object, { x: point.x, y: point.y }, true)
    },
  })

  const menuItems = (object: LibraryObject): MenuItem[] => [
    { id: 'insert', label: 'Wstaw', icon: Plus, disabled: !hasProject, onSelect: () => insert(object) },
    { id: 'edit', label: 'Zmień nazwę / tagi…', icon: Pencil, onSelect: () => setEditing(object) },
    { type: 'separator' },
    { id: 'delete', label: 'Usuń…', icon: Trash2, destructive: true, onSelect: () => setDeleting(object) },
  ]

  const exportObjects = (onlyFiltered: boolean) => {
    const ids = onlyFiltered ? visible.map((o) => o.id) : undefined
    downloadTextFile(useObjectLibraryStore.getState().exportObjects(ids), OBJECT_LIBRARY_FILE_NAME)
    toast.success(`Wyeksportowano obiekty: ${ids ? ids.length : objects.length}`)
  }

  const finishImport = async (incoming: readonly LibraryObject[], resolution: ConflictResolution) => {
    const summary = await useObjectLibraryStore.getState().importObjects(incoming, resolution)
    if (summary) toast.success(describeObjectImportSummary(summary))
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
    const parsed = parseObjectLibraryText(text)
    if (!parsed.ok) {
      setImportErrors(parsed.errors)
      return
    }
    const plan = planObjectImport(useObjectLibraryStore.getState().objects, parsed.objects)
    if (plan.conflicts.length > 0) setPendingImport(parsed.objects)
    else await finishImport(parsed.objects, 'skip')
  }

  const toggleTag = (tag: string) =>
    setFilter((f) => ({ ...f, tags: f.tags.includes(tag) ? f.tags.filter((t) => t !== tag) : [...f.tags, tag] }))

  /* ---------------------------------------------------------------- render */

  if (status === 'loading') {
    return (
      <p role="status" className="px-3 py-6 text-sm text-muted-foreground">
        Wczytywanie biblioteki…
      </p>
    )
  }
  if (status === 'error') {
    return (
      <div className="flex flex-col items-start gap-3 px-3 py-6">
        <p className="font-heading text-lg tracking-wide uppercase">Nie można otworzyć biblioteki</p>
        <p className="text-sm text-muted-foreground">{loadError}</p>
        <Button className="h-8 pointer-coarse:h-11" onClick={() => void useObjectLibraryStore.getState().load()}>
          Spróbuj ponownie
        </Button>
      </div>
    )
  }

  const conflicts = pendingImport ? planObjectImport(objects, pendingImport).conflicts : null

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="object-library">
      <div className="flex flex-col gap-2 border-b bg-card p-2">
        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Szukaj obiektów"
              placeholder="Szukaj: nazwa, tag"
              value={filter.query}
              onChange={(e) => setFilter({ ...filter, query: e.target.value })}
              className="pl-8 pointer-coarse:h-11"
            />
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="Importuj obiekty z pliku"
            title="Importuj…"
            className="pointer-coarse:size-11"
            onClick={() => fileInput.current?.click()}
          >
            <Upload aria-hidden="true" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Eksportuj obiekty"
                title="Eksportuj…"
                disabled={objects.length === 0}
                className="pointer-coarse:size-11"
              >
                <Download aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              <DropdownMenuItem className="pointer-coarse:min-h-11" onSelect={() => exportObjects(false)}>
                <Download /> Eksportuj wszystkie
              </DropdownMenuItem>
              <DropdownMenuItem
                className="pointer-coarse:min-h-11"
                disabled={visible.length === 0 || !filtered}
                onSelect={() => exportObjects(true)}
              >
                <Download /> Eksportuj tylko widoczne w filtrze
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {tags.length > 0 && (
          <div role="group" aria-label="Filtr tagów" className="flex flex-wrap gap-1.5">
            {tags.map((tag) => {
              const active = filter.tags.includes(tag)
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleTag(tag)}
                  className={cn(
                    'h-7 shrink-0 border px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:px-3 pointer-coarse:text-sm',
                    active ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
                  )}
                >
                  {tag}
                </button>
              )
            })}
          </div>
        )}
        {invalid.length > 0 && (
          <p role="status" className="border-l-2 border-primary pl-2 text-xs">
            Pominięto uszkodzone obiekty w pamięci przeglądarki: {invalid.length}. Szczegóły w konsoli.
          </p>
        )}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
        {visible.length === 0 ? (
          <div className="flex flex-col items-start gap-3 px-3 py-6 text-sm text-muted-foreground">
            {objects.length === 0 ? (
              <p>{EMPTY_TEXT}</p>
            ) : (
              <>
                <p>Żaden obiekt nie pasuje do filtra.</p>
                <Button variant="outline" className="h-8 pointer-coarse:h-11" onClick={() => setFilter(DEFAULT_OBJECT_FILTER)}>
                  Wyczyść filtr
                </Button>
              </>
            )}
          </div>
        ) : (
          <ul
            aria-label="Obiekty biblioteki"
            onContextMenu={(e) => {
              const el = (e.target as Element).closest<HTMLElement>('[data-object-id]')
              const object = objects.find((o) => o.id === el?.dataset.objectId)
              if (!object) return
              e.preventDefault()
              openMenu(object, { x: e.clientX, y: e.clientY })
            }}
          >
            {visible.map((object) => (
              <ObjectRow
                key={object.id}
                object={object}
                draggable={finePointer && hasProject}
                disabled={!hasProject}
                onInsert={insert}
                onOpenMenu={openMenu}
              />
            ))}
          </ul>
        )}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        tabIndex={-1}
        aria-label="Plik z obiektami do zaimportowania"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void onFilePicked(file)
        }}
      />

      <ContextMenuHost
        position={menu?.position ?? null}
        items={menu ? menuItems(menu.object) : []}
        ignoreSelectMs={menu?.ignoreSelectMs}
        onClose={() => setMenu(null)}
        aria-label="Akcje obiektu"
      />
      <EditObjectDialog
        object={editing}
        onClose={() => setEditing(null)}
        onSave={(object, changes) => {
          setEditing(null)
          void useObjectLibraryStore.getState().update(object.id, changes)
        }}
      />
      <DeleteObjectDialog
        object={deleting}
        onCancel={() => setDeleting(null)}
        onConfirm={(object) => {
          setDeleting(null)
          void useObjectLibraryStore.getState().remove(object.id)
        }}
      />
      <ImportConflictDialog
        conflicts={conflicts}
        noun="objects"
        onCancel={() => setPendingImport(null)}
        onResolve={(resolution) => {
          const incoming = pendingImport
          setPendingImport(null)
          if (incoming) void finishImport(incoming, resolution)
        }}
      />
      <ImportErrorDialog
        errors={importErrors}
        description="Biblioteka obiektów pozostała bez zmian."
        onClose={() => setImportErrors(null)}
      />
    </div>
  )
}

function ObjectRow({
  object,
  draggable,
  disabled,
  onInsert,
  onOpenMenu,
}: {
  object: LibraryObject
  draggable: boolean
  disabled: boolean
  onInsert: (object: LibraryObject) => void
  onOpenMenu: (object: LibraryObject, at: MenuPosition) => void
}) {
  const menuButton = useRef<HTMLButtonElement>(null)
  const openFromButton = () => {
    const rect = menuButton.current?.getBoundingClientRect()
    if (rect) onOpenMenu(object, { x: rect.right - 8, y: rect.bottom })
  }
  return (
    <li
      data-object-id={object.id}
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData(OBJECT_DRAG_TYPE, object.id)
        e.dataTransfer.effectAllowed = 'copy'
      }}
      className="flex items-center border-b border-border"
    >
      <button
        type="button"
        disabled={disabled}
        title={disabled ? 'Otwórz projekt, aby wstawić obiekt' : `Wstaw: ${object.name}`}
        onClick={() => onInsert(object)}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-2.5 py-1.5 pr-1 pl-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 pointer-coarse:min-h-16"
      >
        <span
          className="flex size-12 shrink-0 items-center justify-center border pointer-coarse:size-14"
          style={{ backgroundColor: DEFAULT_MAP_BACKGROUND }}
        >
          {object.thumbnail ? (
            <img src={object.thumbnail.dataUrl} alt="" draggable={false} className="max-h-full max-w-full object-contain" />
          ) : (
            <Shapes className="size-5 text-white/60" aria-hidden="true" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{object.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {formatObjectSize(object.size)}
            {object.tags.length > 0 ? ` · ${object.tags.join(', ')}` : ''}
          </span>
        </span>
      </button>
      <button
        ref={menuButton}
        type="button"
        aria-label={`Akcje obiektu ${object.name}`}
        aria-haspopup="menu"
        onClick={openFromButton}
        className="flex size-9 shrink-0 items-center justify-center outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
      >
        <Ellipsis className="size-4" aria-hidden="true" />
      </button>
    </li>
  )
}
