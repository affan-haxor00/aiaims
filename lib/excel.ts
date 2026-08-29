import * as XLSX from "xlsx"

export type Cell = string | number

function sheetToAoa(ws: XLSX.WorkSheet): string[][] {
  const aoa = XLSX.utils.sheet_to_json<Cell[]>(ws, {
    header: 1,
    blankrows: false,
    defval: "",
  })
  return (aoa as Cell[][]).map((row) => row.map((c) => (c === null || c === undefined ? "" : String(c))))
}

/** Parse an .xlsx buffer into an array-of-arrays (first sheet only, first row = headers). */
export function parseWorkbookBuffer(buf: Buffer | ArrayBuffer): string[][] {
  const wb = XLSX.read(buf, { type: "buffer" })
  const sheetName = wb.SheetNames[0]
  if (!sheetName) return []
  const ws = wb.Sheets[sheetName]
  if (!ws) return []
  return sheetToAoa(ws)
}

/**
 * Parse EVERY sheet of an .xlsx buffer and return the union of their data
 * rows. Each sheet is treated as `[headers, ...rows]`; the headers of the
 * first non-empty sheet become the result headers and every sheet's rows are
 * appended, remapped to those headers. Used when importing a multi-sheet
 * marks workbook back into a single logical table.
 */
export function parseWorkbookAllSheets(buf: Buffer | ArrayBuffer): string[][] {
  const wb = XLSX.read(buf, { type: "buffer" })
  let headers: string[] | null = null
  const body: string[][] = []
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws) continue
    const aoa = sheetToAoa(ws)
    if (aoa.length < 2) continue
    const sheetHeaders = aoa[0]
    if (!headers) headers = sheetHeaders
    for (const row of aoa.slice(1)) {
      // Remap each row onto the canonical header order so differing sheet
      // column orders still line up.
      const remapped = headers.map((h) => {
        const idx = sheetHeaders.indexOf(h)
        return idx >= 0 && row[idx] !== undefined ? row[idx] : ""
      })
      body.push(remapped)
    }
  }
  return headers ? [headers, ...body] : []
}

/** Build an .xlsx buffer from an array-of-arrays. */
export function buildWorkbookBuffer(aoa: Cell[][], sheetName = "Sheet1"): Buffer {
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheetName, new Set()))
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer
}

/**
 * Excel sheet names cannot exceed 31 chars, must be non-empty, cannot contain
 * any of : \ / ? * [ ] and must be unique within the workbook. This normalizes
 * a candidate name and guarantees uniqueness against the names already used.
 */
export function sanitizeSheetName(name: string, used: Set<string>): string {
  let base = (name || "Sheet").replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31)
  if (!base) base = "Sheet"
  let candidate = base
  let n = 2
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` (${n})`
    candidate = base.slice(0, 31 - suffix.length) + suffix
    n += 1
  }
  used.add(candidate.toLowerCase())
  return candidate
}

/** Build a single .xlsx workbook containing one sheet per entry. */
export function buildMultiSheetWorkbookBuffer(sheets: { name: string; aoa: Cell[][] }[]): Buffer {
  const wb = XLSX.utils.book_new()
  const used = new Set<string>()
  if (sheets.length === 0) {
    // A workbook must have at least one sheet.
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[]]), "Sheet1")
    return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer
  }
  for (const sheet of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(sheet.aoa)
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheet.name, used))
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer
}
