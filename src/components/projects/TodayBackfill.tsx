"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { saveMissingProjectScopeAction } from "@/app/actions/projectTask";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function TodayMissingScope({ project, canEdit }: { project: { id: string; name: string; workspaceVersion: number }; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const scope = new FormData(event.currentTarget).get("scope");
    setError("");
    start(async () => {
      try {
        const result = await saveMissingProjectScopeAction(project.id, scope, project.workspaceVersion);
        if (!result.ok) { setError(result.message); return; }
        setEditing(false);
        toast.success("업무 범위를 저장했습니다.");
      } catch { setError("저장을 확인하지 못했습니다. 프로젝트를 새로고침해 주세요."); }
    });
  }
  return <li className="px-4 py-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 py-1 text-sm"><Link className="break-words font-medium hover:underline" href={`/projects/${project.id}#project-scope`}>{project.name}</Link>
        <p className="text-xs text-muted-foreground">업무 범위 미등록</p></div>
      {canEdit && !editing && <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => { setError(""); setEditing(true); }}>범위 입력</Button>}
    </div>
    {editing && <form className="mt-2 space-y-2 rounded-lg bg-muted/40 p-3" aria-label={`${project.name} 업무 범위 입력`} onSubmit={save}>
      <label className="grid gap-1 text-sm">업무 범위<Textarea name="scope" rows={2} maxLength={1000} required disabled={pending} /></label>
      <div className="flex gap-2"><Button type="submit" disabled={pending}>{pending ? "저장 중…" : "저장"}</Button><Button type="button" variant="ghost" disabled={pending} onClick={() => setEditing(false)}>취소</Button></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>}
  </li>;
}
