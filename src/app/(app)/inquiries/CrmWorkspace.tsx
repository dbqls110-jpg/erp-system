"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CRM_STAGE_LABELS, crmAttention, hasUnansweredQuote, isCompletedEventLead, matchesCrmSearch, type CrmAttention, type CrmChangeKind } from "@/lib/crmPolicy";
import type { CrmAssignee, CrmLeadView } from "@/lib/crm";
import { cn } from "@/lib/utils";
import { CrmEditor, type CrmEditorState } from "./CrmEditor";
import { CrmHistory } from "./CrmHistory";

const sourceNames = { website: "홈페이지", phone: "전화", referral: "소개" };
const filters = { attention: "챙길 건", overdue: "기한 지남", unanswered: "신규 미응답", today: "오늘 연락", quote_waiting: "견적 회신 확인", quote_unanswered: "견적 후 미회신", after_event: "행사 후 재연락", unscheduled: "연락일 미정", all: "전체 영업" };
type Filter = keyof typeof filters;
const quickFilters = ["attention", "overdue", "today"] as const satisfies readonly Filter[];
const moreFilters = ["unanswered", "quote_waiting", "quote_unanswered", "after_event", "unscheduled", "all"] as const satisfies readonly Filter[];
const emptyCriteria: Partial<Record<Filter, string>> = {
  quote_unanswered: "가장 최근 견적 발송 이후 고객 회신이 기록되지 않은 견적 발송 단계만 표시합니다.",
  after_event: "수주한 건 중 연결된 프로젝트가 완료됐고, 기록된 행사일이 오늘보다 이전인 건만 표시합니다.",
};
const ranks: Record<CrmAttention, number> = { overdue: 0, today: 1, unanswered: 2, quote_waiting: 3, unscheduled: 4 };
const dateFmt = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", timeZone: "UTC" });
const columns = "lg:grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,.8fr)_minmax(0,.65fr)_minmax(0,1fr)_minmax(16rem,auto)] lg:items-center lg:gap-3";

function dateLabel(value: string) { return dateFmt.format(new Date(`${value}T00:00:00Z`)); }

