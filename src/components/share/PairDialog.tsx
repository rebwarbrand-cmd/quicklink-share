import { Copy } from "lucide-react";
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

const MY_CODE = "482 913";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PairDialog({ open, onOpenChange }: Props) {
  const [code, setCode] = useState("");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>ربط جهاز آخر</DialogTitle>
          <DialogDescription>افتح Brand Chat على الجهاز الثاني وأدخل هذا الرمز، أو اكتب رمزه هنا.</DialogDescription>
        </DialogHeader>

        <div className="rounded-2xl border border-primary/30 bg-primary/10 p-5 text-center">
          <p className="text-xs text-muted-foreground">رمز هذا الجهاز</p>
          <p className="mt-2 font-mono text-4xl font-bold tracking-widest text-primary" dir="ltr">
            {MY_CODE}
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-3 gap-2"
            onClick={() => {
              void navigator.clipboard?.writeText(MY_CODE.replace(" ", ""));
              toast.success("تم نسخ الرمز");
            }}
          >
            <Copy className="size-4" aria-hidden="true" />
            نسخ الرمز
          </Button>
        </div>

        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            toast("الربط الفعلي بين الأجهزة سيُفعَّل في المرحلة القادمة");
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
            <Button type="submit" className="h-11 px-6" disabled={code.replace(/\D/g, "").length !== 6}>
              ربط
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
