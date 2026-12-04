"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, Plus, Search, SlidersHorizontal, BarChart2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { RecordNumber } from "@/components/ui/record-number";
import { parseRecordNumber } from "@/lib/recordNumber";
import { Progress } from "@/components/ui/progress";
import { TaskEditor, type TaskEditorState } from "@/components/projects/TaskEditor";
import { ProjectCompletionButton } from "@/components/projects/ProjectCompletionButton";
import { ProjectTaskBoard } from "@/components/projects/ProjectTaskBoard";
import { ProjectDeleteButton } from "./ProjectDeleteButton";
import { getDisplayedProjectProgress } from "@/lib/projectProgress";
import { projectFiltersHref, type ProjectListFilters, type ProjectWorkspaceView } from "@/lib/projectFilters";
import { canRecheckTaskTomorrow, countProjectBackfill, defaultTaskAssignee, nextProjectTask, scopedProjectBackfill, taskAttention, taskAttentionLabel, todayProjectTasks, todayTaskGroup, todayTaskLabel, TODAY_TASK_GROUPS, type ProjectTask, type TaskPerson, type TaskProject } from "@/lib/projectTaskPolicy";
import { completeProjectTaskAction, recheckProjectTaskTomorrowAction } from "@/app/actions/projectTask";
import { useVisiblePolling } from "@/lib/useVisiblePolling";
import { cn } from "@/lib/utils";
import { sortProjects, PROJECT_SORT_LABELS } from "@/lib/projectSort";
import { isProjectSort, PROJECT_SEARCH_LIMIT, useProjectDisplay } from "@/lib/projectDisplayPreferences";
import type { CrmTaskRow } from "@/lib/crmPolicy";
import { TodayCrmRow } from "@/components/projects/TodayCrmRow";
import { TodayMissingScope } from "@/components/projects/TodayBackfill";
import { backfillTotal, BackfillReasonSummary } from "@/components/projects/BackfillReasonSummary";

export type WorkspaceProject = {
  recordNumber: number | null;
  id: string; name: string; status: string; progress: number; company: string | null; client: string | null;
  deadline: string | null; assignee: string | null; workScope: string | null; eventDate: string | null; workspaceVersion: number; tasks: ProjectTask[];
};
export type AttentionTask = ProjectTask & { projectName: string; projectStatus: string; projectAssignee?: string | null };
const statusLabels: Record<string, string> = { active: "진행 중", completed: "완료", on_hold: "보류", all: "전체" };
const filterSelect = "h-11 min-w-0 rounded-lg border border-input bg-background px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10 sm:px-3";

