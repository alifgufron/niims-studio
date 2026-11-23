import type { RefObject } from "react"
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Barcode,
  Bold,
  Clock,
  Crosshair,
  Italic,
  Layers,
  Move,
  Plus,
  QrCode,
  RotateCw,
  Trash2,
  Type,
  Underline,
} from "lucide-react"

import { LABEL_ICONS } from "~/lib/label-icons"
import type {
  CableMode,
  ContentMode,
  FontFamilyKey,
  LabelElement,
  TextAlignMode,
} from "~/lib/label-renderer"
import { LABEL_SYMBOLS } from "~/lib/niimbot-types"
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

interface LabelContentCardProps {
  freeMode: boolean
  batchMode: boolean
  elements: LabelElement[]
  selectedElement: LabelElement | null
  isDualZone: boolean
  isRoundSplit: boolean
  isCableSplit: boolean
  cableMode: CableMode
  contentMode: ContentMode
  includeTime: boolean
  codeValue: string
  bold: boolean
  italic: boolean
  underline: boolean
  textAlign: TextAlignMode
  fontFamily: FontFamilyKey
  fontSize: number | "auto"
  lineSpacing: number
  labelText: string
  sideBText: string
  batchText: string
  batchCount: number
  seqPrefix: string
  seqStart: number
  seqEnd: number
  iconSearch: string
  statusText: string
  labelTextareaRef: RefObject<HTMLTextAreaElement | null>
  iconHolderRef: RefObject<HTMLSpanElement | null>
  onSetFreeMode: (val: boolean) => void
  onEnterFreeMode: (addKind?: "text" | "qr" | "barcode") => void
  onToggleBatchMode: () => void
  onSelectElement: (id: string) => void
  onUpdateSelectedEl: (patch: Partial<LabelElement>) => void
  onCenterSelectedEl: () => void
  onDeleteSelectedEl: () => void
  onContentModeChange: (mode: ContentMode) => void
  onToggleTime: () => void
  onCodeValueChange: (val: string) => void
  onBoldToggle: () => void
  onItalicToggle: () => void
  onUnderlineToggle: () => void
  onTextAlignChange: (al: TextAlignMode) => void
  onFontFamilyChange: (f: FontFamilyKey) => void
  onFontSizeChange: (s: number | "auto") => void
  onLineSpacingChange: (sp: number) => void
  onLabelTextChange: (val: string) => void
  onSideBTextChange: (val: string) => void
  onInsertToken: (token: string) => void
  onBatchTextChange: (val: string) => void
  onSeqPrefixChange: (val: string) => void
  onSeqStartChange: (val: number) => void
  onSeqEndChange: (val: number) => void
  onGenerateBatch: () => void
  onIconSearchChange: (val: string) => void
}

