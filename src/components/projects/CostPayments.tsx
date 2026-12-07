"use client";

import { useState, useTransition, type TransitionStartFunction } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { costPaymentMetrics, type CostPaymentItem, type CostPayment } from "@/lib/projectCostPayments";
import { saveProjectCostPayment, deleteProjectCostPayment, setProjectCostSettled, payProjectCostToday } from "@/app/actions/projectCostPayment";

function money(value: number) { return `${value.toLocaleString("ko-KR")}원`; }
type Item = CostPaymentItem & { id: string; label: string | null };

export function CostPayments({ projectId, item, canManage, reviewRequested = false, onReviewClose }: {
  projectId: string; item: Item; canManage: boolean; reviewRequested?: boolean; onReviewClose?: () => void;
}) {
  const metrics = costPaymentMetrics(item);
  const latestPaidDate = (item.payments ?? []).reduce((latest, payment) => payment.paidDate && payment.paidDate > latest ? payment.paidDate : latest, "");
  const hasUnknownDate = item.payments?.some(payment => payment.paidDate === null);
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const editorOpen = canManage && (open || reviewRequested);
  const closeEditor = () => {
    setOpen(false);
    if (reviewRequested) onReviewClose?.();
  };
  return <div className="mt-3 space-y-2 border-t pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className={item.costSettled ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}>{metrics.status}</span>
      <span>실제 지급 <strong>{money(metrics.paid)}</strong> · 미지급 {money(metrics.remaining)}</span>
    </div>
    {item.costSettled && metrics.difference !== 0 && <p className="text-xs text-muted-foreground">예정 대비 {metrics.difference > 0 ? "초과 지급" : "절감"} {money(Math.abs(metrics.difference))}</p>}
    {latestPaidDate && <p className="text-xs text-muted-foreground">최근 지급일 {latestPaidDate}</p>}
    {hasUnknownDate && <p className="text-xs text-muted-foreground">지급일 미정 기록 있음</p>}
    {canManage && <div className="flex flex-wrap items-center gap-3">
      <PayTodayCheckbox projectId={projectId} item={item} pending={pending} startTransition={startTransition} />
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setOpen(true)}>지급 기록 / 정산</Button>
    </div>}
    {!canManage && item.payments?.map(payment => <p className="text-xs text-muted-foreground" key={payment.id}>{payment.paidDate ?? "지급일 미정"} · {money(payment.amount)}{payment.memo ? ` · ${payment.memo}` : ""}</p>)}
    <Dialog open={editorOpen} onOpenChange={value => { if (!value && !pending) closeEditor(); }}>
      {editorOpen && <PaymentEditor projectId={projectId} item={item} close={closeEditor} pending={pending} startTransition={startTransition} />}
    </Dialog>
  </div>;
}

function PayTodayCheckbox({ projectId, item, pending, startTransition, onSaved }: {
  projectId: string; item: Item; pending: boolean; startTransition: TransitionStartFunction; onSaved?: () => void;
}) {
  const router = useRouter();
  return <label className="flex items-center gap-2 text-sm" aria-busy={pending}>
    <input type="checkbox" checked={Boolean(item.costSettled)} disabled={pending || item.costSettled} onChange={event => {
      if (!event.target.checked) return;
      startTransition(async () => {
        try {
          const result = await payProjectCostToday(projectId, item.id);
          toast.success(result.amount > 0 ? `${result.paidDate} · ${money(result.amount)} 지급 완료로 기록했습니다.` : "기존 지급 내역으로 정산 완료했습니다.");
          onSaved?.(); router.refresh();
        } catch (error) { toast.error(error instanceof Error ? error.message : "지급 완료 기록에 실패했습니다."); }
      });
    }} />
    {pending ? "처리 중..." : "지급 완료"}
  </label>;
}

