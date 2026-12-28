export type PhSnapshotImportRow = {
  source_row: number
  kode_kantor: string
  nama_kantor: string
  nomor_rekening: string
  cif: string
  nomor_rekening_lama: string
  nama_nasabah: string
  alamat: string
  desa: string
  kecamatan: string
  kabupaten_kota: string
  kode_propinsi: string
  tanggal_hapus_buku: string
  plafond: string
  jumlah_hapus_buku: string
  jumlah_debius: string
  jumlah_ditagih: string
  saldo_debius: string
  rekening_tabungan: string[]
}

type WorkbookRecords = { records: string[][]; sourceRows: number[] }

const columns = {
  kode_kantor: ['KODE KANTOR'],
  nama_kantor: ['NAMA KANTOR'],
  nomor_rekening: ['NO REKENING KREDIT', 'NOMOR REKENING'],
  cif: ['CIF'],
  nomor_rekening_lama: ['NO ALTERNATIF', 'NOMOR REKENING LAMA'],
  nama_nasabah: ['NAMA NASABAH'],
  alamat: ['ALAMAT'],
  desa: ['DESA'],
  kecamatan: ['KECAMATAN'],
  kabupaten_kota: ['KOTA KABUPATEN', 'KABUPATEN KOTA'],
  kode_propinsi: ['KODE PROPINSI', 'KODE PROVINSI'],
  tanggal_hapus_buku: ['TGL DEBIUS', 'TANGGAL HAPUS BUKU'],
  plafond: ['PLAFOND'],
  jumlah_hapus_buku: ['JUMLAH DEBIUS', 'JUMLAH HAPUS BUKU'],
  jumlah_debius: ['JUMLAH DEBIUS', 'JUMLAH HAPUS BUKU'],
  jumlah_ditagih: ['JUMLAH DITAGIH'],
  saldo_debius: ['SALDO DEBIUS', 'SALDO HAPUS BUKU'],
  rekening_tabungan: ['NO REK TABUNGAN', 'NOMOR REKENING TABUNGAN'],
  created: ['CREATED', 'TANGGAL CLOSING', 'CLOSING'],
} as const

function normalizeHeader(value: string) {
  return value.replace(/^\uFEFF/, '').trim().toUpperCase().replace(/\s+/g, ' ')
}

function parseDate(value: string, row: number, field: string) {
  const normalized = value.trim()
  if (!normalized) return ''
  if (/^\d+(?:\.\d+)?$/.test(normalized) && Number(normalized) > 1000) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(normalized)) * 86_400_000)
    return date.toISOString().slice(0, 10)
  }
  const formats = [/^(\d{4})-(\d{1,2})-(\d{1,2})$/, /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/]
  for (const [index, pattern] of formats.entries()) {
    const match = normalized.match(pattern)
    if (!match) continue
    const parts = index === 0 ? [Number(match[1]), Number(match[2]), Number(match[3])] : [Number(match[3]), Number(match[2]), Number(match[1])]
    const [year, month, day] = parts
    const date = new Date(Date.UTC(year, month - 1, day))
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }
  }
  throw new Error(`Baris ${row}: format ${field} tidak dikenali.`)
}

function parseMoney(value: string, row: number, field: string) {
  let normalized = value.trim().replace(/\u00a0/g, '').replace(/rp/gi, '').replace(/\s/g, '')
  if (!normalized || normalized === '-') return ''
  if (!/^[\d.,+-]+$/.test(normalized)) throw new Error(`Baris ${row}: nominal ${field} tidak dikenali.`)
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.lastIndexOf(',') > normalized.lastIndexOf('.')
      ? normalized.replace(/\./g, '').replace(',', '.')
      : normalized.replace(/,/g, '')
  } else if (normalized.includes(',')) {
    normalized = /,\d{1,2}$/.test(normalized) ? normalized.replace(',', '.') : normalized.replace(/,/g, '')
  } else if (/^-?\d{1,3}(?:\.\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '')
  }
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(normalized)) throw new Error(`Baris ${row}: format nominal ${field} tidak valid.`)
  return normalized
}

