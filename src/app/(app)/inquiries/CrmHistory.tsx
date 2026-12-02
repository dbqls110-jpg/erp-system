"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { getCrmHistoryAction } from "@/app/actions/crm";
import { Button } from "@/components/ui/button";
import { CRM_ACTIVITY_LABELS } from "@/lib/crmPolicy";
import type { CrmLeadView } from "@/lib/crm";
import { formatKoreanDateTime } from "@/lib/dateFormat";

type Timeline = Extract<Awaited<ReturnType<typeof getCrmHistoryAction>>, { ok: true }>;

export function CrmHistory({ lead, close }: { lead: CrmLeadView; close: () => void }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Timeline | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function load(nextPage: number) {
    if (pending) return;
    setError("");
    start(async () => {
      try {
        const result = await getCrmHistoryAction(lead.id, nextPage);
        if (!result.ok) { setError(result.message); return; }
        setData(result);
        setPage(nextPage);
      } catch { setError("연락 이력을 불러오지 못했습니다. 다시 시도해 주세요."); }
    });
  }

  return <section aria-label={`${lead.title} 연락 상세`} className="col-span-full mt-2 min-w-0 space-y-3 border-t border-border pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">연락 상세</h3><Button type="button" variant="ghost" onClick={close}>닫기</Button></div>
    <dl className="grid gap-2 text-sm sm:grid-cols-3">
      <div><dt className="text-muted-foreground">연락처</dt><dd className="break-all">{lead.phone || "미등록"}</dd></div>
      <div><dt className="text-muted-foreground">이메일</dt><dd className="break-all">{lead.email || "미등록"}</dd></div>
      <div><dt className="text-muted-foreground">연결 프로젝트</dt><dd>{lead.projectId && lead.linkedProjectLabel ? <Link className="break-words text-primary underline underline-offset-2" href={`/projects/${lead.projectId}`}>{lead.linkedProjectLabel}</Link> : "연결 없음"}</dd></div>
    </dl>
    {!data && <Button type="button" variant="outline" disabled={pending} onClick={() => load(0)}>{pending ? "이력 불러오는 중…" : "연락 이력 불러오기"}</Button>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {data && (data.items.length ? <ol className="divide-y divide-border rounded-lg border border-border px-3">
      {data.items.map(item => <li key={item.id} className="space-y-1 py-2.5 text-sm">
        <div className="flex flex-wrap items-baseline gap-x-2"><span className="font-medium">{CRM_ACTIVITY_LABELS[item.kind]}</span>
          <span className="text-xs text-muted-foreground">{item.happenedOn ?? formatKoreanDateTime(item.recordedAt)} · {item.actorName}</span></div>
        {item.assignedOwnerName && <p className="text-muted-foreground">새 담당: {item.assignedOwnerName}</p>}
        {item.nextContactOn && <p className="text-muted-foreground">다음 연락: {item.nextContactOn}</p>}
        {item.note && <p className="whitespace-pre-wrap break-words">{item.note}</p>}
      </li>)}
    </ol> : <p className="text-sm text-muted-foreground">아직 기록된 연락 이력이 없습니다.</p>)}
    {data && (page > 0 || data.hasMore) && <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" disabled={page === 0 || pending} onClick={() => load(page - 1)}>이전 이력</Button>
      <Button type="button" variant="outline" disabled={!data.hasMore || pending} onClick={() => load(page + 1)}>다음 이력</Button>
    </div>}
  </section>;
}