function PaymentEditor({ projectId, item, close, pending, startTransition }: { projectId: string; item: Item; close: () => void; pending: boolean; startTransition: TransitionStartFunction }) {
  const router = useRouter();
  const [editing, setEditing] = useState<CostPayment | null>(null);
  const [paymentId, setPaymentId] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const [unknownDate, setUnknownDate] = useState(false);
  const [settle, setSettle] = useState(Boolean(item.costSettled));
  const [deleteTarget, setDeleteTarget] = useState<CostPayment | null>(null);
  const metrics = costPaymentMetrics(item);

  function run(action: () => Promise<void>, message: string) {
    startTransition(async () => {
      try { await action(); toast.success(message); close(); router.refresh(); }
      catch (error) { toast.error(error instanceof Error ? error.message : "지급 기록 저장에 실패했습니다."); }
    });
  }
  function edit(payment: CostPayment) {
    setEditing(payment); setPaymentId(payment.id); setAmount(String(payment.amount)); setMemo(payment.memo ?? ""); setDeleteTarget(null);
    setUnknownDate(payment.paidDate === null);
  }
  function reset() { setEditing(null); setPaymentId(crypto.randomUUID()); setAmount(""); setMemo(""); setUnknownDate(false); }
  return <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" showCloseButton={!pending}>
    <DialogHeader>
      <DialogTitle>{item.label ?? "매입"} · 지급 기록</DialogTitle>
      <DialogDescription>정산 완료를 해제해도 지급 기록은 남습니다. 잘못 입력한 기록만 아래에서 수정하거나 삭제하세요.</DialogDescription>
    </DialogHeader>
    <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted p-3 text-xs">
      <p>예정 매입<br /><strong>{money(metrics.planned)}</strong></p>
      <p>실제 지급<br /><strong>{money(metrics.paid)}</strong></p>
      <p>미지급 잔액<br /><strong>{money(metrics.remaining)}</strong></p>
    </div>
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <PayTodayCheckbox projectId={projectId} item={item} pending={pending} startTransition={startTransition} onSaved={close} />
      <p className="text-xs text-muted-foreground">체크 즉시 미지급 잔액을 오늘(한국시간) 지급한 것으로 저장합니다. 금액·날짜를 따로 입력할 필요가 없습니다. 수정·부분 지급은 아래에서 입력하세요.</p>
    </div>
    <div className="space-y-2">
      {(item.payments ?? []).map(payment => <div key={payment.id} className="rounded-lg border p-3 text-sm">
        <p>{payment.paidDate ?? "지급일 미정"} · <strong>{money(payment.amount)}</strong></p>
        {payment.memo && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{payment.memo}</p>}
        <div className="mt-2 flex gap-2">
          <Button size="sm" variant="outline" onClick={() => edit(payment)} disabled={pending}>수정</Button>
          <Button size="sm" variant="outline" onClick={() => setDeleteTarget(payment)} disabled={pending}>지급 기록 삭제</Button>
        </div>
      </div>)}
      {!item.payments?.length && <p className="text-sm text-muted-foreground">아직 지급 기록이 없습니다. 기존 예정 매입을 지급 완료로 간주하지 않습니다.</p>}
    </div>
    {deleteTarget && <div role="alert" className="space-y-2 rounded-lg border border-destructive p-3 text-sm">
      <p>{deleteTarget.paidDate ?? "지급일 미정"} · {money(deleteTarget.amount)} 지급 기록을 삭제할까요? 삭제하면 정산 완료가 해제됩니다.</p>
      <Button variant="destructive" size="sm" disabled={pending} onClick={() => run(() => deleteProjectCostPayment(projectId, item.id, deleteTarget.id), "지급 기록을 삭제했습니다.")}>삭제 확인</Button>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => setDeleteTarget(null)}>취소</Button>
    </div>}
    <form className="space-y-3 border-t pt-3" onSubmit={event => {
      event.preventDefault();
      const dateField = new FormData(event.currentTarget).get("paidDate");
      if (!unknownDate && (typeof dateField !== "string" || !dateField)) { toast.error("실제 지급일을 입력해 주세요."); return; }
      const paidDate = unknownDate ? null : String(dateField);
      run(() => saveProjectCostPayment(projectId, item.id, { id: paymentId, amount: Number(amount), paidDate, memo, settle }), "지급 기록을 저장했습니다.");
    }}>
      <p className="text-sm font-medium">{editing ? "지급 기록 수정" : "직접 입력 (부분 지급·다른 날짜)"}</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1"><Label htmlFor="cost-payment-amount">실제 지급액 (원)</Label><Input id="cost-payment-amount" type="number" min="1" step="1" required value={amount} onChange={e => setAmount(e.target.value)} disabled={pending} /></div>
        <div className="space-y-1"><Label htmlFor="cost-payment-date">실제 지급일</Label><Input key={paymentId} id="cost-payment-date" name="paidDate" type="date" required={!unknownDate} min="1900-01-01" max="2200-12-31" defaultValue={editing?.paidDate ?? ""} disabled={pending || unknownDate} /></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unknownDate} disabled={pending} onChange={event => setUnknownDate(event.target.checked)} />지급은 확인했지만 실제 지급일은 미정</label>
      <Label htmlFor="cost-payment-memo">지급 메모</Label><Input id="cost-payment-memo" maxLength={2000} value={memo} onChange={e => setMemo(e.target.value)} disabled={pending} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={settle} disabled={pending} onChange={e => setSettle(e.target.checked)} />위에 직접 입력한 금액으로 최종 정산 (추가 지급 없음)</label>
      <p className="text-xs text-muted-foreground">정산 완료 시 예정액과 차이가 있어도 미지급 잔액은 0원입니다. 초과 지급도 기록할 수 있습니다.</p>
      <div className="flex justify-end gap-2">
        {editing && <Button type="button" variant="outline" disabled={pending} onClick={reset}>새 지급 추가로 전환</Button>}
        <Button type="submit" disabled={pending}>{pending ? "저장 중..." : editing ? "지급 수정 저장" : "지급 추가 저장"}</Button>
      </div>
    </form>
    <DialogFooter className="border-t pt-3">
      <Button type="button" variant="outline" disabled={pending || !item.payments?.length} onClick={() => run(() => setProjectCostSettled(projectId, item.id, !item.costSettled), item.costSettled ? "정산 완료를 해제했습니다." : "정산 완료했습니다.")}>{item.costSettled ? "정산 완료 해제" : "기존 지급액으로 정산 완료"}</Button>
      <Button type="button" variant="outline" disabled={pending} onClick={close}>닫기</Button>
    </DialogFooter>
  </DialogContent>;
}
