import { File, FileArchive, FileText, Film, Image as ImageIcon, Music } from "lucide-react";

import type { FileKind } from "@/lib/share-data";

const ICONS = {
  image: ImageIcon,
  video: Film,
  audio: Music,
  doc: FileText,
  archive: FileArchive,
  other: File,
} as const;

export function FileIcon({ kind, className }: { kind: FileKind; className?: string }) {
  const Icon = ICONS[kind];
  return <Icon className={className} aria-hidden="true" />;
}
