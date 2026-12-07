import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { RevenueDates } from "@/lib/revenueDates";

export function RevenueDateFields({ prefix, dates = {}, disabled = false }: { prefix: string; dates?: Partial<RevenueDates>; disabled?: boolean }) {
  return <fieldset disabled={disabled} className="space-y-3">
    <legend className="mb-2 text-sm font-medium">매출 집계 날짜</legend>
    {([
      ["paidDate", "실제 입금일"], ["invoiceDate", "계산서 발행일"],
    ] as const).map(([name, label]) => <div key={name} className="space-y-1.5">
      <Label htmlFor={`${prefix}-${name}`}>{label}</Label>
      <Input id={`${prefix}-${name}`} name={name} type="date" min="1900-01-01" max="2200-12-31" defaultValue={dates[name] ?? ""} />
    </div>)}
    <p className="text-xs text-muted-foreground">실제 입금일이 없으면 계산서 발행일로 집계합니다. 둘 다 비우면 날짜 미정으로 표시되고 월별 합계에서 빠집니다.</p>
  </fieldset>;
}
