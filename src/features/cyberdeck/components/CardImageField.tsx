import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { Asset } from '@/model'
import { cn } from '@/lib/utils'
import { firstImageFile, prepareLibraryImage } from '@/lib/images'
import { validateImageFile } from '@/features/map/imageMath'

interface CardImageFieldProps {
  value: Asset | null
  onChange: (value: Asset | null) => void
}

/** Scan of the physical card: upload, drop, paste and removal. */
export function CardImageField({ value, onChange }: CardImageFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)

  const accept = async (file: File) => {
    const invalid = validateImageFile(file)
    if (invalid) {
      toast.error(invalid)
      return
    }
    setBusy(true)
    try {
      onChange(await prepareLibraryImage(file))
    } catch {
      toast.error('Nie udało się wczytać obrazu')
    } finally {
      setBusy(false)
    }
  }

  // Ctrl+V of an image anywhere in the (modal) editor
  const acceptRef = useRef(accept)
  useEffect(() => {
    acceptRef.current = accept
  })
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = firstImageFile(e.clipboardData?.files)
      if (!file) return
      e.preventDefault()
      void acceptRef.current(file)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [])

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setOver(true)
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const file = firstImageFile(e.dataTransfer.files)
        if (file) void accept(file)
        else if (e.dataTransfer.files.length > 0) toast.error('Nieobsługiwany format obrazu (PNG, JPEG, WEBP lub GIF)')
      }}
      className={cn('flex flex-col gap-2 border border-dashed p-2', over && 'border-primary bg-accent')}
    >
      {value ? (
        <img src={value.dataUrl} alt="Podgląd skanu karty" className="max-h-48 w-full bg-muted object-contain" />
      ) : (
        <p className="py-3 text-center text-sm text-muted-foreground">
          Przeciągnij tu skan lub zdjęcie karty, wklej je (Ctrl+V) albo wybierz plik.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-8 pointer-coarse:h-11"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <ImagePlus aria-hidden="true" />
          {busy ? 'Wczytywanie…' : value ? 'Zmień skan' : 'Wgraj skan'}
        </Button>
        {value && (
          <Button type="button" variant="ghost" className="h-8 pointer-coarse:h-11" onClick={() => onChange(null)}>
            <Trash2 aria-hidden="true" />
            Usuń skan
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        tabIndex={-1}
        aria-label="Plik ze skanem karty"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void accept(file)
        }}
      />
    </div>
  )
}
