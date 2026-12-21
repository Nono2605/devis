/**
 * Réduit une photo (appareil photo ou galerie, HEIC compris sur iPhone) en JPEG :
 * côté le plus long ≤ `max` px. Sert aux photos de tickets (lisibles, ~200-400 Ko).
 */
export async function compressImage(file: Blob, max = 1600, quality = 0.82): Promise<Blob> {
  const source = await loadImage(file)
  const scale = Math.min(1, max / Math.max(source.width, source.height))
  const w = Math.max(1, Math.round(source.width * scale))
  const h = Math.max(1, Math.round(source.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Image illisible.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(source.image, 0, 0, w, h)
  source.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  if (!blob) throw new Error('Image illisible.')
  return blob
}

async function loadImage(file: Blob): Promise<{ image: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { image: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      // format non pris en charge par createImageBitmap : on essaie avec <img>
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('Image illisible : choisissez une photo (JPEG, PNG ou HEIC).')
  }
}
