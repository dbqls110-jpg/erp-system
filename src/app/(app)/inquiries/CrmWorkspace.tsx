"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CRM_STAGE_LABELS, crmAttention, type CrmAttention } from "@/lib/crmPolicy";
import type { CrmLeadView } from "@/lib/crm";
import { cn } from "@/lib/utils";
import { CrmEditor, type CrmEditorState } from "./CrmEditor";

const sourceNames = { website: "홈페이지", phone: "전화", referral: "소개" };
const filters = { attention: "챙길 건", overdue: "기한 지남", unanswered: "신규 미응답", today: "오늘 연락", unscheduled: "연락일 미정", all: "전체 영업" };
type Filter = keyof typeof filters;
const filterOrder = ["attention", "overdue", "unanswered", "today", "unscheduled", "all"] as const satisfies readonly Filter[];
const ranks: Record<CrmAttention, number> = { overdue: 0, unanswered: 1, today: 2, unscheduled: 3 };
const dateFmt = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", timeZone: "UTC" });
const columns = "md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(0,.85fr)_minmax(0,.8fr)_minmax(0,1.2fr)_minmax(6rem,auto)] md:items-center md:gap-3";

function dateLabel(value: string) { return dateFmt.format(new Date(`${value}T00:00:00Z`)); }

export function CrmWorkspace({ items, viewerId, canEdit, canLink, today, initialLead }: {
  items: CrmLeadView[]; viewerId: string; canEdit: boolean; canLink: boolean; today: string; initialLead?: string;
}) {
  const [filter, setFilter] = useState<Filter>(initialLead ? "all" : "attention");
  const [onlyMine, setOnlyMine] = useState(!initialLead);
  const [limit, setLimit] = useState(30);
  const [editor, setEditor] = useState<CrmEditorState | null>(null);
  const [notice, setNotice] = useState("");
  const scoped = (onlyMine ? items.filter(row => row.ownerId === viewerId) : items).map(row => ({ row, bucket: crmAttention(row, today) }));
  const matches = (bucket: CrmAttention | null, selected: Filter) => selected === "all" || (selected === "attention" ? bucket !== null : bucket === selected);
  const rows = scoped.filter(entry => matches(entry.bucket, filter)).toSorted((a, b) =>
    (a.bucket === null ? 4 : ranks[a.bucket]) - (b.bucket === null ? 4 : ranks[b.bucket])
    || (a.row.nextContactOn ?? "").localeCompare(b.row.nextContactOn ?? ""));
  function saved(message: string, created = false) {
    setNotice(message);
    setEditor(null);
    if (created) { setFilter("all"); setOnlyMine(true); }
  }
  return <section className="space-y-4" aria-labelledby="crm-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 id="crm-title" className="text-xl font-semibold tracking-tight sm:text-2xl">오늘 챙길 영업</h2>
        <p className="mt-1 text-sm text-muted-foreground">먼저 답변하거나 다시 연락할 건을 모았습니다.</p>
      </div>
      {canEdit && <Button type="button" className="min-h-11" onClick={() => setEditor({ kind: "create", requestId: crypto.randomUUID() })}><Plus aria-hidden="true" />전화·소개 등록</Button>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="연락 분류">
        {filterOrder.map(value => <Button key={value} type="button" variant="outline" aria-pressed={filter === value}
          className={cn("min-h-10 gap-1.5 whitespace-nowrap max-sm:min-h-11", filter === value && "border-primary/40 bg-accent text-accent-foreground")}
          onClick={() => { setFilter(value); setLimit(30); }}>{filters[value]}<span className="tabular-nums">{scoped.filter(entry => matches(entry.bucket, value)).length}</span></Button>)}
      </div>
      <label className="flex items-center gap-2 text-sm"><span className="sr-only">담당자 범위</span>
        <select value={onlyMine ? "mine" : "all"} onChange={event => { setOnlyMine(event.target.value === "mine"); setLimit(30); }} className="min-h-11 rounded-lg border border-input bg-background px-2.5 text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <option value="mine">내 담당</option><option value="all">전체 담당</option>
        </select>
      </label>
    </div>
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className={cn(columns, "hidden border-b border-border bg-muted/40 px-4 py-2.5 text-xs font-semibold text-muted-foreground")} aria-hidden="true">
        <span>고객 · 영업 건</span><span>담당 · 마지막 연락</span><span>진행 상태</span><span>다음 연락</span><span />
      </div>
      {rows.length ? <ul className="divide-y divide-border" aria-label="영업 목록">{rows.slice(0, limit).map(({ row, bucket }) => {
        const editable = canEdit && row.stage !== "closed" && (row.stage !== "won" || (canLink && !row.projectId));
        return <li id={`crm-row-${row.id}`} key={row.id} className={cn(columns, "grid min-w-0 gap-2 px-4 py-3 scroll-mt-20", initialLead === row.id && "bg-accent/50")}>
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold">{row.title}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span className="break-all">{row.customerName || "고객명 미정"}</span><Badge variant="outline">{sourceNames[row.source]}</Badge></div>
          </div>
          <div className="min-w-0 text-sm"><span className="break-words">{row.ownerName}</span><span className="ml-2 text-xs text-muted-foreground md:ml-0 md:block">{row.lastContactOn ? `마지막 ${dateLabel(row.lastContactOn)}` : "연락 미기록"}</span></div>
          <div><Badge variant="secondary">{CRM_STAGE_LABELS[row.stage]}</Badge></div>
          <div className="min-w-0 text-sm">
            {row.projectId ? <Link href={`/projects/${row.projectId}`} className="font-medium underline underline-offset-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">연결된 프로젝트</Link>
              : row.stage === "won" || row.stage === "closed" ? <span className="text-muted-foreground">후속 연락 종료</span>
              : <span className={cn("font-medium tabular-nums", bucket === "overdue" && "text-destructive")}>{row.nextContactOn ? (bucket === "today" ? "오늘 연락" : bucket === "overdue" ? `${dateLabel(row.nextContactOn)} 기한 지남` : dateLabel(row.nextContactOn)) : bucket === "unanswered" ? "첫 답변 미기록" : "연락일 미정"}</span>}
            {row.lastNote && <p className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">{row.lastNote}</p>}
          </div>
          <div className="flex justify-end">{editable && <Button type="button" variant="outline" className="min-h-10 max-sm:min-h-11" onClick={() => setEditor({ kind: "change", lead: row, requestId: crypto.randomUUID() })}>{row.stage === "won" ? "프로젝트 다시 연결" : "연락 기록"}</Button>}</div>
        </li>;
      })}</ul> : <p className="px-4 py-6 text-sm text-muted-foreground">{filter === "all" ? "등록된 영업 건이 없습니다." : "이 분류에서 챙길 연락이 없습니다."} <Link href="/inquiries?view=customer" className="rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">고객 문의 보기</Link></p>}
      {rows.length > limit && <div className="border-t px-4 py-2"><Button type="button" variant="ghost" onClick={() => setLimit(limit + 30)}>다음 영업 건 더 보기</Button></div>}
    </div>
    {editor && <CrmEditor key={editor.requestId} state={editor} today={today} canLink={canLink} onClose={() => setEditor(null)} onSave={saved} />}
  </section>;
}
