"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveProjectRevenueReceipt } from "@/app/actions/projectAmount";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ProjectRevenueReceiptButton({ projectId, amountId, grossAmount, receivedAmount, paidDate, today }: {
  projectId: string;
  amountId: string;
  grossAmount: number;
  receivedAmount: number | null;
  paidDate: string | null;
  today: string;
}) {
  const router = useRouter();
  const fieldsId = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const action = receivedAmount === null ? "실제 입금 기록" : "실제 입금 수정";

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveProjectRevenueReceipt(projectId, amountId, form);
        if (!result.ok) { setError(result.message); return; }
        setOpen(false);
        toast.success("실제 입금액과 입금일을 저장했습니다.");
        router.refresh();
      } catch {
        setError("실제 입금 기록을 저장하지 못했습니다. 권한을 확인하거나 다시 시도해 주세요.");
      }
    });
  }

  return <Dialog open={open} onOpenChange={value => { if (!pending) { setError(null); setOpen(value); } }}>
    <DialogTrigger render={<Button type="button" size="sm" variant="outline" />}>{action}</DialogTrigger>
    {open && <DialogContent className="sm:max-w-sm" showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{action}</DialogTitle>
        <DialogDescription>수수료가 차감됐다면 통장에 들어온 금액을 입력하세요. 장부 매출액 {grossAmount.toLocaleString("ko-KR")}원은 그대로입니다.</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={save}>
        <div className="space-y-1.5">
          <Label htmlFor={`${fieldsId}-amount`}>실제 입금액 (원)</Label>
          <Input id={`${fieldsId}-amount`} name="actualReceivedAmount" inputMode="numeric" maxLength={22} defaultValue={receivedAmount?.toString() ?? ""} required disabled={pending} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${fieldsId}-date`}>실제 입금일</Label>
          <Input id={`${fieldsId}-date`} name="paidDate" type="date" min="1900-01-01" max={today} defaultValue={paidDate && paidDate <= today ? paidDate : ""} required disabled={pending} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>취소</Button>
          <Button type="submit" disabled={pending}>{pending ? "저장 중..." : "입금 기록 저장"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>}
  </Dialog>;
}
