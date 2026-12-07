"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createProjectAmount,
  requestProjectAmountDeletion,
  updateProjectAmount,
  type ProjectAmountInput,
} from "@/app/actions/projectAmount";
import {
  calculateNetIncome,
  calculateOperatingProfit,
  projectCashPosition,
} from "@/lib/financeMetrics";
import type { ProjectAmountKind } from "@/lib/projectAmounts";
import { RevenueDateFields } from "@/components/RevenueDateFields";
import { resolveRevenueDate, revenueDatesFromForm, type RevenueDates } from "@/lib/revenueDates";
import { orderProjectCosts, totalCostPayments, type CostPayment } from "@/lib/projectCostPayments";
import { CostPayments } from "@/components/projects/CostPayments";
import { ProjectRevenueReceiptButton } from "@/components/projects/ProjectRevenueReceiptButton";
import { quoteItemsFromJson } from "@/lib/quoteItems";
import { PurchaseMetadataEditor } from "@/components/finance/PurchaseMetadataEditor";
import { isPurchaseCategory, purchaseCategoryHint, PURCHASE_CATEGORIES } from "@/lib/purchaseAnalysis";

interface ProjectAmount extends Partial<RevenueDates> {
  id: string;
  kind: string;
  amount: number;
  label: string | null;
  memo: string | null;
  sourceFileName: string | null;
  quoteItems?: unknown;
  costSettled?: boolean;
  payments?: CostPayment[];
  receipt?: { amount: number } | null;
  costCategory?: string | null;
  usedOn?: string | null;
}

interface Props {
  projectId: string;
  amounts: ProjectAmount[];
  canEdit: boolean;
  canEditRevenueDates: boolean;
  canManageCostPayments?: boolean;
  canEditPurchaseMetadata?: boolean;
  today: string;
}

interface Draft extends RevenueDates {
  kind: ProjectAmountKind;
  amount: string;
  label: string;
  memo: string;
}

function emptyDraft(kind: ProjectAmountKind = "revenue"): Draft {
  return { kind, amount: "", label: "", memo: "", paidDate: null, invoiceDate: null, expectedPaymentDate: null };
}

function formatAmount(value: number | null): string {
  return value === null ? "미입력" : `${value.toLocaleString("ko-KR")}원`;
}

function subtotal(amounts: ProjectAmount[], kind: ProjectAmountKind): number | null {
  const matching = amounts.filter((amount) => amount.kind === kind);
  return matching.length === 0 ? null : matching.reduce((sum, amount) => sum + amount.amount, 0);
}

