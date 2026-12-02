"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { changeCrmLeadAction, registerCrmLeadAction, searchCrmProjectsAction } from "@/app/actions/crm";
import type { CrmAssignee, CrmLeadView } from "@/lib/crm";
import type { CrmChangeKind } from "@/lib/crmPolicy";
import { formatRecordNumber } from "@/lib/recordNumber";

export type CrmEditorState = { kind: "create"; requestId: string } | { kind: "change"; requestId: string; lead: CrmLeadView; action: CrmChangeKind; afterEvent?: boolean };
type ProjectOption = Extract<Awaited<ReturnType<typeof searchCrmProjectsAction>>, { ok: true }>["items"][number];
const control = "min-h-11 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring";
const actionLabel = { quote_sent: "견적 보냄", called: "전화함", replied: "답변함", customer_reply: "고객 회신 받음", schedule: "다음 연락 잡기",
  won: "수주 · 기존 프로젝트 연결", closed: "영업 종료", reassign: "담당 변경" } satisfies Record<CrmChangeKind, string>;

export function CrmEditor({ state, today, assignees, onClose, onSave }: {
  state: CrmEditorState; today: string; assignees: readonly CrmAssignee[]; onClose: () => void; onSave: (message: string, created?: boolean) => void;
}) {
  const lead = state.kind === "change" ? state.lead : null;
  const kind = state.kind === "change" ? state.action : null;
  const afterEvent = state.kind === "change" && state.afterEvent === true;
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<ProjectOption[] | null>(null);
  const [projectId, setProjectId] = useState("");
  const [pending, start] = useTransition();
  const [searching, startSearch] = useTransition();
  const showsDate = kind === "quote_sent" || kind === "called" || kind === "replied" || kind === "customer_reply";
  function search() {
    setProjectId("");
    setOptions(null);
    setError("");
    startSearch(async () => {
      try {
        const result = await searchCrmProjectsAction(query);
        if (result.ok) setOptions(result.items);
        else setError(result.message);
      } catch { setError("프로젝트를 불러오지 못했습니다. 다시 검색해 주세요."); }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const read = (key: string) => String(form.get(key) ?? "");
    setError("");
    start(async () => {
      try {
        const result = !lead
          ? await registerCrmLeadAction({ kind: "manual", requestId: state.requestId, channel: read("channel"), title: read("title"), customerName: read("customerName"), phone: read("phone"), email: read("email") })
          : await changeCrmLeadAction({ kind, requestId: state.requestId, leadId: lead.id, version: lead.version, afterEvent, happenedOn: read("happenedOn"), nextContactOn: read("nextContactOn"), projectId, ownerId: read("ownerId"), note: read("note") });
        if (!result.ok) { setError(result.message); return; }
        onSave(!lead ? "영업 건을 등록했습니다." : kind === "won" ? "수주를 기록하고 기존 프로젝트에 연결했습니다." : kind === "reassign" ? "담당자를 변경했습니다. 다음 연락일은 그대로입니다." : "영업 기록을 저장했습니다.", !lead);
      } catch { setError("저장 결과를 확인할 수 없습니다. 같은 내용으로 다시 시도해 주세요."); }
    });
  }

  return <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain sm:max-w-lg">
      <DialogHeader><DialogTitle>{afterEvent ? kind === "schedule" ? "행사 후 재연락 잡기" : "행사 후 재연락 기록" : kind ? actionLabel[kind] : "전화·소개 등록"}</DialogTitle>
        <DialogDescription>{lead?.title ?? "전화나 소개로 들어온 영업 건을 직접 등록합니다."}</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={submit}>
        <fieldset className="min-w-0 space-y-3" disabled={pending}>
          {!lead ? <>
            <div className="space-y-1.5"><Label htmlFor="crm-channel">유입 경로</Label><select className={control} id="crm-channel" name="channel"><option value="phone">전화</option><option value="referral">소개</option></select></div>
            <div className="space-y-1.5"><Label htmlFor="crm-title-input">영업 건 이름 *</Label><Input id="crm-title-input" name="title" maxLength={160} required placeholder="예: 겨울 브랜드 행사…" /></div>
            <div className="space-y-1.5"><Label htmlFor="crm-customer">고객명</Label><Input id="crm-customer" name="customerName" maxLength={120} /></div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5"><Label htmlFor="crm-phone">연락처</Label><Input id="crm-phone" type="tel" name="phone" maxLength={40} /></div>
              <div className="min-w-0 space-y-1.5"><Label htmlFor="crm-email">이메일</Label><Input id="crm-email" type="email" name="email" maxLength={254} /></div>
            </div>
          </> : <>
            {(lead.phone || lead.email) && <p className="break-all text-xs text-muted-foreground">{[lead.phone, lead.email].filter(Boolean).join(" · ")}</p>}
            {kind === "reassign" ? <div className="space-y-1.5">
              <Label htmlFor="crm-new-assignee">새 담당자 *</Label>
              <select id="crm-new-assignee" name="ownerId" className={control} required defaultValue="">
                <option value="">선택해 주세요</option>{assignees.filter(person => person.id !== lead.ownerId).map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
              </select>
              <p className="text-sm text-muted-foreground">다음 연락일은 유지되고, 새 담당자의 오늘 할 일에 표시됩니다.</p>
            </div> : kind === "won" ? <>
              <div className="space-y-1.5"><Label htmlFor="crm-project-query">기존 프로젝트 검색</Label><div className="flex gap-2"><Input className="min-w-0" id="crm-project-query" value={query} onChange={event => { setQuery(event.target.value); setOptions(null); setProjectId(""); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); if (!searching) search(); } }} disabled={searching} maxLength={80} placeholder="프로젝트 이름 또는 PJ 번호" />
                <Button type="button" variant="outline" onClick={search} disabled={searching}>{searching ? "검색 중…" : "검색"}</Button></div></div>
              {options?.length ? <div className="space-y-1.5"><Label htmlFor="crm-project-id">연결할 프로젝트 *</Label><select className={control} id="crm-project-id" value={projectId} onChange={event => setProjectId(event.target.value)} required>
                <option value="">선택해 주세요</option>{options.map(project => <option key={project.id} value={project.id}>{[project.recordNumber ? formatRecordNumber("project", project.recordNumber.number) : "", project.name, project.company, project.eventDate || project.deadline].filter(Boolean).join(" · ")}</option>)}</select></div>
                : <p className="text-xs text-muted-foreground" role="status">{options ? "일치하는 프로젝트가 없습니다." : "검색어를 비우고 검색하면 최근 프로젝트를 보여줍니다."}</p>}
              <p className="text-xs text-muted-foreground">기존 프로젝트에만 연결합니다. 금액과 마감일은 변경하지 않습니다.</p>
            </> : kind === "closed" ? <p className="text-sm">종료를 저장하면 이 건이 후속 연락 목록에서 빠집니다.</p> : <div className="grid gap-2 sm:grid-cols-2">
              {showsDate && <div className="min-w-0 space-y-1.5"><Label htmlFor="crm-happened">{kind === "quote_sent" ? "견적 보낸 날" : kind === "customer_reply" ? "고객 회신 받은 날" : "실제 연락일"} *</Label><Input className="w-full" id="crm-happened" type="date" name="happenedOn" defaultValue={today} max={today} required /></div>}
              <div className="min-w-0 space-y-1.5"><Label htmlFor="crm-next-date">{afterEvent ? "재연락일" : "다음 연락일"}</Label><Input className="w-full" id="crm-next-date" type="date" name="nextContactOn" min={afterEvent ? today : undefined} defaultValue={afterEvent ? showsDate ? "" : lead.afterEventContactOn ?? "" : lead.nextContactOn ?? ""} aria-describedby="crm-next-help" />
                <p id="crm-next-help" className="text-xs text-muted-foreground">비우면 연락일 미정으로 남습니다.</p></div>
            </div>}
            <div className="space-y-1.5"><Label htmlFor="crm-note">연락 메모</Label><Textarea id="crm-note" rows={2} name="note" maxLength={1200} placeholder="예: 견적 검토 결과 확인…" /></div>
          </>}
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button type="button" variant="outline" disabled={pending} onClick={onClose}>취소</Button>
          <Button type="submit" disabled={pending || (kind === "won" && !projectId)}>{pending ? "저장 중…" : !lead ? "영업 건 등록" : kind === "won" ? "수주 기록 및 연결" : kind === "closed" ? "영업 종료 저장" : kind === "reassign" ? "담당 변경 저장" : "연락 기록 저장"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
