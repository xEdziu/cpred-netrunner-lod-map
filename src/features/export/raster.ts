/**
 * Rasterises an SVG string (its width / height attributes are the output size in px) to a PNG.
 *
 * PNG approach: the generated SVG is loaded as an image from a Blob URL and drawn on a canvas.
 * One drawing path (the SVG generator) serves preview, SVG, PDF and PNG, nothing depends on the
 * live Konva stage, and the output size is independent of the screen.
 */
export async function svgToPngBlob(svg: string, width: number, height: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.decoding = 'async'
    const loaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Przeglądarka nie potrafi narysować tego obrazu (za duży lub uszkodzony).'))
    })
    image.src = url
    await loaded
    await image.decode?.().catch(() => undefined)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Przeglądarka nie udostępnia płótna do rysowania.')
    // fonts embedded in an SVG image can arrive after the first paint: draw once to warm them up
    const warm = document.createElement('canvas')
    warm.width = warm.height = 1
    warm.getContext('2d')?.drawImage(image, 0, 0, 1, 1)
    await new Promise((resolve) => setTimeout(resolve, 60))
    ctx.drawImage(image, 0, 0, width, height)

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Nie udało się zapisać PNG (obraz za duży).'))), 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
