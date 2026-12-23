export const maxVisitSourcePhotoBytes = 10 * 1024 * 1024
const maxCompressedPhotoBytes = 900 * 1024
const supportedVisitPhotoTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'])

export function isSupportedVisitPhoto(file: File): boolean {
  const extension = file.name.split('.').pop()?.toLocaleLowerCase('en-US')
  return supportedVisitPhotoTypes.has(file.type.toLocaleLowerCase('en-US')) || ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(extension ?? '')
}

export async function compressPhoto(file: File): Promise<{ blob: Blob; dataUrl: string; mimeType: string }> {
  const sourceUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = sourceUrl
    await image.decode()
    if (image.naturalWidth < 1 || image.naturalHeight < 1) throw new Error('Foto tidak dapat dibaca dari perangkat.')

    let width = image.naturalWidth
    let height = image.naturalHeight
    const initialScale = Math.min(1, 2200 / Math.max(width, height))
    width = Math.max(1, Math.round(width * initialScale))
    height = Math.max(1, Math.round(height * initialScale))
    const canvas = document.createElement('canvas')

    const outputTypes = ['image/webp', 'image/jpeg', 'image/png']
    for (const outputType of outputTypes) for (let pass = 0; pass < 9; pass += 1) {
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Foto tidak dapat diproses di browser ini.')
      context.drawImage(image, 0, 0, width, height)

      let minQuality = 0.5
      let maxQuality = 0.92
      let bestBlob: Blob | null = null
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const quality = (minQuality + maxQuality) / 2
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, outputType, quality))
        if (!blob || blob.type !== outputType) break
        if (blob.size < maxCompressedPhotoBytes) {
          bestBlob = blob
          minQuality = quality
        } else {
          maxQuality = quality
        }
      }
      if (bestBlob) {
        const compressedBlob = bestBlob
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Foto hasil kompresi tidak dapat dibaca.'))
          reader.onerror = () => reject(new Error('Foto hasil kompresi tidak dapat dibaca.'))
          reader.readAsDataURL(compressedBlob)
        })
        return { blob: compressedBlob, dataUrl, mimeType: outputType }
      }

      if (Math.max(width, height) <= 640) break
      width = Math.max(1, Math.round(width * 0.85))
      height = Math.max(1, Math.round(height * 0.85))
    }
    throw new Error('Foto belum bisa dikompres di bawah 1 MB. Pilih foto lain atau kecilkan ukurannya.')
  } finally {
    URL.revokeObjectURL(sourceUrl)
  }
}
