import { useMemo } from 'react'
import { Cpu } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useViewStore } from '@/store/viewStore'
import type { AccessPointElement, MapElement, NetArchitecture, TacticalMap } from '@/model'
import { linkDevices } from '../../links/linkActions'
import { showNodeInNet } from '../../links/linkNav'
import { controlNodeLabel, controlNodes, tokenName, tokensInRange } from '../../links/links'
import { useLiveMap } from '../sight/useSight'
import { SelectField, Section } from './fields'

const MIXED = '__mixed'

/**
 * „Węzeł kontrolny” of the selected devices (one select for all of them: one undo step), with a
 * jump to the node in the Sieć tab. Without any control node in the NET it points the GM there.
 */
export function DeviceLinkFields({ els, net }: { els: readonly MapElement[]; net: NetArchitecture }) {
  const devices = useMemo(() => els.flatMap((e) => (e.type === 'device' ? [e] : [])), [els])
  const nodes = useMemo(() => controlNodes(net), [net])
  if (devices.length === 0) return null

  if (nodes.length === 0) {
    return (
      <Section title="Sieć">
        <p className="text-sm text-muted-foreground">Brak węzłów kontrolnych w Sieci</p>
        <Button
          variant="secondary"
          className="h-8 pointer-coarse:h-11"
          onClick={() => useViewStore.getState().setView('siec')}
        >
          Przejdź do Sieci
        </Button>
      </Section>
    )
  }

  const first = devices[0].nodeRef?.contentId ?? ''
  const same = devices.every((d) => (d.nodeRef?.contentId ?? '') === first)
  const ref = same && first ? devices[0].nodeRef : null
  return (
    <Section title="Sieć">
      <SelectField
        label="Węzeł kontrolny"
        value={same ? first : MIXED}
        options={[
          ...(same ? [] : [{ value: MIXED, label: 'Różne' }]),
          { value: '', label: 'Brak' },
          ...nodes.map((n) => ({ value: n.contentId, label: controlNodeLabel(n) })),
        ]}
        onChange={(contentId) => {
          if (contentId === MIXED) return
          const ids = devices.map((d) => d.id)
          const node = nodes.find((n) => n.contentId === contentId)
          linkDevices(ids, node ? { floorId: node.floorId, contentId: node.contentId } : null)
        }}
      />
      {ref && (
        <Button
          variant="secondary"
          className="h-8 pointer-coarse:h-11"
          onClick={() => showNodeInNet(ref.floorId, ref.contentId)}
        >
          <Cpu data-icon="inline-start" />
          Przejdź do węzła
        </Button>
      )}
    </Section>
  )
}

/** „W zasięgu: …”: tokens within reach of the access point, live while a token is dragged. */
export function AccessPointRangeFields({ el, map }: { el: AccessPointElement; map: TacticalMap }) {
  const live = useLiveMap(map)
  const tokens = useMemo(() => tokensInRange(live, el.id), [live, el.id])
  return (
    <Section title="Zasięg">
      <p className="text-sm" data-testid="ap-in-range">
        {tokens.length === 0 ? (
          <span className="text-muted-foreground">Nikt w zasięgu</span>
        ) : (
          <>W zasięgu: {tokens.map((t) => tokenName(t.el)).join(', ')}</>
        )}
      </p>
    </Section>
  )
}
