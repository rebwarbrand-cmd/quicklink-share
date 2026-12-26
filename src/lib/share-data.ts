export type Mode = "auto" | "local" | "internet";
export type Route = "local" | "internet";
export type FileKind = "image" | "video" | "audio" | "doc" | "archive" | "other";

export interface SharedFile {
  name: string;
  size: number;
  kind: FileKind;
  /** 0 → 1 */
  progress: number;
  previewUrl?: string;
  /** Telegram-style voice note */
  voice?: boolean;
  /** voice note duration in seconds */
  dur?: number;
  /** absolute local path when the file exists on this machine's disk */
  path?: string;
  /** content type — kept so previews survive history reloads */
  mime?: string;
}

export interface Message {
  id: string;
  from: "me" | "peer";
  time: string;
  text?: string;
  file?: SharedFile;
  /** deleted for everyone — shown as a tombstone in place of the content */
  deleted?: boolean;
}

const MB = 1024 * 1024;

/** Bytes per second shown by the design preview for each route. */
export const ROUTE_SPEED: Record<Route, number> = {
  local: 112 * MB,
  internet: 18 * MB,
};

export const ROUTE_LABEL: Record<Route, string> = {
  local: "شبكة محلية مباشرة",
  internet: "عبر الإنترنت",
};

export function resolveRoute(mode: Mode, isOnline: boolean): Route {
  return mode === "internet" && isOnline ? "internet" : "local";
}

export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  const digits = value >= 100 || i === 0 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[i] ?? "B"}`;
}

export function kindOf(name: string, mime: string): FileKind {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "archive";
  if (["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv"].includes(ext)) return "doc";
  return "other";
}

export const SEED_MESSAGES: Message[] = [
  { id: "s1", from: "peer", time: "14:31", text: "جاهز؟ أرسل لي ملفات المشروع." },
  { id: "s2", from: "me", time: "14:31", text: "ثواني وتوصلك 👌" },
  {
    id: "s3",
    from: "me",
    time: "14:32",
    file: { name: "ملفات-المشروع.zip", size: 486 * MB, kind: "archive", progress: 1 },
  },
  {
    id: "s4",
    from: "peer",
    time: "14:32",
    file: { name: "العرض-النهائي.pdf", size: 8.4 * MB, kind: "doc", progress: 1 },
  },
  { id: "s5", from: "peer", time: "14:33", text: "وصلت بثواني! سريع جداً." },
];
