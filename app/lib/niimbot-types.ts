export interface PrinterModel {
  label: string
  id: number
  dpi: number
  protocol: string
  task: string
  density: number
  label_type: number
  speed: number
  name_prefixes: string[]
}

export interface LabelSize {
  label: string
  code?: string
  rfid_barcodes?: string[]
  w_mm: number
  h_mm: number
  w_px: number
  h_px: number
  margin?: number
  offset_y_px?: number
  label_type?: number
  shape?: "round2" | "cable"
  dpi: number
}

export interface RfidColorMeta {
  name: string
  dot: string
  tint: string
}

export interface Registry {
  models: Record<string, PrinterModel>
  sizes: Record<string, LabelSize>
  rfid_colors?: Record<string, RfidColorMeta>
  default_model: string
  default_size: string
}

export interface RfidTag {
  tagPresent?: boolean
  uuid?: string
  barCode?: string
  serialNumber?: string
  printLimit?: number
  allPaper?: number
  usedPaper?: number
  consumablesType?: number
  capacity?: number
}

export interface PrinterReadinessState {
  ready: boolean | null
  reasons: string[]
  batteryText?: string
}

export interface SavedRollRecord {
  size: string
  name?: string
  w_mm?: number
  h_mm?: number
  label_type?: number
  offset_y_px?: number
  rotation?: 0 | 90 | 180 | 270
}

export interface NiimbotApi {
  VERSION?: string
  DEBUG?: boolean
  isSupported: () => boolean
  isSerialSupported?: () => boolean
  identify: (model?: PrinterModel) => Promise<{
    modelId?: number
    protocolVersion?: number
    deviceName?: string
    label?: string
    task?: string
    dpi?: number
  }>
  identifySerial?: (model?: PrinterModel) => Promise<{
    modelId?: number
    protocolVersion?: number
    deviceName?: string
    label?: string
    task?: string
    dpi?: number
  }>
  disconnect: () => Promise<void>
  getStatus: (opts?: { rfidTimeoutMs?: number }) => Promise<{
    decoded?: { rfid?: RfidTag }
    [key: string]: unknown
  }>
  readiness: (st: Record<string, unknown>) => {
    ready: boolean | null
    reasons: string[]
  }
  battery: (
    st: Record<string, unknown>
  ) => { percent?: number; text?: string } | null
  printImage: (
    url: string,
    opts: {
      model: PrinterModel
      size: LabelSize
      copies?: number
      onProgress?: (p: {
        phase?: string
        page?: number
        total?: number
        pct?: number
      }) => void
    }
  ) => Promise<void>
  printBatch?: (
    urls: string[],
    opts: {
      model: PrinterModel
      size: LabelSize
      onProgress?: (
        p:
          | string
          | {
              phase?: string
              page?: number
              total?: number
              pct?: number
            }
      ) => void
    }
  ) => Promise<void>
}

export interface LabelMemoryStore {
  all: () => Record<string, SavedRollRecord>
  recall: (barCode: string) => SavedRollRecord | null
  remember: (barCode: string, rec: SavedRollRecord) => boolean
  forget: (barCode: string) => boolean
}

export const LABEL_TYPES: { value: number; label: string }[] = [
  { value: 1, label: "1 — With Gaps (Default)" },
  { value: 5, label: "5 — Transparent (TT)" },
  { value: 2, label: "2 — Black Mark" },
  { value: 3, label: "3 — Continuous" },
  { value: 4, label: "4 — Perforated" },
  { value: 6, label: "6 — PVC Tag" },
]

export const LABEL_SYMBOLS = [
  "★",
  "♥",
  "✔",
  "✖",
  "⚠",
  "⚡",
  "☎",
  "✉",
  "☺",
  "▲",
  "●",
  "➜",
] as const

export function labelTypeName(v?: number) {
  return LABEL_TYPES.find((t) => t.value === v)?.label ?? `Type ${v ?? "?"}`
}

export function formatNowTimestamp() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
