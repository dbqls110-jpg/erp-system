import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { changeCrmLead, getCrmToday, getCrmView, registerCrmLead } from "@/lib/crm";

const session = vi.hoisted(() => vi.fn());
const menu = vi.hoisted(() => ({ access: vi.fn(), edit: vi.fn() }));
const source = vi.hoisted(() => vi.fn());
vi.mock("next-auth", () => ({ getServerSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/permissions", () => ({ canAccessMenu: menu.access, canEditMenu: menu.edit }));
vi.mock("@/lib/inquirySheet", () => ({ getInquiries: source }));
import { inquiryKey } from "@/lib/inquiryNotificationKeys";

const enabled = process.env.ERP_CRM_DB_TEST === "1";
const marker = randomUUID();
const owner = { id: `crm-owner-${marker}`, email: "dbqls110@gmail.com", name: "검증 관리자", role: "admin", active: true, isAgent: false };
const projectId = `crm-project-${marker}`;
const leadId = `crm-lead-${marker}`;
const today = "2026-11-30";
const req = { leadId, requestId: `crm-send-${marker}`, version: 0, kind: "quote_sent", nextContactOn: today, happenedOn: "2026-11-27", note: "견적 검토 확인" };
const identity = { submittedAt: "2026-11-26 10:00", name: "가상 행사 고객", email: `${marker}@example.invalid`, phone: "" };
let ownsFixtures = false;

describe.skipIf(!enabled)("CRM: 실제 PostgreSQL 동시성·권한", () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (url.hostname !== "127.0.0.1" || url.port !== "55437" || url.pathname !== "/erp_crm_test") throw Error("Isolated CRM DB required");
    session.mockResolvedValue({ user: owner });
    menu.access.mockResolvedValue(true);
    menu.edit.mockResolvedValue(true);
    source.mockResolvedValue([{ identity, name: identity.name, email: identity.email, phone: "", rentalType: "워크숍" }]);
    await prisma.user.create({ data: owner });
    ownsFixtures = true;
    await prisma.project.create({ data: { id: projectId, name: "기존 행사", company: "노바웨이", deadline: "2026-12-25", revenue: 100000, progress: 25 } });
  });
  afterAll(async () => {
    if (ownsFixtures) {
      await prisma.crmLead.deleteMany({ where: { ownerId: owner.id } });
      await prisma.project.deleteMany({ where: { id: projectId } });
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
    await prisma.$disconnect();
  });
  it("홈페이지 원본 확인과 전화 등록은 중복 요청에도 한 건씩 남는다", async () => {
    const web = { kind: "website", sourceKey: inquiryKey("customer", identity) };
    const manual = { kind: "manual", channel: "phone", requestId: leadId, title: "연말 행사", customerName: "가상 고객", phone: "", email: "" };
    const made = await Promise.all([registerCrmLead(web), registerCrmLead(web), registerCrmLead(manual), registerCrmLead(manual)]);
    expect(made[0].id).toBe(made[1].id);
    expect(made[2].id).toBe(made[3].id);
    expect((await getCrmView()).items).toHaveLength(2);
  });
  it("견적 보냄과 연락일을 같은 저장으로 반영하고 오늘 할 일에서 한 건만 보인다", async () => {
    await Promise.all(Array.from({ length: 5 }, () => changeCrmLead(req, today)));
    expect(await prisma.crmActivity.count({ where: { leadId } })).toBe(1);
    expect(await getCrmToday(today)).toEqual([expect.objectContaining({ id: leadId, nextContactOn: today, label: "오늘 연락" })]);
    await expect(changeCrmLead({ ...req, requestId: `stale-${marker}`, nextContactOn: "2026-12-01" }, today)).rejects.toThrow();
  });
  it("권한이 없으면 오늘 할 일·조회·수정이 외부 계정에 노출되지 않는다", async () => {
    await prisma.user.update({ where: { id: owner.id }, data: { active: false } });
    try {
      expect(await getCrmToday(today)).toEqual([]);
      await expect(getCrmView()).rejects.toThrow();
      await expect(changeCrmLead(req, today)).rejects.toThrow();
    } finally { await prisma.user.update({ where: { id: owner.id }, data: { active: true } }); }
    menu.edit.mockResolvedValue(false);
    try { await expect(changeCrmLead(req, today)).rejects.toThrow(); }
    finally { menu.edit.mockResolvedValue(true); }
  });
  it("기존 프로젝트에만 수주 연결하고 마감·금액·진행률을 바꾸지 않는다", async () => {
    const won = { kind: "won", leadId, requestId: `crm-won-${marker}`, version: 1, projectId, note: "" };
    menu.access.mockImplementation((_uid, k) => k !== "projects");
    try { await expect(changeCrmLead(won, today)).rejects.toThrow(); }
    finally { menu.access.mockResolvedValue(true); }
    await expect(changeCrmLead({ ...won, projectId: "missing-project" }, today)).rejects.toThrow();
    await changeCrmLead(won, today);
    expect(await getCrmToday(today)).toEqual([]);
    expect(await prisma.crmLead.findUnique({ where: { id: leadId } })).toMatchObject({ stage: "won", projectId, nextContactOn: null });
    expect(await prisma.project.findUnique({ where: { id: projectId } })).toMatchObject({ deadline: "2026-12-25", revenue: 100000, progress: 25 });
    expect(await prisma.project.count()).toBe(1);
  });
});
