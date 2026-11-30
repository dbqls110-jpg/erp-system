"use client";

import { useActionState, useState } from "react";
import { saveStaffSpendingEstimate } from "@/app/actions/finance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatKoreanDateTime } from "@/lib/dateFormat";
import { MAX_STAFF_SPENDING_ESTIMATE, STAFF_SPENDING_PEOPLE } from "@/lib/staffSpendingPolicy";

type Estimate = { staffKey: string; amount: number; updatedAt: Date };
type Person = (typeof STAFF_SPENDING_PEOPLE)[number];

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
  return (
    <section aria-labelledby="staff-spending-title" className="overflow-hidden rounded-xl border border-border">
      <div className="space-y-2 border-b border-border px-4 py-4 sm:px-5">
        <h2 id="staff-spending-title" className="text-base font-semibold">인원별 사용 금액</h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          카드 승인 내역 미연결 · 수동으로 입력한 월별 추정액입니다. 실제 지출이나 당기순이익에는 반영하지 않습니다.
        </p>
      </div>
      <ul className="divide-y divide-border">
        {STAFF_SPENDING_PEOPLE.map((person) => {
          const estimate = estimates.find(({ staffKey }) => staffKey === person.key);
          return (
            <li key={person.key} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(13rem,1fr)] sm:items-center sm:px-5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 sm:justify-start">
                  <h3 className="font-semibold">{person.name}</h3>
                  <p className={estimate ? "font-medium tabular-nums" : "text-sm text-muted-foreground"}>
                    {estimate ? `${estimate.amount.toLocaleString("ko-KR")}원` : "미입력"}
                  </p>
                </div>
                {estimate && <p className="text-xs text-muted-foreground">최근 저장 {formatKoreanDateTime(estimate.updatedAt)}</p>}
              </div>
              <EstimateForm key={`${month}-${person.key}`} month={month} person={person} estimate={estimate} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
