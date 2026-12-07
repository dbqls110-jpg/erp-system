import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canEditMenu, canAccessMenu, requireMenuAccess } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { RecordNumber } from "@/components/ui/record-number";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChecklistPanel } from "./ChecklistPanel";
import { ProjectLinksPanel } from "./ProjectLinksPanel";
import { ProjectEditButton } from "./ProjectEditButton";
import { ProjectScopePanel } from "@/components/projects/ProjectScopePanel";
import { ProjectDeleteButton } from "../ProjectDeleteButton";
import { MemoEditor } from "./MemoEditor";
import { ProjectFilesPanel } from "./ProjectFilesPanel";
import { ProjectAmountsPanel } from "./ProjectAmountsPanel";
import { Calendar, User, Building, ChevronRight, TrendingUp, TrendingDown } from "lucide-react";
import Link from "next/link";
import { calculateNetIncome, calculateOperatingProfit } from "@/lib/financeMetrics";
import { toneBadgeClass } from "@/lib/badge-tone";
import { getCalendarViewer } from "@/lib/calendarViewer";
import { canViewLinkedProjects, projectWhereForViewer, EXTERNAL_PROJECT_SELECT, externalProjectDto } from "@/lib/projectVisibility";
import { isExternal } from "@/lib/calendarVisibility";
import { ExternalProjectDetail } from "@/components/projects/ExternalProjects";
import { canManageCostPayments } from "@/lib/projectCostPayments";
import { getDisplayedProjectProgress } from "@/lib/projectProgress";
import { canEditRevenueDates } from "@/lib/revenueDateAccess";
import { PROJECT_TASK_SELECT, projectTaskDto, listTaskPeople } from "@/lib/projectTasks";
import { ProjectCompletionButton } from "@/components/projects/ProjectCompletionButton";
import { ProjectContactPanel } from "@/components/projects/ProjectContactPanel";
import { canViewProjectContacts } from "@/lib/projectContactPolicy";
import { getProjectContact } from "@/lib/projectContacts";
import { currentKoreanDateKey } from "@/lib/dateFormat";

