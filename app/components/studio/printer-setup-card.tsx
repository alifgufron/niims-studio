import type { CableMode } from "~/lib/label-renderer"
import { LABEL_TYPES, type Registry } from "~/lib/niimbot-types"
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
import { InfoTip } from "~/components/studio/info-tip"

interface PrinterSetupCardProps {
  registry: Registry | null
  modelKey: string
  sizeKey: string
  labelType: number
  offsetY: number
  density: number
  copies: number
  busy: boolean
  isDualZone: boolean
  isRoundSplit: boolean
  cableMode: CableMode
  onModelChange: (key: string) => void
  onSizeChange: (key: string) => void
  onLabelTypeChange: (val: number) => void
  onOffsetYChange: (val: number) => void
  onDensityChange: (val: number) => void
  onCopiesChange: (val: number) => void
  onCableModeChange: (mode: CableMode) => void
}

export function PrinterSetupCard({
  registry,
  modelKey,
  sizeKey,
  labelType,
  offsetY,
  density,
  copies,
  busy,
  isDualZone,
  isRoundSplit,
  cableMode,
  onModelChange,
  onSizeChange,
  onLabelTypeChange,
  onOffsetYChange,
  onDensityChange,
  onCopiesChange,
  onCableModeChange,
}: PrinterSetupCardProps) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Printer &amp; Label Setup</CardTitle>
        <CardDescription className="text-xs">
          Model, roll size, sensor type, and density.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="grid gap-2">
          <Label htmlFor="model-select">Printer Model</Label>
          <select
            id="model-select"
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs"
            value={modelKey}
            onChange={(e) => onModelChange(e.target.value)}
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
            onChange={(e) => onSizeChange(e.target.value)}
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
              onChange={(e) => onLabelTypeChange(Number(e.target.value))}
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
              onChange={(e) => onOffsetYChange(Number(e.target.value) || 0)}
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
              onChange={(e) => onDensityChange(Number(e.target.value) || 3)}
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
                onCopiesChange(Math.max(1, Number(e.target.value) || 1))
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
                  onClick={() => onCableModeChange(mode)}
                >
                  {lbl}
                </Button>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
