import { Copy, Radio, Save, Trash2 } from "lucide-react"

import {
  labelTypeName,
  type RfidColorMeta,
  type RfidTag,
  type SavedRollRecord,
} from "~/lib/niimbot-types"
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
import { InfoTip } from "~/components/studio/info-tip"

interface RfidPanelProps {
  rfidTag: RfidTag | null
  activeRollColor: RfidColorMeta | null
  rfidTotalCap?: number
  rfidRemaining: number | null
  rollName: string
  savedRolls: Record<string, SavedRollRecord>
  busy: boolean
  onRollNameChange: (val: string) => void
  onReadRfid: () => void
  onSaveRoll: () => void
  onForgetRoll: (barCode: string) => void
  onCopyRollsJson: () => void
}

export function RfidPanel({
  rfidTag,
  activeRollColor,
  rfidTotalCap,
  rfidRemaining,
  rollName,
  savedRolls,
  busy,
  onRollNameChange,
  onReadRfid,
  onSaveRoll,
  onForgetRoll,
  onCopyRollsJson,
}: RfidPanelProps) {
  const savedRollEntries = Object.entries(savedRolls)

  return (
    <Card className="flex flex-1 flex-col">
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
          size="sm"
          variant="outline"
          onClick={onReadRfid}
          disabled={busy}
        >
          Read RFID
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {rfidTag?.barCode ? (
          <div className="rounded-md border bg-muted/40 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono font-semibold">
                Barcode: {rfidTag.barCode}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeRollColor && (
                  <Badge variant="outline" className="gap-1.5 text-[11px]">
                    <span
                      className="inline-block size-2.5 rounded-full border border-black/20"
                      style={{ backgroundColor: activeRollColor.dot }}
                    />
                    {activeRollColor.name}
                  </Badge>
                )}
                <Badge variant="secondary">
                  {labelTypeName(rfidTag.consumablesType)}
                </Badge>
              </div>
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
                onChange={(e) => onRollNameChange(e.target.value)}
                placeholder="Roll label name (e.g. T12*40 White)"
                className="h-8 text-xs"
              />
              <Button size="sm" onClick={onSaveRoll}>
                <Save className="mr-1.5 size-3.5" />
                Save
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Connect printer and click <strong>Read RFID</strong> to detect the
            fitted roll.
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
                onClick={onCopyRollsJson}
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
                    <span className="mx-1.5 text-muted-foreground">→</span>
                    <span>{rec.name || rec.size}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                    onClick={() => onForgetRoll(bc)}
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
  )
}
