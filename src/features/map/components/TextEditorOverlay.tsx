import { useEffect, useRef, useState, type RefObject } from 'react'
import type Konva from 'konva'
import { commitTextEdit } from '../drawingCommands'
import { useEditorStore, type TextEdit } from '../editorStore'
import { TEXT_LINE_HEIGHT, viewScale, worldToScreen } from '../geometry'
import { currentView } from '../imageImport'
import { FONT_FAMILY } from './ElementNode'

/** Fonts below this size are unreadable; the textarea never gets smaller (px). */
const MIN_FONT_PX = 10

interface EditorProps {
  edit: TextEdit
  elementsLayerRef: RefObject<Konva.Layer | null>
}

function TextEditor({ edit, elementsLayerRef }: EditorProps) {
  const [value, setValue] = useState(edit.text)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const done = useRef(false)
  // re-render when the view changes so the overlay follows pan / zoom
  useEditorStore((s) => s.views)
  const view = currentView()

  useEffect(() => {
    const area = areaRef.current
    area?.focus()
    area?.setSelectionRange(area.value.length, area.value.length)
  }, [])

  // hide the canvas copy of an element that is being edited
  useEffect(() => {
    const id = edit.elementId
    const layer = elementsLayerRef.current
    if (!id || !layer) return
    const node = layer.findOne(`#${id}`)
    node?.visible(false)
    layer.batchDraw()
    return () => {
      node?.visible(true)
      layer.batchDraw()
    }
  }, [edit.elementId, elementsLayerRef])

  if (!view) return null
  const scale = viewScale(view)
  const pos = worldToScreen(view, edit.at)
  const fontPx = Math.max(edit.fontSize * scale, MIN_FONT_PX)
  const lines = value.split('\n')
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 0)

  const close = (commit: boolean) => {
    if (done.current) return
    done.current = true
    useEditorStore.getState().setTextEdit(null)
    if (commit) commitTextEdit(edit, value)
  }

  return (
    <textarea
      ref={areaRef}
      data-map-ui
      aria-label="Tekst na mapie"
      value={value}
      rows={lines.length}
      cols={Math.max(longest + 1, 3)}
      wrap="off"
      spellCheck={false}
      maxLength={2000}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => close(true)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          close(false)
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          close(true)
        }
      }}
      className="absolute z-10 m-0 resize-none overflow-hidden border-0 bg-transparent p-0 whitespace-pre outline-1 outline-ring"
      style={{
        left: pos.x,
        top: pos.y,
        fontSize: fontPx,
        lineHeight: TEXT_LINE_HEIGHT,
        fontFamily: FONT_FAMILY,
        color: edit.color,
        transform: edit.rotation ? `rotate(${edit.rotation}deg)` : undefined,
        transformOrigin: '0 0',
        fieldSizing: 'content',
        minWidth: '2ch',
      }}
    />
  )
}

/** In-canvas text editor (HTML textarea over the stage) for a new or an existing text element. */
export function TextEditorOverlay({ elementsLayerRef }: { elementsLayerRef: RefObject<Konva.Layer | null> }) {
  const edit = useEditorStore((s) => s.textEdit)
  if (!edit) return null
  const key = `${edit.elementId ?? 'new'}:${edit.at.x}:${edit.at.y}`
  return <TextEditor key={key} edit={edit} elementsLayerRef={elementsLayerRef} />
}
