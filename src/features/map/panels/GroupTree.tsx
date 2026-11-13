import { useState } from 'react'
import { ChevronDown, ChevronRight, Group, Lock, LockOpen, Ungroup } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { MAP_ELEMENT_TYPE_LABELS, countLeaves, isContainer } from '@/model'
import type { ContainerElement, Layer, MapElement } from '@/model'
import { COMPOUND_OP_ICONS } from '../boolean/opIcons'
import { useEditorStore } from '../editorStore'
import { groupDisplayName } from '../groupLabel'
import { renameGroup, setLocked, ungroupElements } from '../mapActions'
import { useProjectStore } from '@/store/projectStore'
import { validScope } from '../selection'
import { pluralPl } from './numberInput'

const ICON_BTN = 'size-7 pointer-coarse:size-11'
const INDENT_PX = 14

/** Short description of a leaf element for the tree („Żeton: Bandyta 1”). */
function leafLabel(el: MapElement): string {
  const base = MAP_ELEMENT_TYPE_LABELS[el.type]
  let extra = ''
  if (el.type === 'token' || el.type === 'area' || el.type === 'device' || el.type === 'accessPoint') extra = el.label
  else if (el.type === 'text') extra = el.text.split('\n')[0].slice(0, 24)
  return extra.trim() ? `${base}: ${extra.trim()}` : base
}

function GroupNameInput({ group, onDone }: { group: ContainerElement; onDone: () => void }) {
  const [text, setText] = useState(group.name)
  const commit = () => {
    if (text.trim() !== group.name) renameGroup(group.id, text)
    onDone()
  }
  return (
    <Input
      autoFocus
      aria-label="Nazwa grupy"
      className="h-7 pointer-coarse:h-11"
      maxLength={60}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          onDone()
        }
      }}
    />
  )
}

interface NodeProps {
  el: MapElement
  /** Ids of the ancestor groups. */
  path: readonly string[]
  layer: Layer
  expanded: ReadonlySet<string>
  toggle: (id: string) => void
}

/** Selects an element from the tree: enters its group(s) so it is selectable on the canvas. */
function selectInTree(layer: Layer, path: readonly string[], id: string): void {
  const editor = useEditorStore.getState()
  const project = useProjectStore.getState().project
  const map = project?.scenes.find((s) => s.id === project.activeSceneId)?.map
  const scope = map ? validScope(map, path) : []
  // locked / hidden groups cannot be entered: select at the deepest enterable level instead
  editor.setActiveLayerId(layer.id)
  editor.setGroupScope(scope)
  editor.setSelectedIds(scope.length === path.length ? [id] : [])
}

function TreeNode({ el, path, layer, expanded, toggle }: NodeProps) {
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const renamingId = useEditorStore((s) => s.renamingGroupId)
  const setRenamingId = useEditorStore((s) => s.setRenamingGroupId)
  const selected = selectedIds.includes(el.id)
  const pad = { paddingLeft: `${8 + path.length * INDENT_PX}px` }
  const rowClass = cn(
    'flex min-h-8 items-center gap-1 pr-2 text-sm pointer-coarse:min-h-11',
    selected ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
  )

  if (!isContainer(el)) {
    return (
      <li>
        <button
          type="button"
          className={cn(rowClass, 'w-full text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50')}
          style={{ paddingLeft: `${8 + path.length * INDENT_PX + 22}px` }}
          aria-pressed={selected}
          onClick={() => selectInTree(layer, path, el.id)}
        >
          <span className={cn('truncate', el.locked && 'text-muted-foreground')}>{leafLabel(el)}</span>
        </button>
      </li>
    )
  }

  const open = expanded.has(el.id)
  const leaves = countLeaves(el.children)
  const name = groupDisplayName(el.name)
  const compound = el.type === 'compound'
  const KindIcon = el.type === 'compound' ? COMPOUND_OP_ICONS[el.op] : Group
  const noun = compound ? 'kształt' : 'grupę'
  return (
    <li>
      <div className={rowClass} style={pad}>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={open ? `Zwiń ${noun} ${name}` : `Rozwiń ${noun} ${name}`}
          aria-expanded={open}
          onClick={() => toggle(el.id)}
        >
          {open ? <ChevronDown /> : <ChevronRight />}
        </Button>
        <KindIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        {renamingId === el.id ? (
          <GroupNameInput group={el} onDone={() => setRenamingId(null)} />
        ) : (
          <button
            type="button"
            className="min-h-8 min-w-0 flex-1 truncate text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11"
            aria-pressed={selected}
            title="Kliknij, aby zaznaczyć; dwukrotnie, aby zmienić nazwę"
            onClick={() => selectInTree(layer, path, el.id)}
            onDoubleClick={() => setRenamingId(el.id)}
          >
            <span className={cn(!el.name.trim() && 'text-muted-foreground italic')}>{name}</span>
            <span className="ml-2 text-xs text-muted-foreground tabular-nums">
              {leaves} {pluralPl(leaves, 'element', 'elementy', 'elementów')}
            </span>
          </button>
        )}
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={el.locked ? `Odblokuj ${noun} ${name}` : `Zablokuj ${noun} ${name}`}
          aria-pressed={el.locked}
          title={el.locked ? `Odblokuj ${noun}` : `Zablokuj ${noun}`}
          onClick={() => setLocked([el.id], !el.locked)}
        >
          {el.locked ? <Lock /> : <LockOpen />}
        </Button>
        <Button
          variant="ghost"
          className={ICON_BTN}
          aria-label={`${compound ? 'Rozłącz' : 'Rozgrupuj'} ${name}`}
          title={compound ? 'Rozłącz' : 'Rozgrupuj'}
          disabled={el.locked || layer.locked}
          onClick={() => {
            const freed = ungroupElements([el.id])
            if (freed.length > 0) useEditorStore.getState().setSelectedIds(freed)
          }}
        >
          <Ungroup />
        </Button>
      </div>
      {open && (
        <ul aria-label={`${compound ? 'Zawartość kształtu' : 'Zawartość grupy'} ${name}`}>
          {[...el.children].reverse().map((child) => (
            <TreeNode
              key={child.id}
              el={child}
              path={[...path, el.id]}
              layer={layer}
              expanded={expanded}
              toggle={toggle}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Groups of a layer as a collapsible tree (top = front); loose elements are not listed. */
export function GroupTree({ layer }: { layer: Layer }) {
  const scope = useEditorStore((s) => s.groupScope)
  const [manual, setManual] = useState<ReadonlySet<string>>(new Set())
  const groups = layer.elements.filter(isContainer)
  if (groups.length === 0) return null
  // the groups being edited stay open
  const expanded = new Set([...manual, ...scope])
  const toggle = (id: string) =>
    setManual((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  return (
    <ul aria-label={`Grupy warstwy ${layer.name}`} className="-mx-3 border-t border-border">
      {[...groups].reverse().map((g) => (
        <TreeNode key={g.id} el={g} path={[]} layer={layer} expanded={expanded} toggle={toggle} />
      ))}
    </ul>
  )
}
