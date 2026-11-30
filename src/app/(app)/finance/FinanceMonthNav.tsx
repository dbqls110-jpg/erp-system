"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { financeHref, type FinanceView } from "@/lib/financeView";

function prevMonth(year: number, month: number) {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}
function nextMonth(year: number, month: number) {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}
const navBtn = "flex size-11 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:size-9";

export function FinanceMonthNav({
  year,
  month,
  currentYear,
  currentMonth,
  view = "budget",
}: {
  year: number;
  month: number;
  currentYear: number;
  currentMonth: number;
  view?: FinanceView;
}) {
  const prev = prevMonth(year, month);
  const next = nextMonth(year, month);
  const canGoNext = year < currentYear || (year === currentYear && month < currentMonth);

  return (
    <div className="flex items-center gap-1 rounded-[10px] border border-border px-1">
      {year === 2000 && month === 1 ? <span className={`${navBtn} opacity-30`} aria-hidden="true"><ChevronLeft size={15} /></span>
        : <Link href={financeHref(prev, view)} prefetch={false} className={navBtn} aria-label="이전 달"><ChevronLeft size={15} /></Link>}
      <span className="min-w-[76px] py-1 text-center text-[13px] font-semibold text-foreground">
        {year}년 {month}월
      </span>
      {canGoNext ? (
        <Link href={financeHref(next, view)} prefetch={false} className={navBtn} aria-label="다음 달"><ChevronRight size={15} /></Link>
      ) : (
        <span className={`${navBtn} opacity-30`} aria-hidden="true"><ChevronRight size={15} /></span>
      )}
    </div>
  );
}