function parseCsv(content: string): WorkbookRecords {
  const source = content.replace(/^\uFEFF/, '')
  const firstLine = source.split(/\r?\n/, 1)[0] || ''
  const delimiter = [',', ';', '\t'].reduce((best, current) => firstLine.split(current).length > firstLine.split(best).length ? current : best, ',')
  const records: string[][] = []
  const sourceRows: number[] = []
  let record: string[] = []
  let field = ''
  let quoted = false
  let physicalRow = 1
  let recordStart = 1
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (character === '"') {
      if (quoted && source[index + 1] === '"') { field += '"'; index += 1 } else quoted = !quoted
    } else if (!quoted && character === delimiter) {
      record.push(field); field = ''
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && source[index + 1] === '\n') index += 1
      if (quoted) { field += '\n'; physicalRow += 1; continue }
      record.push(field)
      if (record.some((value) => value.trim())) { records.push(record); sourceRows.push(recordStart) }
      record = []; field = ''; physicalRow += 1; recordStart = physicalRow
    } else field += character
  }
  if (field !== '' || record.length) {
    record.push(field)
    if (record.some((value) => value.trim())) { records.push(record); sourceRows.push(recordStart) }
  }
  if (quoted) throw new Error('Format CSV tidak lengkap: tanda kutip belum ditutup.')
  return { records, sourceRows }
}

async function readXlsxEntry(buffer: ArrayBuffer, targetName: string) {
  const view = new DataView(buffer)
  let endRecord = -1
  for (let offset = buffer.byteLength - 22; offset >= Math.max(0, buffer.byteLength - 65_557); offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) { endRecord = offset; break }
  }
  if (endRecord < 0) throw new Error('File XLSX tidak memiliki indeks ZIP yang valid.')
  const decoder = new TextDecoder()
  const entryCount = view.getUint16(endRecord + 10, true)
  let directoryOffset = view.getUint32(endRecord + 16, true)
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
      if (method !== 8 || !globalThis.DecompressionStream) throw new Error('Browser ini belum mendukung pembacaan XLSX. Simpan workbook sebagai CSV UTF-8 lalu unggah kembali.')
      const Decompressor = globalThis.DecompressionStream as unknown as new (format: string) => TransformStream<Uint8Array, Uint8Array>
      return await new Response(new Blob([compressed]).stream().pipeThrough(new Decompressor('deflate-raw'))).text()
    }
    directoryOffset += 46 + nameLength + extraLength + commentLength
  }
  throw new Error(`Bagian ${targetName} tidak ditemukan dalam workbook.`)
}

async function parseXlsx(file: File): Promise<WorkbookRecords> {
  const buffer = await file.arrayBuffer()
  const shared = await readXlsxEntry(buffer, 'xl/sharedStrings.xml').catch(() => '')
  const sharedDocument = shared ? new DOMParser().parseFromString(shared, 'application/xml') : null
  const sharedStrings = sharedDocument
    ? Array.from(sharedDocument.getElementsByTagName('si')).map((item) => Array.from(item.getElementsByTagName('t')).map((node) => node.textContent || '').join(''))
    : []
  const sheet = await readXlsxEntry(buffer, 'xl/worksheets/sheet1.xml')
  const document = new DOMParser().parseFromString(sheet, 'application/xml')
  if (document.getElementsByTagName('parsererror').length) throw new Error('Isi worksheet XLSX tidak valid.')
  const rows = Array.from(document.getElementsByTagName('row'))
  const records = rows.map((row) => {
    const values: string[] = []
    for (const cell of Array.from(row.getElementsByTagName('c'))) {
      const reference = cell.getAttribute('r') || ''
      const letters = reference.match(/^[A-Z]+/)?.[0] || ''
      const column = Array.from(letters).reduce((total, character) => total * 26 + character.charCodeAt(0) - 64, 0) - 1
      if (column < 0) continue
      const type = cell.getAttribute('t')
      const raw = cell.getElementsByTagName('v')[0]?.textContent || ''
      const inline = Array.from(cell.getElementsByTagName('t')).map((node) => node.textContent || '').join('')
      values[column] = type === 's' ? sharedStrings[Number(raw)] || '' : type === 'inlineStr' ? inline : raw
    }
    return values
  })
  return { records, sourceRows: rows.map((row, index) => Number(row.getAttribute('r')) || index + 1) }
}

