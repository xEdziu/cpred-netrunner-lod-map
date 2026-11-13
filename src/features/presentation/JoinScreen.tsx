import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { TUTORIAL_PLAYER } from '../help/tutorials'
import { NAME_MAX, PLAYER_COLORS, PLAYER_COLOR_NAMES, cleanName } from './messages'
import type { PlayerProfile } from './profile'

interface JoinScreenProps {
  initial?: PlayerProfile | null
  onJoin: (profile: PlayerProfile) => void
  /** Editing a remembered profile: different wording and a way back without changes. */
  onCancel?: () => void
}

/** First visit of /player (or „Zmień imię i kolor”): pick a name and a colour. */
export function JoinScreen({ initial, onJoin, onCancel }: JoinScreenProps) {
  const [name, setName] = useState(initial?.name ?? '')
  const [color, setColor] = useState(initial?.color ?? PLAYER_COLORS[0])
  const valid = cleanName(name).length > 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    onJoin({ name: cleanName(name), color })
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-5 border bg-card p-5 text-card-foreground">
        <h1 className="font-heading text-2xl tracking-wide uppercase">{onCancel ? 'Zmień imię i kolor' : 'Dołącz do sesji'}</h1>
        <div className="flex flex-col gap-2">
          <label htmlFor="player-name" className="text-sm font-medium">
            Twoje imię
          </label>
          <Input
            id="player-name"
            value={name}
            maxLength={NAME_MAX}
            autoComplete="nickname"
            autoFocus
            className="h-11 text-base"
            placeholder="np. Kasia"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Kolor kursora</legend>
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Kolor kursora">
            {PLAYER_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={PLAYER_COLOR_NAMES[i]}
                title={PLAYER_COLOR_NAMES[i]}
                onClick={() => setColor(c)}
                className={cn(
                  'h-11 border-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/60',
                  color === c ? 'border-foreground' : 'border-transparent',
                )}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </fieldset>
        <Button type="submit" disabled={!valid} className="h-12 text-base">
          {onCancel ? 'Zapisz' : 'Dołącz'}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" className="h-12 text-base" onClick={onCancel}>
            Anuluj
          </Button>
        )}
        <a
          href={TUTORIAL_PLAYER.href}
          target="_blank"
          rel="noopener noreferrer"
          className="self-center text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          {TUTORIAL_PLAYER.label}
        </a>
      </form>
    </main>
  )
}
