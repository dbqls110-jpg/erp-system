"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { updatePurchaseMetaAction } from "@/app/actions/purchaseAnalysis";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PURCHASE_CATEGORIES, type PurchaseCategory, type PurchaseSource } from "@/lib/purchaseAnalysis";

export function PurchaseMetadataEditor({ id, source, category, usedOn, today }: {
  id: string; source: PurchaseSource; category: PurchaseCategory | null; usedOn: string | null; today: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    setMessage("");
    start(async () => {
      try {
        const result = await updatePurchaseMetaAction({ id, source, category: form.get("category"), usedOn: form.get("usedOn") });
        if (result.ok) { setOpen(false); setMessage("저장했습니다."); router.refresh(); }
        else setMessage(result.message);
      } catch { setMessage("저장 결과를 확인하지 못했습니다. 다시 시도해 주세요."); }
    });
  }

  return <div className="space-y-1">
    {open ? <form onSubmit={save} className="flex flex-wrap items-end gap-2">
      <fieldset disabled={pending} className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs">분류<select name="category" defaultValue={category ?? ""} className="h-9 rounded-lg border border-input bg-background px-2 text-sm">
          <option value="">미분류</option>{Object.entries(PURCHASE_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="grid gap-1 text-xs">실제 사용일<Input name="usedOn" type="date" max={today} defaultValue={usedOn ?? ""} /></label>
        <Button type="submit">{pending ? "저장 중…" : "저장"}</Button>
        <Button type="button" variant="ghost" onClick={() => { setOpen(false); setMessage(""); }}>취소</Button>
      </fieldset>
    </form> : <Button type="button" variant="outline" size="sm" onClick={() => { setOpen(true); setMessage(""); }}>분류·사용일 수정</Button>}
    {message && <p role={open ? "alert" : "status"} className={open ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{message}</p>}
  </div>;
}