function parseRecords({ records, sourceRows }: WorkbookRecords, closingDate: string): PhSnapshotImportRow[] {
  if (records.length < 2) throw new Error('Workbook belum berisi baris nominatif.')
  const header = records[0].map(normalizeHeader)
  const indexes = Object.fromEntries(Object.entries(columns).map(([key, aliases]) => [key, header.findIndex((value) => aliases.some((alias) => normalizeHeader(alias) === value))])) as Record<keyof typeof columns, number>
  for (const required of ['kode_kantor', 'nomor_rekening', 'created'] as const) {
    if (indexes[required] < 0) throw new Error(`Header workbook harus memuat kolom ${columns[required][0]}.`)
  }
  const get = (cells: string[], key: keyof typeof columns) => indexes[key] < 0 ? '' : (cells[indexes[key]] || '').trim().replace(/^'/, '')
  const output = new Map<string, PhSnapshotImportRow>()
  for (let index = 1; index < records.length; index += 1) {
    const cells = records[index]
    const rowNumber = sourceRows[index] || index + 1
    if (!cells.some((value) => value?.trim())) continue
    let office = get(cells, 'kode_kantor').replace(/\D/g, '')
    let account = get(cells, 'nomor_rekening').replace(/\s/g, '')
    if (/^\d{1,11}$/.test(account)) account = account.padStart(12, '0')
    if (/^\d{1,2}$/.test(office)) office = office.padStart(3, '0')
    if (!office || !account) throw new Error(`Baris ${rowNumber}: kode kantor dan nomor rekening wajib.`)
    const fileClosing = parseDate(get(cells, 'created'), rowNumber, 'Created')
    if (fileClosing !== closingDate) throw new Error(`Baris ${rowNumber}: tanggal Closing di file (${fileClosing || 'kosong'}) berbeda dari Closing yang dipilih.`)
    const jumlahDebius = parseMoney(get(cells, 'jumlah_debius'), rowNumber, 'jumlah debius')
    const row: PhSnapshotImportRow = {
      source_row: rowNumber,
      kode_kantor: office,
      nama_kantor: get(cells, 'nama_kantor'),
      nomor_rekening: account,
      cif: get(cells, 'cif'),
      nomor_rekening_lama: get(cells, 'nomor_rekening_lama'),
      nama_nasabah: get(cells, 'nama_nasabah'),
      alamat: get(cells, 'alamat'),
      desa: get(cells, 'desa'),
      kecamatan: get(cells, 'kecamatan'),
      kabupaten_kota: get(cells, 'kabupaten_kota'),
      kode_propinsi: get(cells, 'kode_propinsi'),
      tanggal_hapus_buku: parseDate(get(cells, 'tanggal_hapus_buku'), rowNumber, 'TGL DEBIUS'),
      plafond: parseMoney(get(cells, 'plafond'), rowNumber, 'plafond'),
      jumlah_hapus_buku: jumlahDebius,
      jumlah_debius: jumlahDebius,
      jumlah_ditagih: parseMoney(get(cells, 'jumlah_ditagih'), rowNumber, 'jumlah ditagih'),
      saldo_debius: parseMoney(get(cells, 'saldo_debius'), rowNumber, 'saldo debius'),
      rekening_tabungan: get(cells, 'rekening_tabungan') ? [get(cells, 'rekening_tabungan')] : [],
    }
    const key = `${office}\u0000${account}`
    const existing = output.get(key)
    if (existing) {
      const current = { ...existing, source_row: row.source_row, rekening_tabungan: [] }
      const incoming = { ...row, rekening_tabungan: [] }
      if (JSON.stringify(current) !== JSON.stringify(incoming)) throw new Error(`Baris ${rowNumber}: data utama rekening ${account} berbeda dengan baris duplikat sebelumnya.`)
      existing.rekening_tabungan = [...new Set([...existing.rekening_tabungan, ...row.rekening_tabungan])]
      continue
    }
    output.set(key, row)
    if (output.size > 100_000) throw new Error('Maksimal 100.000 rekening dalam satu workbook.')
  }
  if (!output.size) throw new Error('Tidak ada baris nominatif yang dapat diimpor.')
  return [...output.values()]
}

export async function parsePhSnapshotFile(file: File, closingDate: string) {
  if (file.size > 50 * 1024 * 1024) throw new Error('Ukuran file maksimal 50 MB.')
  const name = file.name.toLowerCase()
  const records = name.endsWith('.xlsx')
    ? await parseXlsx(file)
    : name.endsWith('.csv')
      ? parseCsv(await file.text())
      : null
  if (!records) throw new Error('Gunakan workbook .xlsx atau file .csv UTF-8.')
  return parseRecords(records, closingDate)
}
