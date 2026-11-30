"use client";

import { useActionState, useState } from "react";
import { UserRound } from "lucide-react";
import { saveStaffSpendingEstimate } from "@/app/actions/finance";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatKoreanDateTime } from "@/lib/dateFormat";
import { MAX_STAFF_SPENDING_ESTIMATE, STAFF_SPENDING_PEOPLE } from "@/lib/staffSpendingPolicy";
import { QUARTERS } from "@/lib/companyFinance";

type Estimate = { staffKey: string; month: string; amount: number; updatedAt: Date };
type Person = (typeof STAFF_SPENDING_PEOPLE)[number];
const won = new Intl.NumberFormat("ko-KR");

function formatEstimate(amount: number | undefined) {
  return amount === undefined ? "미입력" : `${won.format(amount)}원`;
}

function sumEstimates(rows: Estimate[]) {
  return rows.length === 0 ? undefined : rows.reduce((sum, row) => sum + row.amount, 0);
}

function EstimateForm({ month, person, estimate }: { month: string; person: Person; estimate?: Estimate }) {
  const [result, action, pending] = useActionState(saveStaffSpendingEstimate, { ok: false, message: "" });
  const [amount, setAmount] = useState(estimate ? String(estimate.amount) : "");
  const inputId = `spending-amount-${person.key}`;
  return (
    <form action={action} aria-busy={pending} className="min-w-0 space-y-1.5">
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="staff" value={person.key} />
      <Label htmlFor={inputId}>추정액 (원)<span className="sr-only"> · {person.name}</span></Label>
      <div className="flex gap-2">
        <Input id={inputId} name="amount" type="number" inputMode="numeric" min={0} max={MAX_STAFF_SPENDING_ESTIMATE} step={1}
          value={amount} onChange={(event) => setAmount(event.currentTarget.value)} disabled={pending} placeholder="금액 입력" required className="h-11 min-w-0 tabular-nums" />
        <Button type="submit" disabled={pending} className="min-h-11">{pending ? "저장 중…" : "저장"}<span className="sr-only"> · {person.name}</span></Button>
      </div>
      {result.message && <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-muted-foreground" : "text-destructive"}`}>{result.message}</p>}
    </form>
  );
}

export function StaffSpendingPanel({ month, estimates }: { month: string; estimates: Estimate[] }) {
  const [year, selectedMonth] = month.split("-");
  return (
    <section aria-labelledby="staff-spending-title" className="space-y-3">
      <div className="space-y-1">
        <h2 id="staff-spending-title" className="text-base font-semibold">인원별 사용 금액</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {year}년 추정액 · 카드 승인 내역 미연결. 실제 지출이나 당기순이익에는 반영하지 않습니다.
        </p>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {STAFF_SPENDING_PEOPLE.map((person) => {
          const annual = estimates.filter((row) => row.staffKey === person.key && row.month.startsWith(`${year}-`));
          const estimate = annual.find((row) => row.month === month);
          return (
            <Card key={person.key} className="min-w-0">
              <CardHeader className="border-b border-border py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-base font-semibold"><UserRound aria-hidden="true" className="size-4 text-primary" />{person.name}</h3>
                  <Badge variant="outline">{annual.length}개월 입력</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <dl className="space-y-1 text-sm">
                  {QUARTERS.map((quarter) => {
                    const amount = sumEstimates(annual.filter((row) => Math.ceil(Number(row.month.slice(5)) / 3) === quarter));
                    return <div key={quarter} className="flex items-baseline justify-between gap-2 rounded-md px-2 py-1.5 odd:bg-muted/40">
                      <dt>{quarter}분기</dt><dd className={amount === undefined ? "text-muted-foreground" : "font-medium tabular-nums"}>{formatEstimate(amount)}</dd>
                    </div>;
                  })}
                  <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-border px-2 pt-2.5">
                    <dt className="font-medium">연간 합계</dt><dd className="font-bold tabular-nums">{formatEstimate(sumEstimates(annual))}</dd>
                  </div>
                </dl>
                <details className="rounded-lg border border-border px-3">
                  <summary className="min-h-11 cursor-pointer rounded-md py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-ring">{Number(selectedMonth)}월 추정액 · {formatEstimate(estimate?.amount)} <span className="text-muted-foreground">입력·수정</span></summary>
                  <div className="space-y-2 pb-3">
                    {estimate && <p className="text-xs text-muted-foreground">최근 저장 {formatKoreanDateTime(estimate.updatedAt)}</p>}
                    <EstimateForm key={`${month}-${person.key}`} month={month} person={person} estimate={estimate} />
                  </div>
                </details>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
