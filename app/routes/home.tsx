import { useCallback, useEffect, useRef, useState } from "react"
import { AlertTriangle, RefreshCw } from "lucide-react"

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
import {
  formatNowTimestamp,
  LABEL_TYPES,
  type LabelMemoryStore,
  type NiimbotApi,
  type PrinterReadinessState,
  type Registry,
  type RfidTag,
  type SavedRollRecord,
} from "~/lib/niimbot-types"
import { DriverLogCard } from "~/components/studio/driver-log-card"
import { LabelContentCard } from "~/components/studio/label-content-card"
import { LabelPreviewCard } from "~/components/studio/label-preview-card"
import { PrinterSetupCard } from "~/components/studio/printer-setup-card"
import { RfidPanel } from "~/components/studio/rfid-panel"
import { StudioHeader } from "~/components/studio/studio-header"
import { Button } from "~/components/ui/button"

declare global {
  interface Window {
    Niimbot?: NiimbotApi
    NiimbotLabelMemory?: {
      create: (opts: { key: string }) => LabelMemoryStore
    }
  }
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
  const [labelType, setLabelType] = useState(1)
  const [offsetY, setOffsetY] = useState(0)
  const [density, setDensity] = useState(3)
  const [copies, setCopies] = useState(1)
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(90)
  const [printBorder, setPrintBorder] = useState(false)

  const [labelText, setLabelText] = useState("NIIMBOT\nWeb Bluetooth v2")
  const [sideBText, setSideBText] = useState("PORT-01\nSIDE B")
  const [cableMode, setCableMode] = useState<CableMode>("mirror")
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
        key: "niimbot.rfid.v1",
      })
      refreshSavedRolls()
    }

    fetch("/registry.json")
      .then((r) => r.json())
      .then((data: Registry) => {
        setRegistry(data)
        if (data.models.d110m && data.sizes.T12x40_d110m) {
          setModelKey("d110m")
          setSizeKey("T12x40_d110m")
        } else {
          if (data.default_model) setModelKey(data.default_model)
          if (data.default_size) setSizeKey(data.default_size)
        }
      })
      .catch((err) => {
        appendLog(`Failed to load registry.json: ${String(err)}`)
      })
  }, [appendLog, refreshSavedRolls])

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
      const msg = args.map(String).join(" ")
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
    void loadIconSvgMap(map).then((imgs) => {
      iconImgsRef.current = imgs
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
      ? renderBatchItemToCanvas(canvas, batchItems[safeBatchIdx] ?? "EMPTY")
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
    })

    return () => {
      cancelled = true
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

  const applyStatusSnapshot = useCallback(
    (st: { decoded?: { rfid?: RfidTag }; [key: string]: unknown }) => {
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
    if (!window.Niimbot) return null
    let rfid: RfidTag | null = null
    let lastStatus: { decoded?: { rfid?: RfidTag }; [key: string]: unknown } | null =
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
      setStatusText(
        `RFID matched saved roll: ${known.name || known.size} (barcode ${rfid.barCode})`
      )
      appendLog(
        `RFID matched saved roll: ${known.name || known.size} (${rfid.barCode})`
      )
    } else if (registry) {
      const regMatch = Object.entries(registry.sizes).find(([, s]) =>
        s.rfid_barcodes?.includes(rfid.barCode!)
      )
      if (regMatch) {
        const [matchedKey, matchedSize] = regMatch
        setSizeKey(matchedKey)
        if (matchedSize.label_type != null) {
          setLabelType(matchedSize.label_type)
        }
        setOffsetY(matchedSize.offset_y_px ?? 0)
        setRollName(matchedSize.code || matchedSize.label)
        setStatusText(
          `RFID auto-matched: ${matchedSize.label} (barcode ${rfid.barCode})`
        )
        appendLog(
          `RFID matched built-in preset: ${matchedSize.label} (${rfid.barCode})`
        )
      } else {
        setStatusText(
          `RFID detected (barcode ${rfid.barCode}) — pick Label Size and Save.`
        )
      }
    }

    return { rfid, state }
  }, [appendLog, applyStatusSnapshot, registry])

  useEffect(() => {
    if (!connectedInfo || !window.Niimbot) return
    let cancelled = false

    const timer = window.setInterval(async () => {
      if (cancelled || busy || pollingRef.current || !window.Niimbot) return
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
        if (
          /device has been lost|not connected|port.*closed|gatt|disconnected/i.test(
            msg
          )
        ) {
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
    info:
      | { modelId?: number | null; label?: string | null; dpi?: number | null }
      | null
      | undefined,
    transportLabel: string
  ) {
    const matchedEntry =
      info?.modelId != null && registry
        ? Object.entries(registry.models).find(([, m]) => m.id === info.modelId)
        : undefined
    const targetModel = matchedEntry?.[1] ?? selectedModel
    const label =
      matchedEntry?.[1].label || info?.label || selectedModel?.label || "Printer"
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
        appendLog(
          `Auto-detected printer: ${matchedModel.label} (${matchedModel.dpi} dpi)`
        )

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
      if (
        /device has been lost|not connected|port.*closed|gatt|disconnected/i.test(
          msg
        )
      ) {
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

  function makeFreeElement(
    kind: "text" | "qr" | "barcode",
    box: { id: "main" | "A" | "B"; x: number; y: number; w: number; h: number },
    override?: Partial<LabelElement>
  ): LabelElement {
    const id = `el-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    let w = box.w
    let h = box.h
    if (kind === "qr") {
      const dim = Math.max(
        24,
        Math.min(box.w, box.h, Math.round(Math.min(box.w, box.h) * 0.72))
      )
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
    const primaryBox = safeBoxes[0] ?? {
      id: "main" as const,
      x: 4,
      y: 4,
      w: 88,
      h: 312,
    }
    let nextElements = elements
    let nextSel = selectedElId

    if (nextElements.length === 0) {
      const seeded: LabelElement[] = []
      const first = makeFreeElement("text", primaryBox, {
        text: labelText || "NIIMBOT",
      })
      if (addKind) {
        first.h = Math.max(24, Math.floor(primaryBox.h * 0.48))
        first.y = primaryBox.y
      }
      seeded.push(clampElementToSafeBox(first, safeBoxes))
      if (isDualZone && safeBoxes[1]) {
        const bEl = makeFreeElement("text", safeBoxes[1], {
          text: cableMode === "different" ? sideBText : labelText,
          rotation:
            cableMode === "mirror"
              ? (((rotation + 180) % 360) as 0 | 90 | 180 | 270)
              : rotation,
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
        text:
          addKind === "text"
            ? `Text ${nextElements.filter((e) => e.kind === "text").length + 1}`
            : "",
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
      <StudioHeader
        bleSupported={bleSupported}
        serialSupported={serialSupported}
        connectedInfo={connectedInfo}
        printerState={printerState}
        busy={busy}
        hasRegistry={Boolean(registry)}
        isBlockedByPrinter={isBlockedByPrinter}
        onConnectBle={handleConnect}
        onConnectSerial={handleConnectSerial}
        onDisconnect={handleDisconnect}
        onReadStatus={handleReadStatus}
        onPrint={handlePrint}
      />

      <div className="mx-auto flex w-full max-w-[1920px] flex-col gap-4 p-3 sm:p-5 lg:p-6">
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

        <div className="grid items-stretch gap-4 lg:grid-cols-12">
          <div className="contents lg:col-span-3 lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            <div className="order-3 min-w-0 lg:order-none">
              <PrinterSetupCard
                registry={registry}
                modelKey={modelKey}
                sizeKey={sizeKey}
                labelType={labelType}
                offsetY={offsetY}
                density={density}
                copies={copies}
                busy={busy}
                isDualZone={isDualZone}
                isRoundSplit={isRoundSplit}
                cableMode={cableMode}
                onModelChange={setModelKey}
                onSizeChange={handleSizeChange}
                onLabelTypeChange={setLabelType}
                onOffsetYChange={setOffsetY}
                onDensityChange={setDensity}
                onCopiesChange={setCopies}
                onCableModeChange={setCableMode}
              />
            </div>
            <div className="order-4 flex min-w-0 flex-1 flex-col lg:order-none">
              <RfidPanel
                rfidTag={rfidTag}
                activeRollColor={activeRollColor}
                rfidTotalCap={rfidTotalCap}
                rfidRemaining={rfidRemaining}
                rollName={rollName}
                savedRolls={savedRolls}
                busy={busy}
                onRollNameChange={setRollName}
                onReadRfid={handleReadRfid}
                onSaveRoll={handleSaveRoll}
                onForgetRoll={handleForgetRoll}
                onCopyRollsJson={handleCopyRollsJson}
              />
            </div>
          </div>

          <div className="contents lg:col-span-5 lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            <div className="order-2 flex min-w-0 flex-1 flex-col lg:order-none">
              <LabelContentCard
                freeMode={freeMode}
                batchMode={batchMode}
                elements={elements}
                selectedElement={selectedElement}
                isDualZone={isDualZone}
                isRoundSplit={isRoundSplit}
                isCableSplit={isCableSplit}
                cableMode={cableMode}
                contentMode={contentMode}
                includeTime={includeTime}
                codeValue={codeValue}
                bold={bold}
                italic={italic}
                underline={underline}
                textAlign={textAlign}
                fontFamily={fontFamily}
                fontSize={fontSize}
                lineSpacing={lineSpacing}
                labelText={labelText}
                sideBText={sideBText}
                batchText={batchText}
                batchCount={batchItems.length}
                seqPrefix={seqPrefix}
                seqStart={seqStart}
                seqEnd={seqEnd}
                iconSearch={iconSearch}
                statusText={statusText}
                labelTextareaRef={labelTextareaRef}
                iconHolderRef={iconHolderRef}
                onSetFreeMode={setFreeMode}
                onEnterFreeMode={enterFreeMode}
                onToggleBatchMode={() => setBatchMode((v) => !v)}
                onSelectElement={setSelectedElId}
                onUpdateSelectedEl={updateSelectedEl}
                onCenterSelectedEl={centerSelectedEl}
                onDeleteSelectedEl={deleteSelectedEl}
                onContentModeChange={setContentMode}
                onToggleTime={() => setIncludeTime((v) => !v)}
                onCodeValueChange={setCodeValue}
                onBoldToggle={() => setBold((v) => !v)}
                onItalicToggle={() => setItalic((v) => !v)}
                onUnderlineToggle={() => setUnderline((v) => !v)}
                onTextAlignChange={setTextAlign}
                onFontFamilyChange={setFontFamily}
                onFontSizeChange={setFontSize}
                onLineSpacingChange={setLineSpacing}
                onLabelTextChange={setLabelText}
                onSideBTextChange={setSideBText}
                onInsertToken={insertIntoLabelText}
                onBatchTextChange={setBatchText}
                onSeqPrefixChange={setSeqPrefix}
                onSeqStartChange={setSeqStart}
                onSeqEndChange={setSeqEnd}
                onGenerateBatch={() => {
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
                onIconSearchChange={setIconSearch}
              />
            </div>
          </div>

          <div className="contents lg:col-span-4 lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
            <div className="order-1 min-w-0 lg:order-none">
              <LabelPreviewCard
                selectedSize={selectedSize}
                activeRollColor={activeRollColor}
                batchMode={batchMode}
                batchCount={batchItems.length}
                safeBatchIdx={safeBatchIdx}
                printBorder={printBorder}
                rotation={rotation}
                freeMode={freeMode}
                isRoundSplit={isRoundSplit}
                isCableSplit={isCableSplit}
                isDualZone={isDualZone}
                safeBoxes={safeBoxes}
                elements={elements}
                selectedElement={selectedElement}
                canvasRef={canvasRef}
                onToggleBorder={() => setPrintBorder((v) => !v)}
                onRotate={() =>
                  setRotation(
                    (r) => (((r + 90) % 360) as 0 | 90 | 180 | 270)
                  )
                }
                onBatchIdxChange={setBatchPreviewIdx}
                onSelectElement={setSelectedElId}
                onUpdateElements={setElements}
              />
            </div>
            <div className="order-5 flex min-w-0 flex-1 flex-col lg:order-none">
              <DriverLogCard
                logs={logs}
                debugMode={debugMode}
                onToggleDebug={() => setDebugMode((v) => !v)}
                onClearLogs={() => setLogs([])}
              />
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
