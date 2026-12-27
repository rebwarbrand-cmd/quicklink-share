import { ArrowUp, Check, FolderInput, Mic, Monitor, Paperclip, Trash2, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { PairStatus } from "@/hooks/use-share-session";
import { endDragOut, isDragOut } from "@/lib/drag-out";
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
  peerAct: "typing" | "record" | null;
  onSendText: (text: string) => void;
  onSendFiles: (files: File[]) => void;
  onSendVoice: (blob: Blob, dur: number) => void;
  onSendActivity: (a: "typing" | "record" | "idle") => void;
  onDelete: (id: string) => void;
}

interface RecState {
  recorder: MediaRecorder;
  stream: MediaStream;
  start: number;
  chunks: Blob[];
}

export function ChatPanel({ messages, route, peerName, status, peerAct, onSendText, onSendFiles, onSendVoice, onSendActivity, onDelete }: Props) {
  const [draft, setDraft] = useState("");
  const [dragging, setDragging] = useState(false);
  const [rec, setRec] = useState<RecState | null>(null);
  const [recSec, setRecSec] = useState(0);
  const dragDepth = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => setRecSec((Date.now() - rec.start) / 1000), 200);
    return () => clearInterval(t);
  }, [rec]);

  const submit = () => {
    onSendText(draft);
    onSendActivity("idle");
    setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  // Flatten a drop: regular files plus whole folders via the filesystem API.
  const filesFromDrop = async (dt: DataTransfer): Promise<File[]> => {
    const out: File[] = [];
    const walk = async (entry: FileSystemEntry, prefix: string) => {
      if (entry.isFile) {
        const f = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
        if (prefix) (f as File & { rel?: string }).rel = prefix + f.name;
        out.push(f);
      } else if (entry.isDirectory) {
        const reader = (entry as FileSystemDirectoryEntry).createReader();
        for (;;) {
          const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
          if (batch.length === 0) break;
          for (const e of batch) await walk(e, `${prefix}${entry.name}/`);
        }
      }
    };
    const entries: FileSystemEntry[] = [];
    for (const item of Array.from(dt.items)) {
      if (item.kind !== "file") continue;
      const entry = item.webkitGetAsEntry();
      if (entry) entries.push(entry);
      else {
        const f = item.getAsFile();
        if (f) out.push(f);
      }
    }
    for (const e of entries) await walk(e, "");
    // Some drops expose files only via dataTransfer.files — merge anything missed.
    for (const f of Array.from(dt.files)) {
      const isDirStub = f.size === 0 && out.some((x) => ((x as File & { rel?: string }).rel ?? "").startsWith(`${f.name}/`));
      if (!isDirStub && !out.some((x) => x.name === f.name && x.size === f.size)) out.push(f);
    }
    return out;
  };

  const onDrop = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (isDragOut()) {
      // A file bubble dragged inside the app — never re-send it to ourselves.
      endDragOut();
      return;
    }
    void filesFromDrop(e.dataTransfer).then((files) => {
      if (files.length) onSendFiles(files);
    });
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : undefined;
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.start(250);
      setRec({ recorder, stream, start: Date.now(), chunks });
      setRecSec(0);
      onSendActivity("record");
    } catch {
      toast.error("تعذّر الوصول إلى الميكروفون", { description: "تحقق من أذونات الصوت في ويندوز" });
    }
  };

  const stopRecording = (send: boolean) => {
    if (!rec) return;
    const dur = Math.round(((Date.now() - rec.start) / 1000) * 10) / 10;
    rec.recorder.onstop = () => {
      rec.stream.getTracks().forEach((t) => t.stop());
      if (send && rec.chunks.length > 0 && dur >= 0.3) {
        onSendVoice(new Blob(rec.chunks, { type: rec.recorder.mimeType || "audio/webm" }), dur);
      }
    };
    rec.recorder.stop();
    setRec(null);
    onSendActivity("idle");
  };

  return (
    <main
      className="relative flex h-full min-h-0 min-w-0 flex-col"
      onDragEnter={(e) => {
        if (isDragOut() || !e.dataTransfer.types.includes("Files")) return;
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null) {
          // Pointer left the window entirely — also clears drag-out state.
          dragDepth.current = 0;
          setDragging(false);
          endDragOut();
          return;
        }
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      }}
      onDragOver={(e) => {
        if (isDragOut()) return; // forbidden-cursor — can't drop our own bubble
        e.preventDefault();
      }}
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
              {peerAct === "typing"
                ? "يكتب…"
                : peerAct === "record"
                  ? "يسجل بصمة…"
                  : status === "connected"
                    ? `متصل · ${ROUTE_LABEL[route]}`
                    : status === "connecting"
                      ? "جارٍ الربط…"
                      : "افتح «ربط جهاز آخر» للبدء"}
            </span>
          </p>
        </div>
        <ThemeToggle />
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-6">
        <ul className="mx-auto flex max-w-3xl flex-col gap-3" aria-label="المحادثة">
          {messages.map((m) => (
            <MessageBubble key={m.id} message={m} onDelete={onDelete} />
          ))}
          {peerAct ? (
            <li className="flex justify-start" aria-live="polite">
              <span className="flex items-center gap-1 rounded-2xl rounded-ss-md border border-border bg-card px-4 py-3">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="size-1.5 animate-bounce rounded-full bg-muted-foreground"
                    style={{ animationDelay: `${i * 150}ms` }}
                  />
                ))}
                <span className="sr-only">{peerAct === "record" ? "يسجل بصمة" : "يكتب"}</span>
              </span>
            </li>
          ) : null}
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
          <input
            ref={dirRef}
            type="file"
            multiple
            className="hidden"
            aria-label="اختيار مجلد"
            {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
            onChange={(e) => {
              onSendFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          {rec ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 rounded-xl text-muted-foreground hover:text-destructive"
                aria-label="إلغاء التسجيل"
                onClick={() => stopRecording(false)}
              >
                <Trash2 className="size-5" aria-hidden="true" />
              </Button>
              <div className="flex min-h-11 flex-1 items-center gap-3 px-2">
                <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
                <span className="font-mono text-sm font-semibold" dir="ltr">
                  {Math.floor(recSec / 60)}:{String(Math.floor(recSec % 60)).padStart(2, "0")}
                </span>
                <div className="flex h-6 flex-1 items-center gap-1 overflow-hidden" aria-hidden="true">
                  {Array.from({ length: 32 }, (_, i) => (
                    <span
                      key={i}
                      className="w-1 animate-meter rounded-full bg-destructive/70"
                      style={{ height: `${25 + ((i * 53 + Math.floor(recSec * 10)) % 75)}%`, animationDelay: `${i * 60}ms` }}
                    />
                  ))}
                </div>
              </div>
              <Button
                type="button"
                size="icon"
                className="size-11 shrink-0 rounded-xl shadow-glow"
                aria-label="إرسال البصمة"
                onClick={() => stopRecording(true)}
              >
                <Check className="size-5" aria-hidden="true" />
              </Button>
            </>
          ) : (
            <>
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
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
                aria-label="إرفاق مجلد"
                onClick={() => dirRef.current?.click()}
              >
                <FolderInput className="size-5" aria-hidden="true" />
              </Button>
              <textarea
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  onSendActivity(e.target.value.trim() ? "typing" : "idle");
                }}
                onKeyDown={onKeyDown}
                rows={1}
                placeholder="اكتب رسالة، أو اسحب الملفات إلى هنا…"
                aria-label="رسالة"
                className="thin-scroll max-h-36 min-h-11 flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] leading-relaxed outline-hidden placeholder:text-muted-foreground [field-sizing:content]"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
                aria-label="تسجيل بصمة صوتية"
                onClick={() => void startRecording()}
              >
                <Mic className="size-5" aria-hidden="true" />
              </Button>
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
            </>
          )}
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
