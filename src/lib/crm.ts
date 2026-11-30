import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canReviewInquiries, INQUIRY_REVIEWER_EMAILS } from "@/lib/inquiryAccess";
import { canAccessMenu, canEditMenu } from "@/lib/permissions";
import { getInquiries } from "@/lib/inquirySheet";
import { inquiryKey } from "@/lib/inquiryNotificationKeys";
import { projectWhereForViewer } from "@/lib/projectVisibility";
import { parseRecordNumber } from "@/lib/recordNumber";
import { CrmInputError, parseCrmRegistration, parseCrmChange, type CrmDueItem } from "@/lib/crmPolicy";

const principalSelect = { id: true, email: true, name: true, role: true, active: true, isAgent: true, partnerId: true, customerId: true, venueId: true } satisfies Prisma.UserSelect;
type CrmViewer = Prisma.UserGetPayload<{ select: typeof principalSelect }>;

async function crmViewer(): Promise<CrmViewer | null> {
  const session = await getServerSession(authOptions);
  const user = session?.user;
  if (!user || !canReviewInquiries(user)) return null;
  const current = await prisma.user.findUnique({ where: { id: user.id }, select: principalSelect });
  if (!current || !canReviewInquiries(current) || !await canAccessMenu(current.id, "inquiries")) return null;
  return current;
}

async function requireCrmViewer(write = false) {
  const viewer = await crmViewer();
  if (!viewer || (write && !await canEditMenu(viewer.id, "inquiries", viewer.role))) throw new CrmInputError("영업 관리 권한이 없습니다.");
  return viewer;
}

const leadSelect = {
  id: true, source: true, sourceKey: true, title: true, customerName: true, phone: true, email: true,
  ownerId: true, ownerName: true, stage: true, version: true, nextContactOn: true, lastContactOn: true,
  quoteSentOn: true, lastNote: true, projectId: true,
} satisfies Prisma.CrmLeadSelect;
export type CrmLeadView = Prisma.CrmLeadGetPayload<{ select: typeof leadSelect }>;
export type CrmAssignee = { id: string; name: string };

async function crmAssignees(): Promise<CrmAssignee[]> {
  const rows = await prisma.user.findMany({
    where: { active: true, email: { in: [...INQUIRY_REVIEWER_EMAILS], mode: "insensitive" } },
    select: principalSelect, orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const eligible = await Promise.all(rows.filter(canReviewInquiries).map(async user =>
    await canAccessMenu(user.id, "inquiries") && await canEditMenu(user.id, "inquiries", user.role)
      ? { id: user.id, name: user.name || "담당자" } : null));
  return eligible.filter(user => user !== null);
}

export async function getCrmView() {
  const viewer = await requireCrmViewer();
  const [items, canEdit, canLink] = await Promise.all([
    prisma.crmLead.findMany({ select: leadSelect, orderBy: [{ createdAt: "desc" }, { id: "asc" }] }),
    canEditMenu(viewer.id, "inquiries", viewer.role), canAccessMenu(viewer.id, "projects"),
  ]);
  return { items: canLink ? items : items.map(row => ({ ...row, projectId: null })), viewerId: viewer.id, canEdit, canLink: canLink && canEdit,
    assignees: canEdit ? await crmAssignees() : [] };
}

export async function getCrmToday(today: string): Promise<CrmDueItem[]> {
  const viewer = await crmViewer();
  if (!viewer) return [];
  const rows = await prisma.crmLead.findMany({
    where: { ownerId: viewer.id, stage: { in: ["new", "contacted", "quote_sent"] }, nextContactOn: { lte: today } },
    select: { id: true, title: true, nextContactOn: true }, orderBy: [{ nextContactOn: "asc" }, { id: "asc" }],
  });
  return rows.flatMap(({ id, title, nextContactOn }) => nextContactOn
    ? [{ id, title, nextContactOn, label: nextContactOn < today ? "연락 기한 지남" : "오늘 연락" }]
    : []);
}

export async function registerCrmLead(value: unknown) {
  const viewer = await requireCrmViewer(true);
  const draft = parseCrmRegistration(value);
  const owner = { ownerId: viewer.id, ownerName: viewer.name || "담당자" };
  if (draft.kind === "manual") {
    const { requestId, channel, title, customerName, phone, email } = draft;
    await prisma.crmLead.createMany({ data: { id: requestId, source: channel, title, customerName, phone, email, ...owner }, skipDuplicates: true });
    const found = await prisma.crmLead.findUniqueOrThrow({ where: { id: requestId }, select: { id: true, source: true, ownerId: true, title: true, customerName: true, phone: true, email: true } });
    if (found.ownerId !== owner.ownerId || found.source !== channel || found.title !== title || found.customerName !== customerName || found.phone !== phone || found.email !== email) throw new CrmInputError("이미 저장한 등록 요청입니다. 목록을 확인해 주세요.");
    return { id: found.id };
  }
  const key = draft.sourceKey;
  const existing = await prisma.crmLead.findUnique({ where: { sourceKey: key }, select: { id: true } });
  if (existing) return existing;
  const matches = (await getInquiries()).filter(row => inquiryKey("customer", row.identity) === key);
  if (matches.length !== 1) throw new CrmInputError("원본 문의를 하나로 확인할 수 없습니다. 고객 문의 목록을 새로고침해 주세요.");
  const row = matches[0];
  if (!row.name.trim()) throw new CrmInputError("원본의 고객명을 먼저 확인해 주세요.");
  if (row.status === "종료") throw new CrmInputError("종료된 홈페이지 문의입니다.");
  await prisma.crmLead.createMany({ data: { source: "website", sourceKey: key, title: `${row.name} · ${row.rentalType || "홈페이지 문의"}`.slice(0, 160), customerName: row.name.slice(0, 120), phone: row.phone.slice(0, 40), email: row.email.slice(0, 254), ...owner }, skipDuplicates: true });
  return prisma.crmLead.findUniqueOrThrow({ where: { sourceKey: key }, select: { id: true } });
}

export async function searchCrmProjects(raw: unknown) {
  const viewer = await requireCrmViewer(true);
  if (!await canAccessMenu(viewer.id, "projects")) throw new CrmInputError("프로젝트 조회 권한이 없습니다.");
  if (typeof raw !== "string" || raw.length > 80) throw new CrmInputError("프로젝트 검색어를 확인해 주세요.");
  const search = raw.trim();
  const number = parseRecordNumber("project", search);
  return prisma.project.findMany({
    where: { AND: [projectWhereForViewer(viewer), number !== null ? { recordNumber: { is: { number } } } : search ? { name: { contains: search, mode: "insensitive" } } : {}] },
    select: { id: true, name: true, company: true, eventDate: true, deadline: true, recordNumber: { select: { number: true } } },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }], take: 30,
  });
}