export function ProjectWorkspace({ projects, attentionTasks, people, viewerId, today, canEdit, isAdmin, filters, filterControls, createControl, view = "projects", salesTasks = [], salesNeedsPlan = [], canEditSales = false, salesUnavailable = false }: {
  projects: WorkspaceProject[]; attentionTasks: AttentionTask[]; people: TaskPerson[]; viewerId: string; today: string;
  canEdit: boolean; isAdmin: boolean; filters: ProjectListFilters; filterControls: ReactNode; createControl: ReactNode; view?: ProjectWorkspaceView;
  salesTasks?: readonly CrmTaskRow[]; salesNeedsPlan?: readonly CrmTaskRow[]; canEditSales?: boolean; salesUnavailable?: boolean;
}) {
  const router = useRouter();
  const { query, sort, update: updateDisplay } = useProjectDisplay(viewerId);
  const [scope, setScope] = useState("mine");
  const [editor, setEditor] = useState<TaskEditorState>({ kind: "closed" });
  const [pending, startTransition] = useTransition();
  useVisiblePolling(() => { if (editor.kind === "closed" && !pending) router.refresh(); }, 60_000, { immediate: false });
  const focused = todayProjectTasks(attentionTasks, today, scope === "mine" ? viewerId : null);
  const focusedIds = new Set(focused.map(task => task.id));
  const backfills = view === "today" ? projects.flatMap(project => {
    const { scopeMissing, unassigned } = scopedProjectBackfill(project, project.tasks, today, {
      projectOwnerId: defaultTaskAssignee(people, project.assignee), viewerId, showAll: scope === "all",
    });
    const remainingUnassigned = unassigned.filter(task => !focusedIds.has(task.id));
    return scopeMissing || remainingUnassigned.length ? [{ project, scopeMissing, unassigned: remainingUnassigned }] : [];
  }) : [];
  const backfillReasons = { ...countProjectBackfill(backfills), nextContactMissing: salesNeedsPlan.length };
  const backfillCount = backfillTotal(backfillReasons);
  const actionableCount = focused.length + salesTasks.length;
  const projectMap = new Map<string, TaskProject>(projects.map(p => [p.id, { id: p.id, name: p.name, status: p.status, assignee: p.assignee }]));
  for (const task of attentionTasks) if (!projectMap.has(task.projectId)) projectMap.set(task.projectId, { id: task.projectId, name: task.projectName, status: task.projectStatus, assignee: task.projectAssignee });
  const options = [...projectMap.values()];
  const normalizedQuery = query.trim().toLocaleLowerCase("ko");
  const number = parseRecordNumber("project", normalizedQuery);
  const visibleProjects = sortProjects(projects.filter(p => (number !== null && p.recordNumber === number) || `${p.name} ${p.company ?? ""} ${p.client ?? ""}`.toLocaleLowerCase("ko").includes(normalizedQuery)), sort);
  function create(projectId = "") { setEditor({ kind: "create", projectId, requestId: crypto.randomUUID() }); }
  function edit(task: ProjectTask) { if (canEdit) setEditor({ kind: "edit", task }); }
  function complete(task: ProjectTask) {
    if (!canEdit || pending) return;
    startTransition(async () => {
      try {
        const result = await completeProjectTaskAction({ id: task.id, projectId: task.projectId, done: true, version: task.version });
        if (!result.ok) { toast.error(result.message); router.refresh(); return; }
        toast.success("업무를 완료했습니다. 프로젝트·지급 기록은 유지됩니다.");
      } catch { toast.error("저장 상태를 확인하지 못했습니다. 새로고침 후 다시 확인해 주세요."); }
    });
  }
  function recheck(task: ProjectTask) {
    if (!canEdit || pending || !canRecheckTaskTomorrow(task, today)) return;
    startTransition(async () => {
      try {
        const result = await recheckProjectTaskTomorrowAction({ id: task.id, projectId: task.projectId, version: task.version });
        if (!result.ok) { toast.error(result.message); router.refresh(); return; }
        toast.success("확인일을 내일로 옮겼습니다. 실제 마감일은 그대로입니다.");
      } catch { toast.error("저장 상태를 확인하지 못했습니다. 새로고침 후 다시 확인해 주세요."); }
    });
  }
  return <div className="space-y-9 pb-4">
    <nav aria-label="프로젝트 보기" className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
      {([["projects", "프로젝트"], ["today", "오늘 할 일"], ["kanban", "칸반"]] as const).map(([value, label]) => <Button key={value} variant={view === value ? "default" : "ghost"} aria-pressed={view === value} onClick={() => router.push(projectFiltersHref(filters, value), { scroll: false })}>{label}</Button>)}
    </nav>
    {view === "today" && <section aria-labelledby="today-tasks-title" className="space-y-4" aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="today-tasks-title" className="text-xl font-semibold tracking-tight sm:text-2xl">오늘 챙길 일</h2>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm tabular-nums">
            <span className="font-medium">오늘 처리 {actionableCount}건</span>
            {backfillCount > 0 && <a href="#today-backfill" className="rounded-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">보완 필요 {backfillCount}건</a>}
            <BackfillReasonSummary counts={backfillReasons} />
          </div>
        </div>
        <div className="flex gap-2">
          <label className="sr-only" htmlFor="task-scope">오늘 할 일 범위</label>
          <select id="task-scope" value={scope} onChange={e => setScope(e.target.value)} className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"><option value="mine">내 업무</option><option value="all">전체 직원</option></select>
          {canEdit && <Button onClick={() => create()} disabled={!options.length} className="gap-1.5 bg-deep-violet text-white hover:bg-rich-plum"><Plus size={16} /> 할 일 추가</Button>}
        </div>
      </div>
      {salesUnavailable && <p role="status" className="text-sm text-muted-foreground">영업 연락을 불러오지 못했습니다. 문의의 영업 관리에서 다시 확인해 주세요.</p>}
      {salesTasks.length > 0 && <section aria-labelledby="sales-followups-title" className="rounded-xl border border-border">
        <h3 id="sales-followups-title" className="border-b border-border px-4 py-2.5 text-base font-semibold">내 영업 후속 연락 <span className="ml-1 text-sm tabular-nums text-muted-foreground">{salesTasks.length}</span></h3>
        <ul className="divide-y divide-border">{salesTasks.map(task => <TodayCrmRow key={`${task.id}:${task.version}`} task={task} canEdit={canEditSales} today={today} />)}</ul>
      </section>}
      {focused.length ? TODAY_TASK_GROUPS.map(group => {
        const tasks = focused.filter(task => todayTaskGroup(task, today) === group.id);
        if (!tasks.length) return null;
        return <section key={group.id} aria-labelledby={`today-group-${group.id}`} className="rounded-xl border border-border">
          <h3 id={`today-group-${group.id}`} className="flex items-center gap-2 border-b border-border px-4 py-2.5 text-base font-semibold sm:px-5">{group.label} <span className="rounded-md bg-muted px-1.5 text-sm tabular-nums text-muted-foreground">{tasks.length}</span></h3>
          <ul className="divide-y divide-border">{tasks.map(task => (
            <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 sm:flex-nowrap sm:px-5">
              <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md">
                <input type="checkbox" checked={false} onChange={() => complete(task)} disabled={!canEdit || pending} aria-label={`${task.content} 업무 완료`} className="size-5 accent-deep-violet focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring" />
              </label>
              <button type="button" onClick={() => edit(task)} disabled={!canEdit || pending} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default">
                <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold leading-relaxed sm:text-base">{task.content}</span><span className="block break-words text-sm leading-relaxed text-muted-foreground">{task.projectName} · {task.assigneeName ?? "담당자 없음"}</span>
                  {(task.taskStatus === "waiting" || todayTaskLabel(task, today) === "확인 지남") && <span className="mt-0.5 block break-words text-xs text-muted-foreground">{[
                    todayTaskLabel(task, today) === "확인 지남" ? "확인 지남" : "",
                    task.taskStatus === "waiting" ? task.waitingOn ? `${task.waitingOn} 답변 대기` : "회신 대기" : "",
                  ].filter(Boolean).join(" · ")}</span>}
                </span>
                {canEdit && <ChevronRight size={17} aria-hidden="true" className="shrink-0 text-muted-foreground" />}
              </button>
              {canEdit && canRecheckTaskTomorrow(task, today) && <div className="flex w-full justify-end sm:w-auto">
                <Button variant="outline" disabled={pending} className="min-h-11 shrink-0" onClick={() => recheck(task)}>내일 다시 확인</Button>
              </div>}
            </li>
          ))}</ul>
        </section>;
      }) : actionableCount === 0 && !salesUnavailable && <div className="rounded-xl border border-border px-5 py-4"><p className="text-sm font-medium">오늘 바로 처리할 일이 없습니다.</p>{backfillCount === 0 && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">담당자와 마감일 또는 확인일을 지정하면 이곳에 모입니다. 날짜 미정 업무는 프로젝트·칸반에서 확인하세요.</p>}</div>}
      {backfillCount > 0 && <section aria-labelledby="today-backfill" className="rounded-xl border border-border">
        <div className="border-b border-border px-4 py-3">
          <h3 id="today-backfill" className="scroll-mt-20 text-base font-semibold">보완 필요 <span className="ml-1 tabular-nums text-muted-foreground">{backfillCount}건</span></h3>
          <p className="mt-0.5 text-xs text-muted-foreground">기록을 채우면 목록에서 빠집니다. 임박한 행사의 공용 미배정 업무는 내 업무에서도 보입니다.</p>
        </div>
        <ul className="divide-y divide-border">
          {salesNeedsPlan.map(task => <TodayCrmRow key={`lead:${task.id}:${task.version}`} task={task} planning canEdit={canEditSales} today={today} />)}
          {backfills.flatMap(({ project, scopeMissing, unassigned }) => [
            ...(scopeMissing ? [<TodayMissingScope key={`scope:${project.id}:${project.workspaceVersion}`} project={project} canEdit={canEdit} />] : []),
            ...unassigned.map(task => <li key={`assign:${task.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
              <div className="min-w-0 py-1 text-sm"><p className="break-words font-medium">{task.content}</p>
                <Link href={`/projects/${project.id}`} className="break-words text-xs text-muted-foreground hover:underline">{project.name} · 담당자 미지정</Link></div>
              {canEdit && <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => edit(task)}>담당자 지정</Button>}
            </li>),
          ])}
        </ul>
      </section>}
    </section>}
    {view !== "today" && <section aria-labelledby="project-list-title" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h2 id="project-list-title" className="text-xl font-semibold tracking-tight sm:text-2xl">프로젝트</h2>
          <p className="hidden text-sm leading-relaxed text-muted-foreground sm:block">프로젝트를 열면 견적서·파일·매출매입을 확인할 수 있습니다.</p>
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <label className="relative min-w-40 flex-1 sm:w-52"><Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><span className="sr-only">프로젝트 검색</span><input type="search" value={query} maxLength={PROJECT_SEARCH_LIMIT} onChange={e => updateDisplay({ query: e.target.value })} onKeyDown={e => { if (e.key === "Escape" && query) { e.preventDefault(); updateDisplay({ query: "" }); } }} placeholder="프로젝트명 또는 고유번호" className="h-11 w-full rounded-lg border border-input bg-background pl-9 pr-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-10" /></label>
          {createControl}
        </div>
      </div>
      <details className="group rounded-lg border border-border">
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
          <SlidersHorizontal size={15} aria-hidden="true" /> 필터·정렬
          <span className="min-w-0 text-xs font-normal text-muted-foreground">{statusLabels[filters.status]} · {PROJECT_SORT_LABELS[sort]}{filters.company !== "all" || filters.period.kind !== "all" ? " · 기간·회사 조건 적용" : ""}</span>
          <ChevronDown size={15} aria-hidden="true" className="ml-auto shrink-0 group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t border-border p-3">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-3">
            <label className="grid min-w-0 gap-1.5 text-xs font-medium">프로젝트 상태<select value={filters.status} onChange={e => {
              const value = e.target.value;
              if (value === "active" || value === "completed" || value === "on_hold" || value === "all") router.push(projectFiltersHref({ ...filters, status: value }, view), { scroll: false });
            }} className={filterSelect}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label className="grid min-w-0 gap-1.5 text-xs font-medium">정렬<select value={sort} onChange={e => { const value = e.target.value; if (isProjectSort(value)) updateDisplay({ sort: value }); }} className={filterSelect}>{Object.entries(PROJECT_SORT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
          {filterControls}
          <Link href="/projects/stats" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground underline underline-offset-4"><BarChart2 size={15} aria-hidden="true" /> 프로젝트 통계</Link>
        </div>
      </details>
      <p role="status" className="text-sm text-muted-foreground">조회 결과 {visibleProjects.length}개</p>
      {view === "kanban" && <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">프로젝트 상세와 같은 할 일입니다. 날짜 미정 업무도 표시합니다.</p>{canEdit && <Button variant="outline" onClick={() => create()} disabled={!options.length}><Plus size={16} /> 할 일 추가</Button>}</div><ProjectTaskBoard tasks={visibleProjects.flatMap(project => project.tasks.map(task => ({ ...task, projectName: project.name })))} today={today} canEdit={canEdit} onEdit={edit} /></div>}
      {view === "projects" && (visibleProjects.length ? <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{visibleProjects.map(project => {
        const next = nextProjectTask(project.tasks), progress = getDisplayedProjectProgress(project.status, project.progress);
        const allDone = project.tasks.length > 0 && project.tasks.every(t => t.isDone);
        const unassigned = project.tasks.filter(task => !task.isDone && !task.assigneeId);
        return <article key={project.id} className="flex min-w-0 flex-col rounded-xl border border-border p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2"><h3 className="min-w-0 text-base font-semibold leading-relaxed"><Link href={`/projects/${project.id}`} className="break-words text-rich-plum underline-offset-4 hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring dark:text-violet-200">{project.name}</Link> <RecordNumber kind="project" value={project.recordNumber} /></h3><div className="flex shrink-0 items-center gap-1"><span className="rounded-md border border-border px-1.5 py-0.5 text-xs text-muted-foreground">{statusLabels[project.status] ?? "확인 필요"}</span>{isAdmin && <ProjectDeleteButton id={project.id} name={project.name} />}</div></div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{project.company ?? "회사 미배정"}{project.assignee ? ` · ${project.assignee}` : ""}</p>
          {project.client && <p className="mt-1 truncate text-xs text-muted-foreground">{project.client}</p>}
          {project.status !== "completed" && (!project.workScope?.trim() || !project.tasks.some(task => !task.id.startsWith("reminder-"))) && <Link href={`/projects/${project.id}#project-scope`} className="mt-2 text-sm font-medium text-destructive underline-offset-4 hover:underline">● 과업 미등록 · 업무 범위와 할 일 등록</Link>}
          <div className="mb-4 mt-4 flex items-center gap-3"><Progress value={progress} aria-label={`${project.name} 진행률`} className="flex-1 [&_[data-slot=progress-indicator]]:bg-deep-violet" /><span className="text-xs tabular-nums text-muted-foreground">{progress}%</span></div>
          <div className="mt-auto border-t border-border pt-3">{next ? <div className="space-y-1.5"><button type="button" onClick={() => edit(next)} disabled={!canEdit} className="w-full rounded text-left text-sm leading-relaxed hover:text-rich-plum focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default"><span className="mr-2 text-muted-foreground">다음 할 일</span><span className="font-medium">{next.content}</span></button><div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className={next.assigneeId ? "text-muted-foreground" : "font-medium text-amber-800 dark:text-amber-200"}>{next.assigneeId ? next.assigneeName ?? "담당자 이름 미등록" : "담당자 없음"}</span><span className={cn("text-muted-foreground", (taskAttention(next)?.date ?? today) < today && "font-medium text-destructive")}>{taskAttentionLabel(next, today)}</span></div></div>
            : allDone || project.status === "completed" ? <p className="text-sm text-muted-foreground">등록한 할 일 완료</p>
            : canEdit ? <button type="button" onClick={() => create(project.id)} className="rounded text-sm font-medium text-amber-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring dark:text-amber-200">다음 할 일 등록</button>
            : <p className="text-sm text-muted-foreground">다음 할 일이 없습니다.</p>}
            {next?.assigneeId && unassigned[0] && <button type="button" disabled={!canEdit} onClick={() => edit(unassigned[0])} className="mt-2 rounded text-left text-xs font-medium text-amber-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default dark:text-amber-200">담당자 없는 업무 {unassigned.length}개</button>}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{project.deadline ? `마감 ${project.deadline}` : "마감일 미정"}</span>{canEdit && <ProjectCompletionButton projectId={project.id} name={project.name} status={project.status} />}</div>
        </article>;
      })}</div> : <p className="rounded-xl border border-border px-5 py-10 text-sm text-muted-foreground">선택한 조건에 맞는 프로젝트가 없습니다. 검색어나 필터를 변경해 주세요.</p>)}
    </section>}
    {editor.kind !== "closed" && <TaskEditor key={editor.kind === "create" ? editor.requestId : `${editor.task.id}-${editor.task.version}`} state={editor} projects={options} people={people} onClose={() => setEditor({ kind: "closed" })} />}
  </div>;
}
