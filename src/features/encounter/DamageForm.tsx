import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { parseAmount } from './encounter'
import { damage, heal } from './encounterActions'

interface DamageFormProps {
  /** Token id or encounter entry id. */
  targetId: string
  /** Called after damage or healing was applied. */
  onDone?: () => void
  autoFocus?: boolean
}

/**
 * Amount + two buttons. Enter applies damage, Shift+Enter heals (desktop); on touch the two
 * buttons are the way.
 */
export function DamageForm({ targetId, onDone, autoFocus = true }: DamageFormProps) {
  const [text, setText] = useState('')
  const amount = parseAmount(text)
  const invalid = text.trim() !== '' && amount === null

  const apply = (kind: 'damage' | 'heal') => {
    if (amount === null) return
    if (kind === 'damage') damage(targetId, amount)
    else heal(targetId, amount)
    setText('')
    onDone?.()
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
      }}
    >
      <Input
        autoFocus={autoFocus}
        inputMode="numeric"
        aria-label="Wartość"
        aria-invalid={invalid || undefined}
        placeholder="Wartość"
        className="pointer-coarse:h-12 tabular-nums"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            apply(e.shiftKey ? 'heal' : 'damage')
          }
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="destructive" disabled={amount === null} className="pointer-coarse:h-12" onClick={() => apply('damage')}>
          Obrażenia
        </Button>
        <Button type="button" variant="secondary" disabled={amount === null} className="pointer-coarse:h-12" onClick={() => apply('heal')}>
          Leczenie
        </Button>
      </div>
      <p className="text-xs text-muted-foreground pointer-coarse:hidden">Enter – obrażenia, Shift+Enter – leczenie</p>
    </form>
  )
}
