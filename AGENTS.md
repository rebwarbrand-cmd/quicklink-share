<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Share UI
- The share session is real: `src/hooks/use-share-session.ts` drives two transports behind a shared `ShareSession` interface — LAN TCP via the Electron bridge (`src/lib/transport/lan.ts`) and WebRTC DataChannel in the renderer (`src/lib/transport/webrtc.ts`). `electron/main.cjs` owns LAN discovery (UDP 47823 beacons), the framed TCP socket protocol (`electron/protocol.cjs`), and file IO to `Downloads/QuickLink`. Why: the user asked for a real two-PC transfer app packaged as exe.
- Desktop build: `npm run desktop:build` (sets `QUICKLINK_DESKTOP=1` → nitro `node` preset → `electron-builder` → `release/*.exe`). `npm run desktop:dev` runs vite dev + Electron. Electron imports `.output/server/index.mjs` in-process, so never add a compression plugin — the UI server must stay plain HTTP on 127.0.0.1.
- Auto-update: `electron-updater` checks GitHub releases of `rebwarbrand-cmd/quicklink-share` every 30 min when packaged (`setupUpdates` in `electron/main.cjs`). To ship an update: bump `version`, `npm run desktop:build`, then publish a GitHub release containing `latest.yml`, the `*-setup.exe` and its `.blockmap` — installed apps download and offer restart in-app.
- Storage view (`المخزون`) lists the QuickLink downloads folder via `qlink:list-storage`; delete is local-only by design. Voice notes are files flagged `meta.voice/dur` — recorder is in `ChatPanel`, player in `VoiceBubble`.
- Theme: `:root` holds the light tokens and `.dark` the dark ones; `<html>` starts with `dark` and an inline head script in `__root.tsx` removes it when localStorage `theme` is `light`. Why: no flash of the wrong theme on load.
