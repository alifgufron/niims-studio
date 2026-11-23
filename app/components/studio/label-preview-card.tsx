import { useEffect, useRef, useState, type RefObject } from "react"
import { RotateCw } from "lucide-react"

import {
  clampElementToSafeBox,
  type LabelElement,
  type SafeBox,
} from "~/lib/label-renderer"
import type { LabelSize, RfidColorMeta } from "~/lib/niimbot-types"
import { Badge } from "~/components/ui/badge"
import { Button } from "~/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card"

interface LabelPreviewCardProps {
  selectedSize?: LabelSize
  activeRollColor: RfidColorMeta | null
  batchMode: boolean
  batchCount: number
  safeBatchIdx: number
  printBorder: boolean
  rotation: 0 | 90 | 180 | 270
  freeMode: boolean
  isRoundSplit: boolean
  isCableSplit: boolean
  isDualZone: boolean
  safeBoxes: SafeBox[]
  elements: LabelElement[]
  selectedElement: LabelElement | null
  canvasRef: RefObject<HTMLCanvasElement | null>
  onToggleBorder: () => void
  onRotate: () => void
  onBatchIdxChange: (idx: number) => void
  onSelectElement: (id: string) => void
  onUpdateElements: (updater: (prev: LabelElement[]) => LabelElement[]) => void
}

export function LabelPreviewCard({
  selectedSize,
  activeRollColor,
  batchMode,
  batchCount,
  safeBatchIdx,
  printBorder,
  rotation,
  freeMode,
  isRoundSplit,
  isCableSplit,
  isDualZone,
  safeBoxes,
  elements,
  selectedElement,
  canvasRef,
  onToggleBorder,
  onRotate,
  onBatchIdxChange,
  onSelectElement,
  onUpdateElements,
}: LabelPreviewCardProps) {
  const [snapGuides, setSnapGuides] = useState<{ cx: boolean; cy: boolean }>({
    cx: false,
    cy: false,
  })
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [containerWidth, setContainerWidth] = useState(360)

  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const update = () => {
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const isPortraitRoll = Boolean(
    selectedSize && selectedSize.h_px > selectedSize.w_px
  )
  const stageSizes = (() => {
    if (!selectedSize) return null
    const availW = Math.max(200, containerWidth - 32)
    const maxH = 300
    const dispW = isPortraitRoll ? selectedSize.h_px : selectedSize.w_px
    const dispH = isPortraitRoll ? selectedSize.w_px : selectedSize.h_px
    const scale = Math.min(availW / dispW, maxH / dispH)
    const outerW = Math.max(80, Math.round(dispW * scale))
    const outerH = Math.max(48, Math.round(dispH * scale))
    return {
      outerW,
      outerH,
      innerW: isPortraitRoll ? outerH : outerW,
      innerH: isPortraitRoll ? outerW : outerH,
    }
  })()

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
    rotatedLandscape: boolean
  } | null>(null)

  return (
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
            )}
            {batchMode && batchCount > 0 && (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-1.5 text-xs"
                  onClick={() => onBatchIdxChange(Math.max(0, safeBatchIdx - 1))}
                  disabled={safeBatchIdx <= 0}
                >
                  ‹
                </Button>
                <span className="text-xs font-medium text-muted-foreground">
                  {safeBatchIdx + 1}/{batchCount}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 px-1.5 text-xs"
                  onClick={() =>
                    onBatchIdxChange(Math.min(batchCount - 1, safeBatchIdx + 1))
                  }
                  disabled={safeBatchIdx >= batchCount - 1}
                >
                  ›
                </Button>
              </div>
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
            onClick={onToggleBorder}
            title="Toggle printing the calibration border onto the label"
          >
            Border: {printBorder ? "ON" : "OFF"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onRotate}
            title="Rotate label text 90°"
          >
            <RotateCw className="mr-1.5 size-3.5" />
            {rotation}°
          </Button>
        </div>
      </CardHeader>

      <CardContent
        ref={containerRef}
        className="flex min-h-36 items-center justify-center rounded-md bg-muted/40 p-4"
      >
        <div
          className="relative flex items-center justify-center"
          style={
            stageSizes
              ? { width: stageSizes.outerW, height: stageSizes.outerH }
              : undefined
          }
        >
        <div
          className="relative inline-flex select-none"
          style={
            stageSizes
              ? {
                  width: stageSizes.innerW,
                  height: stageSizes.innerH,
                  transform: isPortraitRoll ? "rotate(-90deg)" : undefined,
                  flexShrink: 0,
                }
              : undefined
          }
          onPointerMove={(e) => {
            const drag = dragRef.current
            const canvas = canvasRef.current
            if (!drag || !canvas || !selectedSize) return
            const rawDx = e.clientX - drag.startX
            const rawDy = e.clientY - drag.startY
            const dx = drag.rotatedLandscape
              ? -rawDy * drag.scaleX
              : rawDx * drag.scaleX
            const dy = drag.rotatedLandscape
              ? rawDx * drag.scaleY
              : rawDy * drag.scaleY
            const cur = elements.find((el) => el.id === drag.id)
            if (!cur) return
            const box = safeBoxes.find((b) => b.id === cur.zone) ?? safeBoxes[0]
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
              onUpdateElements((prev) =>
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
              onUpdateElements((prev) =>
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
            className="h-full w-full border border-border bg-white shadow-sm"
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
                    className={`pointer-events-auto absolute touch-none cursor-move transition-colors ${
                      isSel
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
                      onSelectElement(el.id)
                      dragRef.current = {
                        id: el.id,
                        mode: "move",
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: el.x,
                        origY: el.y,
                        origW: el.w,
                        origH: el.h,
                        scaleX:
                          selectedSize.w_px /
                          (isPortraitRoll ? rect.height : rect.width),
                        scaleY:
                          selectedSize.h_px /
                          (isPortraitRoll ? rect.width : rect.height),
                        rotatedLandscape: isPortraitRoll,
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
                            onSelectElement(el.id)
                            dragRef.current = {
                              id: el.id,
                              mode: "resize",
                              startX: e.clientX,
                              startY: e.clientY,
                              origX: el.x,
                              origY: el.y,
                              origW: el.w,
                              origH: el.h,
                              scaleX:
                                selectedSize.w_px /
                                (isPortraitRoll ? rect.height : rect.width),
                              scaleY:
                                selectedSize.h_px /
                                (isPortraitRoll ? rect.width : rect.height),
                              rotatedLandscape: isPortraitRoll,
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
          {!isDualZone && !freeMode && (
            <div className="pointer-events-none absolute inset-1.5 rounded-sm border border-dashed border-sky-500/80" />
          )}
        </div>
        </div>
      </CardContent>
    </Card>
  )
}
