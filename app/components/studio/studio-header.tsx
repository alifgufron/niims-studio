import {
  AlertTriangle,
  Battery,
  Bluetooth,
  BluetoothOff,
  CheckCircle2,
  Printer,
  RefreshCw,
  Usb,
} from "lucide-react"

import type { PrinterReadinessState } from "~/lib/niimbot-types"
import { Badge } from "~/components/ui/badge"
import { Button } from "~/components/ui/button"

interface StudioHeaderProps {
  bleSupported: boolean | null
  serialSupported: boolean
  connectedInfo: string | null
  printerState: PrinterReadinessState | null
  busy: boolean
  hasRegistry: boolean
  isBlockedByPrinter: boolean
  onConnectBle: () => void
  onConnectSerial: () => void
  onDisconnect: () => void
  onReadStatus: () => void
  onPrint: () => void
}

export function StudioHeader({
  bleSupported,
  serialSupported,
  connectedInfo,
  printerState,
  busy,
  hasRegistry,
  isBlockedByPrinter,
  onConnectBle,
  onConnectSerial,
  onDisconnect,
  onReadStatus,
  onPrint,
}: StudioHeaderProps) {
  return (
    <header className="sticky top-0 z-30 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex w-full max-w-[1920px] flex-col gap-2 px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5 lg:px-6">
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
                className={`text-[11px] ${
                  printerState.ready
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
                onClick={onConnectBle}
                disabled={busy || !hasRegistry || bleSupported === false}
                title="Connect via Web Bluetooth (BLE)"
              >
                <Bluetooth className="mr-1.5 size-3.5" />
                BLE
              </Button>
              {serialSupported && (
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 sm:flex-initial"
                  onClick={onConnectSerial}
                  disabled={busy || !hasRegistry}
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
              onClick={onDisconnect}
              disabled={busy}
            >
              <BluetoothOff className="mr-1.5 size-3.5" />
              Disconnect
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            className="flex-1 sm:flex-initial"
            onClick={onReadStatus}
            disabled={busy || !connectedInfo}
          >
            <RefreshCw className="mr-1.5 size-3.5" />
            <span className="hidden sm:inline">Read Status</span>
            <span className="sm:hidden">Status</span>
          </Button>
          <Button
            size="sm"
            className="flex-1 sm:flex-initial"
            onClick={onPrint}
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
  )
}
