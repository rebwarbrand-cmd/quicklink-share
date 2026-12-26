import { ArrowUp, Monitor, Paperclip, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import type { PairStatus } from "@/hooks/use-share-session";
import { ROUTE_LABEL, type Message, type Route } from "@/lib/share-data";
import { cn } from "@/lib/utils";

import { BrandMark } from "./BrandMark";
import { MessageBubble } from "./MessageBubble";
import { ThemeToggle } from "./ThemeToggle";

interface Props {
  messages: Message[];
  route: Route;
  peerName: string | null;
  status: PairStatus;
  onSendText: (text: string) => void;
  onSendFiles: (files: File[]) => void;
}

export function ChatPanel({ messages, route, peerName, status, onSendText, onSendFiles }: Props) {
  const [draft, setDraft] = useState("");
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const submit = () => {
    onSendText(draft);
    setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    onSendFiles(Array.from(e.dataTransfer.files));
  };

  return (
    <main
      className="relative flex h-full min-h-0 min-w-0 flex-col"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <header className="flex items-center gap-3 border-b border-border px-5 py-3.5">
        <BrandMark className="lg:hidden" />
        <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-muted text-primary lg:grid">
          <Monitor className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">{peerName ?? "لا يوجد جهاز مرتبط"}</h1>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span
              className={cn(
                "size-1.5 shrink-0 rounded-full",
                status === "connected" ? "bg-success" : status === "connecting" ? "animate-pulse bg-primary" : "bg-muted-foreground/40",
              )}
            />
            <span className="truncate">
              {status === "connected" ? `متصل · ${ROUTE_LABEL[route]}` : status === "connecting" ? "جارٍ الربط…" : "افتح «ربط جهاز آخر» للبدء"}
            </span>
          </p>
        </div>
        <ThemeToggle />
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-6">
        <ul className="mx-auto flex max-w-3xl flex-col gap-3" aria-label="المحادثة">
          {messages.map((m) => (
            <MessageBubble key={m.id} message={m} />
          ))}
        </ul>
        <div ref={endRef} />
      </div>

      <div className="px-5 pb-5">
        <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-2xl border border-border bg-card p-2 transition-colors focus-within:border-primary/50">
          <input
            ref={fileRef}
            type="file"
            multiple
            className="hidden"
            aria-label="اختيار ملفات"
            onChange={(e) => {
              onSendFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
            aria-label="إرفاق ملفات"
            onClick={() => fileRef.current?.click()}
          >
            <Paperclip className="size-5" aria-hidden="true" />
          </Button>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder="اكتب رسالة، أو اسحب الملفات إلى هنا…"
            aria-label="رسالة"
            className="thin-scroll max-h-36 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] leading-relaxed outline-hidden placeholder:text-muted-foreground [field-sizing:content]"
          />
          <Button
            type="button"
            size="icon"
            className="size-11 shrink-0 rounded-xl shadow-glow"
            aria-label="إرسال"
            disabled={draft.trim().length === 0}
            onClick={submit}
          >
            <ArrowUp className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {dragging ? (
        <div className="pointer-events-none absolute inset-3 z-10 grid place-items-center rounded-3xl border-2 border-dashed border-primary bg-background/85 backdrop-blur-sm">
          <div className="text-center">
            <UploadCloud className="mx-auto size-12 text-primary" aria-hidden="true" />
            <p className="mt-3 text-lg font-semibold">أفلت الملفات للإرسال فوراً</p>
            <p className="mt-1 text-sm text-muted-foreground">صور، فيديو، مستندات، أي شيء</p>
          </div>
        </div>
      ) : null}
    </main>
  );
}
