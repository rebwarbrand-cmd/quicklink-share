import { Copy, Globe, Laptop, Loader2, Wifi } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PairStatus } from "@/hooks/use-share-session";
import type { PeerInfo } from "@/lib/transport/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  myCode: string;
  status: PairStatus;
  peers: PeerInfo[];
  onPairCode: (code: string, host?: string) => Promise<boolean>;
  onInviteCreate: () => Promise<string | null>;
  onInviteAcceptAnswer: (code: string) => Promise<boolean>;
  onInviteJoin: (code: string) => Promise<string | null>;
}

function CodeBlock({ label, code }: { label: string; code: string }) {
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/10 p-3">
      <p className="mb-2 text-xs text-muted-foreground">{label}</p>
      <div className="thin-scroll max-h-24 overflow-y-auto rounded-lg bg-background/60 p-2" dir="ltr">
        <p className="break-all font-mono text-[11px] leading-relaxed text-foreground/90 select-all">{code}</p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="mt-2 h-7 gap-1.5 text-xs"
        onClick={() => {
          void navigator.clipboard?.writeText(code);
          toast.success("تم نسخ الرمز");
        }}
      >
        <Copy className="size-3.5" aria-hidden="true" />
        نسخ
      </Button>
    </div>
  );
}

export function PairDialog({
  open,
  onOpenChange,
  myCode,
  status,
  peers,
  onPairCode,
  onInviteCreate,
  onInviteAcceptAnswer,
  onInviteJoin,
}: Props) {
  const [code, setCode] = useState("");
  const [host, setHost] = useState("");
  const [offerCode, setOfferCode] = useState("");
  const [answerCode, setAnswerCode] = useState("");
  const [answerIn, setAnswerIn] = useState("");
  const [joinIn, setJoinIn] = useState("");
  const [busy, setBusy] = useState(false);
  const isElectron = typeof window !== "undefined" && !!window.qlink;
  const pairing = status === "connecting";

  const myCodePretty = `${myCode.slice(0, 3)} ${myCode.slice(3)}`;

  const run = async (fn: () => Promise<boolean | string | null>) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res === true) onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="thin-scroll max-h-[85dvh] overflow-y-auto sm:max-w-md" dir="rtl">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>ربط جهاز آخر</DialogTitle>
          <DialogDescription>
            افتح QuickLink على الجهاز الثاني — محلياً بالرمز القصير، أو عبر الإنترنت برموز الدعوة.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-2xl border border-primary/30 bg-primary/10 p-4 text-center">
          <p className="text-xs text-muted-foreground">رمز هذا الجهاز</p>
          <p className="mt-1.5 font-mono text-4xl font-bold tracking-widest text-primary" dir="ltr">
            {myCodePretty}
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 h-8 gap-2"
            onClick={() => {
              void navigator.clipboard?.writeText(myCode);
              toast.success("تم نسخ الرمز");
            }}
          >
            <Copy className="size-4" aria-hidden="true" />
            نسخ الرمز
          </Button>
        </div>

        <Tabs defaultValue="lan" dir="rtl">
          <TabsList className="grid w-full grid-cols-2 rounded-xl">
            <TabsTrigger value="lan" className="gap-1.5 rounded-lg">
              <Wifi className="size-4" aria-hidden="true" />
              شبكة محلية
            </TabsTrigger>
            <TabsTrigger value="web" className="gap-1.5 rounded-lg">
              <Globe className="size-4" aria-hidden="true" />
              إنترنت
            </TabsTrigger>
          </TabsList>

          {/* ------------------------------ LAN ------------------------------ */}
          <TabsContent value="lan" className="mt-4 space-y-4">
            {peers.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">أجهزة قريبة</p>
                <ul className="space-y-1.5">
                  {peers.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        disabled={busy || pairing}
                        onClick={() => void run(() => onPairCode(p.code))}
                        className="flex w-full items-center gap-3 rounded-xl border border-border p-2.5 text-start transition-colors hover:border-primary/40 hover:bg-accent disabled:opacity-50"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-primary">
                          <Laptop className="size-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{p.name}</span>
                          <span className="block font-mono text-[11px] text-muted-foreground" dir="ltr">
                            {p.host}:{p.port}
                          </span>
                        </span>
                        <span className="text-xs font-medium text-primary">ربط</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  اضغط على الجهاز لإرسال طلب ربط — يجب أن يطابق الرمز المعروض عليه.
                </p>
              </div>
            ) : null}

            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => onPairCode(code, host.trim() || undefined));
              }}
            >
              <Label htmlFor="peer-code">رمز الجهاز الآخر</Label>
              <div className="flex gap-2">
                <Input
                  id="peer-code"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={7}
                  placeholder="000 000"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
                  className="h-11 flex-1 text-center font-mono text-lg tracking-widest"
                />
                <Button
                  type="submit"
                  className="h-11 px-5"
                  disabled={busy || pairing || code.replace(/\D/g, "").length !== 6}
                >
                  {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : "ربط"}
                </Button>
              </div>
              <Input
                dir="ltr"
                placeholder="IP:port — اختياري للشبكات البعيدة"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="h-9 font-mono text-xs"
              />
              {!isElectron ? (
                <p className="text-[11px] text-muted-foreground">الاتصال المحلي متاح في تطبيق سطح المكتب فقط.</p>
              ) : null}
            </form>
          </TabsContent>

          {/* ------------------------------ WebRTC ------------------------------ */}
          <TabsContent value="web" className="mt-4 space-y-4">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-muted-foreground">١ — أنشئ دعوة وأرسلها للطرف الآخر</p>
              <Button
                variant="secondary"
                className="h-10 w-full"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const c = await onInviteCreate();
                    if (c) setOfferCode(c);
                    return null;
                  })
                }
              >
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : "إنشاء رمز دعوة"}
              </Button>
              {offerCode ? <CodeBlock label="رمز الدعوة — أرسله للجهاز الآخر" code={offerCode} /> : null}
              {offerCode ? (
                <div className="space-y-1.5">
                  <Label htmlFor="answer-in">٢ — الصق رمز الرد الذي وصلك</Label>
                  <div className="flex gap-2">
                    <Input
                      id="answer-in"
                      dir="ltr"
                      placeholder="الصق رمز الرد…"
                      value={answerIn}
                      onChange={(e) => setAnswerIn(e.target.value)}
                      className="h-10 flex-1 font-mono text-xs"
                    />
                    <Button
                      className="h-10 px-4"
                      disabled={busy || pairing || answerIn.trim().length < 20}
                      onClick={() => void run(() => onInviteAcceptAnswer(answerIn))}
                    >
                      اتصال
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="border-t border-border pt-4">
              <p className="mb-2 text-xs font-medium text-muted-foreground">أو — لديك رمز دعوة من الطرف الآخر؟</p>
              <div className="flex gap-2">
                <Input
                  dir="ltr"
                  placeholder="الصق رمز الدعوة…"
                  value={joinIn}
                  onChange={(e) => setJoinIn(e.target.value)}
                  className="h-10 flex-1 font-mono text-xs"
                />
                <Button
                  variant="secondary"
                  className="h-10 px-4"
                  disabled={busy || joinIn.trim().length < 20}
                  onClick={() =>
                    void run(async () => {
                      const c = await onInviteJoin(joinIn);
                      if (c) setAnswerCode(c);
                      return null;
                    })
                  }
                >
                  توليد الرد
                </Button>
              </div>
              {answerCode ? <CodeBlock label="رمز الرد — أرسله للجهاز صاحب الدعوة" code={answerCode} /> : null}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
