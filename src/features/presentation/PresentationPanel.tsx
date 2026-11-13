import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, MonitorPlay, Trash2 } from 'lucide-react'
import { flattenElements } from '@/model'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { useProjectStore } from '@/store/projectStore'
import { CheckField, SelectField, Section } from '../map/panels/fields'
import {
  clearFogRegions,
  setFogEnabled,
  setLineOfSight,
  setSightTokenIds,
} from './fogActions'
import type { PresenceView } from './messages'
import { lastSeenLabel, playersOf, usePresenceStore, type PeerState } from './presenceStore'
import { usePresentationStore } from './presentationStore'
import { NetworkSection } from './NetworkSection'
import { useRelayStore } from './relayStore'
import { playerUrl } from './route'

const VIEW_LABELS: Record<PresenceView, string> = { map: 'Mapa', net: 'Sieć', combat: 'Walka' }

function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

function PlayerRow({ peer, now }: { peer: PeerState; now: number }) {
  return (
    <li className="flex min-h-11 items-center gap-2 border px-2 py-1.5">
      <span className="size-3.5 shrink-0 border border-foreground/40" style={{ backgroundColor: peer.color }} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate font-medium">{peer.name}</span>
      <span className="text-xs text-muted-foreground">
        {VIEW_LABELS[peer.view]} · {lastSeenLabel(now - peer.lastSeen)}
      </span>
    </li>
  )
}

function PresentationBody() {
  const project = useProjectStore((s) => s.project)
  const scene = project?.scenes.find((s) => s.id === project.activeSceneId)
  const peers = usePresenceStore((s) => s.peers)
  const frozen = usePresentationStore((s) => s.frozen)
  const presented = usePresentationStore((s) => s.presentedSceneId)
  const now = useNow()
  const players = useMemo(() => playersOf(peers), [peers])
  const playerTokens = useMemo(
    () =>
      scene
        ? flattenElements(scene.map).flatMap(({ el }) =>
            el.type === 'token' && el.side === 'player' ? [{ id: el.id, label: el.label || 'Token' }] : [],
          )
        : [],
    [scene],
  )
  if (!project || !scene) return null
  const fog = scene.reveal.fog
  const regions = fog.reveals.length + fog.hides.length
  const counted = fog.sightTokenIds

  const toggleToken = (id: string, on: boolean) => {
    const base = counted ?? playerTokens.map((t) => t.id)
    setSightTokenIds(on ? [...base, id] : base.filter((x) => x !== id))
  }

  return (
    <div className="flex flex-col gap-5 px-4 pb-6">
      <Section title="Okno graczy">
        <Button className="h-11 w-full justify-start gap-2 px-3 text-base" onClick={() => window.open(playerUrl(), '_blank')}>
          <ExternalLink data-icon="inline-start" /> Otwórz okno graczy
        </Button>
        <p className="text-xs break-all text-muted-foreground">{playerUrl()}</p>
      </Section>

      <NetworkSection />

      <Section title={`Połączeni gracze (${players.length})`}>
        {players.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nikt się jeszcze nie połączył.</p>
        ) : (
          <ul className="flex flex-col gap-1" data-testid="connected-players">
            {players.map((p) => (
              <PlayerRow key={p.id} peer={p} now={now} />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Co widzą gracze">
        <CheckField label="Mgła wojny" checked={fog.enabled} onChange={(on) => setFogEnabled(on)} />
        <CheckField label="Linia wzroku graczy" checked={fog.lineOfSight} onChange={(on) => setLineOfSight(on)} />
        <CheckField
          label="Zamroź widok graczy"
          checked={frozen}
          onChange={(on) => usePresentationStore.getState().setFrozen(on)}
        />
        {playerTokens.length > 0 && (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-medium">Tokeny liczone do widoczności</legend>
            <CheckField
              label="Wszystkie tokeny graczy"
              checked={counted === null}
              onChange={(on) => setSightTokenIds(on ? null : playerTokens.map((t) => t.id))}
            />
            {counted !== null &&
              playerTokens.map((t) => {
                const checked = counted.includes(t.id)
                return (
                  <CheckField
                    key={t.id}
                    label={t.label}
                    checked={checked}
                    disabled={checked && counted.length === 1}
                    onChange={(on) => toggleToken(t.id, on)}
                  />
                )
              })}
          </fieldset>
        )}
        <Button
          variant="outline"
          className="h-auto min-h-11 w-full justify-start gap-2 px-3 py-2 text-left text-base whitespace-normal"
          disabled={regions === 0}
          onClick={() => clearFogRegions()}
        >
          <Trash2 data-icon="inline-start" /> Wyczyść odsłonięcia i zasłonięcia
        </Button>
      </Section>

      {project.scenes.length > 1 && (
        <Section title="Scena prezentowana">
          <SelectField
            label="Scena pokazywana graczom"
            value={presented && project.scenes.some((s) => s.id === presented) ? presented : ''}
            options={[{ value: '', label: 'Aktywna scena' }, ...project.scenes.map((s) => ({ value: s.id, label: s.name }))]}
            onChange={(id) => usePresentationStore.getState().setPresentedSceneId(id === '' ? null : id)}
          />
        </Section>
      )}
    </div>
  )
}

const headerTextButton =
  'h-8 pointer-coarse:h-11 gap-1.5 px-3 font-heading text-base tracking-wide uppercase text-primary-foreground hover:bg-black/20 hover:text-primary-foreground aria-expanded:bg-black/20 aria-expanded:text-primary-foreground focus-visible:border-transparent focus-visible:ring-primary-foreground/60'

/** Header button „Prezentacja” and its sheet (window, connected players, fog / sight / freeze). */
export function PresentationButton() {
  const open = usePresentationStore((s) => s.panelOpen)
  const connected = usePresenceStore((s) => playersOf(s.peers).length)
  const frozen = usePresentationStore((s) => s.frozen)
  const relayOpen = useRelayStore((s) => s.status === 'open')
  return (
    <>
      <Button
        variant="ghost"
        className={headerTextButton}
        aria-label="Prezentacja"
        aria-expanded={open}
        title="Prezentacja: okno graczy, mgła, widoczność"
        onClick={() => usePresentationStore.getState().setPanelOpen(true)}
      >
        <MonitorPlay data-icon="inline-start" />
        <span
          className={cn('size-2.5 shrink-0 rounded-full border border-primary-foreground/70', relayOpen ? 'bg-green-400' : 'bg-primary-foreground/30')}
          role="img"
          aria-label={relayOpen ? 'Serwer sieciowy: połączono' : 'Tylko lokalnie'}
        />
        <span className="max-md:sr-only">Prezentacja</span>
        {(connected > 0 || frozen) && (
          <span className="border border-primary-foreground/70 px-1 text-xs tabular-nums" aria-label={`Połączeni gracze: ${connected}`}>
            {frozen ? 'II' : connected}
          </span>
        )}
      </Button>
      <Sheet open={open} onOpenChange={(o) => usePresentationStore.getState().setPanelOpen(o)}>
        <SheetContent side="right" className="w-[min(24rem,100vw)] overflow-y-auto p-0 sm:max-w-sm">
          <SheetHeader className="bg-primary text-primary-foreground">
            <SheetTitle className="font-heading text-xl tracking-wide text-primary-foreground uppercase">Prezentacja</SheetTitle>
            <SheetDescription className="sr-only">Okno graczy, połączeni gracze, mgła wojny i widoczność</SheetDescription>
          </SheetHeader>
          <PresentationBody />
        </SheetContent>
      </Sheet>
    </>
  )
}
