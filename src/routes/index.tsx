import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { ChatPanel } from "@/components/share/ChatPanel";
import { PairDialog } from "@/components/share/PairDialog";
import { Sidebar } from "@/components/share/Sidebar";
import { TransfersPanel } from "@/components/share/TransfersPanel";
import { useShareSession } from "@/hooks/use-share-session";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "QuickLink — مشاركة ملفات ورسائل بين جهازين" },
      {
        name: "description",
        content: "أرسل الملفات والصور والرسائل بين كومبيوترين بأقصى سرعة، عبر الإنترنت أو الشبكة المحلية.",
      },
      { property: "og:title", content: "QuickLink — مشاركة ملفات ورسائل بين جهازين" },
      { property: "og:description", content: "أرسل الملفات والصور والرسائل بين كومبيوترين بأقصى سرعة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const session = useShareSession();
  const [pairOpen, setPairOpen] = useState(false);

  return (
    <div className="grid h-dvh grid-cols-1 overflow-hidden lg:grid-cols-[18rem_minmax(0,1fr)] xl:grid-cols-[18rem_minmax(0,1fr)_21rem]">
      <Sidebar
        mode={session.mode}
        onModeChange={session.setMode}
        route={session.route}
        isOnline={session.isOnline}
        onPair={() => setPairOpen(true)}
        status={session.status}
        peerName={session.peerName}
        peers={session.peers}
        deviceName={session.info?.deviceName ?? "…"}
        onDisconnect={session.disconnect}
      />
      <ChatPanel
        messages={session.messages}
        route={session.route}
        peerName={session.peerName}
        status={session.status}
        onSendText={session.sendText}
        onSendFiles={session.sendFiles}
      />
      <TransfersPanel messages={session.messages} activeCount={session.activeCount} speedBps={session.speedBps} />
      <PairDialog
        open={pairOpen}
        onOpenChange={setPairOpen}
        myCode={session.info?.code ?? "------"}
        status={session.status}
        peers={session.peers}
        onPairCode={session.pairWithCode}
        onInviteCreate={session.inviteCreate}
        onInviteAcceptAnswer={session.inviteAcceptAnswer}
        onInviteJoin={session.inviteJoin}
      />
    </div>
  );
}
