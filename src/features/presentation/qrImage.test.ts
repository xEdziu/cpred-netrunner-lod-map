import { expect, it, vi } from 'vitest'
import { canCopyImage, qrFileName, qrImageLayout, shareQrPng, type ClipboardEnv } from './qrImage'

const ok: ClipboardEnv = { isSecureContext: true, hasClipboardItem: true, hasClipboardWrite: true }
const blob = new Blob(['x'], { type: 'image/png' })

it('lays out whole pixels per module near the target size', () => {
  expect(qrImageLayout(37, 512)).toEqual({ scale: 13, px: 481 })
  expect(qrImageLayout(1000, 512)).toEqual({ scale: 1, px: 1000 })
})

it('copies only in a secure context with the clipboard API', () => {
  expect(canCopyImage(ok)).toBe(true)
  expect(canCopyImage({ ...ok, isSecureContext: false })).toBe(false)
  expect(canCopyImage({ ...ok, hasClipboardItem: false })).toBe(false)
  expect(canCopyImage({ ...ok, hasClipboardWrite: false })).toBe(false)
})

const deps = (env: ClipboardEnv, write = vi.fn().mockResolvedValue(undefined)) => ({
  env,
  write,
  makeItem: vi.fn((b: Promise<Blob>) => ({ b }) as unknown as ClipboardItem),
  download: vi.fn(),
})

it('copies when possible', async () => {
  const d = deps(ok)
  expect(await shareQrPng(Promise.resolve(blob), 'f.png', d)).toBe('copied')
  expect(d.write).toHaveBeenCalledTimes(1)
  expect(d.download).not.toHaveBeenCalled()
})

it('downloads when insecure or when the write rejects', async () => {
  const insecure = deps({ ...ok, isSecureContext: false })
  expect(await shareQrPng(Promise.resolve(blob), 'f.png', insecure)).toBe('downloaded')
  expect(insecure.download).toHaveBeenCalledWith(blob, 'f.png')
  const rejecting = deps(ok, vi.fn().mockRejectedValue(new Error('denied')))
  expect(await shareQrPng(Promise.resolve(blob), 'f.png', rejecting)).toBe('downloaded')
  expect(rejecting.download).toHaveBeenCalledWith(blob, 'f.png')
})

it('puts the first 8 room characters in the file name', () => {
  expect(qrFileName('ddlDlYKSabcdefgh')).toBe('kod-qr-gracze-ddlDlYKS.png')
  expect(qrFileName('a/b c')).toBe('kod-qr-gracze-abc.png')
  expect(qrFileName('')).toBe('kod-qr-gracze.png')
})