export async function changeCrmLead(value: unknown, today: string) {
  const viewer = await requireCrmViewer(true);
  const draft = parseCrmChange(value);
  const crmLeadHash = createHash("sha256").update(JSON.stringify({ ...draft, actor: viewer.id })).digest("hex");
  if ("happenedOn" in draft && draft.happenedOn > today) throw new CrmInputError("실제 연락 날짜는 오늘 이후일 수 없습니다.");
  if ("nextContactOn" in draft && "happenedOn" in draft && draft.nextContactOn && draft.nextContactOn < draft.happenedOn) throw new CrmInputError("다음 연락일은 실제 연락일보다 앞설 수 없습니다.");
  if (draft.kind === "won" && !await canAccessMenu(viewer.id, "projects")) throw new CrmInputError("프로젝트 조회 권한이 없습니다.");
  if (draft.kind === "reassign" && (!await canAccessMenu(draft.ownerId, "inquiries") || !await canEditMenu(draft.ownerId, "inquiries"))) {
    throw new CrmInputError("지정할 수 없는 담당자입니다.");
  }
  return prisma.$transaction(async tx => {
    const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "crm_leads" WHERE "id" = ${draft.leadId} FOR UPDATE`;
    if (!locked.length) throw new CrmInputError("영업 건을 찾을 수 없습니다.");
    const replay = await tx.crmActivity.findUnique({ where: { id: draft.requestId }, select: { requestHash: true } });
    if (replay) {
      if (replay.requestHash !== crmLeadHash) throw new CrmInputError("저장 요청이 변경됐습니다. 목록을 다시 불러와 주세요.");
      return { id: draft.leadId };
    }
    const old = await tx.crmLead.findUniqueOrThrow({ where: { id: draft.leadId }, select: { stage: true, version: true, projectId: true, lastContactOn: true, quoteSentOn: true, ownerId: true } });
    if (old.version !== draft.version) throw new CrmInputError("다른 화면에서 변경했습니다. 새로고침 후 다시 확인해 주세요.");
    if (old.stage === "closed" || (old.stage === "won" && (draft.kind !== "won" || old.projectId))) throw new CrmInputError("이미 처리된 영업 건입니다.");
    let data: Prisma.CrmLeadUpdateInput;
    if (draft.kind === "reassign") {
      const target = await tx.user.findUnique({ where: { id: draft.ownerId }, select: principalSelect });
      if (!target || !canReviewInquiries(target)) throw new CrmInputError("지정할 수 없는 담당자입니다.");
      if (target.id === old.ownerId) throw new CrmInputError("현재 담당자와 다른 사람을 선택해 주세요.");
      data = { ownerId: target.id, ownerName: target.name || "담당자" };
    } else if (draft.kind === "won") {
      const project = await tx.project.findFirst({ where: { AND: [{ id: draft.projectId }, projectWhereForViewer(viewer)] }, select: { id: true } });
      if (!project) throw new CrmInputError("연결할 기존 프로젝트를 확인해 주세요.");
      data = { stage: "won", project: { connect: { id: project.id } }, nextContactOn: null };
    } else if (draft.kind === "closed") {
      data = { stage: "closed", nextContactOn: null };
    } else if (draft.kind === "schedule") {
      data = { nextContactOn: draft.nextContactOn };
    } else {
      data = {
        nextContactOn: draft.nextContactOn,
        lastContactOn: old.lastContactOn && old.lastContactOn > draft.happenedOn ? old.lastContactOn : draft.happenedOn,
        stage: draft.kind === "quote_sent" || old.stage === "quote_sent" ? "quote_sent" : "contacted",
        ...(draft.kind === "quote_sent" && (!old.quoteSentOn || draft.happenedOn < old.quoteSentOn) ? { quoteSentOn: draft.happenedOn } : {}),
      };
    }
    await tx.crmLead.update({ where: { id: draft.leadId }, data: { ...data, ...(draft.note && draft.kind !== "reassign" ? { lastNote: draft.note } : {}), version: { increment: 1 } } });
    await tx.crmActivity.create({ data: {
      id: draft.requestId, leadId: draft.leadId, kind: draft.kind, actorId: viewer.id, requestHash: crmLeadHash,
      happenedOn: "happenedOn" in draft ? draft.happenedOn : null, nextContactOn: "nextContactOn" in draft ? draft.nextContactOn : null,
      projectId: draft.kind === "won" ? draft.projectId : null, assignedOwnerId: draft.kind === "reassign" ? draft.ownerId : null, note: draft.note,
    } });
    return { id: draft.leadId };
  });
}
