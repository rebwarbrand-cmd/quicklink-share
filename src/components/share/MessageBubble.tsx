import { Ban, Check, CheckCheck, ExternalLink, FolderOpen, Trash2 } from "lucide-react";

import { beginDragOut } from "@/lib/drag-out";
import { formatBytes, type Message } from "@/lib/share-data";
import { cn } from "@/lib/utils";

import { FileIcon } from "./FileIcon";
import { VoiceBubble } from "./VoiceBubble";

interface Props {
  message: Message;
  onDelete?: (id: string) => void;
}

export function MessageBubble({ message, onDelete }: Props) {
  const mine = message.from === "me";
  const file = message.file;
  const done = !file || file.progress >= 1;
  const percent = file ? Math.round(file.progress * 100) : 100;

  if (message.deleted) {
    return (
      <li className={cn("flex", mine ? "justify-end" : "justify-start")}>
        <p className="flex items-center gap-1.5 rounded-full border border-dashed border-border px-3.5 py-1.5 text-xs italic text-muted-foreground">
          <Ban className="size-3.5" aria-hidden="true" />
          تم الحذف
        </p>
      </li>
    );
  }

  return (
    <li className={cn("group flex items-center gap-1.5", mine ? "justify-end" : "justify-start")}>
      {mine && onDelete ? (
        <button
          type="button"
          onClick={() => onDelete(message.id)}
          title="حذف لدى الطرفين"
          aria-label="حذف لدى الطرفين"
          className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground opacity-0 transition-all hover:bg-destructive/15 hover:text-destructive group-hover:opacity-100"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>
      ) : null}
      <div className={cn("flex max-w-[78%] flex-col gap-1 sm:max-w-[62%]", mine ? "items-end" : "items-start")}>
        {message.text ? (
          <p
            className={cn(
              "whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed",
              mine
                ? "rounded-es-md bg-primary text-primary-foreground"
                : "rounded-ss-md border border-border bg-card text-card-foreground",
            )}
          >
            {message.text}
          </p>
        ) : null}

        {file?.voice ? (
          <div>
            <VoiceBubble file={file} mine={mine} done={done} percent={percent} />
            {!done ? (
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-gradient-primary" style={{ width: `${percent}%` }} />
              </div>
            ) : null}
          </div>
        ) : null}

        {file && !file.voice ? (
          <div
            draggable={done && !!file.path}
            onDragStart={(e) => {
              if (!done || !file.path) return;
              // Hand the real file to the OS so it can drop outside the app;
              // flag it so the chat's own drop zone ignores this drag.
              e.preventDefault();
              beginDragOut();
              window.qlink?.startDrag(file.path);
            }}
            title={done && file.path ? "اسحب الملف خارج البرنامج لنسخه" : undefined}
            className={cn(
              "w-72 max-w-full overflow-hidden rounded-2xl border bg-card",
              done && file.path && "cursor-grab active:cursor-grabbing",
              mine ? "rounded-es-md border-primary/35" : "rounded-ss-md border-border",
            )}
          >
            {file.previewUrl && file.kind === "image" ? (
              <div className="relative">
                <img src={file.previewUrl} alt={file.name} className="max-h-64 w-full object-cover" />
                {!done ? (
                  <div className="absolute inset-0 grid place-items-center bg-background/60 font-mono text-lg font-bold backdrop-blur-xs">
                    <span dir="ltr">{percent}%</span>
                  </div>
                ) : null}
              </div>
            ) : null}
            {file.previewUrl && file.kind === "video" && done ? (
              <video src={file.previewUrl} controls preload="metadata" className="max-h-64 w-full" />
            ) : null}
            <div className="flex items-center gap-3 p-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-primary">
                <FileIcon kind={file.kind} className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{file.name}</p>
                <p className="font-mono text-xs text-muted-foreground" dir="ltr" style={{ textAlign: "end" }}>
                  {done ? formatBytes(file.size) : `${formatBytes(file.size * file.progress)} / ${formatBytes(file.size)}`}
                </p>
              </div>
            </div>
            {!done ? (
              <div
                className="h-1 bg-muted"
                role="progressbar"
                aria-label={`إرسال ${file.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <div className="h-full bg-gradient-primary transition-[width] duration-100" style={{ width: `${percent}%` }} />
              </div>
            ) : null}
          </div>
        ) : null}

        {file && !file.voice && done && file.path ? (
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => void window.qlink?.openPath(file.path!)}
              className="flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <ExternalLink className="size-3" aria-hidden="true" />
              فتح
            </button>
            <button
              type="button"
              onClick={() => void window.qlink?.showInFolder(file.path!)}
              className="flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <FolderOpen className="size-3" aria-hidden="true" />
              عرض في المجلد
            </button>
          </div>
        ) : null}

        <span className="flex items-center gap-1 px-1 font-mono text-[11px] text-muted-foreground">
          {message.time}
          {mine ? (
            done ? (
              <CheckCheck className="size-3.5 text-primary" aria-label="تم الإرسال" />
            ) : (
              <Check className="size-3.5" aria-label="جارٍ الإرسال" />
            )
          ) : null}
        </span>
      </div>
    </li>
  );
}
