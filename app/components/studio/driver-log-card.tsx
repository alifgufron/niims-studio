import { Terminal, Trash2 } from "lucide-react"

import { Button } from "~/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "~/components/ui/card"
import { InfoTip } from "~/components/studio/info-tip"

interface DriverLogCardProps {
  logs: string[]
  debugMode: boolean
  onToggleDebug: () => void
  onClearLogs: () => void
}

export function DriverLogCard({
  logs,
  debugMode,
  onToggleDebug,
  onClearLogs,
}: DriverLogCardProps) {
  return (
    <Card className="flex flex-1 flex-col">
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
            onClick={onToggleDebug}
          >
            Debug: {debugMode ? "ON" : "OFF"}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClearLogs}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <div className="min-h-44 flex-1 overflow-x-hidden overflow-y-auto rounded-md bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-200">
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
                  {ts && <span className="mr-2 text-zinc-500">{ts}</span>}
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
  )
}
