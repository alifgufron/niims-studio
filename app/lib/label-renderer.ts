import JsBarcode from "jsbarcode"
import QRCode from "qrcode"

export type TextAlignMode = "left" | "center" | "right"
export type ContentMode =
  | "text"
  | "qr-text"
  | "barcode-text"
  | "qr"
  | "barcode"
export type FontFamilyKey =
  | "sans"
  | "oswald"
  | "bebas"
  | "mono"
  | "space"
  | "serif"
  | "playfair"
  | "caveat"
export type CableMode = "mirror" | "same" | "different"

export interface LabelRenderOptions {
  w_px: number
  h_px: number
  h_mm: number
  text: string
  sideBText: string
  cableMode: CableMode
  isCableSplit: boolean
  isRoundSplit: boolean
  rotation: 0 | 90 | 180 | 270
  printBorder: boolean
  bold: boolean
  italic: boolean
  underline: boolean
  textAlign: TextAlignMode
  fontSize: number | "auto"
  lineSpacing: number
  fontFamily: FontFamilyKey
  contentMode: ContentMode
  codeValue: string
  timeStampText?: string
  iconSvgs?: Record<string, HTMLImageElement>
}

const FONT_MAP: Record<FontFamilyKey, string> = {
  sans: '"Inter Variable", system-ui, -apple-system, sans-serif',
  oswald: '"Oswald", Arial Narrow, sans-serif',
  bebas: '"Bebas Neue", Impact, sans-serif',
  mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  space: '"Space Grotesk", system-ui, sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", serif',
  playfair: '"Playfair Display", Georgia, serif',
  caveat: '"Caveat", cursive',
}

function ditherColoredRegions(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
) {
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data

  // Check if any colored pixels (e.g. color emojis) exist on the canvas
  let hasColor = false
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    if (Math.max(r, g, b) - Math.min(r, g, b) > 18) {
      hasColor = true
      break
    }
  }
  if (!hasColor) return

  // Convert to luminance buffer and apply Floyd-Steinberg dithering only where pixels are colored/mid-tone,
  // preserving pure black text (lum < 24) and pure white background (lum > 245).
  const lum = new Float32Array(w * h)
  const isPure = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) {
    const i = p * 4
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    const l = 0.299 * r + 0.587 * g + 0.114 * b
    // Boost contrast slightly so yellow/green emojis don't wash out to white
    const isColored = Math.max(r, g, b) - Math.min(r, g, b) > 18
    lum[p] = isColored ? Math.max(0, Math.min(255, (l - 128) * 1.35 + 115)) : l
    if (!isColored && (l < 24 || l > 245)) {
      isPure[p] = 1
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (isPure[p]) continue
      const oldVal = lum[p]
      const newVal = oldVal < 145 ? 0 : 255
      const err = oldVal - newVal
      lum[p] = newVal

      if (x + 1 < w && !isPure[p + 1]) lum[p + 1] += (err * 7) / 16
      if (y + 1 < h) {
        if (x > 0 && !isPure[p + w - 1]) lum[p + w - 1] += (err * 3) / 16
        if (!isPure[p + w]) lum[p + w] += (err * 5) / 16
        if (x + 1 < w && !isPure[p + w + 1]) lum[p + w + 1] += (err * 1) / 16
      }

      const i = p * 4
      d[i] = newVal
      d[i + 1] = newVal
      d[i + 2] = newVal
      d[i + 3] = 255
    }
  }

  ctx.putImageData(img, 0, 0)
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  rawLines: string[],
  maxW: number
): string[] {
  const out: string[] = []
  for (const line of rawLines) {
    if (!line.trim()) continue
    if (ctx.measureText(line).width <= maxW) {
      out.push(line)
      continue
    }
    const words = line.split(/\s+/)
    let current = ""
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (ctx.measureText(candidate).width <= maxW) {
        current = candidate
      } else {
        if (current) out.push(current)
        current = word
      }
    }
    if (current) out.push(current)
  }
  return out
}

const ICON_TOKEN_RE = /(:[a-z0-9-]+:)/g

function splitLineTokens(
  line: string,
  icons?: Record<string, HTMLImageElement>
): { type: "text" | "icon"; value: string }[] {
  if (!icons) return [{ type: "text", value: line }]
  return line
    .split(ICON_TOKEN_RE)
    .filter((p) => p.length > 0)
    .map((part) => {
      if (part.startsWith(":") && part.endsWith(":")) {
        const id = part.slice(1, -1)
        if (icons[id]) return { type: "icon" as const, value: id }
      }
      return { type: "text" as const, value: part }
    })
}

function measureTokenLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  fontSize: number,
  icons?: Record<string, HTMLImageElement>
): number {
  const parts = splitLineTokens(line, icons)
  const iconDim = fontSize * 0.95
  let total = 0
  for (const p of parts) {
    total += p.type === "icon" ? iconDim : ctx.measureText(p.value).width
  }
  return total
}

function drawStyledText(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  cx: number,
  cy: number,
  maxW: number,
  maxH: number,
  opts: LabelRenderOptions
) {
  if (lines.length === 0 || maxW <= 8 || maxH <= 8) return

  const fontCss = FONT_MAP[opts.fontFamily]
  const weight = opts.bold ? "700" : "400"
  const style = opts.italic ? "italic" : "normal"
  const spacing = Math.max(0.9, Math.min(2.2, opts.lineSpacing))

  let fontSize =
    opts.fontSize === "auto"
      ? Math.min(Math.floor((maxH / lines.length) * 0.72), 64)
      : opts.fontSize

  let finalLines = lines
  if (opts.fontSize === "auto") {
    while (fontSize > 8) {
      ctx.font = `${style} ${weight} ${fontSize}px ${fontCss}`
      const widest = Math.max(
        ...lines.map((l) => measureTokenLine(ctx, l, fontSize, opts.iconSvgs))
      )
      const totalH = lines.length * fontSize * spacing
      if (widest <= maxW && totalH <= maxH) break
      fontSize -= 2
    }
  } else {
    ctx.font = `${style} ${weight} ${fontSize}px ${fontCss}`
    finalLines = wrapLines(ctx, lines, maxW)
  }

  ctx.font = `${style} ${weight} ${fontSize}px ${fontCss}`
  ctx.fillStyle = "#000000"
  ctx.textAlign = "left"
  ctx.textBaseline = "middle"

  const iconDim = fontSize * 0.95
  const totalH = finalLines.length * fontSize * spacing
  const startY = cy - totalH / 2 + (fontSize * spacing) / 2

  finalLines.forEach((line, i) => {
    const lineY = startY + i * fontSize * spacing
    const lineW = measureTokenLine(ctx, line, fontSize, opts.iconSvgs)
    const startX =
      opts.textAlign === "left"
        ? cx - maxW / 2
        : opts.textAlign === "right"
          ? cx + maxW / 2 - lineW
          : cx - lineW / 2

    let curX = startX
    const parts = splitLineTokens(line, opts.iconSvgs)
    for (const p of parts) {
      if (p.type === "icon" && opts.iconSvgs?.[p.value]) {
        ctx.drawImage(
          opts.iconSvgs[p.value],
          curX,
          lineY - iconDim / 2,
          iconDim,
          iconDim
        )
        curX += iconDim
      } else {
        ctx.fillText(p.value, curX, lineY)
        curX += ctx.measureText(p.value).width
      }
    }

    if (opts.underline) {
      const ulY = lineY + fontSize * 0.45
      ctx.fillRect(startX, ulY, lineW, Math.max(1, Math.round(fontSize * 0.08)))
    }
  })
}

