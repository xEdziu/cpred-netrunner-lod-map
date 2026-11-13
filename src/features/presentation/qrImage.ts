import { encode } from 'uqr'
import { downloadBlob } from '@/lib/download'

/** `kod-qr-gracze-<first 8 chars of the room code>.png`; the code is base64url, but anything else is stripped. */
export function qrFileName(room: string): string {
  const key = room.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8)
  return key ? `kod-qr-gracze-${key}.png` : 'kod-qr-gracze.png'
}
/** Quiet zone (modules) around the code in the exported image; the QR spec asks for 4. */
export const QR_IMAGE_BORDER = 4

/** Integer pixels per module so the image stays crisp, as close to `target` px as possible. */
export function qrImageLayout(modules: number, target = 512): { scale: number; px: number } {
  const scale = Math.max(1, Math.floor(target / modules))
  return { scale, px: scale * modules }
}

export interface ClipboardEnv {
  isSecureContext: boolean
  hasClipboardItem: boolean
  hasClipboardWrite: boolean
}

export function readClipboardEnv(): ClipboardEnv {
  return {
    isSecureContext: typeof window !== 'undefined' && window.isSecureContext === true,
    hasClipboardItem: typeof ClipboardItem !== 'undefined',
    hasClipboardWrite: typeof navigator !== 'undefined' && typeof navigator.clipboard?.write === 'function',
  }
}

/** Image copy needs a secure context (localhost / https) and the async clipboard API. */
export const canCopyImage = (env: ClipboardEnv): boolean =>
  env.isSecureContext && env.hasClipboardItem && env.hasClipboardWrite

/** Renders `text` as a white-backed QR PNG (quiet zone included). */
export function renderQrPng(text: string, target = 512): Promise<Blob> {
  const { data, size } = encode(text, { ecc: 'M', border: QR_IMAGE_BORDER })
  const { scale, px } = qrImageLayout(size, target)
  const canvas = document.createElement('canvas')
  canvas.width = px
  canvas.height = px
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new Error('canvas unavailable'))
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, px, px)
  ctx.fillStyle = '#000'
  data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) ctx.fillRect(x * scale, y * scale, scale, scale)
    }),
  )
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
  )
}

export interface QrShareDeps {
  env: ClipboardEnv
  write: (items: ClipboardItem[]) => Promise<void>
  makeItem: (blob: Promise<Blob>) => ClipboardItem
  download: (blob: Blob, fileName: string) => void
}

/** Copies the PNG to the clipboard, or downloads it when that is impossible or rejected. */
export async function shareQrPng(
  png: Promise<Blob>,
  fileName: string,
  deps: QrShareDeps = {
    env: readClipboardEnv(),
    write: (items) => navigator.clipboard.write(items),
    makeItem: (blob) => new ClipboardItem({ 'image/png': blob }),
    download: downloadBlob,
  },
): Promise<'copied' | 'downloaded'> {
  if (canCopyImage(deps.env)) {
    try {
      // a Promise<Blob> keeps Safari happy: the write starts inside the click gesture
      await deps.write([deps.makeItem(png)])
      return 'copied'
    } catch {
      /* fall through to the download */
    }
  }
  deps.download(await png, fileName)
  return 'downloaded'
}