export function CrmWorkspace({ items, viewerId, canEdit, canLink, today, initialLead, assignees = [], followThrough }: {
  items: CrmLeadView[]; viewerId: string; canEdit: boolean; canLink: boolean; today: string; initialLead?: string; assignees?: CrmAssignee[];
  followThrough?: { total: number; onTime: number } | null;
}) {
  const [filter, setFilter] = useState<Filter>(initialLead ? "all" : "attention");
  const [onlyMine, setOnlyMine] = useState(!initialLead);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const [editor, setEditor] = useState<CrmEditorState | null>(null);
  const [notice, setNotice] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [stage, setStage] = useState("");
  const [source, setSource] = useState("");
  const [assignee, setAssignee] = useState("");
  const needle = query.trim().normalize("NFKC").toLocaleLowerCase("ko-KR");
  const scoped = (needle
    ? items.filter(row => matchesCrmSearch(row, needle))
    : onlyMine && !assignee ? items.filter(row => row.ownerId === viewerId) : items)
    .filter(row => (!stage || row.stage === stage) && (!source || row.source === source) && (!assignee || row.ownerId === assignee))
    .map(row => ({ row, bucket: crmAttention(row, today), afterEvent: isCompletedEventLead(row.stage, row.linkedEvent, today) }));
  const owners = [...new Map(items.map(row => [row.ownerId, row.ownerName]))];
  const matches = ({ row, bucket, afterEvent }: typeof scoped[number], selected: Filter) => {
    if (selected === "all") return true;
    if (selected === "quote_unanswered") return hasUnansweredQuote(row);
    if (selected === "after_event") return afterEvent;
    if (selected === "attention") return bucket !== null;
    return bucket === selected;
  };
  const rows = scoped.filter(entry => needle || matches(entry, filter)).toSorted((a, b) =>
    Number(b.row.id === initialLead) - Number(a.row.id === initialLead)
    || (a.bucket === null ? 5 : ranks[a.bucket]) - (b.bucket === null ? 5 : ranks[b.bucket])
    || (a.row.nextContactOn ?? "").localeCompare(b.row.nextContactOn ?? ""));
  const filterOwner = owners.find(([id]) => id === assignee)?.[1] ?? (onlyMine && !needle ? "내 담당" : "전체 담당");
  const filterStage = Object.entries(CRM_STAGE_LABELS).find(([key]) => key === stage)?.[1];
  const filterSource = Object.entries(sourceNames).find(([key]) => key === source)?.[1];
  const hasExtraFilters = Boolean(needle || stage || source || assignee);
  function clearExtraFilters() {
    setStage(""); setSource(""); setAssignee(""); setQuery(""); setLimit(30);
  }
  function saved(message: string, created = false) {
    setNotice(message);
    setEditor(null);
    if (created) { setQuery(""); setFilter("all"); setOnlyMine(true); }
  }
  const openAction = (lead: CrmLeadView, action: CrmChangeKind, afterEvent = false) => setEditor({ kind: "change", action, lead, afterEvent, requestId: crypto.randomUUID() });
  const renderFilter = (value: Filter) => <Button key={value} type="button" variant="outline" aria-pressed={filter === value}
    className={cn("min-h-11 gap-1.5 whitespace-nowrap px-2.5 sm:px-3", filter === value && "border-primary/40 bg-accent text-accent-foreground")}
    onClick={() => { setFilter(value); setLimit(30); }}>{filters[value]}<span className="tabular-nums">{scoped.filter(entry => matches(entry, value)).length}</span></Button>;
  const ownerScope = <label className="flex items-center gap-2 text-sm"><span className="sr-only">담당자 범위</span>
    <select value={onlyMine ? "mine" : "all"} onChange={event => { setOnlyMine(event.target.value === "mine"); setLimit(30); }} className="min-h-11 rounded-lg border border-input bg-background px-2.5 text-foreground focus-visible:ring-2 focus-visible:ring-ring">
      <option value="mine">내 담당</option><option value="all">전체 담당</option>
    </select>
  </label>;
  return <section className="space-y-4" aria-labelledby="crm-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 id="crm-title" className="text-xl font-semibold tracking-tight sm:text-2xl">오늘 챙길 영업</h2>
        <p className="mt-1 text-sm text-muted-foreground">먼저 답변하거나 다시 연락할 건을 모았습니다.</p>
      </div>
      {canEdit && <Button type="button" className="min-h-11" onClick={() => setEditor({ kind: "create", requestId: crypto.randomUUID() })}><Plus aria-hidden="true" />전화·소개 등록</Button>}
    </div>
    <details className="rounded-lg border border-border px-3 py-2 text-sm">
      <summary className="w-fit cursor-pointer rounded-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
        내 담당 · 최근 30일 제때 연락 {followThrough?.total ? `${Math.round(followThrough.onTime / followThrough.total * 100)}% (${followThrough.onTime}/${followThrough.total}건)` : followThrough ? "· 집계 대상 없음" : "· 집계 확인 필요"}
      </summary>
      <p className="mt-1 text-xs text-muted-foreground">현재 담당 기준으로 지난 30일(한국시간, 오늘 제외)의 예정일을 봅니다. 예정일 전에 변경된 계획은 중복 집계하지 않고, 고객이 먼저 보낸 회신은 발신 실적으로 세지 않습니다.</p>
    </details>
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative w-full sm:w-72">
        <span className="sr-only">고객명·영업 건 검색</span><Search aria-hidden="true" className="absolute left-3 top-3.5 size-4 text-muted-foreground" />
        <Input type="search" value={query} maxLength={120} placeholder="고객·연락처·프로젝트 검색" className="min-h-11 pl-9" onChange={event => { setQuery(event.target.value); setLimit(30); }} />
      </label>
      {needle && <p role="status" className="text-sm text-muted-foreground">검색 결과 {rows.length}건</p>}
    </div>
    <details className="text-sm">
      <summary className="w-fit cursor-pointer rounded-sm py-2 text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">진행 상태·유입·담당 필터{(stage || source || assignee) && " · 적용 중"}</summary>
      <div className="mt-1 flex flex-wrap gap-2">
        <select aria-label="진행 상태" className="min-h-11 rounded-lg border border-input bg-background px-2" value={stage} onChange={event => { setStage(event.target.value); setFilter("all"); setLimit(30); }}><option value="">전체 상태</option>{Object.entries(CRM_STAGE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="유입 경로" className="min-h-11 rounded-lg border border-input bg-background px-2" value={source} onChange={event => { setSource(event.target.value); setLimit(30); }}><option value="">전체 유입</option>{Object.entries(sourceNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="특정 담당자" className="min-h-11 rounded-lg border border-input bg-background px-2" value={assignee} onChange={event => { setAssignee(event.target.value); setLimit(30); }}><option value="">지정 안 함</option>{owners.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        {(stage || source || assignee) && <Button type="button" variant="ghost" onClick={() => { setStage(""); setSource(""); setAssignee(""); setFilter("attention"); }}>필터 초기화</Button>}
      </div>
    </details>
    {!needle && <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="연락 분류">
        {quickFilters.map(renderFilter)}
        <div className="hidden flex-wrap gap-1.5 sm:flex">{moreFilters.map(renderFilter)}</div>
      </div>
      <div className="hidden sm:block">{ownerScope}</div>
      <details className="group w-full sm:hidden"><summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
        연락 분류 더 보기 <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
        {(!onlyMine || moreFilters.some(value => value === filter)) && <span className="text-foreground">· {filters[filter]}{!onlyMine && " · 전체 담당"}</span>}
      </summary><div className="flex flex-wrap items-center gap-1.5 pb-1">{moreFilters.map(renderFilter)}{ownerScope}</div></details>
    </div>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className={cn(columns, "hidden border-b border-border bg-muted/40 px-4 py-2.5 text-xs font-semibold text-muted-foreground")} aria-hidden="true">
        <span>고객 · 영업 건</span><span>담당 · 마지막 연락</span><span>진행 상태</span><span>다음 연락</span><span />
      </div>
      {rows.length ? <ul className="divide-y divide-border" aria-label="영업 목록">{rows.slice(0, limit).map(({ row, bucket, afterEvent }) => {
        const editable = canEdit && row.stage !== "closed" && row.stage !== "won";
        const linkAgain = canEdit && row.stage === "won" && canLink && !row.projectId;
        const assignable = assignees.some(person => person.id !== row.ownerId);
        return <li id={`crm-row-${row.id}`} key={row.id} className={cn(columns, "grid min-w-0 gap-2 px-4 py-3 scroll-mt-20", initialLead === row.id && "bg-accent/50")}>
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold">{row.title}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span className="break-all">{row.customerName || "고객명 미정"}</span><Badge variant="outline">{sourceNames[row.source]}</Badge></div>
          </div>
          <div className="min-w-0 text-sm"><span className="break-words">{row.ownerName}</span><span className="ml-2 text-xs text-muted-foreground md:ml-0 md:block">{row.lastContactOn ? `마지막 ${dateLabel(row.lastContactOn)}` : "연락 미기록"}</span></div>
          <div><Badge variant="secondary">{CRM_STAGE_LABELS[row.stage]}</Badge></div>
          <div className="min-w-0 text-sm">
            {row.projectId ? <Link href={`/projects/${row.projectId}`} className="break-words font-medium underline underline-offset-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{row.linkedProjectLabel || "연결된 프로젝트"}</Link>
              : row.stage === "won" || row.stage === "closed" ? <span className="text-muted-foreground">후속 연락 종료</span>
              : <span className={cn("font-medium tabular-nums", bucket === "overdue" && "text-destructive")}>{row.nextContactOn ? (bucket === "today" ? "오늘 연락" : bucket === "overdue" ? `${dateLabel(row.nextContactOn)} 기한 지남` : dateLabel(row.nextContactOn)) : bucket === "unanswered" ? "첫 답변 미기록" : bucket === "quote_waiting" ? "견적 회신 확인 필요" : "연락일 미정"}</span>}
            {row.lastNote && <p className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">{row.lastNote}</p>}
            {afterEvent && <p className={cn("mt-1 text-xs", row.afterEventContactOn && row.afterEventContactOn < today ? "text-destructive" : "text-muted-foreground")}>
              {row.afterEventContactOn ? `재연락 ${dateLabel(row.afterEventContactOn)}` : row.lastContactOn && row.linkedEvent?.eventDate && row.lastContactOn > row.linkedEvent.eventDate ? "행사 후 연락 기록 있음" : "재연락일 미정"}
            </p>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 lg:justify-end" role="group" aria-label="연락 기록">
            {editable && <>
              <Button type="button" variant="outline" className="min-h-11 px-2.5" onClick={() => openAction(row, "called")}>전화함</Button>
              <Button type="button" variant="outline" className="min-h-11 px-2.5" onClick={() => openAction(row, "quote_sent")}>견적 보냄</Button>
              <Button type="button" variant="outline" className="min-h-11 px-2.5" onClick={() => openAction(row, "schedule")}>다음 연락 잡기</Button>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button type="button" variant="ghost" className="min-h-11 px-2.5" />}>더보기</DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem className="min-h-11" onClick={() => openAction(row, "replied")}>답변함</DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11" onClick={() => openAction(row, "customer_reply")}>고객 회신 받음</DropdownMenuItem>
                  {assignable && <DropdownMenuItem className="min-h-11" onClick={() => openAction(row, "reassign")}>담당 변경</DropdownMenuItem>}
                  {canLink && <DropdownMenuItem className="min-h-11" onClick={() => openAction(row, "won")}>수주 · 기존 프로젝트 연결</DropdownMenuItem>}
                  <DropdownMenuItem className="min-h-11" onClick={() => openAction(row, "closed")}>영업 종료</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>}
            {afterEvent && canEdit && canLink && <>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => openAction(row, "schedule", true)}>재연락 잡기</Button>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => openAction(row, "called", true)}>재연락 기록</Button>
            </>}
            {linkAgain && <Button type="button" variant="outline" className="min-h-11" onClick={() => openAction(row, "won")}>프로젝트 다시 연결</Button>}
            <Button type="button" variant="ghost" className="min-h-11" aria-expanded={detailId === row.id} onClick={() => setDetailId(value => value === row.id ? null : row.id)}>연락 상세</Button>
          </div>
          {detailId === row.id && <CrmHistory key={`${row.id}:${row.version}`} lead={row} close={() => setDetailId(null)} />}
        </li>;
      })}</ul> : <div className="space-y-3 px-4 py-5 text-sm">
        <div role="status" className="space-y-1">
          <p className="font-medium">{needle ? "검색 결과가 0건입니다." : `${filters[filter]} 대상이 0건입니다.`}</p>
          {!needle && emptyCriteria[filter] && <p className="leading-relaxed text-muted-foreground">{emptyCriteria[filter]}</p>}
          <ul aria-label="현재 적용된 필터" className="flex flex-wrap gap-x-3 gap-y-1 leading-relaxed text-muted-foreground">
            {!needle && <li>분류: {filters[filter]}</li>}
            <li>담당: {filterOwner}</li>
            {filterStage && <li>단계: {filterStage}</li>}
            {filterSource && <li>유입: {filterSource}</li>}
            {needle && <li className="min-w-0 break-all">검색어: {query.trim()}</li>}
          </ul>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasExtraFilters && <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={clearExtraFilters}>추가 필터 해제</Button>}
          {!needle && !assignee && onlyMine && <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => { setOnlyMine(false); setLimit(30); }}>전체 담당 보기</Button>}
          {!needle && <Link href="/inquiries?view=customer" className="inline-flex min-h-11 items-center rounded-sm px-1 text-muted-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring">고객 문의 보기</Link>}
        </div>
      </div>}
      {rows.length > limit && <div className="border-t px-4 py-2"><Button type="button" variant="ghost" onClick={() => setLimit(limit + 30)}>다음 영업 건 더 보기</Button></div>}
    </div>
    {editor && <CrmEditor key={editor.requestId} state={editor} today={today} assignees={assignees} onClose={() => setEditor(null)} onSave={saved} />}
  </section>;
}
