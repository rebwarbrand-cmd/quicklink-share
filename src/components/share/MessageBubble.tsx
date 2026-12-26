import { Check, CheckCheck } from "lucide-react";

import { formatBytes, type Message } from "@/lib/share-data";
import { cn } from "@/lib/utils";

import { FileIcon } from "./FileIcon";

export function MessageBubble({ message }: { message: Message }) {
  const mine = message.from === "me";
  const file = message.file;
  const done = !file || file.progress >= 1;
  const percent = file ? Math.round(file.progress * 100) : 100;

  return (
    <li className={cn("flex", mine ? "justify-end" : "justify-start")}>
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

        {file ? (
          <div
            className={cn(
              "w-72 max-w-full overflow-hidden rounded-2xl border bg-card",
              mine ? "rounded-es-md border-primary/35" : "rounded-ss-md border-border",
            )}
          >
            {file.previewUrl ? (
              <div className="relative">
                <img src={file.previewUrl} alt={file.name} className="max-h-64 w-full object-cover" />
                {!done ? (
                  <div className="absolute inset-0 grid place-items-center bg-background/60 font-mono text-lg font-bold backdrop-blur-xs">
                    <span dir="ltr">{percent}%</span>
                  </div>
                ) : null}
              </div>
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
