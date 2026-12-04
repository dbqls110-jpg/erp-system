import type { ProjectBackfillCounts } from "@/lib/projectTaskPolicy";

export type BackfillReasonCounts = ProjectBackfillCounts & { nextContactMissing: number };

export function backfillTotal(counts: BackfillReasonCounts) {
  return counts.scopeMissing + counts.unassigned + counts.nextContactMissing;
}

export function BackfillReasonSummary({ counts }: { counts: BackfillReasonCounts }) {
  const reasons = [
    { label: "업무 범위 미등록", count: counts.scopeMissing },
    { label: "담당자 미지정", count: counts.unassigned },
    { label: "견적 다음 연락일 미정", count: counts.nextContactMissing },
  ].filter(reason => reason.count > 0);

  return reasons.length > 0 ? <span className="flex max-w-full flex-wrap gap-x-3 text-xs leading-5 text-muted-foreground">
    {reasons.map(({ label, count }) => <span key={label} className="whitespace-nowrap">{label} {count}건</span>)}
  </span> : null;
}