function loadSvgImage(svgMarkup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = (err) => reject(err)
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`
  })
}

async function renderRegion(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  pad: number,
  deg: number,
  opts: LabelRenderOptions
) {
  const rawLines = text.split("\n").filter((l) => l.trim().length > 0)
  if (opts.timeStampText) {
    rawLines.push(opts.timeStampText)
  }

  const codePayload = (opts.codeValue || rawLines[0] || "NIIMBOT").trim()

  const normDeg = ((deg % 360) + 360) % 360
  const isSideways = normDeg === 90 || normDeg === 270
  const localW = Math.max(16, (isSideways ? h : w) - pad * 2)
  const localH = Math.max(16, (isSideways ? w : h) - pad * 2)

  ctx.save()
  ctx.translate(x + w / 2, y + h / 2)
  ctx.rotate((deg * Math.PI) / 180)

  if (opts.contentMode === "qr" || opts.contentMode === "qr-text") {
    const qrOnly = opts.contentMode === "qr" || rawLines.length === 0
    const horizontalSplit = localW >= localH * 1.15
    const qrDim = qrOnly
      ? Math.floor(Math.min(localW, localH))
      : horizontalSplit
        ? Math.floor(Math.min(localH, localW * 0.42))
        : Math.floor(Math.min(localW, localH * 0.55))

    if (qrDim >= 20) {
      const qrCanvas = document.createElement("canvas")
      await QRCode.toCanvas(qrCanvas, codePayload, {
        width: qrDim,
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#000000", light: "#ffffff" },
      })

      if (qrOnly) {
        ctx.drawImage(qrCanvas, -qrDim / 2, -qrDim / 2, qrDim, qrDim)
      } else if (horizontalSplit) {
        const qrX = -localW / 2
        const qrY = -qrDim / 2
        ctx.drawImage(qrCanvas, qrX, qrY, qrDim, qrDim)

        const textW = localW - qrDim - 6
        const textCx = -localW / 2 + qrDim + 6 + textW / 2
        drawStyledText(ctx, rawLines, textCx, 0, textW, localH, opts)
      } else {
        const qrX = -qrDim / 2
        const qrY = -localH / 2
        ctx.drawImage(qrCanvas, qrX, qrY, qrDim, qrDim)

        const textH = localH - qrDim - 4
        const textCy = -localH / 2 + qrDim + 4 + textH / 2
        drawStyledText(ctx, rawLines, 0, textCy, localW, textH, opts)
      }
    }
  } else if (
    opts.contentMode === "barcode" ||
    opts.contentMode === "barcode-text"
  ) {
    const barOnly = opts.contentMode === "barcode" || rawLines.length === 0
    const barBoxH = barOnly ? localH : Math.floor(localH * 0.58)
    const barCanvas = document.createElement("canvas")
    try {
      JsBarcode(barCanvas, codePayload, {
        format: "CODE128",
        displayValue: barOnly,
        fontSize: 12,
        margin: 2,
        width: 1.5,
        height: Math.max(20, barBoxH - (barOnly ? 16 : 4)),
        background: "#ffffff",
        lineColor: "#000000",
      })

      const scale = Math.min(localW / barCanvas.width, barBoxH / barCanvas.height)
      const drawW = barCanvas.width * scale
      const drawH = barCanvas.height * scale

      if (barOnly) {
        ctx.drawImage(barCanvas, -drawW / 2, -drawH / 2, drawW, drawH)
      } else {
        ctx.drawImage(barCanvas, -drawW / 2, -localH / 2, drawW, drawH)
        const textH = localH - drawH - 4
        const textCy = -localH / 2 + drawH + 4 + textH / 2
        drawStyledText(ctx, rawLines, 0, textCy, localW, textH, opts)
      }
    } catch {
      drawStyledText(ctx, ["Invalid barcode"], 0, 0, localW, localH, opts)
    }
  } else {
    drawStyledText(ctx, rawLines, 0, 0, localW, localH, opts)
  }

  ctx.restore()
}

export async function loadIconSvgMap(
  svgMarkupMap: Record<string, string>
): Promise<Record<string, HTMLImageElement>> {
  const out: Record<string, HTMLImageElement> = {}
  await Promise.all(
    Object.entries(svgMarkupMap).map(async ([id, svg]) => {
      try {
        out[id] = await loadSvgImage(svg)
      } catch {
        // Ignore invalid SVG
      }
    })
  )
  return out
}

export async function renderLabelToCanvas(
  canvas: HTMLCanvasElement,
  opts: LabelRenderOptions
) {
  if (typeof document !== "undefined" && document.fonts) {
    try {
      await document.fonts.load(`16px ${FONT_MAP[opts.fontFamily]}`)
    } catch {
      // Fallback to system font if offline
    }
  }

  const { w_px, h_px } = opts
  canvas.width = w_px
  canvas.height = h_px

  const ctx = canvas.getContext("2d")
  if (!ctx) return

  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, w_px, h_px)

  const pad = Math.max(4, Math.round(Math.min(w_px, h_px) * 0.05))
  ctx.strokeStyle = "#000000"
  ctx.lineWidth = Math.max(2, Math.round(Math.min(w_px, h_px) * 0.015))

  if (opts.isRoundSplit) {
    const gapPx = Math.round((h_px / opts.h_mm) * 1)
    const r = Math.floor(Math.min(w_px, h_px / 2 - gapPx) / 2) - 2
    const boxSize = Math.max(16, Math.floor(r * Math.SQRT2) - 6)
    const cx = w_px / 2
    const cy1 = Math.round(h_px * 0.25)
    const cy2 = Math.round(h_px * 0.75)

    if (opts.printBorder) {
      ctx.beginPath()
      ctx.arc(cx, cy1, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx, cy2, r, 0, Math.PI * 2)
      ctx.stroke()
    }

    await renderRegion(
      ctx,
      opts.text,
      cx - boxSize / 2,
      cy1 - boxSize / 2,
      boxSize,
      boxSize,
      2,
      opts.rotation,
      opts
    )

    const bText = opts.cableMode === "different" ? opts.sideBText : opts.text
    const bDeg = opts.cableMode === "mirror" ? opts.rotation + 180 : opts.rotation
    await renderRegion(
      ctx,
      bText,
      cx - boxSize / 2,
      cy2 - boxSize / 2,
      boxSize,
      boxSize,
      2,
      bDeg,
      opts
    )
  } else if (opts.isCableSplit) {
    const halfH = Math.floor(h_px / 2)
    const safeX = Math.max(4, Math.round(w_px * 0.042))
    const safeY = Math.max(8, Math.round(halfH * 0.027))
    const boxW = w_px - safeX * 2
    const boxH = halfH - safeY * 2

    if (opts.printBorder) {
      ctx.strokeRect(safeX, safeY, boxW, boxH)
      ctx.strokeRect(safeX, halfH + safeY, boxW, h_px - halfH - safeY * 2)
    }

    await renderRegion(
      ctx,
      opts.text,
      safeX,
      safeY,
      boxW,
      boxH,
      4,
      opts.rotation,
      opts
    )

    const bText = opts.cableMode === "different" ? opts.sideBText : opts.text
    const bDeg = opts.cableMode === "mirror" ? opts.rotation + 180 : opts.rotation
    await renderRegion(
      ctx,
      bText,
      safeX,
      halfH + safeY,
      boxW,
      h_px - halfH - safeY * 2,
      4,
      bDeg,
      opts
    )
  } else {
    if (opts.printBorder) {
      ctx.strokeRect(pad, pad, w_px - pad * 2, h_px - pad * 2)
    }
    await renderRegion(ctx, opts.text, 0, 0, w_px, h_px, pad, opts.rotation, opts)
  }

  ditherColoredRegions(ctx, w_px, h_px)
}

export interface SafeBox {
  id: "main" | "A" | "B"
  x: number
  y: number
  w: number
  h: number
}

export interface LabelElement {
  id: string
  kind: "text" | "qr" | "barcode"
  zone: "main" | "A" | "B"
  x: number
  y: number
  w: number
  h: number
  rotation: 0 | 90 | 180 | 270
  text: string
  fontFamily: FontFamilyKey
  fontSize: number | "auto"
  bold: boolean
  italic: boolean
  underline: boolean
  textAlign: TextAlignMode
  lineSpacing: number
  codeValue: string
  showBarcodeText?: boolean
}

export function getSafeBoxes(opts: {
  w_px: number
  h_px: number
  h_mm: number
  isCableSplit: boolean
  isRoundSplit: boolean
}): SafeBox[] {
  const { w_px, h_px, h_mm, isCableSplit, isRoundSplit } = opts
  if (isRoundSplit) {
    const gapPx = Math.round((h_px / h_mm) * 1)
    const r = Math.floor(Math.min(w_px, h_px / 2 - gapPx) / 2) - 2
    const boxSize = Math.max(16, Math.floor(r * Math.SQRT2) - 6)
    const cx = w_px / 2
    const cy1 = Math.round(h_px * 0.25)
    const cy2 = Math.round(h_px * 0.75)
    return [
      { id: "A", x: Math.round(cx - boxSize / 2), y: Math.round(cy1 - boxSize / 2), w: boxSize, h: boxSize },
      { id: "B", x: Math.round(cx - boxSize / 2), y: Math.round(cy2 - boxSize / 2), w: boxSize, h: boxSize },
    ]
  }
  if (isCableSplit) {
    const halfH = Math.floor(h_px / 2)
    const safeX = Math.max(4, Math.round(w_px * 0.042))
    const safeY = Math.max(8, Math.round(halfH * 0.027))
    const boxW = Math.max(16, w_px - safeX * 2)
    const boxHA = Math.max(16, halfH - safeY * 2)
    const boxHB = Math.max(16, h_px - halfH - safeY * 2)
    return [
      { id: "A", x: safeX, y: safeY, w: boxW, h: boxHA },
      { id: "B", x: safeX, y: halfH + safeY, w: boxW, h: boxHB },
    ]
  }
  const pad = Math.max(4, Math.round(Math.min(w_px, h_px) * 0.05))
  return [
    {
      id: "main",
      x: pad,
      y: pad,
      w: Math.max(16, w_px - pad * 2),
      h: Math.max(16, h_px - pad * 2),
    },
  ]
}

export function clampElementToSafeBox(
  el: LabelElement,
  safeBoxes: SafeBox[]
): LabelElement {
  const box = safeBoxes.find((b) => b.id === el.zone) ?? safeBoxes[0]
  if (!box) return el
  const w = Math.max(16, Math.min(Math.round(el.w), box.w))
  const h = Math.max(16, Math.min(Math.round(el.h), box.h))
  const x = Math.max(box.x, Math.min(Math.round(el.x), box.x + box.w - w))
  const y = Math.max(box.y, Math.min(Math.round(el.y), box.y + box.h - h))
  return { ...el, zone: box.id, x, y, w, h }
}

export async function renderFreeElementsToCanvas(
  canvas: HTMLCanvasElement,
  elements: LabelElement[],
  opts: {
    w_px: number
    h_px: number
    h_mm: number
    isCableSplit: boolean
    isRoundSplit: boolean
    printBorder: boolean
    iconSvgs?: Record<string, HTMLImageElement>
  }
) {
  const families = Array.from(new Set(elements.map((e) => e.fontFamily)))
  if (typeof document !== "undefined" && document.fonts) {
    await Promise.all(
      families.map((f) =>
        document.fonts.load(`16px ${FONT_MAP[f]}`).catch(() => {})
      )
    )
  }

  const { w_px, h_px } = opts
  canvas.width = w_px
  canvas.height = h_px

  const ctx = canvas.getContext("2d")
  if (!ctx) return

  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, w_px, h_px)

  const safeBoxes = getSafeBoxes(opts)

  if (opts.printBorder) {
    ctx.strokeStyle = "#000000"
    ctx.lineWidth = Math.max(2, Math.round(Math.min(w_px, h_px) * 0.015))
    if (opts.isRoundSplit) {
      const gapPx = Math.round((h_px / opts.h_mm) * 1)
      const r = Math.floor(Math.min(w_px, h_px / 2 - gapPx) / 2) - 2
      const cx = w_px / 2
      ctx.beginPath()
      ctx.arc(cx, Math.round(h_px * 0.25), r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(cx, Math.round(h_px * 0.75), r, 0, Math.PI * 2)
      ctx.stroke()
    } else {
      for (const box of safeBoxes) {
        ctx.strokeRect(box.x, box.y, box.w, box.h)
      }
    }
  }

  for (const rawEl of elements) {
    const el = clampElementToSafeBox(rawEl, safeBoxes)
    const renderOpts: LabelRenderOptions = {
      w_px,
      h_px,
      h_mm: opts.h_mm,
      text: el.text,
      sideBText: "",
      cableMode: "same",
      isCableSplit: opts.isCableSplit,
      isRoundSplit: opts.isRoundSplit,
      rotation: el.rotation,
      printBorder: false,
      bold: el.bold,
      italic: el.italic,
      underline: el.underline,
      textAlign: el.textAlign,
      fontSize: el.fontSize,
      lineSpacing: el.lineSpacing,
      fontFamily: el.fontFamily,
      contentMode:
        el.kind === "qr" ? "qr" : el.kind === "barcode" ? "barcode" : "text",
      codeValue: el.codeValue,
      iconSvgs: opts.iconSvgs,
    }

    if (el.kind === "barcode" && !el.showBarcodeText) {
      const normDeg = ((el.rotation % 360) + 360) % 360
      const isSideways = normDeg === 90 || normDeg === 270
      const localW = Math.max(16, isSideways ? el.h : el.w)
      const localH = Math.max(16, isSideways ? el.w : el.h)
      const payload = (el.codeValue || "NIIMBOT").trim()
      ctx.save()
      ctx.translate(el.x + el.w / 2, el.y + el.h / 2)
      ctx.rotate((el.rotation * Math.PI) / 180)
      try {
        const barCanvas = document.createElement("canvas")
        JsBarcode(barCanvas, payload, {
          format: "CODE128",
          displayValue: false,
          margin: 2,
          width: 1.5,
          height: Math.max(16, localH - 4),
          background: "#ffffff",
          lineColor: "#000000",
        })
        const scale = Math.min(localW / barCanvas.width, localH / barCanvas.height)
        const drawW = barCanvas.width * scale
        const drawH = barCanvas.height * scale
        ctx.drawImage(barCanvas, -drawW / 2, -drawH / 2, drawW, drawH)
      } catch {
        drawStyledText(ctx, ["Invalid barcode"], 0, 0, localW, localH, renderOpts)
      }
      ctx.restore()
    } else {
      await renderRegion(
        ctx,
        el.kind === "text" ? el.text : "",
        el.x,
        el.y,
        el.w,
        el.h,
        2,
        el.rotation,
        renderOpts
      )
    }
  }

  ditherColoredRegions(ctx, w_px, h_px)
}
