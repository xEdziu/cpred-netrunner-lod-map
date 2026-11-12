import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { flattenElements } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { useEditorStore } from '../map/editorStore'
import { buildRows } from './encounter'
import { DamageForm } from './DamageForm'

/** Damage / healing of one token, opened from the map's context menu. */
export function DamageDialog() {
  const targetId = useEditorStore((s) => s.damageTargetId)
  const setTargetId = useEditorStore((s) => s.setDamageTargetId)
  const project = useProjectStore((s) => s.project)
  const scene = project?.scenes.find((sc) => sc.id === project.activeSceneId)

  const info = (() => {
    if (!targetId || !scene) return null
    for (const { el } of flattenElements(scene.map)) {
      if (el.type === 'token' && el.id === targetId) return { label: el.label || 'Token', hp: el.hp }
    }
    const row = project && buildRows(project, scene).find((r) => r.entry.id === targetId)
    return row && row.hp ? { label: row.label, hp: row.hp } : null
  })()

  const open = targetId !== null && info !== null
  return (
    <Dialog open={open} onOpenChange={(o) => !o && setTargetId(null)}>
      <DialogContent className="sm:max-w-xs">
        <DialogHeader>
          <DialogTitle>Obrażenia / Leczenie</DialogTitle>
          <DialogDescription>
            {info ? `${info.label}: HP ${info.hp.current}/${info.hp.max}` : ''}
          </DialogDescription>
        </DialogHeader>
        {targetId && <DamageForm targetId={targetId} onDone={() => setTargetId(null)} />}
      </DialogContent>
    </Dialog>
  )
}
