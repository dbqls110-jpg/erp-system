import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { todayTaskGroup, todayTaskLabel, type ProjectTask } from "@/lib/projectTaskPolicy";
import { crmLeadHref, type CrmTaskRow } from "@/lib/crmPolicy";
import { cn } from "@/lib/utils";
import { backfillTotal, BackfillReasonSummary, type BackfillReasonCounts } from "./BackfillReasonSummary";

export function DashboardTodayTasks({ tasks, today, sales = [], backfill, backfillUnavailable = false, showProjects = true, salesUnavailable = false }: {
  tasks: readonly (ProjectTask & { projectName: string })[];
  today: string;
  sales?: readonly Pick<CrmTaskRow, "id" | "title" | "nextContactOn" | "label">[];
  backfill?: BackfillReasonCounts;
  backfillUnavailable?: boolean;
  showProjects?: boolean;
  salesUnavailable?: boolean;
}) {
  const backfillCount = backfill ? backfillTotal(backfill) : 0;
  const rows = [
    ...tasks.map(task => {
      const group = todayTaskGroup(task, today);
      return { key: `project:${task.id}`, href: `/projects/${task.projectId}#task-${task.id}`, title: task.content, context: task.projectName,
        date: (group === "check" ? task.nextCheckDate : task.dueDate) ?? "", label: todayTaskLabel(task, today), overdue: group === "overdue",
        priority: group === "overdue" ? 0 : group === "due" ? 1 : 2 };
    }),
    ...sales.map(item => {
      const overdue = item.nextContactOn !== null && item.nextContactOn < today;
      return { key: `crm:${item.id}`, href: crmLeadHref(item.id), title: item.title, context: "영업 후속",
        date: item.nextContactOn ?? today, label: overdue && item.label === "행사 후 재연락" ? "행사 후 재연락 지남" : item.label, overdue, priority: overdue ? 0 : 2 };
    }),
  ];
  if (sales.length) rows.sort((a, b) => a.priority - b.priority || a.date.localeCompare(b.date));
  return (
    <Card className="gap-0 rounded-xl border-border py-0 shadow-none">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3.5">
        <div>
          <CardTitle className="text-sm font-semibold">오늘 챙길 일</CardTitle>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm tabular-nums">
            <span>오늘 처리 {rows.length}건</span>
            {backfillCount > 0 && <span className="text-muted-foreground">보완 필요 {backfillCount}건</span>}
            {backfill && <BackfillReasonSummary counts={backfill} />}
          </div>
        </div>
        <Link href={showProjects ? "/projects?view=today" : "/inquiries?view=crm"} className="inline-flex min-h-11 items-center gap-1 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
          {rows.length > 0 ? `전체 ${rows.length}건 보기` : "오늘 할 일 보기"} <span aria-hidden="true">→</span>
        </Link>
      </CardHeader>
      <CardContent className="px-4 py-0">
        {salesUnavailable && <p role="status" className="py-2 text-xs text-muted-foreground">영업 연락을 불러오지 못했습니다. 문의의 영업 관리에서 다시 확인해 주세요.</p>}
        {backfillUnavailable && <p role="status" className="py-2 text-xs text-muted-foreground">프로젝트 보완 건수를 확인하지 못했습니다. 오늘 할 일에서 다시 확인해 주세요.</p>}
        {rows.length ? <ul className="divide-y divide-border">
          {rows.slice(0, 5).map(task => (
            <li key={task.key}>
              <Link href={task.href} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-sm py-2.5 text-sm hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                <span className="min-w-0 break-words font-medium">{task.title}</span>
                <span className="min-w-0 break-words text-muted-foreground">{task.context}</span>
                <span className={cn("ml-auto shrink-0 text-xs font-medium", task.overdue ? "text-destructive" : "text-muted-foreground")}>{task.label}</span>
              </Link>
            </li>
          ))}
        </ul> : !salesUnavailable && <p className="py-4 text-sm text-muted-foreground">오늘 바로 처리할 일이 없습니다.</p>}
      </CardContent>
    </Card>
  );
}
