import { Pause, Play } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import type { SharedFile } from "@/lib/share-data";
import { cn } from "@/lib/utils";

function seedOf(text: string) {
  let h = 0;
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

function fmtDur(sec: number) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const BARS = 28;

export function VoiceBubble({ file, mine, done, percent }: { file: SharedFile; mine: boolean; done: boolean; percent: number }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(file.dur ?? 0);

  const bars = useMemo(() => {
    const seed = seedOf(file.name + file.size);
    return Array.from({ length: BARS }, (_, i) => 20 + ((seed * (i + 7)) % 80));
  }, [file.name, file.size]);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) a.pause();
    else void a.play();
    setPlaying(!playing);
  };

  return (
    <div
      className={cn(
        "flex w-72 max-w-full items-center gap-3 rounded-2xl border px-3 py-2.5",
        mine ? "rounded-es-md border-primary/35 bg-card" : "rounded-ss-md border-border bg-card",
      )}
    >
      {file.previewUrl ? (
        <audio
          ref={audioRef}
          src={file.previewUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            if (!dur && e.currentTarget.duration > 0) setDur(e.currentTarget.duration);
          }}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
          onEnded={() => {
            setPlaying(false);
            setPos(0);
          }}
          className="hidden"
        />
      ) : null}
      <button
        type="button"
        onClick={toggle}
        disabled={!file.previewUrl || !done}
        aria-label={playing ? "إيقاف" : "تشغيل"}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-primary text-primary-foreground shadow-glow transition-transform hover:scale-105 disabled:opacity-50"
      >
        {playing ? <Pause className="size-4.5" aria-hidden="true" /> : <Play className="size-4.5 -me-0.5" aria-hidden="true" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex h-7 items-center gap-[3px]" aria-hidden="true">
          {bars.map((h, i) => {
            const played = dur > 0 && pos / dur > i / BARS;
            const head = playing && dur > 0 && Math.abs(pos / dur - i / BARS) < 1 / BARS;
            return (
              <span
                key={i}
                className={cn(
                  "w-[3px] rounded-full transition-all duration-200",
                  played || head ? "bg-primary" : "bg-muted-foreground/35",
                  head && "scale-y-125",
                )}
                style={{ height: `${h}%` }}
              />
            );
          })}
        </div>
        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground" dir="ltr" style={{ textAlign: "end" }}>
          {fmtDur(playing || pos > 0 ? Math.max(0, dur - pos) : dur)}
          {!done ? <span className="ms-2 text-primary">{percent}%</span> : null}
        </p>
      </div>
    </div>
  );
}
