import { Globe, Laptop, Monitor, Plus, Unplug, Wifi, WifiOff, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { PairStatus } from "@/hooks/use-share-session";
import { ROUTE_LABEL, type Mode, type Route } from "@/lib/share-data";
import type { PeerInfo } from "@/lib/transport/types";
import { cn } from "@/lib/utils";

import { BrandMark } from "./BrandMark";

const MODES: { value: Mode; label: string; icon: typeof Zap }[] = [
  { value: "auto", label: "تلقائي", icon: Zap },
  { value: "local", label: "محلي", icon: Wifi },
  { value: "internet", label: "إنترنت", icon: Globe },
];

interface Props {
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  route: Route;
  isOnline: boolean;
  onPair: () => void;
  status: PairStatus;
  peerName: string | null;
  peers: PeerInfo[];
  deviceName: string;
  onDisconnect: () => void;
}

const STATUS_LABEL: Record<PairStatus, string> = {
  idle: "غير متصل",
  connecting: "جارٍ الربط…",
  connected: "متصل",
};

export function Sidebar({ mode, onModeChange, route, isOnline, onPair, status, peerName, peers, deviceName, onDisconnect }: Props) {
  const connected = status === "connected" && peerName;

  return (
    <aside className="hidden h-full min-h-0 flex-col gap-5 border-e border-sidebar-border bg-sidebar/80 p-5 backdrop-blur-xl lg:flex">
      <div className="flex items-center gap-3">
        <BrandMark />
        <div className="min-w-0">
          <p className="text-lg font-bold leading-tight">QuickLink</p>
          <p className="truncate text-xs text-muted-foreground">مشاركة فورية بين جهازين</p>
        </div>
      </div>

      <section className="rounded-2xl border border-border bg-card p-4">
        <p className="text-xs font-medium text-muted-foreground">طريقة الاتصال</p>
        <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="group" aria-label="طريقة الاتصال">
          {MODES.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => onModeChange(value)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-xs font-medium text-muted-foreground transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                mode === value
                  ? "bg-primary text-primary-foreground shadow-glow"
                  : "hover:bg-accent hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        <dl className="mt-4 space-y-2.5 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">المسار الحالي</dt>
            <dd className="font-medium" data-testid="current-route">
              {ROUTE_LABEL[route]}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">الإنترنت</dt>
            <dd className={cn("flex items-center gap-1.5 font-medium", isOnline ? "text-success" : "text-muted-foreground")}>
              {isOnline ? <Globe className="size-3.5" aria-hidden="true" /> : <WifiOff className="size-3.5" aria-hidden="true" />}
              {isOnline ? "متصل" : "غير متصل"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">الحالة</dt>
            <dd
              className={cn(
                "font-medium",
                status === "connected" ? "text-success" : status === "connecting" ? "text-primary" : "text-muted-foreground",
              )}
            >
              {STATUS_LABEL[status]}
            </dd>
          </div>
        </dl>
        {mode === "internet" && !isOnline ? (
          <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            لا يوجد إنترنت الآن، لذلك يتم الإرسال عبر الشبكة المحلية.
          </p>
        ) : null}
      </section>

      <section className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">الأجهزة</p>
        <ul className="space-y-2">
          {connected ? (
            <li className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
                <Monitor className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{peerName}</p>
                <p className="flex items-center gap-1.5 text-xs text-success">
                  <span className="size-1.5 rounded-full bg-success" />
                  متصل الآن
                </p>
              </div>
              <button
                type="button"
                onClick={onDisconnect}
                title="قطع الاتصال"
                aria-label="قطع الاتصال"
                className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive"
              >
                <Unplug className="size-4" aria-hidden="true" />
              </button>
            </li>
          ) : null}
          <li className="flex items-center gap-3 rounded-xl border border-border p-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <Laptop className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">هذا الجهاز</p>
              <p className="truncate text-xs text-muted-foreground">{deviceName}</p>
            </div>
          </li>
          {peers
            .filter((p) => p.name !== peerName)
            .map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <Monitor className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                    {p.host}
                  </p>
                </div>
              </li>
            ))}
        </ul>
      </section>

      <Button variant="secondary" className="h-11 w-full gap-2 rounded-xl" onClick={onPair}>
        <Plus className="size-4" aria-hidden="true" />
        ربط جهاز آخر
      </Button>
    </aside>
  );
}
