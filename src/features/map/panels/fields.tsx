import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { formatNumber, normalizeHex, parseNumberInput, type NumberRules } from './numberInput'

/** Controls grow to 44px on coarse pointers. */
const CONTROL = 'pointer-coarse:h-11'
const LABEL = 'text-xs font-medium text-muted-foreground'

function Field({ label, htmlFor, children, className }: { label: string; htmlFor: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={htmlFor} className={LABEL}>
        {label}
      </label>
      {children}
    </div>
  )
}

interface NumberFieldProps extends NumberRules {
  label: string
  value: number
  onCommit: (value: number) => void
  className?: string
}

/** Numeric input; commits on blur / Enter, Escape or an invalid value reverts. */
export function NumberField({ label, value, onCommit, className, ...rules }: NumberFieldProps) {
  const id = useId()
  const decimals = rules.decimals ?? 1
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? formatNumber(value, decimals)
  const invalid = draft !== null && parseNumberInput(draft, rules) === null

  const commit = () => {
    if (draft === null) return
    const parsed = parseNumberInput(draft, rules)
    setDraft(null)
    if (parsed !== null && draft !== formatNumber(value, decimals) && parsed !== value) onCommit(parsed)
  }

  return (
    <Field label={label} htmlFor={id} className={className}>
      <Input
        id={id}
        inputMode="decimal"
        className={cn(CONTROL, 'tabular-nums')}
        value={shown}
        aria-invalid={invalid || undefined}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            setDraft(null)
          }
        }}
      />
    </Field>
  )
}

interface OptionalIntFieldProps {
  label: string
  /** null = not set. */
  value: number | null
  onCommit: (value: number | null) => void
  min?: number
  max?: number
  placeholder?: string
  className?: string
}

/** Whole-number input that may be empty (null); commits on blur / Enter, Escape or an invalid value reverts. */
export function OptionalIntField({ label, value, onCommit, min, max, placeholder = 'brak', className }: OptionalIntFieldProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === null ? '' : String(value))
  const parse = (text: string): number | null | undefined =>
    text.trim() === '' ? null : (parseNumberInput(text, { min, max, decimals: 0 }) ?? undefined)
  const invalid = draft !== null && parse(draft) === undefined
  const commit = () => {
    if (draft === null) return
    const parsed = parse(draft)
    setDraft(null)
    if (parsed !== undefined && parsed !== value) onCommit(parsed)
  }
  return (
    <Field label={label} htmlFor={id} className={className}>
      <Input
        id={id}
        inputMode="numeric"
        placeholder={placeholder}
        className={cn(CONTROL, 'tabular-nums')}
        value={shown}
        aria-invalid={invalid || undefined}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            setDraft(null)
          }
        }}
      />
    </Field>
  )
}

interface TextFieldProps {
  label: string
  value: string
  onCommit: (value: string) => void
  maxLength?: number
  multiline?: boolean
  className?: string
}

/** Text input / textarea; commits on blur (Enter too for a single line). */
export function TextField({ label, value, onCommit, maxLength, multiline, className }: TextFieldProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? value
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    if (draft !== value) onCommit(draft)
  }
  return (
    <Field label={label} htmlFor={id} className={className}>
      {multiline ? (
        <textarea
          id={id}
          rows={3}
          maxLength={maxLength}
          value={shown}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDraft(null)
          }}
          className="min-h-16 w-full resize-y border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
        />
      ) : (
        <Input
          id={id}
          className={CONTROL}
          maxLength={maxLength}
          value={shown}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setDraft(null)
            }
          }}
        />
      )}
    </Field>
  )
}

interface ColorFieldProps {
  label: string
  value: string
  onCommit: (value: string) => void
  disabled?: boolean
}

