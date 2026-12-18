function messageFromPayload(text: string, fallback: string): string {
  try {
    const payload = JSON.parse(text) as { message?: unknown }
    if (typeof payload.message === 'string' && payload.message.trim()) return payload.message
  } catch {
    // The server may return an HTML error page rather than JSON.
  }
  return fallback
}

export async function requireXlsxBlob(response: Response, fallbackMessage: string): Promise<Blob> {
  const blob = await response.blob()
  const signature = new Uint8Array(await blob.slice(0, 4).arrayBuffer())
  const isZip = signature.length === 4
    && signature[0] === 0x50
    && signature[1] === 0x4b
    && (signature[2] === 0x03 || signature[2] === 0x05 || signature[2] === 0x07)
    && (signature[3] === 0x04 || signature[3] === 0x06 || signature[3] === 0x08)

  if (!response.ok || !isZip) {
    const payloadText = await blob.text()
    const serverMessage = messageFromPayload(payloadText, fallbackMessage)
    if (response.ok && !isZip) {
      throw new Error(`Server mengirim JSON, bukan file Excel. ${serverMessage} Perbarui endpoint PHP dan build frontend.`)
    }
    throw new Error(serverMessage)
  }

  return blob
}
