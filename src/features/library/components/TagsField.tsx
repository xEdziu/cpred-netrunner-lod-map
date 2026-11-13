import { X } from 'lucide-react'
import { OBJECT_TAGS_MAX, OBJECT_TAG_MAX } from '@/model'
import { Input } from '@/components/ui/input'
import { normalizeTags } from '../objectLogic'

/**
 * Comma-separated tag input that shows the committed tags as removable chips. The typed-but-not-yet
 * committed text is exposed through `pending` so a submit can still pick it up.
 */
export function TagsField({
  id,
  tags,
  onChange,
  pending,
  onPendingChange,
}: {
  id: string
  tags: string[]
  onChange: (tags: string[]) => void
  pending: string
  onPendingChange: (text: string) => void
}) {
  const commit = (text: string) => {
    onChange(normalizeTags([...tags, ...text.split(',')]))
    onPendingChange('')
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        Tagi (oddzielone przecinkami)
      </label>
      <Input
        id={id}
        className="pointer-coarse:h-11"
        maxLength={OBJECT_TAG_MAX * 3}
        placeholder="np. meble, biuro"
        value={pending}
        disabled={tags.length >= OBJECT_TAGS_MAX}
        onChange={(e) => {
          const text = e.target.value
          if (text.includes(',')) commit(text)
          else onPendingChange(text)
        }}
        onBlur={() => pending.trim() !== '' && commit(pending)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && pending.trim() !== '') {
            e.preventDefault()
            commit(pending)
          } else if (e.key === 'Backspace' && pending === '' && tags.length > 0) {
            onChange(tags.slice(0, -1))
          }
        }}
      />
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Wybrane tagi">
          {tags.map((tag) => (
            <li key={tag} className="flex items-center gap-1 border bg-muted pl-2 text-sm">
              {tag}
              <button
                type="button"
                aria-label={`Usuń tag ${tag}`}
                className="flex size-7 items-center justify-center outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
                onClick={() => onChange(tags.filter((t) => t !== tag))}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
