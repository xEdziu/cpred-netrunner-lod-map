import { lazy, Suspense, useState } from 'react'
import { Crosshair, Network, Swords, Map as MapIcon, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { TUTORIAL_PLAYER } from '../help/tutorials'
import { JoinScreen } from './JoinScreen'
import { loadProfile, saveProfile, type PlayerProfile } from './profile'
import type { PresenceView } from './messages'
import { PlayerCombat } from './PlayerCombat'
import { PlayerNet } from './PlayerNet'
import { linkNotice } from './linkMessages'
import { usePlayerConnection } from './usePlayerConnection'
import type { Transport } from './transport'

// Konva is heavy: the map stays in its own chunk.
const PlayerMapView = lazy(() => import('./PlayerMapView').then((m) => ({ default: m.PlayerMapView })))

const TABS: readonly { view: PresenceView; label: string; Icon: LucideIcon }[] = [
  { view: 'map', label: 'Mapa', Icon: MapIcon },
  { view: 'net', label: 'Sieć', Icon: Network },
  { view: 'combat', label: 'Walka', Icon: Swords },
]

interface SessionProps {
  profile: PlayerProfile
  makeTransport?: () => Transport | null
  onEditProfile: () => void
}

function Session({ profile, makeTransport, onEditProfile }: SessionProps) {
  const [tab, setTab] = useState<PresenceView>('map')
  const [laser, setLaser] = useState(false)
  const { state, frozen, unavailable, peer, getSender, link } = usePlayerConnection(profile, tab, makeTransport)
  const notice = link ? linkNotice(link) : null

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b bg-primary px-3 text-primary-foreground">
        <span className="font-heading text-base tracking-wide uppercase">Cyberpunk RED</span>
        <span className="ml-auto flex min-w-0 items-center gap-2 text-sm">
          {frozen && (
            <span className="border border-primary-foreground/60 px-1.5 py-0.5 text-xs" role="status">
              Widok wstrzymany przez MG
            </span>
          )}
          <button
            type="button"
            onClick={onEditProfile}
            aria-label={`Zmień imię i kolor (teraz: ${peer.name})`}
            title="Zmień imię i kolor"
            className="flex h-9 min-w-0 items-center gap-2 px-1.5 outline-none hover:bg-black/20 focus-visible:ring-2 focus-visible:ring-primary-foreground/70 pointer-coarse:h-11"
          >
            <span className="size-3 shrink-0 border border-primary-foreground/70" style={{ backgroundColor: peer.color }} aria-hidden="true" />
            <span className="max-w-32 truncate">{peer.name}</span>
          </button>
          <a
            href={TUTORIAL_PLAYER.href}
            target="_blank"
            rel="noopener noreferrer"
            title={TUTORIAL_PLAYER.label}
            className="flex h-9 items-center px-1.5 outline-none hover:bg-black/20 focus-visible:ring-2 focus-visible:ring-primary-foreground/70 pointer-coarse:h-11"
          >
            Pomoc
          </a>
        </span>
      </header>

      {notice && state && (
        <p className="shrink-0 border-b bg-muted px-3 py-1.5 text-center text-sm" role="status">
          {notice}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col md:flex-col">
        <nav
          role="tablist"
          aria-label="Widoki"
          className="order-last flex shrink-0 border-t bg-card md:order-first md:border-t-0 md:border-b"
        >
          {TABS.map(({ view, label, Icon }) => (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={tab === view}
              onClick={() => setTab(view)}
              className={cn(
                'flex h-14 flex-1 items-center justify-center gap-2 font-heading text-base tracking-wide uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset md:h-11 md:flex-none md:px-6',
                tab === view ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </nav>

        <main className="relative min-h-0 flex-1" role="tabpanel">
          {unavailable ? (
            <Waiting title="Brak łączności" hint="Ta przeglądarka nie obsługuje kanału komunikacji z oknem MG." />
          ) : !state && notice ? (
            <Waiting title={notice} />
          ) : !state ? (
            <Waiting
              title="Czekam na MG…"
              hint={link ? undefined : 'Otwórz okno MG w tej samej przeglądarce na tym komputerze.'}
            />
          ) : tab === 'map' ? (
            <Suspense fallback={<Waiting title="Ładowanie mapy…" />}>
              <PlayerMapView
                state={state}
                self={peer}
                getSender={getSender}
                laserOn={laser}
                onViewport={(box) => getSender()?.viewport(box)}
              >
                <div className="absolute bottom-3 left-3" data-map-ui>
                  <Button
                    variant={laser ? 'default' : 'secondary'}
                    className="h-11 min-w-11 px-3"
                    aria-pressed={laser}
                    aria-label="Laser"
                    title="Laser: przytrzymaj L albo włącz i rysuj palcem"
                    onClick={() => setLaser((on) => !on)}
                  >
                    <Crosshair data-icon="inline-start" />
                    <span className="max-sm:sr-only">Laser</span>
                  </Button>
                </div>
              </PlayerMapView>
            </Suspense>
          ) : tab === 'net' ? (
            <PlayerNet state={state} />
          ) : (
            <PlayerCombat state={state} />
          )}
        </main>
      </div>
    </div>
  )
}

function Waiting({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center" role="status">
      <p className="font-heading text-2xl tracking-wide uppercase">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
    </div>
  )
}

interface PlayerAppProps {
  /** Test seam: a transport factory instead of the BroadcastChannel. */
  makeTransport?: () => Transport | null
}

/** The /player route: join screen, then the live view of what the GM shows. */
export default function PlayerApp({ makeTransport }: PlayerAppProps = {}) {
  const [saved] = useState(loadProfile)
  const [profile, setProfile] = useState<PlayerProfile | null>(saved)
  const [editing, setEditing] = useState(false)
  if (!profile || editing) {
    return (
      <JoinScreen
        initial={profile ?? saved}
        onCancel={profile ? () => setEditing(false) : undefined}
        onJoin={(p) => {
          saveProfile(p)
          setProfile(p)
          setEditing(false)
        }}
      />
    )
  }
  return <Session profile={profile} makeTransport={makeTransport} onEditProfile={() => setEditing(true)} />
}
