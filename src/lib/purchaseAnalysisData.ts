import { getServerSession } from "next-auth";
import type { Prisma } from "@prisma/client";
import { authOptions } from "@/lib/auth";
import { isExternal } from "@/lib/calendarVisibility";
import { COMPANY_NAMES, normalizeCompany } from "@/lib/companyFinance";
import type { CompanyFinanceFilters } from "@/lib/companyFinanceFilters";
import { currentKoreanDateKey, koreanDateKey } from "@/lib/dateFormat";
import { canAccessMenu, canEditMenu } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { projectWhereForViewer } from "@/lib/projectVisibility";
import { isPurchaseCategory, parsePurchaseMeta, purchaseDateRange, unsettledCost, type PurchaseBasis, type PurchaseRecord } from "@/lib/purchaseAnalysis";

export async function purchaseViewer() {
  const session = await getServerSession(authOptions);
  if (!session?.user.id) return null;
  const viewer = await prisma.user.findUnique({
    where: { id: session.user.id }, select: { id: true, role: true, active: true, isAgent: true, partnerId: true, customerId: true, venueId: true },
  });
  if (!viewer?.active || viewer.isAgent || isExternal(viewer) || !await canAccessMenu(viewer.id, "companyFinance")) return null;
  return viewer;
}

type Viewer = NonNullable<Awaited<ReturnType<typeof purchaseViewer>>>;

function companyWhere(company: CompanyFinanceFilters["company"]) {
  const entry: Prisma.CompanyFinanceEntryWhereInput = company === "all" ? {} : company === "unassigned"
    ? { company: { notIn: [...COMPANY_NAMES] } } : { company };
  const project: Prisma.ProjectWhereInput = company === "all" ? {} : company === "unassigned"
    ? { OR: [{ company: null }, { company: { notIn: [...COMPANY_NAMES] } }] } : { company };
  return { entry, project };
}

export async function loadPurchaseRecords(viewer: Viewer, filters: CompanyFinanceFilters, basis: PurchaseBasis) {
  const { start, end } = purchaseDateRange(filters.year, filters.month);
  const period = { gte: start, lt: end };
  const booked = { gte: new Date(`${start}T00:00:00+09:00`), lt: new Date(`${end}T00:00:00+09:00`) };
  const usedInPeriodOrUnknown = [{ usedOn: period }, { usedOn: null }];
  const paidInPeriodOrUnknown = [{ paidDate: period }, { paidDate: null }];
  const company = companyWhere(filters.company);
  const [canReadProjects, canEdit, canEditProjects] = await Promise.all([
    canAccessMenu(viewer.id, "projects"), canEditMenu(viewer.id, "companyFinance", viewer.role), canEditMenu(viewer.id, "projects", viewer.role),
  ]);
  const [entries, costs] = await Promise.all([
    prisma.companyFinanceEntry.findMany({
      where: { ...company.entry, type: "cost", ...(basis === "used" ? { OR: usedInPeriodOrUnknown } : { date: period }) },
      select: { id: true, company: true, date: true, title: true, memo: true, amount: true, costCategory: true, usedOn: true },
    }),
    prisma.projectAmount.findMany({
      where: { kind: "cost", project: company.project, ...(basis === "booked" ? { createdAt: booked } : {
        OR: [{ createdAt: booked }, ...(basis === "used" ? usedInPeriodOrUnknown : [{ payments: { some: { OR: paidInPeriodOrUnknown } } }])],
      }) },
      select: {
        id: true, projectId: true, label: true, memo: true, createdAt: true, amount: true, costCategory: true, usedOn: true,
        project: { select: { company: true } },
        payments: { where: basis === "paid" ? { OR: paidInPeriodOrUnknown } : undefined, select: { id: true, amount: true, paidDate: true } },
      },
    }),
  ]);
  const projects = canReadProjects && costs.length ? await prisma.project.findMany({
    where: { AND: [{ id: { in: [...new Set(costs.map(row => row.projectId))] } }, projectWhereForViewer(viewer)] },
    select: { id: true, name: true, eventDate: true },
  }) : [];
  const projectMap = new Map(projects.map(project => [project.id, project]));
  const records: PurchaseRecord[] = [
    ...entries.map(entry => ({
      id: entry.id, source: "entry" as const, company: normalizeCompany(entry.company), label: entry.title, memo: entry.memo, amount: entry.amount,
      category: isPurchaseCategory(entry.costCategory) ? entry.costCategory : null, usedOn: entry.usedOn, bookedOn: entry.date, project: null, payments: [],
    })),
    ...costs.map(cost => ({
      id: cost.id, source: "project" as const, company: normalizeCompany(cost.project.company), label: cost.label, memo: cost.memo, amount: cost.amount,
      category: isPurchaseCategory(cost.costCategory) ? cost.costCategory : null, usedOn: cost.usedOn, bookedOn: koreanDateKey(cost.createdAt),
      project: projectMap.get(cost.projectId) ?? null,
      payments: cost.payments.map(({ id, amount, paidDate }) => ({ id, amount, paidOn: paidDate })),
    })),
  ];
  return { records, canEdit, canEditProjects: canReadProjects && canEditProjects };
}

