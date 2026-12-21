async function readXlsxEntry(buffer: ArrayBuffer, targetName: string): Promise<string> {
  const view = new DataView(buffer)
  let endRecord = -1
  for (let offset = buffer.byteLength - 22; offset >= Math.max(0, buffer.byteLength - 65557); offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      endRecord = offset
      break
    }
  }
  if (endRecord < 0) throw new Error('File XLSX tidak memiliki indeks ZIP yang valid.')
  const entryCount = view.getUint16(endRecord + 10, true)
  let directoryOffset = view.getUint32(endRecord + 16, true)
  const decoder = new TextDecoder()
  for (let index = 0; index < entryCount; index += 1) {
    if (view.getUint32(directoryOffset, true) !== 0x02014b50) throw new Error('Struktur workbook XLSX tidak valid.')
    const method = view.getUint16(directoryOffset + 10, true)
    const compressedSize = view.getUint32(directoryOffset + 20, true)
    const nameLength = view.getUint16(directoryOffset + 28, true)
    const extraLength = view.getUint16(directoryOffset + 30, true)
    const commentLength = view.getUint16(directoryOffset + 32, true)
    const localOffset = view.getUint32(directoryOffset + 42, true)
    const name = decoder.decode(new Uint8Array(buffer, directoryOffset + 46, nameLength))
    if (name === targetName) {
      const localNameLength = view.getUint16(localOffset + 26, true)
      const localExtraLength = view.getUint16(localOffset + 28, true)
      const start = localOffset + 30 + localNameLength + localExtraLength
      const compressed = new Uint8Array(buffer, start, compressedSize).slice()
      if (method === 0) return decoder.decode(compressed)
      if (method !== 8) throw new Error('Metode kompresi workbook XLSX belum didukung.')
      if (!globalThis.DecompressionStream) throw new Error('Browser belum mendukung pembacaan XLSX. Simpan file sebagai CSV UTF-8 lalu unggah kembali.')
      const Decompressor = globalThis.DecompressionStream as unknown as new (format: string) => TransformStream<Uint8Array, Uint8Array>
      const stream = new Blob([compressed]).stream().pipeThrough(new Decompressor('deflate-raw'))
      return await new Response(stream).text()
    }
    directoryOffset += 46 + nameLength + extraLength + commentLength
  }
  throw new Error(`Bagian ${targetName} tidak ditemukan dalam workbook.`)
}

function normalizeDpkRows(values: Array<{ value: string; row: number }>): string[] {
  const nonEmpty = values.filter((item) => item.value.trim() !== '')
  if (!nonEmpty.length) throw new Error('File belum berisi nomor rekening DPK.')
  const first = nonEmpty[0]
  const records = /^\d{12}$/.test(first.value.trim()) ? nonEmpty : nonEmpty.slice(1)
  if (!records.length) throw new Error('File belum berisi nomor rekening DPK.')

  const accounts: string[] = []
  const seen = new Set<string>()
  for (const record of records) {
    const account = record.value.trim().replace(/^'/, '')
    if (!/^\d{12}$/.test(account)) throw new Error(`Baris ${record.row}: nomor rekening DPK harus 12 digit.`)
    if (seen.has(account)) throw new Error(`Nomor rekening ${account} muncul lebih dari sekali di file DPK.`)
    seen.add(account)
    accounts.push(account)
    if (accounts.length > 100_000) throw new Error('Maksimal 100.000 rekening DPK dalam satu file.')
  }
  return accounts
}

function parseDpkCsv(content: string): string[] {
  const source = content.replace(/^\uFEFF/, '')
  const delimiter = [',', ';', '\t'].reduce((best, candidate) => {
    const count = (source.split(/\r?\n/, 1)[0] || '').split(candidate).length - 1
    return count > best.count ? { value: candidate, count } : best
  }, { value: ',', count: -1 }).value
  const values = source.split(/\r?\n/).map((line, index) => {
    const firstField = line.split(delimiter, 1)[0]?.trim().replace(/^"|"$/g, '') || ''
    return { value: firstField, row: index + 1 }
  })
  return normalizeDpkRows(values)
}

async function parseDpkXlsx(file: File): Promise<string[]> {
  const buffer = await file.arrayBuffer()
  const sharedStrings = await readXlsxEntry(buffer, 'xl/sharedStrings.xml').catch(() => '')
  const sharedDocument = sharedStrings ? new DOMParser().parseFromString(sharedStrings, 'application/xml') : null
  const sharedValues = sharedDocument
    ? Array.from(sharedDocument.getElementsByTagName('si')).map((item) => Array.from(item.getElementsByTagName('t')).map((node) => node.textContent || '').join(''))
    : []
  const sheetXml = await readXlsxEntry(buffer, 'xl/worksheets/sheet1.xml')
  const documentXml = new DOMParser().parseFromString(sheetXml, 'application/xml')
  if (documentXml.getElementsByTagName('parsererror').length > 0) throw new Error('Isi worksheet XLSX tidak valid.')
  const values = Array.from(documentXml.getElementsByTagName('row')).map((row, index) => {
    const cell = Array.from(row.getElementsByTagName('c')).find((item) => /^A\d+$/.test(item.getAttribute('r') || ''))
    if (!cell) return { value: '', row: Number(row.getAttribute('r')) || index + 1 }
    const type = cell.getAttribute('t')
    const rawValue = cell.getElementsByTagName('v')[0]?.textContent || ''
    const inlineValue = Array.from(cell.getElementsByTagName('t')).map((node) => node.textContent || '').join('')
    const value = type === 's' ? sharedValues[Number(rawValue)] || '' : type === 'inlineStr' ? inlineValue : rawValue
    return { value, row: Number(row.getAttribute('r')) || index + 1 }
  })
  return normalizeDpkRows(values)
}

export async function parseCollectionPhDpkFile(file: File): Promise<string[]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx')) return parseDpkXlsx(file)
  if (name.endsWith('.csv')) return parseDpkCsv(await file.text())
  throw new Error('Gunakan workbook .xlsx atau file .csv UTF-8.')
}
