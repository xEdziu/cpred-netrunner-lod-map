import { useRef, useState } from 'react'
import { Copy, Download, QrCode as QrIcon, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useProjectStore } from '@/store/projectStore'
import { SegmentedField, Section } from '../map/panels/fields'
import {
  buildPlayerLink,
  copyText,
  lanBase,
  loadLanOverride,
  normalizeBase,
  saveLanOverride,
  type LinkMode,
} from './playerLink'
import { QrCode } from './QrCode'
import { canCopyImage, readClipboardEnv, qrFileName, renderQrPng, shareQrPng } from './qrImage'
import { loadRelayRoom, rotateRelayRoom } from './relayRoom'
import { useRelayStore } from './relayStore'

/** Panel section: server status, player link (text + copy + QR), new link. */
export function NetworkSection() {
  const projectId = useProjectStore((s) => s.project?.id ?? null)
  const infoState = useRelayStore((s) => s.infoState)
  const info = useRelayStore((s) => s.info)
  const status = useRelayStore((s) => s.status)
  const rotation = useRelayStore((s) => s.rotation)
  const [mode, setMode] = useState<LinkMode>('lan')
  const [override, setOverride] = useState(loadLanOverride)
  const inputRef = useRef<HTMLInputElement>(null)

  // read on every render (a localStorage lookup): `rotation` re-renders this after a new link
  const room = projectId && infoState === 'ok' && rotation >= 0 ? loadRelayRoom(projectId).room : null

  const tunnelUrl = info?.tunnelUrl ?? null
  const activeMode: LinkMode = mode === 'tunnel' && tunnelUrl ? 'tunnel' : 'lan'
  const base =
    activeMode === 'tunnel' && tunnelUrl
      ? tunnelUrl
      : lanBase({ origin: window.location.origin, lanUrls: info?.lanUrls ?? [], override })
  const link = room ? buildPlayerLink(base, room) : null

  const statusText =
    infoState === 'unknown'
      ? 'sprawdzam…'
      : infoState === 'unavailable'
        ? 'niedostępny (tryb lokalny)'
        : status === 'open'
          ? 'połączono'
          : 'łączenie…'

  const copy = async () => {
    if (!link) return
    const ok = await copyText(link, inputRef.current)
    toast(ok ? 'Skopiowano link.' : 'Link zaznaczony – skopiuj go ręcznie (Ctrl+C).')
  }

  const qrCopies = canCopyImage(readClipboardEnv())
  const shareQr = async () => {
    if (!link) return
    try {
      const result = await shareQrPng(renderQrPng(link), qrFileName(room ?? ''))
      toast(result === 'copied' ? 'Skopiowano kod QR' : 'Pobrano kod QR')
    } catch {
      toast('Nie udało się przygotować kodu QR.')
    }
  }

  return (
    <Section title="Gracze w sieci">
      <p className="text-sm" role="status">
        Serwer sieciowy: <span className="font-medium">{statusText}</span>
      </p>
      {infoState === 'unavailable' && (
        <p className="text-xs text-muted-foreground">
          Uruchom serwer poleceniem <code>npm run relay</code> (rozwój) albo <code>npm run serve</code> / Docker, aby gracze mogli
          dołączać z innych urządzeń.
        </p>
      )}
      {link && (
        <>
          {tunnelUrl && (
            <SegmentedField
              label="Adres dla graczy"
              value={activeMode}
              options={[
                { value: 'lan', label: 'Sieć lokalna' },
                { value: 'tunnel', label: 'Internet (tunel)' },
              ]}
              onChange={setMode}
            />
          )}
          {activeMode === 'lan' && (
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium">Adres serwera w sieci lokalnej</span>
              <Input
                className="h-9 pointer-coarse:h-11"
                value={override}
                placeholder={base}
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={override.trim() !== '' && normalizeBase(override) === null}
                onChange={(e) => {
                  setOverride(e.target.value)
                  saveLanOverride(e.target.value)
                }}
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Link dla graczy</span>
            <Input
              ref={inputRef}
              readOnly
              value={link}
              className="h-9 pointer-coarse:h-11"
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <Button className="h-11 w-full justify-start gap-2 px-3 text-base" onClick={() => void copy()}>
            <Copy data-icon="inline-start" /> Kopiuj link
          </Button>
          <div className="flex justify-center">
            <QrCode text={link} label="Kod QR z linkiem dla graczy" />
          </div>
          <Button variant="outline" className="h-11 w-full justify-start gap-2 px-3 text-base" onClick={() => void shareQr()}>
            {qrCopies ? <QrIcon data-icon="inline-start" /> : <Download data-icon="inline-start" />}
            {qrCopies ? 'Kopiuj kod QR' : 'Pobierz kod QR (PNG)'}
          </Button>
          <Button
            variant="outline"
            className="h-11 w-full justify-start gap-2 px-3 text-base"
            onClick={() => {
              if (!projectId) return
              if (!window.confirm('Nowy link rozłączy wszystkich graczy. Kontynuować?')) return
              rotateRelayRoom(projectId)
              useRelayStore.getState().bumpRotation()
            }}
          >
            <RefreshCw data-icon="inline-start" /> Nowy link
          </Button>
          <p className="text-xs text-muted-foreground">Poprzedni link przestanie działać i wszyscy gracze zostaną rozłączeni.</p>
        </>
      )}
    </Section>
  )
}
