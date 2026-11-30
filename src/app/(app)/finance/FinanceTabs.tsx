import Link from "next/link";
import { financeHref, type FinancePeriod, type FinanceView } from "@/lib/financeView";

const financeTabs = [
  { key: "budget", label: "예산·지출" },
  { key: "net-income", label: "당기순이익" },
  { key: "staff-spending", label: "인원별 사용 금액" },
] as const;

export function FinanceTabs({
  period,
  view,
  showStaff,
}: {
  period: FinancePeriod;
  view: FinanceView;
  showStaff: boolean;
}) {
  return (
    <nav aria-label="재무 보기" className="flex w-fit max-w-full flex-wrap gap-1 rounded-[10px] bg-muted/50 p-1">
      {financeTabs.filter(({ key }) => key !== "staff-spending" || showStaff).map(({ key, label }) => (
        <Link key={key} href={financeHref(period, key)} prefetch={false} aria-current={key === view ? "page" : undefined}
          className={`inline-flex min-h-11 items-center rounded-lg px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring ${key === view ? "bg-background font-semibold text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
