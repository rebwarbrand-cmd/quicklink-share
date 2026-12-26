import { Globe, Laptop, Monitor, Plus, Wifi, WifiOff, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ROUTE_LABEL, type Mode, type Route } from "@/lib/share-data";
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
}

export function Sidebar({ mode, onModeChange, route, isOnline, onPair }: Props) {
  return (
    <aside className="hidden h-full min-h-0 flex-col gap-5 border-e border-sidebar-border bg-sidebar/80 p-5 backdrop-blur-xl lg:flex">
      <div className="flex items-center gap-3">
        <BrandMark />
        <div className="min-w-0">
          <p className="text-lg font-bold leading-tight">Brand Chat</p>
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
        </dl>
        {mode === "internet" && !isOnline ? (
          <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            لا يوجد إنترنت الآن، لذلك يتم الإرسال عبر الشبكة المحلية.
          </p>
        ) : null}
      </section>

      <section className="min-h-0 flex-1">
        <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">الأجهزة</p>
        <ul className="space-y-2">
          <li className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/10 p-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary">
              <Monitor className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">كومبيوتر المكتب</p>
              <p className="flex items-center gap-1.5 text-xs text-success">
                <span className="size-1.5 rounded-full bg-success" />
                متصل الآن
              </p>
            </div>
          </li>
          <li className="flex items-center gap-3 rounded-xl border border-border p-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <Laptop className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">هذا الجهاز</p>
              <p className="text-xs text-muted-foreground">اللابتوب</p>
            </div>
          </li>
        </ul>
      </section>

      <Button variant="secondary" className="h-11 w-full gap-2 rounded-xl" onClick={onPair}>
        <Plus className="size-4" aria-hidden="true" />
        ربط جهاز آخر
      </Button>
    </aside>
  );
}