const statusConfig: Record<string, { label: string; class: string }> = {
  active: { label: "진행 중", class: toneBadgeClass("blue") },
  completed: { label: "완료", class: toneBadgeClass("green") },
  on_hold: { label: "보류", class: toneBadgeClass("amber") },
};

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getServerSession(authOptions);
  const viewer = await getCalendarViewer();
  if (!session?.user?.id || !viewer || session.user.active === false) redirect("/login");
  const linkedExternal = canViewLinkedProjects(viewer);
  if (!linkedExternal) {
    await requireMenuAccess(session.user.id, "projects", session.user.role);
  }
  if (isExternal(viewer)) {
    const summary = await prisma.project.findUnique({
      where: { id, AND: [projectWhereForViewer(viewer)] },
      select: EXTERNAL_PROJECT_SELECT,
    });
    if (!summary) notFound();
    return <ExternalProjectDetail project={externalProjectDto(summary)} />;
  }
  const [canEdit, canEditPurchaseMetadata] = await Promise.all([
    linkedExternal ? false : canEditMenu(session.user.id, "projects", session.user.role),
    canAccessMenu(session.user.id, "companyFinance").then(allowed => allowed && canEditMenu(session.user.id, "companyFinance", session.user.role)),
  ]);
  const isAdmin = session?.user?.role === "admin";

  const project = await prisma.project.findUnique({
    where: { id, AND: [projectWhereForViewer(viewer)] },
    include: {
      recordNumber: { select: { number: true } },
      checklistItems: { select: PROJECT_TASK_SELECT, orderBy: [{ order: "asc" }, { id: "asc" }] },
      files: { orderBy: { createdAt: "desc" } },
      uploadRecoveries: canEdit ? { where: { status: { not: "completed" } }, select: { id: true, name: true, status: true, attempts: true }, orderBy: { createdAt: "desc" }, take: 20 } : false,
      amounts: {
        orderBy: [{ kind: "asc" }, { createdAt: "desc" }, { id: "desc" }],
        include: {
          payments: { orderBy: [{ paidDate: "asc" }, { createdAt: "asc" }], select: { id: true, amount: true, paidDate: true, memo: true } },
          receipt: { select: { amount: true } },
        },
      },
      customers: { include: { customer: { select: { id: true, name: true } } } },
      partners: { include: { partner: { select: { id: true, name: true } } } },
    },
  });

  if (!project) notFound();
  const projectContact = canViewProjectContacts(session.user) ? await getProjectContact(project.id) : null;

  // 연결 후보 목록. 목록이 커지면 검색형으로 바꾼다.
  const [allCustomers, allPartners, taskPeople] = canEdit
    ? await Promise.all([
        prisma.customer.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
        prisma.partner.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
        listTaskPeople(),
      ])
    : [[], [], []];

  const s = statusConfig[project.status] ?? statusConfig.active;
  const projectProgress = getDisplayedProjectProgress(project.status, project.progress);
  const operatingProfit = calculateOperatingProfit(project.revenue, project.cost);
  const netIncome = calculateNetIncome(project.revenue, project.cost);

  return (
    <div className="space-y-4">
      {/* 브레드크럼 */}
      <nav className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Link href="/projects" className="hover:text-foreground transition-colors">프로젝트</Link>
        <ChevronRight size={14} className="shrink-0" />
        <span className="text-foreground font-medium truncate max-w-xs">{project.name}</span>
      </nav>

      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="mb-1 flex flex-wrap items-baseline gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">
              {project.name}
            </h1>
            <RecordNumber kind="project" value={project.recordNumber?.number} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[12px] border border-border bg-card px-4 py-3 text-[12px] text-muted-foreground shadow-none">
            <Badge variant="outline" className={s.class}>{s.label}</Badge>
            {project.client && <span className="flex items-center gap-1"><Building size={13} />{project.client}</span>}
            {project.company && <span className="flex items-center gap-1"><Building size={13} />귀속 회사 {project.company}</span>}
            {project.assignee && <span className="flex items-center gap-1"><User size={13} />{project.assignee}</span>}
            {project.deadline && <span className="flex items-center gap-1"><Calendar size={13} />마감 {project.deadline}</span>}
            {project.revenue != null && (
              <span className="flex items-center gap-1 text-[#15803d] dark:text-emerald-400">
                <TrendingUp size={13} />매출 {project.revenue.toLocaleString()}원
              </span>
            )}
            {project.cost != null && (
              <span className="flex items-center gap-1 text-destructive">
                <TrendingDown size={13} />예정 매입 {project.cost.toLocaleString()}원
              </span>
            )}
            {operatingProfit !== null && (
                <span className={`flex items-center gap-1 font-medium ${operatingProfit >= 0 ? "text-primary" : "text-destructive"}`}>
                예상 영업이익 {operatingProfit.toLocaleString()}원
              </span>
            )}
            {netIncome !== null && (
              <span className={`flex items-center gap-1 font-medium ${netIncome >= 0 ? "text-primary" : "text-destructive"}`}>
                예상 당기순이익 {netIncome.toLocaleString()}원
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          {canEdit && <ProjectCompletionButton projectId={project.id} name={project.name} status={project.status} />}
          {canEdit && <ProjectEditButton project={project} />}
          {isAdmin && <ProjectDeleteButton id={project.id} name={project.name} />}
        </div>
      </div>

      {/* 넓은 화면에서는 두 열. 왼쪽 요약·매출매입·업무, 오른쪽 파일·메모 — docs/design-A/project-detail.html.
          한 열로 두면 1920 화면에서 오른쪽 절반이 빈다. */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
        <div className="space-y-4">
      {/* 진행률 */}
      <Card className="rounded-[12px] border border-border py-0 shadow-none">
        <CardContent className="px-4 py-3.5">
          <div className="flex justify-between text-sm mb-2">
            <span className="font-medium text-foreground">전체 진행률</span>
            <span className="font-bold text-primary">{projectProgress}%</span>
          </div>
          <Progress value={projectProgress} className="h-2" />
        </CardContent>
      </Card>

      <ProjectScopePanel project={project} hasTasks={project.checklistItems.some(task => !task.id.startsWith("reminder-"))} canEdit={canEdit} people={taskPeople} />
      {/* 매출 · 매입 건별 관리 */}
      <Card className="rounded-[12px] border border-border py-0 shadow-none">
        <CardHeader className="border-b border-[#f0f0f0] px-4 py-3.5 dark:border-border">
          <CardTitle className="text-[14px] font-semibold text-foreground">
            매출 · 매입
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 py-4">
          <ProjectAmountsPanel projectId={project.id} amounts={project.amounts} canEdit={canEdit} canEditRevenueDates={canEdit && canEditRevenueDates(session.user)} canManageCostPayments={canManageCostPayments(session.user)} canEditPurchaseMetadata={canEdit && canEditPurchaseMetadata} today={currentKoreanDateKey()} />
        </CardContent>
      </Card>

      {/* 거래처 · 파트너 연결 */}
      <Card className="rounded-[12px] border border-border py-0 shadow-none">
        <CardHeader className="border-b border-[#f0f0f0] px-4 py-3.5 dark:border-border">
          <CardTitle className="text-[14px] font-semibold text-foreground">
            거래처 · 파트너
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 py-4">
          <ProjectLinksPanel
            projectId={project.id}
            customers={project.customers.map((pc) => pc.customer)}
            partners={project.partners.map((pp) => pp.partner)}
            allCustomers={allCustomers}
            allPartners={allPartners}
            canEdit={canEdit}
          />
        </CardContent>
      </Card>

      {/* 체크리스트 */}
      <Card className="rounded-[12px] border border-border py-0 shadow-none">
        <CardHeader className="border-b border-[#f0f0f0] px-4 py-3.5 dark:border-border">
          <div className="flex items-center justify-between gap-4">
            <CardTitle className="text-[14px] font-semibold text-foreground">
            체크리스트 ({project.checklistItems.filter(i => i.isDone).length}/{project.checklistItems.length})
            </CardTitle>
            <Progress value={project.checklistItems.length === 0 ? 0 : (project.checklistItems.filter(i => i.isDone).length / project.checklistItems.length) * 100} className="w-36 shrink-0" />
          </div>
        </CardHeader>
        <CardContent className="px-4 py-4">
          <ChecklistPanel projectId={project.id} projectName={project.name} projectStatus={project.status} projectAssignee={project.assignee} items={project.checklistItems.map(projectTaskDto)} people={taskPeople} canEdit={canEdit} />
        </CardContent>
      </Card>

        </div>
        <div className="space-y-4">
      {/* 파일 */}
      <Card className="rounded-[12px] border border-border py-0 shadow-none">
        <CardHeader className="border-b border-[#f0f0f0] px-4 py-3.5 dark:border-border">
          <CardTitle className="text-[14px] font-semibold text-foreground">
            파일 ({project.files.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 py-4">
          <ProjectFilesPanel projectId={project.id} files={project.files} canEdit={canEdit}
            appliedQuoteFileNames={project.amounts.flatMap(amount => amount.sourceFileName ? [amount.sourceFileName] : [])}
            recoveryTasks={project.uploadRecoveries ?? []} />
        </CardContent>
      </Card>

      {projectContact && <Card className="rounded-[12px] border border-border py-0 shadow-none"><CardHeader className="border-b border-border px-4 py-3.5"><CardTitle className="text-sm font-semibold">연락 · 후속 상태</CardTitle></CardHeader><CardContent className="px-4 py-4"><ProjectContactPanel key={projectContact.id} project={projectContact} canEdit={canEdit} /></CardContent></Card>}

      {/* 메모 */}
      <Card className="rounded-[12px] border border-border py-0 shadow-none">
        <CardHeader className="border-b border-[#f0f0f0] px-4 py-3.5 dark:border-border">
          <CardTitle className="text-[14px] font-semibold text-foreground">메모</CardTitle>
        </CardHeader>
        <CardContent className="px-4 py-4">
          <MemoEditor projectId={project.id} memo={project.memo} canEdit={canEdit} />
        </CardContent>
      </Card>
        </div>
      </div>
    </div>
  );
}
