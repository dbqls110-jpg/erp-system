"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { changeCrmLeadAction } from "@/app/actions/crm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { crmLeadHref, type CrmTaskRow } from "@/lib/crmPolicy";

export function TodayCrmRow({ task, canEdit, today, planning = false }: { task: CrmTaskRow; canEdit: boolean; today: string; planning?: boolean }) {
  const [requestId, setRequestId] = useState("");
  const [kind, setKind] = useState("schedule");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const scheduling = kind === "schedule";
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    setError("");
    start(async () => {
      try {
        const result = await changeCrmLeadAction({ kind, requestId, leadId: task.id, version: task.version, afterEvent: task.afterEvent,
          happenedOn: data.get("happenedOn"), nextContactOn: data.get("nextContactOn"), note: data.get("note") });
        if (!result.ok) { setError(result.message); return; }
        setRequestId("");
        toast.success(scheduling ? "다음 연락일을 저장했습니다." : "연락을 기록했습니다.");
      } catch { setError("저장 결과를 확인하지 못했습니다. 같은 내용으로 다시 시도해 주세요."); }
    });
  }
  return <li className="space-y-2 px-4 py-2">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <div className="min-w-0 py-1 text-sm">
        <Link href={crmLeadHref(task.id)} className="break-words font-medium underline-offset-4 hover:underline">{task.title}</Link>
        <p className="mt-0.5 text-xs text-muted-foreground">{task.label}{task.nextContactOn && ` · ${task.nextContactOn}`}</p>
      </div>
      {canEdit && !requestId && <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => {
        setKind(planning ? "schedule" : "called"); setError(""); setRequestId(crypto.randomUUID());
      }}>{planning ? "연락일 잡기" : "연락 처리"}</Button>}
    </div>
    {requestId && <form onSubmit={save} aria-label={`${task.title} 연락 처리`} className="rounded-lg bg-muted/40 p-3">
      <fieldset disabled={pending} className="flex min-w-0 flex-wrap items-end gap-2 text-xs">
        {!planning && <label className="grid gap-1">처리 방식
          <select className="h-10 rounded-lg border border-input bg-background px-2 text-sm" value={kind} onChange={event => setKind(event.target.value)}>
            <option value="called">전화함</option><option value="replied">답변함</option>
            {!task.afterEvent && <option value="customer_reply">고객 회신 받음</option>}
            <option value="schedule">다음 연락일 지정</option>
          </select></label>}
        {!scheduling && <label className="grid gap-1">실제 연락일<Input name="happenedOn" type="date" required max={today} defaultValue={today} /></label>}
        <label className="grid gap-1">다음 연락일<Input key={kind} name="nextContactOn" type="date" required={scheduling} min={scheduling ? today : undefined}
          defaultValue={scheduling && task.nextContactOn && task.nextContactOn >= today ? task.nextContactOn : ""} /></label>
        <label className="grid min-w-32 flex-1 gap-1">연락 메모<Input name="note" maxLength={1200} /></label>
        <Button type="submit">{pending ? "저장 중…" : "저장"}</Button>
        <Button type="button" variant="ghost" onClick={() => setRequestId("")}>취소</Button>
      </fieldset>
      {error && <p className="mt-2 text-sm text-destructive" role="alert">{error}</p>}
    </form>}
  </li>;
}