export class PurchaseMetadataError extends Error {}

export async function updatePurchaseMeta(input: unknown) {
  const viewer = await purchaseViewer();
  if (!viewer || !await canEditMenu(viewer.id, "companyFinance", viewer.role)) throw new PurchaseMetadataError("매입 변경 권한이 없습니다.");
  let draft: ReturnType<typeof parsePurchaseMeta>;
  try { draft = parsePurchaseMeta(input, currentKoreanDateKey()); }
  catch (error) { throw new PurchaseMetadataError(error instanceof Error ? error.message : "매입 입력값을 확인해 주세요."); }
  const data = { costCategory: draft.category, usedOn: draft.usedOn };
  if (draft.source === "entry") {
    const result = await prisma.companyFinanceEntry.updateMany({ where: { id: draft.id, type: "cost" }, data });
    if (result.count !== 1) throw new PurchaseMetadataError("매입 내역을 찾지 못했습니다.");
    return;
  }
  if (!await canAccessMenu(viewer.id, "projects") || !await canEditMenu(viewer.id, "projects", viewer.role)) {
    throw new PurchaseMetadataError("프로젝트 매입 변경 권한이 없습니다.");
  }
  const result = await prisma.projectAmount.updateMany({
    where: { id: draft.id, kind: "cost", project: projectWhereForViewer(viewer) }, data,
  });
  if (result.count !== 1) throw new PurchaseMetadataError("매입 내역을 찾지 못했습니다.");
}

export async function loadSettlementReview(viewer: Viewer, filters: CompanyFinanceFilters, today: string) {
  const company = companyWhere(filters.company);
  const canReadProjects = await canAccessMenu(viewer.id, "projects");
  const allowedProject = { AND: [company.project, projectWhereForViewer(viewer)] };
  const dueRevenue = { expectedPaymentDate: { not: "", lt: today }, paidDate: null };
  const [entries, revenues, unsettled] = await Promise.all([
    prisma.companyFinanceEntry.findMany({ where: { ...company.entry, type: "revenue", ...dueRevenue }, select: { id: true, title: true, amount: true, expectedPaymentDate: true }, orderBy: { expectedPaymentDate: "asc" }, take: 12 }),
    canReadProjects ? prisma.projectAmount.findMany({
      where: { kind: "revenue", ...dueRevenue, project: allowedProject }, select: { id: true, label: true, amount: true, expectedPaymentDate: true, project: { select: { id: true, name: true } } },
      orderBy: { expectedPaymentDate: "asc" }, take: 12,
    }) : [],
    canReadProjects ? prisma.projectAmount.findMany({
      where: { kind: "cost", costSettled: false, project: { AND: [allowedProject, { eventDate: { not: "", lt: today } }] } },
      select: { id: true, label: true, amount: true, payments: { select: { amount: true } }, project: { select: { id: true, name: true, eventDate: true } } },
      orderBy: [{ project: { eventDate: "asc" } }, { id: "asc" }],
    }) : [],
  ]);
  return {
    revenue: [...entries.map(row => ({ ...row, project: null })), ...revenues.map(row => ({ ...row, title: row.label }))],
    cost: unsettled.flatMap(row => {
      const amount = unsettledCost({ amount: row.amount, settled: false, paid: row.payments.reduce((sum, p) => sum + p.amount, 0) });
      return amount > 0 ? [{ id: row.id, title: row.label, amount, project: row.project }] : [];
    }).slice(0, 12),
  };
}
