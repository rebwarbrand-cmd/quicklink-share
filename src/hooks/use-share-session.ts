import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import * as sfx from "@/lib/sounds";
import {
  kindOf,
  resolveRoute,
  type Message,
  type Mode,
  type Route,
  type SharedFile,
} from "@/lib/share-data";
import { createLanSession } from "@/lib/transport/lan";
import { createInvite, joinInvite, type PendingOffer } from "@/lib/transport/webrtc";
import type {
  PeerInfo,
  QlinkInfo,
  SessionHandlers,
  ShareSession,
  UpdateState,
} from "@/lib/transport/types";

export type PairStatus = "idle" | "connecting" | "connected";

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

const PAIR_ERRORS: Record<string, string> = {
  "not-found": "لا يوجد جهاز بهذا الرمز على الشبكة",
  "wrong-code": "الرمز غير صحيح",
  unreachable: "تعذّر الوصول للجهاز",
  timeout: "انتهت مهلة الاتصال",
  rejected: "رفض الجهاز الآخر الاتصال",
  busy: "الجهاز الآخر مشغول باتصال آخر",
};

export function useShareSession() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [mode, setMode] = useState<Mode>("auto");
  const [status, setStatus] = useState<PairStatus>("idle");
  const [peerName, setPeerName] = useState<string | null>(null);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [info, setInfo] = useState<QlinkInfo | null>(null);
  const [speedBps, setSpeedBps] = useState(0);
  const [update, setUpdate] = useState<{ state: UpdateState; version?: string; percent?: number } | null>(null);
  const [peerAct, setPeerAct] = useState<"typing" | "record" | null>(null);

  const isOnline = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

  const sessionRef = useRef<ShareSession | null>(null);
  const pendingOffer = useRef<PendingOffer | null>(null);
  const counter = useRef(0);
  const msgIdOf = useRef(new Map<string, string>());
  const urls = useRef<string[]>([]);
  const deltas = useRef<{ t: number; b: number }[]>([]);
  const lastBytes = useRef(new Map<string, number>());
  const sizes = useRef(new Map<string, number>());
  const actTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActSent = useRef(0);

  const nextId = () => `t${++counter.current}`;
  const deviceName = info?.deviceName ?? "متصفح";

  // ---- speed meter: ring of byte deltas over the last second
  const meter = useCallback((id: string, bytes: number) => {
    const prev = lastBytes.current.get(id) ?? 0;
    const d = Math.max(0, bytes - prev);
    lastBytes.current.set(id, bytes);
    const now = performance.now();
    deltas.current.push({ t: now, b: d });
    while (deltas.current.length > 0 && now - deltas.current[0]!.t > 1000) deltas.current.shift();
    setSpeedBps(deltas.current.reduce((n, x) => n + x.b, 0));
  }, []);

  // ---- message helpers
  const patchMessage = useCallback((id: string, fn: (m: Message) => Message) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? fn(m) : m)));
  }, []);

  const setProgress = useCallback(
    (transferId: string, progress: number) => {
      const mid = msgIdOf.current.get(transferId);
      if (!mid) return;
      // Monotonic: socket-write progress races ahead of the peer's prog echo —
      // never let the bar move backwards.
      patchMessage(mid, (m) =>
        m.file ? { ...m, file: { ...m.file, progress: Math.min(1, Math.max(m.file.progress, progress)) } } : m,
      );
    },
    [patchMessage],
  );

  const revealPreview = useCallback(
    (mid: string, url: string) => {
      urls.current.push(url);
      patchMessage(mid, (m) => (m.file ? { ...m, file: { ...m.file, previewUrl: url } } : m));
    },
    [patchMessage],
  );

  // ---- transport event handlers (shared by LAN + WebRTC sessions)
  const handlers = useRef<SessionHandlers>({
    onChat: (id, text) => {
      sfx.notify();
      const mid = `r${id}`;
      msgIdOf.current.set(id, mid);
      setMessages((prev) => [...prev, { id: mid, from: "peer", time: timeNow(), text }]);
    },
    onFileMeta: (meta, echo) => {
      if (echo) return; // our own outgoing file — bubble already exists
      const mid = `r${meta.id}`;
      msgIdOf.current.set(meta.id, mid);
      lastBytes.current.set(meta.id, 0);
      sizes.current.set(meta.id, meta.size);
      const file: SharedFile = {
        name: meta.name,
        size: meta.size,
        kind: kindOf(meta.name, meta.mime),
        progress: 0,
      };
      if (meta.mime) file.mime = meta.mime;
      if (meta.voice) file.voice = true;
      if (meta.dur) file.dur = meta.dur;
      setMessages((prev) => [...prev, { id: mid, from: "peer", time: timeNow(), file }]);
    },
    onProgress: (id, _dir, bytes, size) => {
      meter(id, bytes);
      const total = size > 0 ? size : (sizes.current.get(id) ?? 0);
      if (total > 0) setProgress(id, bytes / total);
    },
    onFileDone: (id, dir, infoDone) => {
      setProgress(id, 1);
      lastBytes.current.delete(id);
      const mid = msgIdOf.current.get(id);
      const mime = infoDone.mime ?? "";
      const donePath = infoDone.path;
      if (mid && (donePath || mime)) {
        patchMessage(mid, (m) =>
          m.file ? { ...m, file: { ...m.file, ...(donePath ? { path: donePath } : {}), ...(mime ? { mime } : {}) } } : m,
        );
      }
      const previewable = mime.startsWith("image/") || mime.startsWith("video/") || mime.startsWith("audio/");
      if (mid && previewable) {
        if (infoDone.blobUrl) revealPreview(mid, infoDone.blobUrl);
        else if (infoDone.path && window.qlink) {
          void window.qlink.fileDataUrl({ path: infoDone.path, mime }).then((u) => {
            if (u) revealPreview(mid, u);
          });
        }
      }
      if (dir === "recv") {
        if (infoDone.corrupt) {
          sfx.error();
          toast.error("الملف وصل تالفاً", { description: "بصمة SHA-256 غير متطابقة — أعد الإرسال" });
        } else {
          sfx.notify();
          toast.success("اكتمل الاستلام", {
            description: infoDone.path ? "حُفظ في مجلد التنزيلات" : undefined,
            action: infoDone.path
              ? { label: "عرض في المجلد", onClick: () => void window.qlink?.showInFolder(infoDone.path!) }
              : undefined,
          });
        }
      } else {
        sfx.sent();
      }
    },
    onFileError: (id, _dir, error) => {
      lastBytes.current.delete(id);
      if (error !== "cancelled") {
        sfx.error();
        toast.error("فشل نقل ملف", { description: error });
      }
    },
    onDeleted: (id) => {
      lastBytes.current.delete(id);
      const mid = msgIdOf.current.get(id) ?? `r${id}`;
      patchMessage(mid, (m) => ({ ...m, deleted: true }));
    },
    onActivity: (a) => {
      if (actTimer.current) clearTimeout(actTimer.current);
      if (a === "typing" || a === "record") {
        setPeerAct(a);
        actTimer.current = setTimeout(() => setPeerAct(null), 4000);
      } else {
        setPeerAct(null);
      }
    },
    onClose: () => {
      sessionRef.current = null;
      setPeerName(null);
      setPeerAct(null);
      setStatus("idle");
    },
  });

  const adoptSession = useCallback((s: ShareSession) => {
    if (sessionRef.current) sessionRef.current.close();
    sessionRef.current = s;
    setPeerName(s.peerName);
    setStatus("connected");
    toast.success(`متصل بـ ${s.peerName}`, { description: s.kind === "lan" ? "شبكة محلية مباشرة" : "عبر الإنترنت" });
  }, []);

  // ---- Electron bridge: info, peers, inbound sessions
  useEffect(() => {
    const qlink = window.qlink;
    if (!qlink) return;
    void qlink.getInfo().then(setInfo);
    void qlink.listPeers().then(setPeers);
    const off = qlink.onEvent((e) => {
      const h = handlers.current;
      switch (e.type) {
        case "peers":
          setPeers(e.peers);
          break;
        case "session":
          if (e.state === "connected") {
            if (!sessionRef.current && e.peer) {
              adoptSession(createLanSession(e.peer.name, h));
            }
          } else if (e.state === "connecting") {
            setStatus("connecting");
          } else {
            if (sessionRef.current?.kind === "lan") {
              sessionRef.current = null;
              setPeerName(null);
            }
            setStatus("idle");
            if (e.reason && PAIR_ERRORS[e.reason]) toast.error(PAIR_ERRORS[e.reason]);
          }
          break;
        case "chat":
          h.onChat(e.id, e.text);
          break;
        case "file-meta":
          h.onFileMeta(e, !!e.echo);
          break;
        case "file-progress":
          h.onProgress(e.id, e.dir, e.done ? (e.size ?? 0) : (e.bytes ?? 0), e.size ?? 0);
          break;
        case "file-done":
          h.onFileDone(e.id, e.dir, { path: e.path, mime: e.mime, ...(e.corrupt !== undefined ? { corrupt: e.corrupt } : {}) });
          break;
        case "file-error":
          h.onFileError(e.id, e.dir, e.error);
          break;
        case "deleted":
          h.onDeleted(e.id);
          break;
        case "peer-act":
          h.onActivity(e.a);
          break;
        case "auto-pair":
          toast.info("جهاز محفوظ عاد للشبكة", { description: `إعادة الاتصال بـ ${e.name}…` });
          break;
        case "update":
          setUpdate({
            state: e.state,
            ...(e.version !== undefined ? { version: e.version } : {}),
            ...(e.percent !== undefined ? { percent: e.percent } : {}),
          });
          break;
      }
    });
    return off;
  }, [adoptSession]);

  useEffect(() => {
    const created = urls.current;
    return () => created.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // ---- chat history: load once, persist debounced on every change
  const historyLoaded = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const qlink = window.qlink;
    if (!qlink || historyLoaded.current) return;
    historyLoaded.current = true;
    void qlink.loadHistory().then((raw) => {
      if (!raw) return;
      let list: unknown;
      try {
        list = JSON.parse(raw);
      } catch {
        return;
      }
      if (!Array.isArray(list)) return;
      const msgs = list.filter(
        (m): m is Message =>
          typeof m === "object" &&
          m !== null &&
          typeof (m as Message).id === "string" &&
          ((m as Message).from === "me" || (m as Message).from === "peer") &&
          typeof (m as Message).time === "string",
      );
      if (msgs.length === 0) return;
      setMessages(msgs);
      // transfer-id map so late "del" controls still hit the right bubble
      for (const m of msgs) msgIdOf.current.set(m.id.slice(1), m.id);
      // previews are object URLs — re-derive recent media from disk
      for (const m of msgs.slice(-40)) {
        const f = m.file;
        if (!f?.path || m.deleted || !["image", "video", "audio"].includes(f.kind)) continue;
        void qlink.fileDataUrl({ path: f.path, mime: f.mime ?? "" }).then((u) => {
          if (u) patchMessage(m.id, (mm) => (mm.file ? { ...mm, file: { ...mm.file, previewUrl: u } } : mm));
        });
      }
    });
  }, [patchMessage]);

  useEffect(() => {
    if (!window.qlink || messages.length === 0 || !historyLoaded.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const slim = messages.slice(-500).map((m) => {
        if (!m.file) return m;
        const f: SharedFile = { ...m.file };
        delete f.previewUrl;
        return { ...m, file: f };
      });
      void window.qlink?.saveHistory(JSON.stringify(slim));
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [messages]);

  // ---- actions
  const sendText = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const s = sessionRef.current;
    if (!s) {
      toast.error("لا يوجد جهاز مرتبط", { description: "استخدم زر «ربط جهاز آخر» أولاً" });
      return;
    }
    const id = nextId();
    s.sendText(id, trimmed);
    setMessages((prev) => [...prev, { id: `m${id}`, from: "me", time: timeNow(), text: trimmed }]);
  }, []);

  const sendFiles = useCallback((files: File[]) => {
    const s = sessionRef.current;
    if (!s) {
      toast.error("لا يوجد جهاز مرتبط", { description: "استخدم زر «ربط جهاز آخر» أولاً" });
      return;
    }
    const time = timeNow();
    for (const f of files) {
      const id = nextId();
      // Folder drops carry a relative path (dir/sub/file) — keep the structure.
      const rel = (f as File & { rel?: string }).rel || f.webkitRelativePath || f.name;
      const kind = kindOf(f.name, f.type);
      const file: SharedFile = { name: rel, size: f.size, kind, progress: 0 };
      if (f.type) file.mime = f.type;
      const localPath = window.qlink?.filePathFor(f);
      if (localPath) file.path = localPath;
      const mid = `m${id}`;
      msgIdOf.current.set(id, mid);
      lastBytes.current.set(id, 0);
      sizes.current.set(id, f.size);
      if (kind === "image" || kind === "video") {
        const url = URL.createObjectURL(f);
        urls.current.push(url);
        file.previewUrl = url;
      }
      setMessages((prev) => [...prev, { id: mid, from: "me", time, file }]);
      void (async () => {
        // Drag-entry files may lack a resolvable path — persist them to disk
        // first (same trick as voice notes) so LAN can stream them.
        let opts: { name?: string; path?: string } | undefined = rel !== f.name ? { name: rel } : undefined;
        if (!localPath && window.qlink) {
          if (f.size > 512 * 1024 * 1024) {
            setMessages((prev) => prev.filter((m) => m.id !== mid));
            toast.error("تعذّر إرسال الملف من السحب", { description: `${rel} — أرفقه بزر المشبك بدلاً من ذلك` });
            return;
          }
          const wr = await window.qlink.writeFile({ name: rel, data: new Uint8Array(await f.arrayBuffer()) });
          if (!wr.ok || !wr.path) {
            setMessages((prev) => prev.filter((m) => m.id !== mid));
            toast.error("تعذّر تجهيز الملف للإرسال", { description: rel });
            return;
          }
          opts = { ...(opts ?? {}), name: rel, path: wr.path };
          patchMessage(mid, (m) => (m.file ? { ...m, file: { ...m.file, path: wr.path! } } : m));
        }
        void Promise.resolve(s.sendFile(id, f, opts));
      })();
    }
  }, [patchMessage]);

  const sendVoice = useCallback((blob: Blob, dur: number) => {
    const s = sessionRef.current;
    if (!s) {
      toast.error("لا يوجد جهاز مرتبط", { description: "استخدم زر «ربط جهاز آخر» أولاً" });
      return;
    }
    void (async () => {
      const id = nextId();
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const name = `بصمة-${stamp}.webm`;
      const f = new File([blob], name, { type: blob.type || "audio/webm" });
      // Voice notes are in-memory blobs — persist first so LAN can stream the path.
      const wr = window.qlink
        ? await window.qlink.writeFile({ name, data: new Uint8Array(await blob.arrayBuffer()) })
        : null;
      if (window.qlink && !wr?.ok) {
        toast.error("تعذّر حفظ البصمة على القرص");
        return;
      }
      const file: SharedFile = { name, size: f.size, kind: "audio", progress: 0, voice: true, dur };
      if (wr?.path) file.path = wr.path;
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      file.previewUrl = url;
      const mid = `m${id}`;
      msgIdOf.current.set(id, mid);
      lastBytes.current.set(id, 0);
      sizes.current.set(id, f.size);
      setMessages((prev) => [...prev, { id: mid, from: "me", time: timeNow(), file }]);
      void Promise.resolve(s.sendFile(id, f, { voice: true, dur, ...(wr?.path ? { path: wr.path } : {}) }));
    })();
  }, []);

  const checkUpdates = useCallback(() => void window.qlink?.checkUpdates(), []);
  const installUpdate = useCallback(() => void window.qlink?.installUpdate(), []);

  const sendActivity = useCallback((a: "typing" | "record" | "idle") => {
    const now = Date.now();
    if (a !== "idle" && now - lastActSent.current < 1500) return;
    lastActSent.current = now;
    sessionRef.current?.act(a);
  }, []);

  // Delete a sent message/file on both sides; the peer sees a tombstone.
  const deleteMessage = useCallback(
    (mid: string) => {
      patchMessage(mid, (m) => ({ ...m, deleted: true }));
      sessionRef.current?.del(mid.slice(1));
    },
    [patchMessage],
  );

  // LAN pairing by 6-digit code discovered over UDP, or manual host:port
  const pairWithCode = useCallback(async (code: string, host?: string) => {
    const qlink = window.qlink;
    if (!qlink) {
      toast.error("الاتصال المحلي يتطلب نسخة سطح المكتب");
      return false;
    }
    const res = await qlink.pair({ code, host });
    if (!res.ok) {
      toast.error(PAIR_ERRORS[res.error ?? ""] ?? "فشل الاتصال", { description: res.error });
      return false;
    }
    return true;
  }, []);

  // WebRTC signalling (internet route)
  const inviteCreate = useCallback(async (): Promise<string | null> => {
    try {
      const { code, pending } = await createInvite(deviceName);
      pendingOffer.current = pending;
      return code;
    } catch {
      toast.error("تعذّر إنشاء رمز الدعوة");
      return null;
    }
  }, [deviceName]);

  const inviteAcceptAnswer = useCallback(
    async (answerCode: string): Promise<boolean> => {
      const pending = pendingOffer.current;
      if (!pending) {
        toast.error("أنشئ رمز دعوة أولاً");
        return false;
      }
      try {
        setStatus("connecting");
        const s = await pending.accept(answerCode, handlers.current);
        pendingOffer.current = null;
        adoptSession(s);
        return true;
      } catch (e) {
        setStatus("idle");
        toast.error("رمز الرد غير صالح", { description: e instanceof Error ? e.message : undefined });
        return false;
      }
    },
    [adoptSession],
  );

  const inviteJoin = useCallback(
    async (offerCode: string): Promise<string | null> => {
      try {
        const { answerCode, ready } = await joinInvite(offerCode, deviceName, handlers.current);
        setStatus("connecting");
        void ready.then(adoptSession).catch(() => {
          setStatus("idle");
          toast.error("فشل إتمام الاتصال");
        });
        return answerCode;
      } catch (e) {
        toast.error("رمز الدعوة غير صالح", { description: e instanceof Error ? e.message : undefined });
        return null;
      }
    },
    [adoptSession, deviceName],
  );

  const disconnect = useCallback(() => {
    sessionRef.current?.close();
    sessionRef.current = null;
    setPeerName(null);
    setStatus("idle");
  }, []);

  const session = sessionRef.current;
  const route: Route = session ? (session.kind === "lan" ? "local" : "internet") : resolveRoute(mode, isOnline);
  const activeCount = messages.filter((m) => m.file && m.file.progress < 1).length;

  return {
    messages,
    mode,
    setMode,
    isOnline,
    route,
    activeCount,
    sendText,
    sendFiles,
    sendVoice,
    update,
    checkUpdates,
    installUpdate,
    peerAct,
    sendActivity,
    deleteMessage,
    // real session state
    status,
    peerName,
    peers,
    info,
    speedBps,
    pairWithCode,
    inviteCreate,
    inviteAcceptAnswer,
    inviteJoin,
    disconnect,
  };
}