export function ProjectAmountsPanel({ projectId, amounts, canEdit, canEditRevenueDates, canManageCostPayments = false, canEditPurchaseMetadata = false, today }: Props) {
  const router = useRouter();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft());
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteBlock, setDeleteBlock] = useState<"payment_records" | "revenue_receipt" | null>(null);
  const [paymentReviewId, setPaymentReviewId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const revenue = subtotal(amounts, "revenue");
  const cost = subtotal(amounts, "cost");
  const operatingProfit = calculateOperatingProfit(revenue, cost);
  const netIncome = calculateNetIncome(revenue, cost);
  const costs = totalCostPayments(amounts.filter(item => item.kind === "cost"));
  const cash = projectCashPosition(amounts, today);
  const unclassified = amounts.filter(item => item.kind === "cost" && !isPurchaseCategory(item.costCategory));
  const deleteTarget = amounts.find(item => item.id === deleteTargetId);
  const hasPayments = deleteBlock === "payment_records" || Boolean(deleteTarget?.payments?.length);
  const hasReceipt = deleteBlock === "revenue_receipt" || Boolean(deleteTarget?.receipt);

  const openDelete = (amount: ProjectAmount) => {
    setDeleteBlock(null);
    setDeleteTargetId(amount.id);
  };

  const openCreate = (kind: ProjectAmountKind) => {
    setEditingId(null);
    setDraft(emptyDraft(kind));
    setEditorOpen(true);
  };

  const openEdit = (amount: ProjectAmount) => {
    if (amount.kind !== "revenue" && amount.kind !== "cost") return;
    setEditingId(amount.id);
    setDraft({
      kind: amount.kind,
      amount: String(amount.amount),
      label: amount.label ?? "",
      memo: amount.memo ?? "",
      paidDate: amount.paidDate ?? null,
      invoiceDate: amount.invoiceDate ?? null,
      expectedPaymentDate: amount.expectedPaymentDate ?? null,
    });
    setEditorOpen(true);
  };

  const saveAmount = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.amount.trim()) {
      toast.error("금액을 입력해 주세요.");
      return;
    }

    let dates: Partial<RevenueDates> = {};
    try { if (draft.kind === "revenue" && canEditRevenueDates) dates = revenueDatesFromForm(new FormData(event.currentTarget)); }
    catch (error) { toast.error(error instanceof Error ? error.message : "날짜를 확인해 주세요."); return; }
    const input: ProjectAmountInput = {
      kind: draft.kind,
      amount: Number(draft.amount.replace(/,/g, "")),
      label: draft.label,
      memo: draft.memo,
      ...dates,
    };
    startTransition(async () => {
      try {
        if (editingId) {
          await updateProjectAmount(editingId, projectId, input);
          toast.success("매출·매입 건을 수정했습니다.");
        } else {
          await createProjectAmount(projectId, input);
          toast.success("매출·매입 건을 추가했습니다.");
        }
        setEditorOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "저장에 실패했습니다.");
      }
    });
  };

  const confirmDelete = () => {
    if (!deleteTarget || hasPayments || hasReceipt) return;
    startTransition(async () => {
      try {
        const result = await requestProjectAmountDeletion(deleteTarget.id, projectId);
        if (!result.ok) {
          if (result.reason === "not_found") {
            setDeleteTargetId(null);
            toast.error("해당 항목이 더 이상 없습니다. 목록을 갱신합니다.");
          } else {
            setDeleteBlock(result.reason);
          }
          router.refresh();
          return;
        }
        toast.success("매출·매입 건을 삭제했습니다.");
        setDeleteTargetId(null);
        router.refresh();
      } catch {
        toast.error("삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border xl:grid-cols-2">
        <section aria-label="예상 이익" className="space-y-2 bg-card p-3">
          <h3 className="px-3 text-sm font-semibold">예상 이익</h3>
          <div className="grid grid-cols-2 gap-1">
            <Metric label="예상 영업이익" value={operatingProfit} />
            <Metric label="예상 당기순이익" value={netIncome} />
          </div>
          <p className="px-3 text-xs text-muted-foreground">매출 − 예정 매입. 당기순이익은 기존 19% 관리 차감 기준입니다.</p>
        </section>
        <section aria-label="실제 입금·지급 기준 잔액" className="space-y-2 bg-card p-3">
          <h3 className="px-3 text-sm font-semibold">실제 입금·지급 기준 잔액</h3>
          <div className="grid grid-cols-2 gap-1">
            <Metric label="확인된 입출금 차액" value={cash.balance} />
            <Metric label="미지급 잔액" value={costs.remaining} />
            <Metric label="실제 입금 합계" value={cash.received} />
            <Metric label="실제 지급 합계" value={cash.disbursed} />
          </div>
          <p className="px-3 text-xs text-muted-foreground">기록한 실제 입금액 − 확인된 지급액입니다. 실제 입금액을 따로 기록하지 않은 건은 입금일이 확인된 경우에만 장부 매출액을 사용합니다. 확정 이익이 아닙니다.
            {cash.unconfirmedRevenue > 0 && ` 입금일 미확인 ${cash.unconfirmedRevenue}건(${formatAmount(cash.unconfirmedRevenueAmount)})은 제외.`}
            {cash.undatedDisbursements > 0 && ` 지급일 미정 ${cash.undatedDisbursements}건은 지급액에 포함.`}
          </p>
        </section>
      </div>
      {unclassified.length > 0 && <details className="rounded-xl border border-border">
        <summary className="cursor-pointer rounded-xl px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">매입 분류 확인 · {unclassified.length}건</summary>
        <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">미분류여도 프로젝트 예정 매입과 확인된 지급액에는 포함됩니다. 분류는 매입 분석용입니다. 사용일이 미정이면 비워 두세요.</p>
        <ul className="divide-y divide-border">{unclassified.map(row => {
          const hint = purchaseCategoryHint(row.label, row.memo);
          return <li key={row.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
            <div className="min-w-0 text-sm"><p className="break-words font-medium">{row.label ?? "매입 항목"} · {formatAmount(row.amount)}</p>
              <p className="text-xs text-muted-foreground">{hint ? `분류 후보: ${PURCHASE_CATEGORIES[hint]} · ` : ""}사용일 {row.usedOn ?? "미정"}</p></div>
            {canEditPurchaseMetadata && <PurchaseMetadataEditor id={row.id} source="project" category={null} usedOn={row.usedOn ?? null} today={today} />}
          </li>;
        })}</ul>
      </details>}

      <div className="grid gap-4 md:grid-cols-2">
        <AmountSection
          title="매출"
          kind="revenue"
          amounts={amounts}
          total={revenue}
          canEdit={canEdit}
          pending={isPending}
          onCreate={openCreate}
          onEdit={openEdit}
          onDelete={openDelete}
          projectId={projectId}
          revenueReceiptAccess={canEdit && canEditRevenueDates ? { today } : undefined}
        />
        <AmountSection
          title="예정 매입"
          kind="cost"
          amounts={amounts}
          total={cost}
          canEdit={canEdit}
          pending={isPending}
          onCreate={openCreate}
          onEdit={openEdit}
          onDelete={openDelete}
          projectId={projectId}
          canManageCostPayments={canManageCostPayments}
          paymentReviewId={paymentReviewId}
          onPaymentReviewClose={() => setPaymentReviewId(null)}
        />
      </div>

      <Dialog open={editorOpen} onOpenChange={(open) => { if (!isPending) setEditorOpen(open); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingId ? "매출·매입 건 수정" : "매출·매입 건 추가"}</DialogTitle>
            <DialogDescription>금액은 원 단위 정수로 입력합니다.</DialogDescription>
          </DialogHeader>
          <form onSubmit={saveAmount} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="project-amount-kind">구분</Label>
              <select
                id="project-amount-kind"
                value={draft.kind}
                onChange={(event) => setDraft((current) => ({ ...current, kind: event.target.value as ProjectAmountKind }))}
                disabled={isPending}
                className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="revenue">매출</option>
                <option value="cost">매입</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-amount-value">금액 (원)</Label>
              <Input
                id="project-amount-value"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={draft.amount}
                onChange={(event) => setDraft((current) => ({ ...current, amount: event.target.value }))}
                placeholder="0"
                required
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-amount-label">이름</Label>
              <Input
                id="project-amount-label"
                value={draft.label}
                onChange={(event) => setDraft((current) => ({ ...current, label: event.target.value }))}
                placeholder="예: 2차 매출, 추가 매입"
                disabled={isPending}
              />
            </div>
            {draft.kind === "revenue" && canEditRevenueDates && <RevenueDateFields key={editingId ?? "new"} prefix="project-amount" dates={draft} disabled={isPending} />}
            <div className="space-y-1.5">
              <Label htmlFor="project-amount-memo">비고</Label>
              <Textarea
                id="project-amount-memo"
                value={draft.memo}
                onChange={(event) => setDraft((current) => ({ ...current, memo: event.target.value }))}
                rows={3}
                disabled={isPending}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)} disabled={isPending}>취소</Button>
              <Button type="submit" disabled={isPending}>{isPending ? "저장 중..." : "저장"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !isPending) setDeleteTargetId(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{hasPayments ? "매입 삭제 전 지급 기록 확인" : hasReceipt ? "실제 입금이 기록된 매출" : "매출·매입 건 삭제"}</DialogTitle>
            <DialogDescription>
              {hasPayments
                ? `정산 완료를 해제해도 지급 기록이 남아 매입을 삭제할 수 없습니다. ${canManageCostPayments ? "잘못 입력한 지급 기록만 삭제한 뒤 다시 시도해 주세요." : "지급 기록을 관리하는 직원에게 확인해 주세요."}`
                : hasReceipt
                  ? "실제 입금 기록을 보존하기 위해 삭제할 수 없습니다. 금액이나 날짜가 잘못됐다면 ‘실제 입금 수정’에서 바로잡아 주세요."
                  : `${deleteTarget?.label ? `‘${deleteTarget.label}’ 건을 ` : "이 건을 "}삭제하시겠습니까? 삭제하면 되돌릴 수 없습니다.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTargetId(null)} disabled={isPending}>{hasPayments || hasReceipt ? "닫기" : "취소"}</Button>
            {hasPayments && canManageCostPayments && deleteTarget && <Button type="button" disabled={isPending} onClick={() => {
              setPaymentReviewId(deleteTarget.id);
              setDeleteTargetId(null);
            }}>지급 기록 열기</Button>}
            {!hasPayments && !hasReceipt && <Button type="button" variant="destructive" onClick={confirmDelete} disabled={isPending}>
              {isPending ? "삭제 중..." : "삭제"}
            </Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AmountSection({
  title,
  kind,
  amounts,
  total,
  canEdit,
  pending,
  onCreate,
  onEdit,
  onDelete,
  projectId,
  canManageCostPayments = false,
  revenueReceiptAccess,
  paymentReviewId,
  onPaymentReviewClose,
}: {
  title: string;
  kind: ProjectAmountKind;
  amounts: ProjectAmount[];
  total: number | null;
  canEdit: boolean;
  pending: boolean;
  onCreate: (kind: ProjectAmountKind) => void;
  onEdit: (amount: ProjectAmount) => void;
  onDelete: (amount: ProjectAmount) => void;
  projectId: string;
  canManageCostPayments?: boolean;
  revenueReceiptAccess?: { today: string };
  paymentReviewId?: string | null;
  onPaymentReviewClose?: () => void;
}) {
  const matching = amounts.filter((amount) => amount.kind === kind);
  const items = kind === "cost" ? orderProjectCosts(matching) : matching;

  return (
    <section className="space-y-3 rounded-[10px] border border-[#e8e8e8] bg-background p-3 sm:p-4 dark:border-border">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-foreground">{title}</h3>
          <p className="mt-1 text-[12px] text-muted-foreground">소계 {formatAmount(total)}</p>
        </div>
        {canEdit && (
          <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 gap-1 rounded-[9px] text-[12px]" onClick={() => onCreate(kind)} disabled={pending}>
            <Plus className="size-3.5" /> 추가
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="rounded-[9px] border border-dashed border-border px-3 py-5 text-center text-[12px] text-muted-foreground">등록된 {title} 건이 없습니다.</p>
      ) : (
        <div className="space-y-2">
          {items.map((amount) => (
            <article key={amount.id} className="rounded-[9px] border border-border bg-card p-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  {amount.label && <p className="break-words text-[13px] font-medium text-foreground">{amount.label}</p>}
                  {amount.kind === "revenue" && <p className="text-xs text-muted-foreground">{resolveRevenueDate(amount).label}{resolveRevenueDate(amount).date ? ` · ${resolveRevenueDate(amount).date}` : " · 월별 합계 미포함"}</p>}
                  <p className="mt-0.5 text-[15px] font-semibold tabular-nums text-foreground" style={{ fontFamily: "var(--font-plus-jakarta-sans)" }}>{formatAmount(amount.amount)}</p>
                  {amount.memo && <p className="mt-2 whitespace-pre-wrap break-words text-[11.5px] leading-5 text-muted-foreground">{amount.memo}</p>}
                  {amount.sourceFileName && (
                    <p className="mt-2 break-all text-[11.5px] text-muted-foreground">견적서 · {amount.sourceFileName}</p>
                  )}
                </div>
                {canEdit && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button type="button" className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40" onClick={() => onEdit(amount)} disabled={pending} aria-label="매출·매입 건 수정">
                      <Pencil className="size-3.5" />
                    </button>
                    <button type="button" className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-40" onClick={() => onDelete(amount)} disabled={pending} aria-label="매출·매입 건 삭제">
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                )}
              </div>
              {kind === "cost" && <QuoteItems value={amount.quoteItems} />}
              {kind === "revenue" && (amount.receipt || revenueReceiptAccess) && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                {amount.receipt && <p className="text-sm">실제 입금액 <strong className="tabular-nums">{formatAmount(amount.receipt.amount)}</strong></p>}
                {revenueReceiptAccess && <ProjectRevenueReceiptButton projectId={projectId} amountId={amount.id} grossAmount={amount.amount}
                  receivedAmount={amount.receipt?.amount ?? null} paidDate={amount.paidDate ?? null} today={revenueReceiptAccess.today} />}
              </div>}
              {kind === "cost" && <CostPayments projectId={projectId} item={amount} canManage={canManageCostPayments}
                reviewRequested={paymentReviewId === amount.id} onReviewClose={onPaymentReviewClose} />}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function QuoteItems({ value }: { value: unknown }) {
  const items = quoteItemsFromJson(value);
  if (!items.length) return null;
  return (
    <details className="mt-3 rounded-md border px-3 py-2 text-xs">
      <summary className="cursor-pointer font-medium">견적 품목 {items.length}개 보기</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead><tr className="border-b text-muted-foreground">
            <th scope="col" className="py-1 pr-3">품목</th>
            <th scope="col" className="whitespace-nowrap px-2 text-right">수량</th>
            <th scope="col" className="whitespace-nowrap px-2 text-right">단가</th>
            <th scope="col" className="whitespace-nowrap pl-2 text-right">금액</th>
          </tr></thead>
          <tbody>{items.map((item, index) => <tr key={index} className="border-b last:border-0">
            <th scope="row" className="py-1.5 pr-3 font-normal">{item.name}</th>
            <td className="whitespace-nowrap px-2 text-right tabular-nums">{item.quantity.toLocaleString("ko-KR")}</td>
            <td className="whitespace-nowrap px-2 text-right tabular-nums">{formatAmount(item.unitPrice)}</td>
            <td className="whitespace-nowrap pl-2 text-right tabular-nums">{formatAmount(item.amount)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="mt-2 text-muted-foreground">품목은 견적서 원문 기준입니다. 매입 합계에는 카드 상단 금액만 한 번 반영됩니다.</p>
    </details>
  );
}

function Metric({ label, value }: { label: string; value: number | null }) {
  const isNetIncome = label === "예상 당기순이익";
  return (
    <div className="rounded-[9px] px-3 py-2.5">
      <p className="text-[11.5px] text-muted-foreground">{label}</p>
      <p className={`mt-1 text-[15px] font-semibold tabular-nums ${isNetIncome ? "text-[#15803d] dark:text-emerald-400" : value !== null && value < 0 ? "text-destructive" : "text-foreground"}`} style={{ fontFamily: "var(--font-plus-jakarta-sans)" }}>
        {formatAmount(value)}
      </p>
    </div>
  );
}
