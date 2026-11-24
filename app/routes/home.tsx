import { useCallback, useEffect, useRef, useState } from "react"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlertTriangle,
  Barcode,
  Battery,
  Bluetooth,
  BluetoothOff,
  Bold,
  CheckCircle2,
  CircleHelp,
  Clock,
  Copy,
  Crosshair,
  Italic,
  Layers,
  Move,
  Plus,
  Printer,
  QrCode,
  Radio,
  RefreshCw,
  RotateCw,
  Save,
  Terminal,
  Trash2,
  Type,
  Underline,
  Usb,
} from "lucide-react"

import { LABEL_ICONS } from "~/lib/label-icons"
import {
  clampElementToSafeBox,
  getSafeBoxes,
  loadIconSvgMap,
  renderFreeElementsToCanvas,
  renderLabelToCanvas,
  type CableMode,
  type ContentMode,
  type FontFamilyKey,
  type LabelElement,
  type TextAlignMode,
} from "~/lib/label-renderer"

import { Badge } from "~/components/ui/badge"
import { Button } from "~/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card"
import { Input } from "~/components/ui/input"
import { Label } from "~/components/ui/label"
import { Separator } from "~/components/ui/separator"
import { Textarea } from "~/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip"

interface PrinterModel {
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

interface LabelSize {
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

interface RfidColorMeta {
  name: string
  dot: string
  tint: string
}

interface Registry {
  models: Record<string, PrinterModel>
  sizes: Record<string, LabelSize>
  rfid_colors?: Record<string, RfidColorMeta>
  default_model: string
  default_size: string
}

interface RfidTag {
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

interface PrinterReadinessState {
  ready: boolean | null
  reasons: string[]
  batteryText?: string
}

interface SavedRollRecord {
  size: string
  name?: string
  w_mm?: number
  h_mm?: number
  label_type?: number
  offset_y_px?: number
  rotation?: 0 | 90 | 180 | 270
}

function labelTypeName(v?: number) {
  return LABEL_TYPES.find((t) => t.value === v)?.label ?? `Type ${v ?? "?"}`
}

function formatNowTimestamp() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

interface NiimbotApi {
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

interface LabelMemoryStore {
  all: () => Record<string, SavedRollRecord>
  recall: (barCode: string) => SavedRollRecord | null
  remember: (barCode: string, rec: SavedRollRecord) => boolean
  forget: (barCode: string) => boolean
}

declare global {
  interface Window {
    Niimbot?: NiimbotApi
    NiimbotLabelMemory?: {
      create: (opts: { key: string }) => LabelMemoryStore
    }
  }
}

const LABEL_TYPES: { value: number; label: string }[] = [
  { value: 1, label: "1 — With Gaps (Default)" },
  { value: 5, label: "5 — Transparent (TT)" },
  { value: 2, label: "2 — Black Mark" },
  { value: 3, label: "3 — Continuous" },
  { value: 4, label: "4 — Perforated" },
  { value: 6, label: "6 — PVC Tag" },
]

function InfoTip({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label={text}
        className="inline-flex cursor-help items-center text-muted-foreground transition-colors hover:text-foreground"
      >
        <CircleHelp className="size-3.5" />
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

export function meta() {
  return [
    { title: "Niimbot Web Bluetooth Studio" },
    {
      name: "description",
      content: "Print Niimbot labels directly from your browser via Web Bluetooth",
    },
  ]
}

export default function Home() {
  const [registry, setRegistry] = useState<Registry | null>(null)
  const [modelKey, setModelKey] = useState("d110m")
  const [sizeKey, setSizeKey] = useState("T12x40_d110m")
  const [labelText, setLabelText] = useState("NIIMBOT\nWeb Bluetooth v2")
  const [cableMode, setCableMode] = useState<CableMode>("mirror")
  const [sideBText, setSideBText] = useState("SIDE B\nPORT 01")
  const [density, setDensity] = useState(3)
  const [copies, setCopies] = useState(1)
  const [labelType, setLabelType] = useState(1)
  const [offsetY, setOffsetY] = useState(0)
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(90)
  const [printBorder, setPrintBorder] = useState(false)

  const [contentMode, setContentMode] = useState<ContentMode>("text")
  const [codeValue, setCodeValue] = useState("")
  const [includeTime, setIncludeTime] = useState(false)
  const [timeText, setTimeText] = useState("")
  const [bold, setBold] = useState(true)
  const [italic, setItalic] = useState(false)
  const [underline, setUnderline] = useState(false)
  const [textAlign, setTextAlign] = useState<TextAlignMode>("center")
  const [fontSize, setFontSize] = useState<number | "auto">("auto")
  const [lineSpacing, setLineSpacing] = useState(1.2)
  const [fontFamily, setFontFamily] = useState<FontFamilyKey>("sans")
  const [iconSearch, setIconSearch] = useState("")
  const [iconsReady, setIconsReady] = useState(false)

  const [freeMode, setFreeMode] = useState(false)
  const [elements, setElements] = useState<LabelElement[]>([])
  const [selectedElId, setSelectedElId] = useState<string | null>(null)
  const [batchMode, setBatchMode] = useState(false)
  const [batchText, setBatchText] = useState("PORT-01\nPORT-02\nPORT-03")
  const [batchPreviewIdx, setBatchPreviewIdx] = useState(0)
  const [seqPrefix, setSeqPrefix] = useState("PORT-")
  const [seqStart, setSeqStart] = useState(1)
  const [seqEnd, setSeqEnd] = useState(5)
  const [snapGuides, setSnapGuides] = useState<{ cx: boolean; cy: boolean }>({
    cx: false,
    cy: false,
  })
  const dragRef = useRef<{
    id: string
    mode: "move" | "resize"
    startX: number
    startY: number
    origX: number
    origY: number
    origW: number
    origH: number
    scaleX: number
    scaleY: number
  } | null>(null)

  const [bleSupported, setBleSupported] = useState<boolean | null>(null)
  const [serialSupported, setSerialSupported] = useState(false)
  const [connectedInfo, setConnectedInfo] = useState<string | null>(null)
  const [printerState, setPrinterState] =
    useState<PrinterReadinessState | null>(null)
  const [statusText, setStatusText] = useState(
    "Ready. Select a printer and connect."
  )
  const [busy, setBusy] = useState(false)
  const [debugMode, setDebugMode] = useState(false)
  const [logs, setLogs] = useState<string[]>([])

  const [rfidTag, setRfidTag] = useState<RfidTag | null>(null)
  const [rollName, setRollName] = useState("")
  const [savedRolls, setSavedRolls] = useState<Record<string, SavedRollRecord>>(
    {}
  )

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const labelTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const iconHolderRef = useRef<HTMLSpanElement | null>(null)
  const iconImgsRef = useRef<Record<string, HTMLImageElement>>({})
  const memoryRef = useRef<LabelMemoryStore | null>(null)
  const lastRfidBarcodeRef = useRef<string | null>(null)
  const lastReadyKeyRef = useRef<string | null>(null)
  const pollingRef = useRef(false)

  const appendLog = useCallback((line: string) => {
    const ts = new Date().toLocaleTimeString()
    setLogs((prev) => [...prev.slice(-199), `[${ts}] ${line}`])
  }, [])

  const refreshSavedRolls = useCallback(() => {
    if (memoryRef.current) {
      setSavedRolls(memoryRef.current.all())
    }
  }, [])

  useEffect(() => {
    const hasBle =
      typeof navigator !== "undefined" &&
      Boolean((navigator as Navigator & { bluetooth?: unknown }).bluetooth)
    const hasSerial =
      typeof navigator !== "undefined" &&
      Boolean((navigator as Navigator & { serial?: unknown }).serial)
    setBleSupported(hasBle)
    setSerialSupported(hasSerial)
    if (window.NiimbotLabelMemory) {
      memoryRef.current = window.NiimbotLabelMemory.create({
        key: "niimbot-v2:rolls",
      })
      refreshSavedRolls()
    }
    fetch("/registry.json")
      .then((r) => r.json())
      .then((data: Registry) => {
        setRegistry(data)
        if (data.models.d110m) {
          setModelKey("d110m")
          setSizeKey("T12x40_d110m")
        } else {
          if (data.default_model) setModelKey(data.default_model)
          if (data.default_size) setSizeKey(data.default_size)
        }
      })
      .catch((err) => {
        setStatusText(`Failed to load registry.json: ${String(err)}`)
      })
  }, [refreshSavedRolls])

  useEffect(() => {
    if (window.Niimbot) {
      window.Niimbot.DEBUG = debugMode
    }
  }, [debugMode])

  useEffect(() => {
    const origLog = console.log
    const origWarn = console.warn
    const origErr = console.error

    console.log = (...args: unknown[]) => {
      origLog(...args)
      const msg = args
        .map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
        .join(" ")
      if (msg.includes("[niimbot]")) appendLog(msg)
    }
    console.warn = (...args: unknown[]) => {
      origWarn(...args)
      appendLog(`WARN: ${args.map(String).join(" ")}`)
    }
    console.error = (...args: unknown[]) => {
      origErr(...args)
      appendLog(`ERR: ${args.map(String).join(" ")}`)
    }

    return () => {
      console.log = origLog
      console.warn = origWarn
      console.error = origErr
    }
  }, [appendLog])

  const selectedModel = registry?.models[modelKey]
  const selectedSize = registry?.sizes[sizeKey]
  const isCableSplit = selectedSize?.shape === "cable" && selectedSize.h_mm >= 50
  const isRoundSplit = selectedSize?.shape === "round2"
  const isDualZone = isCableSplit || isRoundSplit

  function handleSizeChange(nextKey: string) {
    setSizeKey(nextKey)
    const sz = registry?.sizes[nextKey]
    if (sz) {
      if (sz.label_type != null) setLabelType(sz.label_type)
      setOffsetY(sz.offset_y_px ?? 0)
    }
  }

  useEffect(() => {
    if (!iconHolderRef.current) return
    const map: Record<string, string> = {}
    iconHolderRef.current
      .querySelectorAll<SVGElement>("svg[data-icon-id]")
      .forEach((svg) => {
        const id = svg.getAttribute("data-icon-id")
        if (id) map[id] = svg.outerHTML
      })
    void loadIconSvgMap(map).then((loaded) => {
      iconImgsRef.current = loaded
      setIconsReady(true)
    })
  }, [])

  useEffect(() => {
    if (!includeTime) {
      setTimeText("")
      return
    }
    setTimeText(formatNowTimestamp())
    const id = window.setInterval(() => {
      setTimeText(formatNowTimestamp())
    }, 15000)
    return () => window.clearInterval(id)
  }, [includeTime])

  const safeBoxes = selectedSize
    ? getSafeBoxes({
      w_px: selectedSize.w_px,
      h_px: selectedSize.h_px,
      h_mm: selectedSize.h_mm,
      isCableSplit,
      isRoundSplit,
    })
    : []

  const selectedElement =
    elements.find((e) => e.id === selectedElId) ?? elements[0] ?? null

  useEffect(() => {
    if (!freeMode || safeBoxes.length === 0) return
    setElements((prev) =>
      prev.map((el) => clampElementToSafeBox(el, safeBoxes))
    )
  }, [
    freeMode,
    selectedSize?.w_px,
    selectedSize?.h_px,
    isCableSplit,
    isRoundSplit,
  ])

  const batchItems = batchText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
  const safeBatchIdx =
    batchItems.length > 0
      ? Math.min(batchPreviewIdx, batchItems.length - 1)
      : 0

  const renderBatchItemToCanvas = useCallback(
    async (targetCanvas: HTMLCanvasElement, rawLine: string) => {
      if (!selectedSize) return
      const parts = rawLine.split("|").map((p) => p.trim())
      const primary = parts[0] || ""
      const secondary = parts[1] ?? primary
      if (freeMode && elements.length > 0) {
        let partIdx = 0
        const mapped = elements.map((el) => {
          const val = parts[partIdx] ?? parts[0] ?? ""
          partIdx++
          return el.kind === "text"
            ? { ...el, text: val }
            : { ...el, codeValue: val }
        })
        await renderFreeElementsToCanvas(targetCanvas, mapped, {
          w_px: selectedSize.w_px,
          h_px: selectedSize.h_px,
          h_mm: selectedSize.h_mm,
          isCableSplit,
          isRoundSplit,
          printBorder,
          iconSvgs: iconImgsRef.current,
        })
      } else {
        await renderLabelToCanvas(targetCanvas, {
          w_px: selectedSize.w_px,
          h_px: selectedSize.h_px,
          h_mm: selectedSize.h_mm,
          text: primary,
          sideBText: isDualZone ? secondary : sideBText,
          cableMode,
          isCableSplit,
          isRoundSplit,
          rotation,
          printBorder,
          bold,
          italic,
          underline,
          textAlign,
          fontSize,
          lineSpacing,
          fontFamily,
          contentMode,
          codeValue: secondary,
          timeStampText: includeTime
            ? timeText || formatNowTimestamp()
            : undefined,
          iconSvgs: iconImgsRef.current,
        })
      }
    },
    [
      selectedSize,
      freeMode,
      elements,
      isCableSplit,
      isRoundSplit,
      isDualZone,
      printBorder,
      sideBText,
      cableMode,
      rotation,
      bold,
      italic,
      underline,
      textAlign,
      fontSize,
      lineSpacing,
      fontFamily,
      contentMode,
      includeTime,
      timeText,
    ]
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !selectedSize) return

    let cancelled = false
    const renderPromise = batchMode
      ? renderBatchItemToCanvas(
          canvas,
          batchItems[safeBatchIdx] ?? "EMPTY"
        )
      : freeMode
      ? renderFreeElementsToCanvas(canvas, elements, {
        w_px: selectedSize.w_px,
        h_px: selectedSize.h_px,
        h_mm: selectedSize.h_mm,
        isCableSplit,
        isRoundSplit,
        printBorder,
        iconSvgs: iconImgsRef.current,
      })
      : renderLabelToCanvas(canvas, {
        w_px: selectedSize.w_px,
        h_px: selectedSize.h_px,
        h_mm: selectedSize.h_mm,
        text: labelText,
        sideBText,
        cableMode,
        isCableSplit,
        isRoundSplit,
        rotation,
        printBorder,
        bold,
        italic,
        underline,
        textAlign,
        fontSize,
        lineSpacing,
        fontFamily,
        contentMode,
        codeValue,
        timeStampText: includeTime
          ? timeText || formatNowTimestamp()
          : undefined,
        iconSvgs: iconImgsRef.current,
      })

    void renderPromise.catch(() => {
      if (!cancelled) {
        // Ignore transient render errors during fast typing
      }
    }, [
      batchMode,
      batchText,
      safeBatchIdx,
      renderBatchItemToCanvas,
      freeMode,
      elements,
      selectedSize,
      labelText,
      sideBText,
      cableMode,
      rotation,
      isCableSplit,
      isRoundSplit,
      printBorder,
      bold,
      italic,
      underline,
      textAlign,
      fontSize,
      lineSpacing,
      fontFamily,
      contentMode,
      codeValue,
      includeTime,
      timeText,
      iconsReady,
    ])

    return () => {
      cancelled = true
    }
  }, [
    freeMode,
    elements,
    selectedSize,
    labelText,
    sideBText,
    cableMode,
    rotation,
    isCableSplit,
    isRoundSplit,
    printBorder,
    bold,
    italic,
    underline,
    textAlign,
    fontSize,
    lineSpacing,
    fontFamily,
    contentMode,
    codeValue,
    includeTime,
    timeText,
    iconsReady,
  ])

  const applyStatusSnapshot = useCallback(
    (st: { decoded?: { rfid?: RfidTag };[key: string]: unknown }) => {
      if (!window.Niimbot) return null
      const ready = window.Niimbot.readiness(st)
      const bat = window.Niimbot.battery(st)
      const batteryText = bat
        ? (bat.text ?? (bat.percent != null ? `${bat.percent}%` : undefined))
        : undefined
      const state: PrinterReadinessState = {
        ready: ready.ready,
        reasons: ready.reasons ?? [],
        batteryText,
      }
      setPrinterState(state)
      return state
    },
    []
  )

  const readRfidAndStatus = useCallback(async () => {
    if (!window.Niimbot) return { rfid: null, state: null }
    let rfid: RfidTag | null = null
    let lastStatus: { decoded?: { rfid?: RfidTag };[key: string]: unknown } | null =
      null

    for (let attempt = 1; attempt <= 2 && !rfid; attempt++) {
      const st = await window.Niimbot.getStatus({ rfidTimeoutMs: 1500 })
      lastStatus = st
      const r = st?.decoded?.rfid
      if (r && r.tagPresent && r.barCode) {
        rfid = r
        break
      }
      if (attempt === 1) {
        await new Promise((res) => setTimeout(res, 350))
      }
    }

    const state = lastStatus ? applyStatusSnapshot(lastStatus) : null
    if (state) {
      lastReadyKeyRef.current = `${state.ready}:${state.reasons.join(",")}`
    }
    setRfidTag(rfid)
    lastRfidBarcodeRef.current = rfid?.barCode ?? null

    if (!rfid?.barCode) {
      appendLog("RFID: no tag detected (check roll & lid).")
      return { rfid: null, state }
    }

    const totalCap = rfid.capacity ?? rfid.printLimit ?? rfid.allPaper
    appendLog(
      `RFID detected: barcode=${rfid.barCode} serial=${rfid.serialNumber ?? "?"} type=${rfid.consumablesType ?? "?"} used=${rfid.usedPaper ?? "?"}/${totalCap ?? "?"}`
    )

    if (
      rfid.consumablesType != null &&
      LABEL_TYPES.some((t) => t.value === rfid.consumablesType)
    ) {
      setLabelType(rfid.consumablesType)
    }

    const known = memoryRef.current?.recall(rfid.barCode)
    if (known) {
      if (known.size && registry?.sizes[known.size]) {
        setSizeKey(known.size)
      }
      if (known.label_type != null) setLabelType(known.label_type)
      if (known.offset_y_px != null) setOffsetY(known.offset_y_px)
      if (known.rotation != null) setRotation(known.rotation)
      if (known.name) setRollName(known.name)
      appendLog(
        `RFID matched saved roll: ${known.name || known.size} (${rfid.barCode})`
      )
      setStatusText(
        `RFID auto-matched: ${known.name || known.size} (barcode ${rfid.barCode})`
      )
    } else if (registry) {
      const regMatch = Object.entries(registry.sizes).find(([, s]) =>
        s.rfid_barcodes?.includes(rfid.barCode!)
      )
      if (regMatch) {
        const [matchedKey, matchedSize] = regMatch
        setSizeKey(matchedKey)
        if (matchedSize.label_type != null) setLabelType(matchedSize.label_type)
        setOffsetY(matchedSize.offset_y_px ?? 0)
        setRollName(matchedSize.code || matchedSize.label)
        appendLog(
          `RFID matched built-in preset: ${matchedSize.label} (${rfid.barCode})`
        )
        setStatusText(
          `RFID auto-detected: ${matchedSize.label} (barcode ${rfid.barCode})`
        )
      } else {
        setRollName(selectedSize?.code || selectedSize?.label || "")
        setStatusText(
          `New RFID detected (${rfid.barCode}). Choose matching Label Size and click Save.`
        )
      }
    }

    return { rfid, state }
  }, [appendLog, applyStatusSnapshot, registry, selectedSize])

  useEffect(() => {
    if (!connectedInfo || busy) return

    let cancelled = false
    const timer = window.setInterval(async () => {
      if (cancelled || pollingRef.current || !window.Niimbot) return
      pollingRef.current = true
      try {
        const st = await window.Niimbot.getStatus({ rfidTimeoutMs: 500 })
        if (cancelled) return
        const state = applyStatusSnapshot(st)
        if (state) {
          const nextKey = `${state.ready}:${state.reasons.join(",")}`
          if (lastReadyKeyRef.current !== nextKey) {
            lastReadyKeyRef.current = nextKey
            if (state.ready === true) {
              appendLog("Printer status: Ready (lid closed, paper detected).")
            } else if (state.ready === false) {
              appendLog(
                `WARN: Printer Not Ready (${state.reasons.join(", ") || "unknown"}).`
              )
            } else {
              appendLog(
                `Printer status unverified (${state.reasons.join(", ") || "unknown"}).`
              )
            }
          }
        }

        const r = st?.decoded?.rfid
        if (r && r.tagPresent && r.barCode) {
          setRfidTag(r)
          if (lastRfidBarcodeRef.current !== r.barCode) {
            lastRfidBarcodeRef.current = r.barCode
            const known = memoryRef.current?.recall(r.barCode)
            if (known) {
              if (known.size && registry?.sizes[known.size]) {
                setSizeKey(known.size)
              }
              if (known.label_type != null) setLabelType(known.label_type)
              if (known.offset_y_px != null) setOffsetY(known.offset_y_px)
              if (known.rotation != null) setRotation(known.rotation)
              if (known.name) setRollName(known.name)
              appendLog(
                `RFID auto-switched roll: ${known.name || known.size} (${r.barCode})`
              )
            } else if (registry) {
              const regMatch = Object.entries(registry.sizes).find(([, s]) =>
                s.rfid_barcodes?.includes(r.barCode!)
              )
              if (regMatch) {
                const [matchedKey, matchedSize] = regMatch
                setSizeKey(matchedKey)
                if (matchedSize.label_type != null) {
                  setLabelType(matchedSize.label_type)
                }
                setOffsetY(matchedSize.offset_y_px ?? 0)
                setRollName(matchedSize.code || matchedSize.label)
                appendLog(
                  `RFID auto-switched preset: ${matchedSize.label} (${r.barCode})`
                )
              } else {
                appendLog(`RFID new roll detected: barcode=${r.barCode}`)
              }
            }
          }
        } else if (r && r.tagPresent === false && lastRfidBarcodeRef.current) {
          setRfidTag(null)
          lastRfidBarcodeRef.current = null
          appendLog("RFID: roll removed (no tag detected).")
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        if (/device has been lost|not connected|port.*closed|gatt|disconnected/i.test(msg)) {
          setConnectedInfo(null)
          setPrinterState(null)
          setRfidTag(null)
          lastReadyKeyRef.current = ""
          lastRfidBarcodeRef.current = null
          setStatusText("Printer disconnected (connection lost).")
          appendLog(`Disconnected: ${msg}`)
        }
      } finally {
        pollingRef.current = false
      }
    }, 3000)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [connectedInfo, busy, appendLog, applyStatusSnapshot, registry])

  function applyDetectedModel(
    info: { modelId?: number | null; label?: string | null; dpi?: number | null } | null | undefined,
    transportLabel: string
  ) {
    const matchedEntry =
      info?.modelId != null && registry
        ? Object.entries(registry.models).find(([, m]) => m.id === info.modelId)
        : undefined
    const targetModel = matchedEntry?.[1] ?? selectedModel
    const label = matchedEntry?.[1].label || info?.label || selectedModel?.label || "Printer"
    setConnectedInfo(
      transportLabel === "USB"
        ? `${label} (USB)`
        : `${label} (ID: ${info?.modelId ?? selectedModel?.id ?? "?"})`
    )

    if (matchedEntry && registry) {
      const [matchedKey, matchedModel] = matchedEntry
      if (matchedKey !== modelKey) {
        setModelKey(matchedKey)
        setDensity(matchedModel.density ?? 3)
        appendLog(`Auto-detected printer: ${matchedModel.label} (${matchedModel.dpi} dpi)`)

        // If current size doesn't match the detected printer's dpi or belongs to a different
        // model family (e.g. D110_M vs D101), switch to the first compatible size; RFID
        // auto-detect right after will still override this if a saved roll matches.
        const curSize = registry.sizes[sizeKey]
        const wrongDpi = !curSize || curSize.dpi !== matchedModel.dpi
        const wrongTag =
          (matchedKey === "d101" && sizeKey.includes("d110m")) ||
          (matchedKey === "d110m" && sizeKey.includes("d101"))
        if (wrongDpi || wrongTag) {
          const fallbackSize = Object.entries(registry.sizes).find(([k, s]) => {
            if (s.dpi !== matchedModel.dpi) return false
            if (matchedKey === "d101") return k.includes("d101")
            if (matchedKey === "d110m") return k.includes("d110m")
            return true
          })
          if (fallbackSize) {
            handleSizeChange(fallbackSize[0])
          }
        }
      }
    }
    return targetModel?.label || label
  }

  async function handleConnect() {
    if (!window.Niimbot || !selectedModel) return
    setBusy(true)
    setStatusText("Connecting to printer via Web Bluetooth...")
    try {
      const allPrefixes = registry
        ? Array.from(
          new Set(
            Object.values(registry.models).flatMap((m) => m.name_prefixes || [])
          )
        )
        : selectedModel.name_prefixes || []
      const info = await window.Niimbot.identify({
        ...selectedModel,
        name_prefixes: allPrefixes,
      })
      appendLog(`Connected: ${JSON.stringify(info)}`)
      const label = applyDetectedModel(info, "BLE")

      setStatusText(`Connected to ${label}. Reading status & RFID...`)
      await readRfidAndStatus()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setStatusText(`Connection failed: ${msg}`)
      appendLog(`Connect error: ${msg}`)
    } finally {
      setBusy(false)
    }
  }

  async function handleConnectSerial() {
    if (!window.Niimbot?.identifySerial || !selectedModel) return
    setBusy(true)
    setStatusText("Connecting to printer via USB Serial...")
    try {
      const info = await window.Niimbot.identifySerial(selectedModel)
      appendLog(`Connected (USB Serial): ${JSON.stringify(info)}`)
      const label = applyDetectedModel(info, "USB")

      setStatusText(`Connected to ${label} via USB. Reading status & RFID...`)
      await readRfidAndStatus()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setStatusText(`USB connection failed: ${msg}`)
      appendLog(`USB connect error: ${msg}`)
    } finally {
      setBusy(false)
    }
  }

  async function handleDisconnect() {
    if (!window.Niimbot) return
    setBusy(true)
    try {
      await window.Niimbot.disconnect()
      setConnectedInfo(null)
      setPrinterState(null)
      setRfidTag(null)
      setStatusText("Disconnected.")
      appendLog("Disconnected.")
    } catch (err) {
      setStatusText(`Disconnect error: ${String(err)}`)
    } finally {
      setBusy(false)
    }
  }

  async function handleReadStatus() {
    if (!window.Niimbot) return
    setBusy(true)
    try {
      const st = await window.Niimbot.getStatus({ rfidTimeoutMs: 1500 })
      const state = applyStatusSnapshot(st)
      if (st?.decoded?.rfid?.barCode) {
        setRfidTag(st.decoded.rfid)
      }
      setStatusText(
        `Status: ${state?.ready === true ? "Ready" : state?.ready === false ? `NOT READY (${state.reasons.join(", ")})` : "Connected (status unverified)"} | Battery: ${state?.batteryText ?? "unknown"}`
      )
      appendLog(
        `Status: ${JSON.stringify({
          ready: state,
          rfid: st?.decoded?.rfid,
        })}`
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (/device has been lost|not connected|port.*closed|gatt|disconnected/i.test(msg)) {
        setConnectedInfo(null)
        setPrinterState(null)
        setRfidTag(null)
        lastReadyKeyRef.current = ""
        lastRfidBarcodeRef.current = null
      }
      setStatusText(`Read status failed: ${msg}`)
    } finally {
      setBusy(false)
    }
  }

  async function handleReadRfid() {
    if (!window.Niimbot) return
    setBusy(true)
    setStatusText("Reading RFID tag & printer status...")
    try {
      await readRfidAndStatus()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setStatusText(`RFID read failed: ${msg}`)
      appendLog(`RFID error: ${msg}`)
    } finally {
      setBusy(false)
    }
  }

  function handleSaveRoll() {
    if (!rfidTag?.barCode || !memoryRef.current || !selectedSize) return
    const rec: SavedRollRecord = {
      size: sizeKey,
      name: rollName.trim() || selectedSize.label,
      w_mm: selectedSize.w_mm,
      h_mm: selectedSize.h_mm,
      label_type: labelType,
      offset_y_px: offsetY,
      rotation,
    }
    memoryRef.current.remember(rfidTag.barCode, rec)
    refreshSavedRolls()
    appendLog(`Saved RFID ${rfidTag.barCode} -> ${rec.name} (${sizeKey})`)
    setStatusText(`Saved RFID ${rfidTag.barCode} → ${rec.name}`)
  }

  function handleForgetRoll(barCode: string) {
    if (!memoryRef.current) return
    memoryRef.current.forget(barCode)
    refreshSavedRolls()
    appendLog(`Removed saved RFID ${barCode}`)
  }

  async function handleCopyRollsJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(savedRolls, null, 2))
      setStatusText("Copied saved RFID rolls JSON to clipboard.")
    } catch {
      setStatusText("Could not copy to clipboard.")
    }
  }

  async function handlePrint() {
    if (
      !window.Niimbot ||
      !selectedModel ||
      !selectedSize ||
      !canvasRef.current
    ) {
      return
    }
    setBusy(true)
    try {
      if (connectedInfo) {
        setStatusText("Checking printer readiness before printing...")
        const st = await window.Niimbot.getStatus({ rfidTimeoutMs: 1200 })
        const state = applyStatusSnapshot(st)
        if (state && state.ready === false) {
          const reasonMsg = state.reasons.join(", ") || "printer not ready"
          setStatusText(`Print blocked — Printer NOT READY: ${reasonMsg}`)
          appendLog(`WARN: Print blocked (${reasonMsg})`)
          return
        }
      }

        if (batchMode) {
          if (!batchItems.length) {
            setStatusText("Batch list is empty — add at least 1 line.")
            return
          }
          if (!window.Niimbot.printBatch) {
            throw new Error("Driver does not support printBatch.")
          }
          setStatusText(`Rendering ${batchItems.length} batch labels...`)
          const offscreen = document.createElement("canvas")
          const urls: string[] = []
          for (const line of batchItems) {
            await renderBatchItemToCanvas(offscreen, line)
            urls.push(offscreen.toDataURL("image/png"))
          }
          setStatusText(`Starting batch print (${urls.length} labels)...`)
          await window.Niimbot.printBatch(urls, {
            model: { ...selectedModel, density, label_type: labelType },
            size: { ...selectedSize, offset_y_px: offsetY },
            onProgress: (p) => {
              if (typeof p === "string") {
                setStatusText(`Batch: ${p}`)
              } else {
                setStatusText(
                  `Batch${p.phase ? ` (${p.phase})` : ""}: label ${p.page ?? 1}/${p.total ?? urls.length} ${p.pct != null ? `${p.pct}%` : ""}`
                )
              }
            },
          })
          setStatusText(`Printed ${urls.length} batch label(s) successfully.`)
          appendLog(`Batch print complete (${urls.length} labels).`)
        } else {
          setStatusText("Starting print job...")
          const dataUrl = canvasRef.current.toDataURL("image/png")
          await window.Niimbot.printImage(dataUrl, {
            model: { ...selectedModel, density, label_type: labelType },
            size: { ...selectedSize, offset_y_px: offsetY },
            copies,
            onProgress: (p) => {
              setStatusText(
                `Printing${p.phase ? ` (${p.phase})` : ""}: page ${p.page ?? 1}/${p.total ?? copies} ${p.pct != null ? `${p.pct}%` : ""}`
              )
            },
          })
          setStatusText(`Printed ${copies} label(s) successfully.`)
          appendLog(`Print complete (${copies} copies).`)
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        setStatusText(`Print error: ${msg}`)
        appendLog(`Print error: ${msg}`)
      } finally {
        setBusy(false)
      }
    }
  }

  const savedRollEntries = Object.entries(savedRolls)
  const filteredIcons = LABEL_ICONS.filter(
    (i) =>
      !iconSearch.trim() ||
      i.label.toLowerCase().includes(iconSearch.toLowerCase()) ||
      i.id.toLowerCase().includes(iconSearch.toLowerCase())
  )

  function makeFreeElement(
    kind: "text" | "qr" | "barcode",
    box: { id: "main" | "A" | "B"; x: number; y: number; w: number; h: number },
    override?: Partial<LabelElement>
  ): LabelElement {
    const id = `el-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    let w = box.w
    let h = box.h
    if (kind === "qr") {
      const dim = Math.max(24, Math.min(box.w, box.h, Math.round(Math.min(box.w, box.h) * 0.72)))
      w = dim
      h = dim
    } else if (kind === "barcode") {
      w = Math.max(24, Math.round(box.w * 0.9))
      h = Math.max(24, Math.round(box.h * 0.45))
    }
    const base: LabelElement = {
      id,
      kind,
      zone: box.id,
      x: Math.round(box.x + (box.w - w) / 2),
      y: Math.round(box.y + (box.h - h) / 2),
      w,
      h,
      rotation,
      text: kind === "text" ? "Text Block" : "",
      fontFamily,
      fontSize,
      bold,
      italic,
      underline,
      textAlign,
      lineSpacing,
      codeValue: codeValue || labelText.split("\n")[0] || "NIIMBOT",
      showBarcodeText: false,
      ...override,
    }
    return clampElementToSafeBox(base, safeBoxes)
  }

  function enterFreeMode(addKind?: "text" | "qr" | "barcode") {
    const primaryBox = safeBoxes[0] ?? { id: "main" as const, x: 4, y: 4, w: 88, h: 312 }
    let nextElements = elements
    let nextSel = selectedElId

    if (nextElements.length === 0) {
      const seeded: LabelElement[] = []
      const first = makeFreeElement("text", primaryBox, {
        text: labelText || "NIIMBOT",
      })
      if (addKind) {
        // Shrink seeded text to upper half so the newly added block has room
        first.h = Math.max(24, Math.floor(primaryBox.h * 0.48))
        first.y = primaryBox.y
      }
      seeded.push(clampElementToSafeBox(first, safeBoxes))
      if (isDualZone && safeBoxes[1]) {
        const bEl = makeFreeElement("text", safeBoxes[1], {
          text: cableMode === "different" ? sideBText : labelText,
          rotation: cableMode === "mirror" ? (((rotation + 180) % 360) as 0 | 90 | 180 | 270) : rotation,
        })
        seeded.push(bEl)
      }
      nextElements = seeded
      nextSel = seeded[0].id
    }

    if (addKind) {
      const box =
        safeBoxes.find((b) => b.id === selectedElement?.zone) ?? primaryBox
      const added = makeFreeElement(addKind, box, {
        text: addKind === "text" ? `Text ${nextElements.filter((e) => e.kind === "text").length + 1}` : "",
        h: Math.max(24, Math.floor(box.h * (addKind === "text" ? 0.38 : 0.45))),
      })
      added.y = Math.min(
        box.y + box.h - added.h,
        box.y + Math.floor(box.h * 0.52)
      )
      nextElements = [...nextElements, clampElementToSafeBox(added, safeBoxes)]
      nextSel = added.id
    }

    setElements(nextElements)
    setSelectedElId(nextSel)
    setFreeMode(true)
  }

  function updateSelectedEl(patch: Partial<LabelElement>) {
    if (!selectedElement) return
    setElements((prev) =>
      prev.map((el) =>
        el.id === selectedElement.id
          ? clampElementToSafeBox({ ...el, ...patch }, safeBoxes)
          : el
      )
    )
  }

  function deleteSelectedEl() {
    if (!selectedElement || elements.length <= 1) return
    const remaining = elements.filter((el) => el.id !== selectedElement.id)
    setElements(remaining)
    setSelectedElId(remaining[0]?.id ?? null)
  }

  function centerSelectedEl() {
    if (!selectedElement) return
    const box = safeBoxes.find((b) => b.id === selectedElement.zone) ?? safeBoxes[0]
    if (!box) return
    updateSelectedEl({
      x: Math.round(box.x + (box.w - selectedElement.w) / 2),
      y: Math.round(box.y + (box.h - selectedElement.h) / 2),
    })
  }

  function insertIntoLabelText(token: string) {
    const el = labelTextareaRef.current
    if (freeMode && selectedElement && selectedElement.kind === "text") {
      if (!el) {
        updateSelectedEl({ text: selectedElement.text + token })
        return
      }
      const start = el.selectionStart ?? selectedElement.text.length
      const end = el.selectionEnd ?? selectedElement.text.length
      const next =
        selectedElement.text.slice(0, start) +
        token +
        selectedElement.text.slice(end)
      updateSelectedEl({ text: next })
      window.requestAnimationFrame(() => {
        el.focus()
        const pos = start + token.length
        el.setSelectionRange(pos, pos)
      })
      return
    }
    if (!el) {
      setLabelText((prev) => prev + token)
      return
    }
    const start = el.selectionStart ?? labelText.length
    const end = el.selectionEnd ?? labelText.length
    const next = labelText.slice(0, start) + token + labelText.slice(end)
    setLabelText(next)
    window.requestAnimationFrame(() => {
      el.focus()
      const pos = start + token.length
      el.setSelectionRange(pos, pos)
    })
  }
  const isBlockedByPrinter = Boolean(
    connectedInfo && printerState && printerState.ready === false
  )
  const rfidTotalCap =
    rfidTag?.capacity ?? rfidTag?.printLimit ?? rfidTag?.allPaper
  const rfidRemaining =
    rfidTotalCap != null && rfidTag?.usedPaper != null
      ? Math.max(0, rfidTotalCap - rfidTag.usedPaper)
      : null
  const activeRollColor =
    rfidTag?.barCode && registry?.rfid_colors
      ? registry.rfid_colors[rfidTag.barCode] ?? null
      : null

  return (
    <main className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <header className="sticky top-0 z-30 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-1.5 sm:justify-start sm:gap-2">
            <div className="flex items-center gap-2">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Printer className="size-4" />
              </div>
              <h1 className="text-sm font-semibold tracking-tight sm:text-lg">
                Niimbot Studio
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {bleSupported === false ? (
                <Badge variant="destructive" className="text-[11px]">
                  No BLE
                </Badge>
              ) : (
                <Badge
                  variant={connectedInfo ? "default" : "secondary"}
                  className="max-w-[165px] truncate text-[11px] sm:max-w-none"
                >
                  {connectedInfo ? connectedInfo : "Not Connected"}
                </Badge>
              )}
              {connectedInfo && printerState && printerState.ready !== null && (
                <Badge
                  variant="outline"
                  className={`text-[11px] ${printerState.ready
                    ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-red-500/50 bg-red-500/10 text-red-700 dark:text-red-300"
                    }`}
                >
                  {printerState.ready ? (
                    <CheckCircle2 className="mr-1 size-3" />
                  ) : (
                    <AlertTriangle className="mr-1 size-3" />
                  )}
                  {printerState.ready ? "Ready" : "Not Ready"}
                </Badge>
              )}
              {printerState?.batteryText && (
                <Badge variant="outline" className="gap-1 text-[11px]">
                  <Battery className="size-3" />
                  <span className="sm:hidden">
                    {printerState.batteryText.split(" ")[0]}
                  </span>
                  <span className="hidden sm:inline">
                    {printerState.batteryText}
                  </span>
                </Badge>
              )}
            </div>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            {!connectedInfo ? (
              <>
                <Button
                  size="sm"
                  className="flex-1 sm:flex-initial"
                  onClick={handleConnect}
                  disabled={busy || bleSupported === false}
                >
                  <Bluetooth className="mr-1.5 size-3.5" />
                  BLE
                </Button>
                {serialSupported && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 sm:flex-initial"
                    onClick={handleConnectSerial}
                    disabled={busy}
                    title="Connect via USB Cable (Web Serial)"
                  >
                    <Usb className="mr-1.5 size-3.5" />
                    USB
                  </Button>
                )}
              </>
            ) : (
              <Button
                size="sm"
                variant="outline"
                className="flex-1 sm:flex-initial"
                onClick={handleDisconnect}
                disabled={busy}
              >
                <BluetoothOff className="mr-1.5 size-3.5" />
                Disconnect
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              onClick={handleReadStatus}
              disabled={busy || !connectedInfo}
              title="Read Status"
            >
              <RefreshCw className="size-3.5 sm:mr-1.5" />
              <span className="hidden sm:inline">Read Status</span>
            </Button>
            <Button
              size="sm"
              className="flex-1 sm:flex-initial"
              onClick={handlePrint}
              disabled={busy || bleSupported === false || isBlockedByPrinter}
              title={
                isBlockedByPrinter
                  ? "Printer not ready — close lid and check paper"
                  : undefined
              }
            >
              <Printer className="mr-1.5 size-3.5" />
              Print
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-3 sm:p-6">
        {connectedInfo && printerState && printerState.ready === false && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/50 bg-red-500/10 px-4 py-2.5 text-sm text-red-700 dark:text-red-300">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                Printer Not Ready — Printing blocked (
                {printerState.reasons.join(", ")}). Close the lid and check the
                paper roll.
              </span>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={handleReadStatus}
              disabled={busy}
            >
              <RefreshCw className="mr-1.5 size-3.5" />
              Refresh Status
            </Button>
          </div>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Printer &amp; Label Setup
                </CardTitle>
                <CardDescription className="text-xs">
                  Model, roll size, sensor type, and text style.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="grid gap-2">
                  <Label htmlFor="model-select">Printer Model</Label>
                  <select
                    id="model-select"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
                    value={modelKey}
                    onChange={(e) => setModelKey(e.target.value)}
                    disabled={busy || !registry}
                  >
                    {registry &&
                      Object.entries(registry.models).map(([key, m]) => (
                        <option key={key} value={key}>
                          {m.label} ({m.dpi} dpi)
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="size-select">Label Size</Label>
                  <select
                    id="size-select"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
                    value={sizeKey}
                    onChange={(e) => handleSizeChange(e.target.value)}
                    disabled={busy || !registry}
                  >
                    {registry &&
                      Object.entries(registry.sizes).map(([key, s]) => (
                        <option key={key} value={key}>
                          {s.label} — {s.w_px}×{s.h_px} px ({s.dpi} dpi)
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="label-type-select">Label Type</Label>
                      <InfoTip text="Paper sensor mode: use 1 (With Gaps) for standard white labels, or 5 (Transparent) for clear TT rolls." />
                    </div>
                    <select
                      id="label-type-select"
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
                      value={labelType}
                      onChange={(e) => setLabelType(Number(e.target.value))}
                      disabled={busy}
                    >
                      {LABEL_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid gap-2">
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="offset-input">Offset Y (px)</Label>
                      <InfoTip text="Vertical alignment calibration (~8 px = 1 mm at 203 dpi). Negative shifts print up, positive shifts down." />
                    </div>
                    <Input
                      id="offset-input"
                      type="number"
                      min={-30}
                      max={30}
                      value={offsetY}
                      onChange={(e) => setOffsetY(Number(e.target.value) || 0)}
                      disabled={busy}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="density-input">Density (1-5)</Label>
                      <InfoTip text="Thermal printhead darkness (1 = lightest, 3 = balanced default, 5 = darkest). Higher values improve contrast on transparent rolls." />
                    </div>
                    <Input
                      id="density-input"
                      type="number"
                      min={1}
                      max={5}
                      value={density}
                      onChange={(e) => setDensity(Number(e.target.value) || 3)}
                      disabled={busy}
                    />
                  </div>
                  <div className="grid gap-2">
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="copies-input">Copies</Label>
                      <InfoTip text="Number of identical labels to print in a single print job." />
                    </div>
                    <Input
                      id="copies-input"
                      type="number"
                      min={1}
                      max={20}
                      value={copies}
                      onChange={(e) =>
                        setCopies(Math.max(1, Number(e.target.value) || 1))
                      }
                      disabled={busy}
                    />
                  </div>
                </div>

                {isDualZone && (
                  <div className="grid gap-2 rounded-md border bg-muted/40 p-3">
                    <div className="flex items-center gap-1.5">
                      <Label>
                        {isRoundSplit
                          ? "Dual Round Mode (Circle A + Circle B)"
                          : "Cable Flag Mode (37mm Side A + 37mm Side B)"}
                      </Label>
                      <InfoTip
                        text={
                          isRoundSplit
                            ? "Prints inside each circular sticker only. Mirror flips Circle B 180°."
                            : "Each side prints inside an 11×35 mm safe area. Mirror flips Side B 180° so both sides read upright when folded around a cable."
                        }
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          ["mirror", "Mirror (180°)"],
                          ["same", "Same"],
                          ["different", "Different Side B"],
                        ] as [CableMode, string][]
                      ).map(([mode, lbl]) => (
                        <Button
                          key={mode}
                          type="button"
                          size="sm"
                          variant={cableMode === mode ? "default" : "outline"}
                          onClick={() => setCableMode(mode)}
                        >
                          {lbl}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {!freeMode ? (
                  <div className="grid gap-2 rounded-md border bg-muted/30 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs font-medium">Content Mode</Label>
                      <Button
                        type="button"
                        size="sm"
                        variant={includeTime ? "default" : "outline"}
                        className="h-7 px-2 text-xs"
                        onClick={() => setIncludeTime((v) => !v)}
                      >
                        <Clock className="mr-1 size-3" />
                        Time: {includeTime ? "ON" : "OFF"}
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ["text", "Text", Type],
                          ["qr-text", "QR + Text", QrCode],
                          ["barcode-text", "Barcode + Text", Barcode],
                          ["qr", "QR Only", QrCode],
                          ["barcode", "Barcode Only", Barcode],
                        ] as const
                      ).map(([mode, lbl, Icon]) => (
                        <Button
                          key={mode}
                          type="button"
                          size="sm"
                          variant={contentMode === mode ? "default" : "outline"}
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setContentMode(mode)}
                        >
                          <Icon className="mr-1 size-3" />
                          {lbl}
                        </Button>
                      ))}
                    </div>
                    {contentMode !== "text" && (
                      <div className="grid gap-1 pt-1">
                        <Label htmlFor="code-value" className="text-xs">
                          QR / Barcode Value (blank = first line of text)
                        </Label>
                        <Input
                          id="code-value"
                          value={codeValue}
                          onChange={(e) => setCodeValue(e.target.value)}
                          placeholder="e.g. https://example.com or PORT-01"
                          className="h-8 text-xs"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-md border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Free Drag Mode
                    </span>{" "}
                    — drag &amp; resize blocks inside the blue border in{" "}
                    <strong>Label Preview</strong>, or add blocks in{" "}
                    <strong>Label Content</strong>.
                  </div>
                )}

                {((freeMode && selectedElement?.kind === "text") ||
                  (!freeMode &&
                    contentMode !== "qr" &&
                    contentMode !== "barcode")) && (
                    <div className="grid gap-2.5 rounded-md border bg-muted/30 p-3">
                      <Label className="text-xs font-medium">
                        Text Style
                        {freeMode && selectedElement
                          ? ` (${elements.findIndex((e) => e.id === selectedElement.id) + 1})`
                          : ""}
                      </Label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            (freeMode && selectedElement
                              ? selectedElement.bold
                              : bold)
                              ? "default"
                              : "outline"
                          }
                          className="h-7 w-7 p-0"
                          onClick={() =>
                            freeMode && selectedElement
                              ? updateSelectedEl({ bold: !selectedElement.bold })
                              : setBold((v) => !v)
                          }
                          title="Bold"
                        >
                          <Bold className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            (freeMode && selectedElement
                              ? selectedElement.italic
                              : italic)
                              ? "default"
                              : "outline"
                          }
                          className="h-7 w-7 p-0"
                          onClick={() =>
                            freeMode && selectedElement
                              ? updateSelectedEl({
                                italic: !selectedElement.italic,
                              })
                              : setItalic((v) => !v)
                          }
                          title="Italic"
                        >
                          <Italic className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            (freeMode && selectedElement
                              ? selectedElement.underline
                              : underline)
                              ? "default"
                              : "outline"
                          }
                          className="h-7 w-7 p-0"
                          onClick={() =>
                            freeMode && selectedElement
                              ? updateSelectedEl({
                                underline: !selectedElement.underline,
                              })
                              : setUnderline((v) => !v)
                          }
                          title="Underline"
                        >
                          <Underline className="size-3.5" />
                        </Button>
                        <Separator orientation="vertical" className="mx-1 h-5" />
                        {(
                          [
                            ["left", AlignLeft],
                            ["center", AlignCenter],
                            ["right", AlignRight],
                          ] as const
                        ).map(([al, Icon]) => (
                          <Button
                            key={al}
                            type="button"
                            size="sm"
                            variant={
                              (freeMode && selectedElement
                                ? selectedElement.textAlign
                                : textAlign) === al
                                ? "default"
                                : "outline"
                            }
                            className="h-7 w-7 p-0"
                            onClick={() =>
                              freeMode && selectedElement
                                ? updateSelectedEl({ textAlign: al })
                                : setTextAlign(al)
                            }
                            title={`Align ${al}`}
                          >
                            <Icon className="size-3.5" />
                          </Button>
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="grid gap-1">
                          <Label htmlFor="font-family" className="text-[11px]">
                            Font
                          </Label>
                          <select
                            id="font-family"
                            className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                            value={
                              freeMode && selectedElement
                                ? selectedElement.fontFamily
                                : fontFamily
                            }
                            onChange={(e) => {
                              const val = e.target.value as FontFamilyKey
                              if (freeMode && selectedElement) {
                                updateSelectedEl({ fontFamily: val })
                              } else {
                                setFontFamily(val)
                              }
                            }}
                          >
                            <option value="sans">Inter (Sans)</option>
                            <option value="oswald">Oswald (Condensed)</option>
                            <option value="bebas">Bebas Neue (Display)</option>
                            <option value="mono">JetBrains Mono</option>
                            <option value="space">Space Grotesk</option>
                            <option value="serif">Georgia (Serif)</option>
                            <option value="playfair">Playfair Display</option>
                            <option value="caveat">Caveat (Script)</option>
                          </select>
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="font-size" className="text-[11px]">
                            Font Size
                          </Label>
                          <select
                            id="font-size"
                            className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                            value={String(
                              freeMode && selectedElement
                                ? selectedElement.fontSize
                                : fontSize
                            )}
                            onChange={(e) => {
                              const val =
                                e.target.value === "auto"
                                  ? ("auto" as const)
                                  : Number(e.target.value)
                              if (freeMode && selectedElement) {
                                updateSelectedEl({ fontSize: val })
                              } else {
                                setFontSize(val)
                              }
                            }}
                          >
                            <option value="auto">Auto</option>
                            {[10, 12, 14, 16, 18, 20, 24, 28, 32, 36].map((s) => (
                              <option key={s} value={s}>
                                {s} px
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="line-spacing" className="text-[11px]">
                            Spacing
                          </Label>
                          <select
                            id="line-spacing"
                            className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                            value={String(
                              freeMode && selectedElement
                                ? selectedElement.lineSpacing
                                : lineSpacing
                            )}
                            onChange={(e) => {
                              const val = Number(e.target.value)
                              if (freeMode && selectedElement) {
                                updateSelectedEl({ lineSpacing: val })
                              } else {
                                setLineSpacing(val)
                              }
                            }}
                          >
                            {[1.0, 1.1, 1.2, 1.35, 1.5, 1.8].map((sp) => (
                              <option key={sp} value={sp}>
                                {sp}×
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
              </CardContent>
            </Card>
          </div>

            <div className="flex min-w-0 flex-col gap-4 lg:col-span-4">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">Label Content</CardTitle>
                      <CardDescription className="text-xs">
                        {batchMode
                          ? "1 label per line (use | to split Side A | B or Text 1 | 2)."
                          : freeMode
                            ? "Add multiple text/QR/barcode blocks & drag in Preview."
                            : "Edit text, insert symbols or Lucide icons."}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant={!freeMode ? "default" : "outline"}
                        className="h-7 px-2 text-xs"
                        onClick={() => setFreeMode(false)}
                      >
                        Auto
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={freeMode ? "default" : "outline"}
                        className="h-7 px-2 text-xs"
                        onClick={() => enterFreeMode()}
                      >
                        <Move className="mr-1 size-3" />
                        Free Drag
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={!freeMode ? "default" : "outline"}
                      className="h-7 px-2 text-xs"
                      onClick={() => setFreeMode(false)}
                    >
                      Auto
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={freeMode ? "default" : "outline"}
                      className="h-7 px-2 text-xs"
                      onClick={() => enterFreeMode()}
                    >
                      <Move className="mr-1 size-3" />
                      Free Drag
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={batchMode ? "default" : "outline"}
                      className="ml-auto h-7 px-2 text-xs"
                      onClick={() => setBatchMode((v) => !v)}
                      title="Print multiple labels with different text/QR/barcode in one batch"
                    >
                      <Layers className="mr-1 size-3" />
                      Batch ({batchItems.length})
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {batchMode && (
                    <div className="grid gap-2 rounded-md border border-sky-500/30 bg-sky-500/5 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="batch-text" className="text-xs font-medium">
                          Batch Labels ({batchItems.length}) — 1 label per line
                        </Label>
                        <span className="text-[11px] text-muted-foreground">
                          Use <code>|</code> for Side B / Block 2
                        </span>
                      </div>
                      <Textarea
                        id="batch-text"
                        rows={5}
                        value={batchText}
                        onChange={(e) => setBatchText(e.target.value)}
                        placeholder={"PORT-01\nPORT-02\nPORT-03"}
                        className="font-mono text-xs"
                      />
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Input
                          value={seqPrefix}
                          onChange={(e) => setSeqPrefix(e.target.value)}
                          placeholder="Prefix"
                          className="h-7 w-24 text-xs"
                        />
                        <Input
                          type="number"
                          value={seqStart}
                          onChange={(e) => setSeqStart(Number(e.target.value) || 1)}
                          className="h-7 w-14 text-xs"
                        />
                        <span className="text-xs text-muted-foreground">to</span>
                        <Input
                          type="number"
                          value={seqEnd}
                          onChange={(e) => setSeqEnd(Number(e.target.value) || 1)}
                          className="h-7 w-14 text-xs"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => {
                            const lo = Math.min(seqStart, seqEnd)
                            const hi = Math.max(seqStart, seqEnd)
                            const padLen = String(hi).length >= 2 ? String(hi).length : 2
                            const gen: string[] = []
                            for (let n = lo; n <= hi && gen.length < 100; n++) {
                              gen.push(`${seqPrefix}${String(n).padStart(padLen, "0")}`)
                            }
                            setBatchText(gen.join("\n"))
                            setBatchPreviewIdx(0)
                          }}
                        >
                          Generate
                        </Button>
                      </div>
                    </div>
                  )}
                  {freeMode && elements.length > 0 && (
                            <div className="grid gap-2 rounded-md border bg-muted/30 p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1 text-xs font-medium">
                                  <Layers className="size-3.5" />
                                  Blocks ({elements.length})
                                </span>
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-6 px-2 text-[11px]"
                                    onClick={centerSelectedEl}
                                    title="Center selected block inside blue border"
                                  >
                                    <Crosshair className="mr-1 size-3" />
                                    Center
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-6 px-2 text-[11px]"
                                    onClick={() =>
                                      selectedElement &&
                                      updateSelectedEl({
                                        rotation: (((selectedElement.rotation + 90) %
                                          360) as 0 | 90 | 180 | 270),
                                      })
                                    }
                                    title="Rotate selected block 90°"
                                  >
                                    <RotateCw className="mr-1 size-3" />
                                    {selectedElement?.rotation ?? 0}°
                                  </Button>
                                  {elements.length > 1 && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      className="h-6 w-6 p-0 text-destructive"
                                      onClick={deleteSelectedEl}
                                      title="Delete selected block"
                                    >
                                      <Trash2 className="size-3.5" />
                                    </Button>
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {elements.map((el, idx) => {
                                  const active = selectedElement?.id === el.id
                                  const tag =
                                    el.kind === "qr"
                                      ? "QR"
                                      : el.kind === "barcode"
                                        ? "Barcode"
                                        : `Text ${idx + 1}`
                                  return (
                                    <Button
                                      key={el.id}
                                      type="button"
                                      size="sm"
                                      variant={active ? "default" : "outline"}
                                      className="h-6 px-2 text-[11px]"
                                      onClick={() => setSelectedElId(el.id)}
                                    >
                                      {tag}
                                      {isDualZone ? ` (${el.zone})` : ""}
                                    </Button>
                                  )
                                })}
                              </div>
                              {isDualZone && selectedElement && (
                                <div className="flex items-center gap-1.5 pt-0.5">
                                  <span className="text-[11px] text-muted-foreground">
                                    Zone:
                                  </span>
                                  {(["A", "B"] as const).map((z) => (
                                    <Button
                                      key={z}
                                      type="button"
                                      size="sm"
                                      variant={
                                        selectedElement.zone === z ? "default" : "outline"
                                      }
                                      className="h-6 px-2 text-[11px]"
                                      onClick={() => updateSelectedEl({ zone: z })}
                                    >
                                      {z}
                                    </Button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                      {freeMode && selectedElement && selectedElement.kind !== "text" ? (
                        <div className="grid gap-2">
                          <Label htmlFor="block-code-value">
                            {selectedElement.kind === "qr"
                              ? "QR Code Value"
                              : "Barcode Value"}
                          </Label>
                          <Input
                            id="block-code-value"
                            value={selectedElement.codeValue}
                            onChange={(e) =>
                              updateSelectedEl({ codeValue: e.target.value })
                            }
                            placeholder="e.g. https://example.com or PORT-01"
                          />
                        </div>
                      ) : (
                        <div className="grid gap-2">
                          <Label htmlFor="label-text">
                            {freeMode && selectedElement
                              ? `Block ${elements.findIndex((e) => e.id === selectedElement.id) + 1} Text`
                              : isRoundSplit
                                ? "Circle A Text"
                                : isCableSplit
                                  ? "Side A Text (37mm)"
                                  : "Label Text"}
                          </Label>
                          <Textarea
                            ref={labelTextareaRef}
                            id="label-text"
                            rows={3}
                            value={
                              freeMode && selectedElement
                                ? selectedElement.text
                                : labelText
                            }
                            onChange={(e) =>
                              freeMode && selectedElement
                                ? updateSelectedEl({ text: e.target.value })
                                : setLabelText(e.target.value)
                            }
                            placeholder="Enter label text..."
                          />
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <span className="mr-1 text-[11px] text-muted-foreground">
                              Symbols:
                            </span>
                            {[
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
                            ].map((sym) => (
                              <Button
                                key={sym}
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-6 w-6 p-0 text-xs"
                                onClick={() => insertIntoLabelText(sym)}
                                title={`Insert ${sym}`}
                              >
                                {sym}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  {((freeMode && selectedElement?.kind === "text") ||
                    (!freeMode &&
                      contentMode !== "qr" &&
                      contentMode !== "barcode")) && (
                        <div className="grid gap-2 rounded-md border bg-muted/30 p-3">
                          <div className="flex items-center justify-between gap-2">
                            <Label className="text-xs font-medium">
                              Lucide Icons ({LABEL_ICONS.length}) — click to insert
                            </Label>
                          </div>
                          <Input
                            value={iconSearch}
                            onChange={(e) => setIconSearch(e.target.value)}
                            placeholder="Search icon (e.g. wifi, plug, box, lock, alert)..."
                            className="h-7 text-xs"
                          />
                          <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto pt-0.5">
                            {filteredIcons.map(({ id, label, Icon }) => (
                              <Button
                                key={id}
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 w-7 p-0"
                                onClick={() => insertIntoLabelText(`:${id}:`)}
                                title={`Insert :${id}: (${label})`}
                              >
                                <Icon className="size-3.5" />
                              </Button>
                            ))}
                          </div>
                          <span ref={iconHolderRef} className="hidden" aria-hidden="true">
                            {LABEL_ICONS.map(({ id, Icon }) => (
                              <Icon
                                key={id}
                                data-icon-id={id}
                                size={96}
                                strokeWidth={2.2}
                                color="#000000"
                              />
                            ))}
                          </span>
                        </div>
                      )}

                    {isDualZone && cableMode === "different" && (
                      <div className="grid gap-2">
                        <Label htmlFor="side-b-text">
                          {isRoundSplit ? "Circle B Text" : "Side B Text (37mm)"}
                        </Label>
                        <Textarea
                          id="side-b-text"
                          rows={3}
                          value={sideBText}
                          onChange={(e) => setSideBText(e.target.value)}
                          placeholder="Enter Side B text..."
                        />
                      </div>
                    )}

                    <p className="rounded-md bg-muted px-3 py-2 font-mono text-xs text-muted-foreground">
                      {statusText}
                    </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Radio className="size-4 text-primary" />
                      RFID Roll Auto-Detect
                      <InfoTip text="Niimbot RFID tags store a product barcode, not dimensions. Save each roll once to auto-select its preset whenever you swap rolls." />
                    </CardTitle>
                    <CardDescription>
                      Scan each roll once to auto-select its size &amp; type later.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => enterFreeMode("text")}
                  >
                    <Plus className="mr-1 size-3" />
                    Text
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => enterFreeMode("qr")}
                  >
                    <Plus className="mr-1 size-3" />
                    QR
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => enterFreeMode("barcode")}
                  >
                    <Plus className="mr-1 size-3" />
                    Barcode
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {freeMode && elements.length > 0 && (
                  <div className="grid gap-2 rounded-md border bg-muted/30 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 text-xs font-medium">
                        <Layers className="size-3.5" />
                        Blocks ({elements.length})
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={centerSelectedEl}
                          title="Center selected block inside blue border"
                        >
                          <Crosshair className="mr-1 size-3" />
                          Center
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[11px]"
                          onClick={() =>
                            selectedElement &&
                            updateSelectedEl({
                              rotation: (((selectedElement.rotation + 90) %
                                360) as 0 | 90 | 180 | 270),
                            })
                          }
                          title="Rotate selected block 90°"
                        >
                          <RotateCw className="mr-1 size-3" />
                          {selectedElement?.rotation ?? 0}°
                        </Button>
                        {elements.length > 1 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 w-6 p-0 text-destructive"
                            onClick={deleteSelectedEl}
                            title="Delete selected block"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {elements.map((el, idx) => {
                        const active = selectedElement?.id === el.id
                        const tag =
                          el.kind === "qr"
                            ? "QR"
                            : el.kind === "barcode"
                              ? "Barcode"
                              : `Text ${idx + 1}`
                        return (
                          <Button
                            key={el.id}
                            type="button"
                            size="sm"
                            variant={active ? "default" : "outline"}
                            className="h-6 px-2 text-[11px]"
                            onClick={() => setSelectedElId(el.id)}
                          >
                            {tag}
                            {isDualZone ? ` (${el.zone})` : ""}
                          </Button>
                        )
                      })}
                    </div>
                    {isDualZone && selectedElement && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] text-muted-foreground">
                          Zone:
                        </span>
                        {(["A", "B"] as const).map((z) => (
                          <Button
                            key={z}
                            type="button"
                            size="sm"
                            variant={
                              selectedElement.zone === z ? "default" : "outline"
                            }
                            className="h-6 px-2 text-[11px]"
                            onClick={() => updateSelectedEl({ zone: z })}
                          >
                            {z}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {freeMode && selectedElement && selectedElement.kind !== "text" ? (
                  <div className="grid gap-2">
                    <Label htmlFor="block-code-value">
                      {selectedElement.kind === "qr"
                        ? "QR Code Value"
                        : "Barcode Value"}
                    </Label>
                    <Input
                      id="block-code-value"
                      value={selectedElement.codeValue}
                      onChange={(e) =>
                        updateSelectedEl({ codeValue: e.target.value })
                      }
                      placeholder="e.g. https://example.com or PORT-01"
                    />
                  </div>
                ) : (
                  <div className="grid gap-2">
                    <Label htmlFor="label-text">
                      {freeMode && selectedElement
                        ? `Block ${elements.findIndex((e) => e.id === selectedElement.id) + 1} Text`
                        : isRoundSplit
                          ? "Circle A Text"
                          : isCableSplit
                            ? "Side A Text (37mm)"
                            : "Label Text"}
                    </Label>
                    <Textarea
                      ref={labelTextareaRef}
                      id="label-text"
                      rows={3}
                      value={
                        freeMode && selectedElement
                          ? selectedElement.text
                          : labelText
                      }
                      onChange={(e) =>
                        freeMode && selectedElement
                          ? updateSelectedEl({ text: e.target.value })
                          : setLabelText(e.target.value)
                      }
                      placeholder="Enter label text..."
                    />
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      <span className="mr-1 text-[11px] text-muted-foreground">
                        Symbols:
                      </span>
                      {[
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
                      ].map((sym) => (
                        <Button
                          key={sym}
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 w-6 p-0 text-xs"
                          onClick={() => insertIntoLabelText(sym)}
                          title={`Insert ${sym}`}
                        >
                          {sym}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}

                {((freeMode && selectedElement?.kind === "text") ||
                  (!freeMode &&
                    contentMode !== "qr" &&
                    contentMode !== "barcode")) && (
                    <div className="grid gap-2 rounded-md border bg-muted/30 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs font-medium">
                          Lucide Icons ({LABEL_ICONS.length}) — click to insert
                        </Label>
                      </div>
                      <Input
                        value={iconSearch}
                        onChange={(e) => setIconSearch(e.target.value)}
                        placeholder="Search icon (e.g. wifi, plug, box, lock, alert)..."
                        className="h-7 text-xs"
                      />
                      <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto pt-0.5">
                        {filteredIcons.map(({ id, label, Icon }) => (
                          <Button
                            key={id}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 w-7 p-0"
                            onClick={() => insertIntoLabelText(`:${id}:`)}
                            title={`Insert :${id}: (${label})`}
                          >
                            <Icon className="size-3.5" />
                          </Button>
                        ))}
                      </div>
                      <span ref={iconHolderRef} className="hidden" aria-hidden="true">
                        {LABEL_ICONS.map(({ id, Icon }) => (
                          <Icon
                            key={id}
                            data-icon-id={id}
                            size={96}
                            strokeWidth={2.2}
                            color="#000000"
                          />
                        ))}
                      </span>
                    </div>
                  )}

            <div className="order-first flex min-w-0 flex-col gap-4 lg:order-none lg:col-span-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>Label Preview</CardTitle>
                      {activeRollColor && (
                        <Badge variant="outline" className="gap-1.5 text-[11px]">
                          <span
                            className="inline-block size-2.5 rounded-full border border-black/20"
                            style={{ backgroundColor: activeRollColor.dot }}
                          />
                          {activeRollColor.name}
                        </Badge>
                      </div>
                      {batchMode && batchItems.length > 0 && (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-1.5 text-xs"
                            onClick={() =>
                              setBatchPreviewIdx((i) => Math.max(0, i - 1))
                            }
                            disabled={safeBatchIdx <= 0}
                          >
                            ‹
                          </Button>
                          <span className="text-xs font-medium text-muted-foreground">
                            {safeBatchIdx + 1}/{batchItems.length}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-6 px-1.5 text-xs"
                            onClick={() =>
                              setBatchPreviewIdx((i) =>
                                Math.min(batchItems.length - 1, i + 1)
                              )
                            }
                            disabled={safeBatchIdx >= batchItems.length - 1}
                          >
                            ›
                          </Button>
                        </div>
                      )}
                    </div>
                    <div className="mt-1 text-muted-foreground">
                      Serial: {rfidTag.serialNumber ?? "?"} · Used:{" "}
                      {rfidTag.usedPaper ?? "?"} / {rfidTotalCap ?? "?"}
                      {rfidRemaining != null && rfidTotalCap ? (
                        <span className="ml-1.5 font-medium text-foreground">
                          ({rfidRemaining} left ·{" "}
                          {Math.round((rfidRemaining / rfidTotalCap) * 100)}%)
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Input
                        value={rollName}
                        onChange={(e) => setRollName(e.target.value)}
                        placeholder="Roll label name (e.g. T12*40 White)"
                        className="h-8 text-xs"
                      />
                      <Button size="sm" onClick={handleSaveRoll}>
                        <Save className="mr-1.5 size-3.5" />
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Connect printer and click <strong>Read RFID</strong> to
                    detect the fitted roll.
                  </p>
                )}

                {savedRollEntries.length > 0 && (
                  <div className="flex flex-col gap-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground">
                        Saved Rolls ({savedRollEntries.length})
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={handleCopyRollsJson}
                      >
                        <Copy className="mr-1 size-3" />
                        Copy JSON
                      </Button>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {savedRollEntries.map(([bc, rec]) => (
                        <div
                          key={bc}
                          className="flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-medium">{bc}</span>
                            <span className="mx-1.5 text-muted-foreground">
                              →
                            </span>
                            <span>{rec.name || rec.size}</span>
                          </div>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                            onClick={() => handleForgetRoll(bc)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="order-first flex min-w-0 flex-col gap-4 lg:order-none lg:col-span-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle>Label Preview</CardTitle>
                    {activeRollColor && (
                      <Badge variant="outline" className="gap-1.5 text-[11px]">
                        <span
                          className="inline-block size-2.5 rounded-full border border-black/20"
                          style={{ backgroundColor: activeRollColor.dot }}
                        />
                        {activeRollColor.name}
                      </Badge>
                    )}
                  </div>
                  <CardDescription>
                    {selectedSize
                      ? `${selectedSize.w_mm}×${selectedSize.h_mm} mm (${selectedSize.w_px}×${selectedSize.h_px} px)`
                      : "Loading registry..."}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={printBorder ? "default" : "outline"}
                    onClick={() => setPrintBorder((v) => !v)}
                    title="Toggle printing the calibration border onto the label"
                  >
                    Border: {printBorder ? "ON" : "OFF"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setRotation(
                        (r) => (((r + 90) % 360) as 0 | 90 | 180 | 270)
                      )
                    }
                    title="Rotate label text 90°"
                  >
                    <RotateCw className="mr-1.5 size-3.5" />
                    {rotation}°
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="flex min-h-48 items-center justify-center rounded-md bg-muted/40 p-4">
                <div
                  className="relative inline-flex select-none"
                  onPointerMove={(e) => {
                    const drag = dragRef.current
                    const canvas = canvasRef.current
                    if (!drag || !canvas || !selectedSize) return
                    const dx = (e.clientX - drag.startX) * drag.scaleX
                    const dy = (e.clientY - drag.startY) * drag.scaleY
                    const cur = elements.find((el) => el.id === drag.id)
                    if (!cur) return
                    const box =
                      safeBoxes.find((b) => b.id === cur.zone) ?? safeBoxes[0]
                    if (!box) return

                    if (drag.mode === "move") {
                      let nextX = drag.origX + dx
                      let nextY = drag.origY + dy
                      const boxCx = box.x + box.w / 2
                      const boxCy = box.y + box.h / 2
                      const elCx = nextX + cur.w / 2
                      const elCy = nextY + cur.h / 2
                      const snapX = Math.abs(elCx - boxCx) <= 4
                      const snapY = Math.abs(elCy - boxCy) <= 4
                      if (snapX) nextX = boxCx - cur.w / 2
                      if (snapY) nextY = boxCy - cur.h / 2
                      setSnapGuides({ cx: snapX, cy: snapY })
                      setElements((prev) =>
                        prev.map((el) =>
                          el.id === drag.id
                            ? clampElementToSafeBox(
                              { ...el, x: nextX, y: nextY },
                              safeBoxes
                            )
                            : el
                        )
                      )
                    } else {
                      const nextW = Math.max(16, drag.origW + dx)
                      const nextH = Math.max(16, drag.origH + dy)
                      setElements((prev) =>
                        prev.map((el) =>
                          el.id === drag.id
                            ? clampElementToSafeBox(
                              { ...el, w: nextW, h: nextH },
                              safeBoxes
                            )
                            : el
                        )
                      )
                    }
                  }}
                  onPointerUp={() => {
                    dragRef.current = null
                    setSnapGuides({ cx: false, cy: false })
                  }}
                  onPointerCancel={() => {
                    dragRef.current = null
                    setSnapGuides({ cx: false, cy: false })
                  }}
                >
                  <canvas
                    ref={canvasRef}
                    className="max-h-96 max-w-full border border-border bg-white shadow-sm"
                  />
                  {activeRollColor && activeRollColor.tint !== "transparent" && (
                    <div
                      className="pointer-events-none absolute inset-0 mix-blend-multiply"
                      style={{ backgroundColor: activeRollColor.tint }}
                    />
                  )}
                  {freeMode && selectedSize && !isRoundSplit && !isCableSplit && (
                    <div className="pointer-events-none absolute inset-0">
                      {safeBoxes.map((box) => (
                        <div
                          key={box.id}
                          className="absolute rounded-sm border border-dashed border-sky-500/80"
                          style={{
                            left: `${(box.x / selectedSize.w_px) * 100}%`,
                            top: `${(box.y / selectedSize.h_px) * 100}%`,
                            width: `${(box.w / selectedSize.w_px) * 100}%`,
                            height: `${(box.h / selectedSize.h_px) * 100}%`,
                          }}
                        />
                      ))}
                    </div>
                  )}
                  {freeMode && selectedSize && (
                    <div className="pointer-events-none absolute inset-0">
                      {snapGuides.cx && (
                        <div className="absolute top-0 bottom-0 left-1/2 border-l border-dashed border-sky-500" />
                      )}
                      {snapGuides.cy && (
                        <div className="absolute top-1/2 right-0 left-0 border-t border-dashed border-sky-500" />
                      )}
                      {elements.map((el, idx) => {
                        const isSel = selectedElement?.id === el.id
                        return (
                          <div
                            key={el.id}
                            className={`pointer-events-auto absolute touch-none cursor-move transition-colors ${isSel
                              ? "border-2 border-sky-500 bg-sky-500/5"
                              : "border border-dashed border-sky-400/60 hover:border-sky-500"
                              }`}
                            style={{
                              left: `${(el.x / selectedSize.w_px) * 100}%`,
                              top: `${(el.y / selectedSize.h_px) * 100}%`,
                              width: `${(el.w / selectedSize.w_px) * 100}%`,
                              height: `${(el.h / selectedSize.h_px) * 100}%`,
                            }}
                            onPointerDown={(e) => {
                              e.stopPropagation()
                              const canvas = canvasRef.current
                              if (!canvas) return
                              const rect = canvas.getBoundingClientRect()
                              if (!rect.width || !rect.height) return
                              e.currentTarget.setPointerCapture(e.pointerId)
                              setSelectedElId(el.id)
                              dragRef.current = {
                                id: el.id,
                                mode: "move",
                                startX: e.clientX,
                                startY: e.clientY,
                                origX: el.x,
                                origY: el.y,
                                origW: el.w,
                                origH: el.h,
                                scaleX: selectedSize.w_px / rect.width,
                                scaleY: selectedSize.h_px / rect.height,
                              }
                            }}
                          >
                            {isSel && (
                              <>
                                <span className="pointer-events-none absolute -top-4 left-0 rounded bg-sky-500 px-1 text-[9px] font-semibold text-white">
                                  {el.kind === "qr"
                                    ? "QR"
                                    : el.kind === "barcode"
                                      ? "Bar"
                                      : `T${idx + 1}`}
                                </span>
                                <div
                                  className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-se-resize rounded-xs border border-white bg-sky-500 shadow-xs"
                                  onPointerDown={(e) => {
                                    e.stopPropagation()
                                    const canvas = canvasRef.current
                                    if (!canvas) return
                                    const rect = canvas.getBoundingClientRect()
                                    if (!rect.width || !rect.height) return
                                    e.currentTarget.parentElement?.setPointerCapture(
                                      e.pointerId
                                    )
                                    setSelectedElId(el.id)
                                    dragRef.current = {
                                      id: el.id,
                                      mode: "resize",
                                      startX: e.clientX,
                                      startY: e.clientY,
                                      origX: el.x,
                                      origY: el.y,
                                      origW: el.w,
                                      origH: el.h,
                                      scaleX: selectedSize.w_px / rect.width,
                                      scaleY: selectedSize.h_px / rect.height,
                                    }
                                  }}
                                />
                              </>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                  {selectedSize?.shape === "round2" && (
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute top-[25%] left-1/2 aspect-square w-[92%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-sky-500/80" />
                      <div className="absolute top-[75%] left-1/2 aspect-square w-[92%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-sky-500/80" />
                      <span className="absolute top-1 right-1 rounded bg-sky-500/80 px-1 text-[9px] font-semibold text-white">
                        A
                      </span>
                      <span className="absolute right-1 bottom-1 rounded bg-sky-500/80 px-1 text-[9px] font-semibold text-white">
                        B
                      </span>
                    </div>
                  )}
                  {isCableSplit && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col">
                      <div className="flex flex-1 items-start justify-end p-1">
                        <div className="h-full w-full rounded-sm border border-dashed border-sky-500/80" />
                        <span className="absolute top-1 right-1 rounded bg-sky-500/80 px-1 text-[9px] font-semibold text-white">
                          A 37mm
                        </span>
                      </div>
                      <div className="border-t-2 border-dashed border-sky-500/80" />
                      <div className="flex flex-1 items-end justify-end p-1">
                        <div className="h-full w-full rounded-sm border border-dashed border-sky-500/80" />
                        <span className="absolute right-1 bottom-1 rounded bg-sky-500/80 px-1 text-[9px] font-semibold text-white">
                          B 37mm
                        </span>
                      </div>
                    </div>
                  )}
                  {!isDualZone && (
                    <div className="pointer-events-none absolute inset-1.5 rounded-sm border border-dashed border-sky-500/80" />
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                <div className="flex items-center gap-2">
                  <Terminal className="size-4 text-muted-foreground" />
                  <CardTitle className="text-base">Driver Log</CardTitle>
                  <InfoTip text="Enable Debug to inspect raw BLE hex packets exchanged with the printer." />
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={debugMode ? "default" : "outline"}
                    onClick={() => setDebugMode((v) => !v)}
                  >
                    Debug: {debugMode ? "ON" : "OFF"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setLogs([])}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <div className="max-h-44 overflow-x-hidden overflow-y-auto rounded-md bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-200">
                  {logs.length ? (
                    logs.map((line, idx) => {
                      const match = line.match(/^(\[[^\]]+\])\s*(.*)$/)
                      const ts = match ? match[1] : ""
                      const body = match ? match[2] : line
                      const lower = body.toLowerCase()

                      let bodyClass = "text-zinc-200"
                      if (
                        lower.includes("error") ||
                        lower.startsWith("err:") ||
                        lower.includes("failed")
                      ) {
                        bodyClass = "text-red-400"
                      } else if (lower.startsWith("warn:")) {
                        bodyClass = "text-amber-400"
                      } else if (
                        lower.includes("complete") ||
                        lower.includes("connected") ||
                        lower.includes("printed") ||
                        lower.includes("matched") ||
                        lower.includes("saved rfid")
                      ) {
                        bodyClass = "text-emerald-400"
                      } else if (
                        body.includes("[niimbot]") ||
                        body.startsWith("RFID")
                      ) {
                        bodyClass = "text-sky-400"
                      }

                      return (
                        <div
                          key={idx}
                          className="whitespace-pre-wrap break-words py-0.5"
                        >
                          {ts && (
                            <span className="mr-2 text-zinc-500">{ts}</span>
                          )}
                          <span className={bodyClass}>{body}</span>
                        </div>
                      )
                    })
                  ) : (
                    <span className="text-zinc-500">No logs yet.</span>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </main>
  )
}