/** Native colour picker plus a hex field. The picker commits once when it closes, not while dragging. */
function ColorControls({ label, value, onCommit, disabled, idBase }: ColorFieldProps & { idBase: string }) {
  const [preview, setPreview] = useState<string | null>(null)
  const [hexDraft, setHexDraft] = useState<string | null>(null)
  const pickerRef = useRef<HTMLInputElement>(null)
  const commitRef = useRef(onCommit)
  const valueRef = useRef(value)
  useEffect(() => {
    commitRef.current = onCommit
    valueRef.current = value
  })

  useEffect(() => {
    const el = pickerRef.current
    if (!el) return
    const onChange = () => {
      setPreview(null)
      if (el.value !== valueRef.current) commitRef.current(el.value)
    }
    el.addEventListener('change', onChange)
    return () => el.removeEventListener('change', onChange)
  }, [])

  const commitHex = () => {
    if (hexDraft === null) return
    const hex = normalizeHex(hexDraft)
    setHexDraft(null)
    if (hex && hex !== value) onCommit(hex)
  }
  const hexInvalid = hexDraft !== null && normalizeHex(hexDraft) === null

  return (
    <div className="flex items-center gap-2">
      <input
        ref={pickerRef}
        id={`${idBase}-picker`}
        type="color"
        aria-label={`${label} – wybór koloru`}
        disabled={disabled}
        value={preview ?? value}
        onChange={(e) => setPreview(e.target.value)}
        className="h-8 w-10 shrink-0 cursor-pointer border border-input bg-transparent p-0.5 pointer-coarse:h-11 pointer-coarse:w-12 disabled:cursor-not-allowed disabled:opacity-50"
      />
      <Input
        id={`${idBase}-hex`}
        aria-label={`${label} – kod szesnastkowy`}
        className={cn(CONTROL, 'font-mono uppercase')}
        disabled={disabled}
        maxLength={7}
        value={hexDraft ?? (preview ?? value).toUpperCase()}
        aria-invalid={hexInvalid || undefined}
        onChange={(e) => setHexDraft(e.target.value)}
        onBlur={commitHex}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commitHex()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            setHexDraft(null)
          }
        }}
      />
    </div>
  )
}

export function ColorField(props: ColorFieldProps) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1" role="group" aria-label={props.label}>
      <span className={LABEL}>{props.label}</span>
      <ColorControls {...props} idBase={id} />
    </div>
  )
}

interface NullableColorFieldProps {
  label: string
  /** null = no colour. */
  value: string | null
  noneLabel: string
  /** Colour used when the "none" toggle is switched off. */
  fallback: string
  onCommit: (value: string | null) => void
}

/** Colour with a "none" toggle (fill: "Brak", token colour: "Domyślny"). */
export function NullableColorField({ label, value, noneLabel, fallback, onCommit }: NullableColorFieldProps) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1" role="group" aria-label={label}>
      <div className="flex items-center justify-between gap-2">
        <span className={LABEL}>{label}</span>
        <CheckField
          label={noneLabel}
          checked={value === null}
          onChange={(none) => onCommit(none ? null : fallback)}
          compact
        />
      </div>
      <ColorControls
        label={label}
        idBase={id}
        value={value ?? fallback}
        disabled={value === null}
        onCommit={onCommit}
      />
    </div>
  )
}

interface CheckFieldProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  compact?: boolean
  disabled?: boolean
}

export function CheckField({ label, checked, onChange, compact, disabled }: CheckFieldProps) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11',
        compact ? 'min-h-6' : 'min-h-8',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 shrink-0 accent-primary pointer-coarse:size-6"
      />
      {label}
    </label>
  )
}

interface SelectFieldProps<T extends string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  className?: string
}

export function SelectField<T extends string>({ label, value, options, onChange, className }: SelectFieldProps<T>) {
  const id = useId()
  return (
    <Field label={label} htmlFor={id} className={className}>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-8 w-full border border-input bg-background px-2 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 md:text-sm"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-background text-foreground">
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  )
}

interface SegmentedFieldProps<T extends string | number> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}

export function SegmentedField<T extends string | number>({ label, value, options, onChange }: SegmentedFieldProps<T>) {
  return (
    <div className="flex flex-col gap-1" role="group" aria-label={label}>
      <span className={LABEL}>{label}</span>
      <div className="flex gap-px border border-border bg-border">
        {options.map((o) => (
          <Button
            key={String(o.value)}
            type="button"
            variant={o.value === value ? 'default' : 'secondary'}
            className="h-8 flex-1 pointer-coarse:h-11"
            aria-pressed={o.value === value}
            onClick={() => o.value !== value && onChange(o.value)}
          >
            {o.label}
          </Button>
        ))}
      </div>
    </div>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border px-3 py-3 last:border-b-0">
      <h3 className="font-heading text-sm tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}
