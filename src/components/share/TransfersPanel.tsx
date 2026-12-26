import { ArrowDown, ArrowUp, Gauge, ImageOff } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROUTE_SPEED, formatBytes, type Message, type Route } from "@/lib/share-data";
import { cn } from "@/lib/utils";

import { FileIcon } from "./FileIcon";

interface Props {
  messages: Message[];
  route: Route;
  activeCount: number;
}

const BARS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export function TransfersPanel({ messages, route, activeCount }: Props) {
  const files = messages.filter((m) => m.file).reverse();
  const images = files.filter((m) => m.file?.previewUrl);
  const sent = files.filter((m) => m.from === "me").reduce((n, m) => n + (m.file?.size ?? 0) * (m.file?.progress ?? 0), 0);
  const received = files.filter((m) => m.from === "peer").reduce((n, m) => n + (m.file?.size ?? 0), 0);
  const active = activeCount > 0;

  return (
    <aside className="hidden h-full min-h-0 flex-col gap-4 border-s border-border bg-sidebar/60 p-5 backdrop-blur-xl xl:flex">
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Gauge className="size-4" aria-hidden="true" />
            سرعة الإرسال
          </p>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-medium",
              active ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
            )}
          >
            {active ? `يرسل ${activeCount}` : "جاهز"}
          </span>
        </div>
        <div className="mt-3 flex items-end justify-between gap-4">
          <p className="font-mono text-3xl font-bold tracking-tight" dir="ltr" data-testid="speed">
            {active ? formatBytes(ROUTE_SPEED[route]) : "0 MB"}
            <span className="text-sm font-medium text-muted-foreground">/s</span>
          </p>
          <div className="flex h-10 items-end gap-1" aria-hidden="true">
            {BARS.map((i) => (
              <span
                key={i}
                className={cn("w-1 rounded-full", active ? "animate-meter bg-primary" : "bg-muted")}
                style={{ height: `${30 + ((i * 37) % 70)}%`, animationDelay: `${i * 70}ms` }}
              />
            ))}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-muted p-2.5">
            <p className="flex items-center gap-1 text-muted-foreground">
              <ArrowUp className="size-3.5" aria-hidden="true" /> أرسلت
            </p>
            <p className="mt-1 font-mono text-sm font-bold" dir="ltr" style={{ textAlign: "end" }}>
              {formatBytes(sent)}
            </p>
          </div>
          <div className="rounded-xl bg-muted p-2.5">
            <p className="flex items-center gap-1 text-muted-foreground">
              <ArrowDown className="size-3.5" aria-hidden="true" /> استلمت
            </p>
            <p className="mt-1 font-mono text-sm font-bold" dir="ltr" style={{ textAlign: "end" }}>
              {formatBytes(received)}
            </p>
          </div>
        </div>
      </section>

      <Tabs defaultValue="files" dir="rtl" className="flex min-h-0 flex-1 flex-col">
        <TabsList className="grid w-full grid-cols-2 rounded-xl">
          <TabsTrigger value="files" className="rounded-lg">
            الملفات ({files.length})
          </TabsTrigger>
          <TabsTrigger value="images" className="rounded-lg">
            الصور ({images.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="files" className="thin-scroll mt-3 min-h-0 flex-1 overflow-y-auto">
          <ul className="space-y-2">
            {files.map((m) => {
              const f = m.file;
              if (!f) return null;
              const done = f.progress >= 1;
              return (
                <li key={m.id} className="rounded-xl border border-border bg-card p-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-primary">
                      <FileIcon kind={f.kind} className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{f.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {m.from === "me" ? "مُرسل" : "مُستلم"} ·{" "}
                        <span className="font-mono" dir="ltr">
                          {formatBytes(f.size)}
                        </span>
                      </p>
                    </div>
                    <span className={cn("font-mono text-xs font-bold", done ? "text-success" : "text-primary")} dir="ltr">
                      {done ? "✓" : `${Math.round(f.progress * 100)}%`}
                    </span>
                  </div>
                  {!done ? (
                    <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-gradient-primary" style={{ width: `${f.progress * 100}%` }} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </TabsContent>

        <TabsContent value="images" className="thin-scroll mt-3 min-h-0 flex-1 overflow-y-auto">
          {images.length === 0 ? (
            <div className="grid h-full place-items-center rounded-xl border border-dashed border-border p-6 text-center">
              <div>
                <ImageOff className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium">لا توجد صور بعد</p>
                <p className="mt-1 text-xs text-muted-foreground">الصور التي ترسلها ستظهر هنا.</p>
              </div>
            </div>
          ) : (
            <ul className="grid grid-cols-3 gap-2">
              {images.map((m) => (
                <li key={m.id} className="aspect-square overflow-hidden rounded-lg border border-border">
                  <img src={m.file?.previewUrl} alt={m.file?.name ?? ""} loading="lazy" className="size-full object-cover" />
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </aside>
  );
}