export function LabelContentCard(props: LabelContentCardProps) {
  const {
    freeMode,
    batchMode,
    elements,
    selectedElement,
    isDualZone,
    isRoundSplit,
    isCableSplit,
    cableMode,
    contentMode,
    includeTime,
    codeValue,
    bold,
    italic,
    underline,
    textAlign,
    fontFamily,
    fontSize,
    lineSpacing,
    labelText,
    sideBText,
    batchText,
    batchCount,
    seqPrefix,
    seqStart,
    seqEnd,
    iconSearch,
    statusText,
    labelTextareaRef,
    iconHolderRef,
  } = props

  const filteredIcons = LABEL_ICONS.filter(
    (i) =>
      !iconSearch.trim() ||
      i.label.toLowerCase().includes(iconSearch.toLowerCase()) ||
      i.id.toLowerCase().includes(iconSearch.toLowerCase())
  )

  const showTextStyle =
    (freeMode && selectedElement?.kind === "text") ||
    (!freeMode && contentMode !== "qr" && contentMode !== "barcode")

  return (
    <Card className="flex flex-1 flex-col">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Label Content</CardTitle>
            <CardDescription className="text-xs">
              {batchMode
                ? "1 label per line (use | to split Side A | B or Text 1 | 2)."
                : freeMode
                  ? "Add multiple text/QR/barcode blocks & drag in Preview."
                  : "Edit text, style, symbols, QR/Barcode or Lucide icons."}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant={!freeMode ? "default" : "outline"}
              className="h-7 px-2 text-xs"
              onClick={() => props.onSetFreeMode(false)}
            >
              Auto
            </Button>
            <Button
              type="button"
              size="sm"
              variant={freeMode ? "default" : "outline"}
              className="h-7 px-2 text-xs"
              onClick={() => props.onEnterFreeMode()}
            >
              <Move className="mr-1 size-3" />
              Free Drag
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => props.onEnterFreeMode("text")}
          >
            <Plus className="mr-1 size-3" />
            Text
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => props.onEnterFreeMode("qr")}
          >
            <Plus className="mr-1 size-3" />
            QR
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={() => props.onEnterFreeMode("barcode")}
          >
            <Plus className="mr-1 size-3" />
            Barcode
          </Button>
          <Button
            type="button"
            size="sm"
            variant={batchMode ? "default" : "outline"}
            className="ml-auto h-7 px-2 text-xs"
            onClick={props.onToggleBatchMode}
            title="Print multiple labels with different text/QR/barcode in one batch"
          >
            <Layers className="mr-1 size-3" />
            Batch ({batchCount})
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3">
        {!freeMode ? (
          <div className="grid gap-2 rounded-md border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-medium">Content Mode</Label>
              <Button
                type="button"
                size="sm"
                variant={includeTime ? "default" : "outline"}
                className="h-7 px-2 text-xs"
                onClick={props.onToggleTime}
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
                  onClick={() => props.onContentModeChange(mode)}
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
                  onChange={(e) => props.onCodeValueChange(e.target.value)}
                  placeholder="e.g. https://example.com or PORT-01"
                  className="h-8 text-xs"
                />
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-md border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Free Drag Mode</span>{" "}
            — drag &amp; resize blocks inside the blue border in{" "}
            <strong>Label Preview</strong>, or add blocks above.
          </div>
        )}

        {showTextStyle && (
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
                  (freeMode && selectedElement ? selectedElement.bold : bold)
                    ? "default"
                    : "outline"
                }
                className="h-7 w-7 p-0"
                onClick={() =>
                  freeMode && selectedElement
                    ? props.onUpdateSelectedEl({ bold: !selectedElement.bold })
                    : props.onBoldToggle()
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
                    ? props.onUpdateSelectedEl({
                        italic: !selectedElement.italic,
                      })
                    : props.onItalicToggle()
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
                    ? props.onUpdateSelectedEl({
                        underline: !selectedElement.underline,
                      })
                    : props.onUnderlineToggle()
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
                      ? props.onUpdateSelectedEl({ textAlign: al })
                      : props.onTextAlignChange(al)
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
                      props.onUpdateSelectedEl({ fontFamily: val })
                    } else {
                      props.onFontFamilyChange(val)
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
                      props.onUpdateSelectedEl({ fontSize: val })
                    } else {
                      props.onFontSizeChange(val)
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
                      props.onUpdateSelectedEl({ lineSpacing: val })
                    } else {
                      props.onLineSpacingChange(val)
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

        {batchMode && (
          <div className="grid gap-2 rounded-md border border-sky-500/30 bg-sky-500/5 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="batch-text" className="text-xs font-medium">
                Batch Labels ({batchCount}) — 1 label per line
              </Label>
              <span className="text-[11px] text-muted-foreground">
                Use <code>|</code> for Side B / Block 2
              </span>
            </div>
            <Textarea
              id="batch-text"
              rows={5}
              value={batchText}
              onChange={(e) => props.onBatchTextChange(e.target.value)}
              placeholder={"PORT-01\nPORT-02\nPORT-03"}
              className="font-mono text-xs"
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <Input
                value={seqPrefix}
                onChange={(e) => props.onSeqPrefixChange(e.target.value)}
                placeholder="Prefix"
                className="h-7 w-24 text-xs"
              />
              <Input
                type="number"
                value={seqStart}
                onChange={(e) =>
                  props.onSeqStartChange(Number(e.target.value) || 1)
                }
                className="h-7 w-14 text-xs"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="number"
                value={seqEnd}
                onChange={(e) =>
                  props.onSeqEndChange(Number(e.target.value) || 1)
                }
                className="h-7 w-14 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={props.onGenerateBatch}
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
                  onClick={props.onCenterSelectedEl}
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
                    props.onUpdateSelectedEl({
                      rotation: (((selectedElement.rotation + 90) % 360) as
                        | 0
                        | 90
                        | 180
                        | 270),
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
                    onClick={props.onDeleteSelectedEl}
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
                    onClick={() => props.onSelectElement(el.id)}
                  >
                    {tag}
                    {isDualZone ? ` (${el.zone})` : ""}
                  </Button>
                )
              })}
            </div>
            {isDualZone && selectedElement && (
              <div className="flex items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-muted-foreground">Zone:</span>
                {(["A", "B"] as const).map((z) => (
                  <Button
                    key={z}
                    type="button"
                    size="sm"
                    variant={selectedElement.zone === z ? "default" : "outline"}
                    className="h-6 px-2 text-[11px]"
                    onClick={() => props.onUpdateSelectedEl({ zone: z })}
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
                props.onUpdateSelectedEl({ codeValue: e.target.value })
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
                freeMode && selectedElement ? selectedElement.text : labelText
              }
              onChange={(e) =>
                freeMode && selectedElement
                  ? props.onUpdateSelectedEl({ text: e.target.value })
                  : props.onLabelTextChange(e.target.value)
              }
              placeholder="Enter label text..."
            />
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <span className="mr-1 text-[11px] text-muted-foreground">
                Symbols:
              </span>
              {LABEL_SYMBOLS.map((sym) => (
                <Button
                  key={sym}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 w-6 p-0 text-xs"
                  onClick={() => props.onInsertToken(sym)}
                  title={`Insert ${sym}`}
                >
                  {sym}
                </Button>
              ))}
            </div>
          </div>
        )}

        {!freeMode && isDualZone && cableMode === "different" && (
          <div className="grid gap-2">
            <Label htmlFor="side-b-text">
              {isRoundSplit ? "Circle B Text" : "Side B Text (37mm)"}
            </Label>
            <Textarea
              id="side-b-text"
              rows={2}
              value={sideBText}
              onChange={(e) => props.onSideBTextChange(e.target.value)}
              placeholder="Enter Side B text..."
            />
          </div>
        )}

        {showTextStyle && (
          <div className="grid gap-2 rounded-md border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-medium">
                Lucide Icons ({LABEL_ICONS.length}) — click to insert
              </Label>
            </div>
            <Input
              value={iconSearch}
              onChange={(e) => props.onIconSearchChange(e.target.value)}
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
                  onClick={() => props.onInsertToken(`:${id}:`)}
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

        <p className="mt-auto rounded-md bg-muted px-3 py-2 font-mono text-xs text-muted-foreground">
          {statusText}
        </p>
      </CardContent>
    </Card>
  )
}
