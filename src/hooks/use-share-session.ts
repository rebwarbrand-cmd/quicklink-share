import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  ROUTE_SPEED,
  SEED_MESSAGES,
  kindOf,
  resolveRoute,
  type Message,
  type Mode,
  type Route,
  type SharedFile,
} from "@/lib/share-data";

const TICK_MS = 80;

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function timeNow() {
  return new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function useShareSession() {
  const [messages, setMessages] = useState<Message[]>(SEED_MESSAGES);
  const [mode, setMode] = useState<Mode>("auto");
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const route: Route = resolveRoute(mode, isOnline);

  const routeRef = useRef<Route>(route);
  routeRef.current = route;
  const counter = useRef(0);
  const ticker = useRef<number | null>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    const created = urls.current;
    return () => {
      if (ticker.current !== null) window.clearInterval(ticker.current);
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const startTicker = useCallback(() => {
    if (ticker.current !== null) return;
    ticker.current = window.setInterval(() => {
      setMessages((prev) => {
        let active = false;
        const next = prev.map((m) => {
          if (!m.file || m.file.progress >= 1) return m;
          const step = (ROUTE_SPEED[routeRef.current] * (TICK_MS / 1000)) / Math.max(m.file.size, 1);
          const progress = Math.min(1, m.file.progress + step);
          if (progress < 1) active = true;
          return { ...m, file: { ...m.file, progress } };
        });
        if (!active && ticker.current !== null) {
          window.clearInterval(ticker.current);
          ticker.current = null;
        }
        return next;
      });
    }, TICK_MS);
  }, []);

  const sendText = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    counter.current += 1;
    const msg: Message = { id: `m${counter.current}`, from: "me", time: timeNow(), text: trimmed };
    setMessages((prev) => [...prev, msg]);
  }, []);

  const sendFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      const time = timeNow();
      const added = files.map((f): Message => {
        counter.current += 1;
        const kind = kindOf(f.name, f.type);
        const file: SharedFile = { name: f.name, size: f.size, kind, progress: 0 };
        if (kind === "image") {
          const url = URL.createObjectURL(f);
          urls.current.push(url);
          file.previewUrl = url;
        }
        return { id: `m${counter.current}`, from: "me", time, file };
      });
      setMessages((prev) => [...prev, ...added]);
      startTicker();
    },
    [startTicker],
  );

  const activeCount = messages.filter((m) => m.file && m.file.progress < 1).length;

  return { messages, mode, setMode, isOnline, route, activeCount, sendText, sendFiles };
}
