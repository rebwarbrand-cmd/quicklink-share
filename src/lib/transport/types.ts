// Shared session contract between the UI hook and the two transports:
// "lan" — TCP framed socket driven by the Electron main process
// "web" — WebRTC DataChannel driven right here in the renderer

export type SessionKind = "lan" | "web";
export type Direction = "send" | "recv";

export interface FileMetaMsg {
  id: string;
  name: string;
  size: number;
  mime: string;
  /** Telegram-style voice note */
  voice?: boolean;
  /** voice note duration in seconds */
  dur?: number;
}

export interface SessionHandlers {
  onChat: (id: string, text: string) => void;
  /** echo=true: our own outgoing file mirrored back by main — UI already shows it */
  onFileMeta: (m: FileMetaMsg, echo: boolean) => void;
  onProgress: (id: string, dir: Direction, bytes: number, size: number) => void;
  onFileDone: (
    id: string,
    dir: Direction,
    info: { path?: string | undefined; mime?: string | undefined; blobUrl?: string; corrupt?: boolean },
  ) => void;
  onFileError: (id: string, dir: Direction, error: string) => void;
  /** peer deleted a message/file for everyone */
  onDeleted: (id: string) => void;
  /** peer activity ping: "typing" | "record" | "idle" */
  onActivity: (a: string) => void;
  onClose: (reason: string) => void;
}

export interface ShareSession {
  kind: SessionKind;
  peerName: string;
  sendText(id: string, text: string): void;
  sendFile(
    id: string,
    file: File,
    opts?: { voice?: boolean; dur?: number; path?: string; name?: string },
  ): void | Promise<void>;
  cancel(id: string): void;
  /** delete a message/file on both sides */
  del(id: string): void;
  /** activity ping shown to the peer: "typing" | "record" | "idle" */
  act(a: string): void;
  close(): void;
}

export interface PeerInfo {
  id: string;
  name: string;
  code: string;
  host: string;
  port: number;
}

export interface QlinkInfo {
  deviceName: string;
  code: string;
  tcpPort: number;
  downloadsDir: string;
  version: string;
}

export type UpdateState = "available" | "downloading" | "ready" | "none" | "error";

export type QlinkEvent =
  | { type: "peers"; peers: PeerInfo[] }
  | { type: "session"; state: "connecting" | "connected" | "idle"; peer?: { id: string; name: string }; reason?: string; incoming?: boolean }
  | { type: "chat"; id: string; text: string; ts: number }
  | ({ type: "file-meta" } & FileMetaMsg & { echo?: boolean })
  | { type: "file-progress"; id: string; dir: Direction; bytes?: number; size?: number; done?: boolean }
  | { type: "file-done"; id: string; dir: Direction; path?: string; mime?: string; corrupt?: boolean }
  | { type: "auto-pair"; name: string }
  | { type: "file-error"; id: string; dir: Direction; error: string }
  | { type: "deleted"; id: string }
  | { type: "peer-act"; a: string }
  | { type: "update"; state: UpdateState; version?: string; percent?: number; message?: string };

export interface StorageItem {
  name: string;
  path: string;
  size: number;
  mtime: number;
}

export interface QlinkBridge {
  getInfo(): Promise<QlinkInfo>;
  listPeers(): Promise<PeerInfo[]>;
  pair(opts: { code?: string | undefined; host?: string | undefined }): Promise<{ ok: boolean; error?: string }>;
  disconnect(): Promise<{ ok: boolean }>;
  sendChat(msg: { id: string; text: string }): Promise<{ ok: boolean }>;
  sendFiles(
    files: { id: string; path: string; name: string; size: number; mime: string; voice?: boolean; dur?: number }[],
  ): Promise<{ ok: boolean }>;
  cancelFile(id: string): Promise<{ ok: boolean }>;
  sendDel(id: string): Promise<{ ok: boolean }>;
  sendAct(a: string): Promise<{ ok: boolean }>;
  /** delete a completed received file by transfer id (for remote delete) */
  recvDelete(id: string): Promise<{ ok: boolean }>;
  filePathFor(file: File): string;
  fileDataUrl(opts: { path: string; mime: string }): Promise<string | null>;
  showInFolder(path: string): Promise<void>;
  openPath(path: string): Promise<string>;
  /** Start an OS-native drag of an on-disk file so it can leave the window */
  startDrag(path: string): void;
  /** Persist an in-memory blob (voice note) to disk, returns its path */
  writeFile(opts: { name: string; data: Uint8Array }): Promise<{ ok: boolean; path?: string }>;
  listStorage(): Promise<StorageItem[]>;
  deleteStorage(name: string): Promise<{ ok: boolean }>;
  openStorage(): Promise<string>;
  checkUpdates(): Promise<{ ok: boolean }>;
  installUpdate(): Promise<{ ok: boolean }>;
  saveStart(meta: FileMetaMsg): Promise<{ ok: boolean; path?: string; offset?: number }>;
  saveChunk(id: string, data: Uint8Array): Promise<{ ok: boolean }>;
  saveEnd(id: string, sha?: string): Promise<{ ok: boolean }>;
  saveAbort(id: string): Promise<{ ok: boolean }>;
  /** interrupted receive — keep the partial file so a re-send resumes */
  saveInterrupt(id: string): Promise<{ ok: boolean }>;
  loadHistory(): Promise<string | null>;
  saveHistory(json: string): Promise<{ ok: boolean }>;
  onEvent(cb: (e: QlinkEvent) => void): () => void;
}

declare global {
  interface Window {
    qlink?: QlinkBridge;
  }
}

export const FILE_ID_LEN = 8;

export function padFileId(id: string): string {
  return id.padEnd(FILE_ID_LEN, " ").slice(0, FILE_ID_LEN);
}
