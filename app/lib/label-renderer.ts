import JsBarcode from "jsbarcode"
import QRCode from "qrcode"

export type TextAlignMode = "left" | "center" | "right"
export type ContentMode =
  | "text"
  | "qr-text"
  | "barcode-text"
  | "qr"
  | "barcode"
export type FontFamilyKey = "sans" | "mono" | "serif"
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
}

const FONT_MAP: Record<FontFamilyKey, string> = {
  sans: "system-ui, -apple-system, sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, monospace",
  serif: "Georgia, Cambria, serif",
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
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width))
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
  ctx.textAlign = opts.textAlign
  ctx.textBaseline = "middle"

  const totalH = finalLines.length * fontSize * spacing
  const startY = cy - totalH / 2 + (fontSize * spacing) / 2
  const anchorX =
    opts.textAlign === "left"
      ? cx - maxW / 2
      : opts.textAlign === "right"
        ? cx + maxW / 2
        : cx

  finalLines.forEach((line, i) => {
    const lineY = startY + i * fontSize * spacing
    ctx.fillText(line, anchorX, lineY)

    if (opts.underline) {
      const m = ctx.measureText(line)
      const w = m.width
      const ulX =
        opts.textAlign === "left"
          ? anchorX
          : opts.textAlign === "right"
            ? anchorX - w
            : anchorX - w / 2
      const ulY = lineY + fontSize * 0.45
      ctx.fillRect(ulX, ulY, w, Math.max(1, Math.round(fontSize * 0.08)))
    }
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

export async function renderLabelToCanvas(
  canvas: HTMLCanvasElement,
  opts: LabelRenderOptions
) {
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
}
