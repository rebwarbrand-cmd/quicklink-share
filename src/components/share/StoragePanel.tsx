import { CloudDownload, ExternalLink, FolderOpen, HardDrive, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { beginDragOut } from "@/lib/drag-out";
import { formatBytes, kindOf } from "@/lib/share-data";
import type { StorageItem } from "@/lib/transport/types";

import { FileIcon } from "./FileIcon";
import { ThemeToggle } from "./ThemeToggle";

function fmtDate(ms: number) {
  return new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function StoragePanel({ storageDir }: { storageDir: string }) {
  const [items, setItems] = useState<StorageItem[] | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    if (!window.qlink) return;
    void window.qlink.listStorage().then(setItems);
  }, []);

  useEffect(refresh, [refresh]);

  const remove = (item: StorageItem) => {
    if (confirmId !== item.path) {
      setConfirmId(item.path);
      setTimeout(() => setConfirmId((c) => (c === item.path ? null : c)), 3000);
      return;
    }
    setConfirmId(null);
    void window.qlink?.deleteStorage(item.name).then((r) => {
      if (r.ok) {
        setItems((prev) => prev?.filter((i) => i.path !== item.path) ?? null);
        toast.success("حُذف من جهازك", { description: "نسخة الطرف الآخر لم تتأثر" });
      } else {
        toast.error("تعذّر الحذف");
      }
    });
  };

  const total = items?.reduce((n, i) => n + i.size, 0) ?? 0;

  return (
    <main className="flex h-full min-h-0 min-w-0 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-primary">
          <HardDrive className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">المخزون</h1>
          <p className="truncate text-xs text-muted-foreground" dir="ltr" style={{ textAlign: "start" }}>
            {storageDir || "…"}
          </p>
        </div>
        <Button variant="ghost" size="icon" className="size-9 rounded-xl" aria-label="تحديث" onClick={refresh}>
          <RefreshCw className="size-4" aria-hidden="true" />
        </Button>
        <ThemeToggle />
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-6">
        <div className="mx-auto max-w-3xl">
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
            <p className="text-sm text-muted-foreground">
              {items?.length ?? 0} ملف · <span className="font-mono" dir="ltr">{formatBytes(total)}</span>
              <span className="block text-xs">الحذف هنا يحذف من جهازك فقط — لا يؤثر على الطرف الآخر</span>
            </p>
            <Button variant="secondary" size="sm" className="gap-2 rounded-xl" onClick={() => void window.qlink?.openStorage()}>
              <FolderOpen className="size-4" aria-hidden="true" />
              فتح المجلد
            </Button>
          </div>

          {items === null ? (
            <p className="py-16 text-center text-sm text-muted-foreground">جارٍ التحميل…</p>
          ) : items.length === 0 ? (
            <div className="grid place-items-center rounded-2xl border border-dashed border-border py-20 text-center">
              <div>
                <CloudDownload className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
                <p className="mt-3 font-medium">المخزون فارغ</p>
                <p className="mt-1 text-sm text-muted-foreground">الملفات التي تستلمها تُحفظ هنا تلقائياً</p>
              </div>
            </div>
          ) : (
            <ul className="grid gap-2">
              {items.map((item) => {
                const kind = kindOf(item.name, "");
                const confirming = confirmId === item.path;
                return (
                  <li
                    key={item.path}
                    draggable
                    onDragStart={(e) => {
                      e.preventDefault();
                      beginDragOut();
                      window.qlink?.startDrag(item.path);
                    }}
                    title="اسحب الملف خارج البرنامج لنسخه"
                    className="flex cursor-grab items-center gap-3 rounded-xl border border-border bg-card p-3 active:cursor-grabbing"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-primary">
                      <FileIcon kind={kind} className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono" dir="ltr">{formatBytes(item.size)}</span> · {fmtDate(item.mtime)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 rounded-lg text-muted-foreground hover:text-foreground"
                        aria-label={`فتح ${item.name}`}
                        onClick={() => void window.qlink?.openPath(item.path)}
                      >
                        <ExternalLink className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 rounded-lg text-muted-foreground hover:text-foreground"
                        aria-label={`عرض ${item.name} في المجلد`}
                        onClick={() => void window.qlink?.showInFolder(item.path)}
                      >
                        <FolderOpen className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        variant={confirming ? "destructive" : "ghost"}
                        size={confirming ? "sm" : "icon"}
                        className={confirming ? "rounded-lg px-2" : "size-8 rounded-lg text-muted-foreground hover:text-destructive"}
                        aria-label={`حذف ${item.name}`}
                        onClick={() => remove(item)}
                      >
                        {confirming ? "تأكيد؟" : <Trash2 className="size-4" aria-hidden="true" />}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
