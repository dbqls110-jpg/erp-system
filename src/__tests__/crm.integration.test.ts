import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { changeCrmLead, getCrmHistory, getCrmTaskWorkspace, getCrmToday, getCrmView, registerCrmLead, searchCrmProjects } from "@/lib/crm";

const session = vi.hoisted(() => vi.fn());
const menu = vi.hoisted(() => ({ access: vi.fn(), edit: vi.fn() }));
const source = vi.hoisted(() => vi.fn());
vi.mock("next-auth", () => ({ getServerSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/permissions", () => ({ canAccessMenu: menu.access, canEditMenu: menu.edit }));
vi.mock("@/lib/inquirySheet", () => ({ getInquiries: source }));
import { inquiryKey } from "@/lib/inquiryNotificationKeys";
import { koreanDateKey } from "@/lib/dateFormat";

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
    const tasks = await getCrmToday(today);
    expect(tasks.filter(task => task.id === leadId)).toEqual([expect.objectContaining({ nextContactOn: today, label: "오늘 연락" })]);
    expect(tasks).toEqual(expect.arrayContaining([expect.objectContaining({ label: "신규 미응답", nextContactOn: null })]));
    await expect(changeCrmLead({ ...req, requestId: `stale-${marker}`, nextContactOn: "2026-12-01" }, today)).rejects.toThrow();
  });
  it("권한이 없으면 오늘 할 일·조회·수정이 외부 계정에 노출되지 않는다", async () => {
    await prisma.user.update({ where: { id: owner.id }, data: { active: false } });
    try {
      expect(await getCrmToday(today)).toEqual([]);
      await expect(getCrmView()).rejects.toThrow();
      await expect(changeCrmLead(req, today)).rejects.toThrow();
      await expect(getCrmHistory(leadId, 0)).rejects.toThrow();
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
    expect(await getCrmHistory(leadId, 0)).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ kind: "quote_sent", note: "견적 검토 확인" }), expect.objectContaining({ kind: "won" })]) });
    expect((await getCrmView()).items.find(item => item.id === leadId)?.linkedProjectLabel).toContain("기존 행사");
    menu.access.mockImplementation((_uid, k) => k !== "projects");
    try { expect((await getCrmView()).items.find(item => item.id === leadId)).toMatchObject({ projectId: null, linkedProjectLabel: null }); }
    finally { menu.access.mockResolvedValue(true); }
    expect((await getCrmToday(today)).some(item => item.id === leadId)).toBe(false);
    expect(await prisma.crmLead.findUnique({ where: { id: leadId } })).toMatchObject({ stage: "won", projectId, nextContactOn: null });
    expect(await prisma.project.findUnique({ where: { id: projectId } })).toMatchObject({ deadline: "2026-12-25", revenue: 100000, progress: 25 });
    expect(await prisma.project.count()).toBe(1);
  });
  it("담당을 넘기면 같은 연락일이 다른 담당자의 오늘 할 일로 옮겨지고 기존 메모를 보존한다", async () => {
    const next = { ...owner, id: `other-${marker}`, email: "qkrtjrdud952@gmail.com", name: "검증 담당자" };
    const external = { ...owner, id: `ext-${marker}`, email: "external@example.invalid", name: "검증 미허용" };
    const transferId = `crm-transfer-${marker}`;
    const draft = { kind: "reassign", leadId: transferId, version: 0, requestId: `transfer-${marker}`, ownerId: next.id, note: "" };
    await prisma.user.createMany({ data: [next, external] });
    await prisma.crmLead.create({ data: { id: transferId, title: "인수인계 행사", customerName: "가상 고객", email: "", phone: "", source: "phone", stage: "quote_sent", ownerId: owner.id, ownerName: owner.name, nextContactOn: today, lastNote: "원래 메모" } });
    try {
      await expect(changeCrmLead({ ...draft, ownerId: external.id }, today)).rejects.toThrow("지정할 수 없는 담당자");
      await expect(getCrmView()).resolves.toMatchObject({ assignees: expect.arrayContaining([{ id: next.id, name: next.name }]) });
      expect(await getCrmToday(today)).toEqual(expect.arrayContaining([expect.objectContaining({ id: transferId })]));
      await Promise.all([changeCrmLead(draft, today), changeCrmLead(draft, today)]);
      expect((await getCrmToday(today)).some(item => item.id === transferId)).toBe(false);
      session.mockResolvedValue({ user: next });
      expect(await getCrmToday(today)).toEqual([expect.objectContaining({ id: transferId, nextContactOn: today })]);
      expect(await prisma.crmLead.findUnique({ where: { id: transferId } })).toMatchObject({ ownerId: next.id, ownerName: next.name, stage: "quote_sent", nextContactOn: today, lastNote: "원래 메모", version: 1 });
      expect(await prisma.crmActivity.findMany({ where: { leadId: transferId } })).toEqual([expect.objectContaining({ kind: "reassign", actorId: owner.id, assignedOwnerId: next.id })]);
    } finally {
      session.mockResolvedValue({ user: owner });
      await prisma.crmLead.deleteMany({ where: { id: transferId } });
      await prisma.user.deleteMany({ where: { id: { in: [next.id, external.id] } } });
    }
  });
  it("수주 연결 시 고유번호로 기존 프로젝트를 찾는다", async () => {
    const { number } = await prisma.projectRecordNumber.upsert({ where: { recordId: projectId }, create: { recordId: projectId }, update: {} });
    expect(await searchCrmProjects(`pj-${String(number).padStart(4, "0")}`)).toEqual([expect.objectContaining({ id: projectId, recordNumber: { number } })]);
  });
  it("답변 발신과 고객 회신을 구분하고 재발송 뒤에는 다시 챙긴다", async () => {
    const id = `crm-exchange-${marker}`;
    await prisma.crmLead.create({ data: { id, title: "재발송 행사", customerName: "가상 고객", email: "", phone: "", source: "phone", ownerId: owner.id, ownerName: owner.name } });
    const actions = [
      ["quote_sent", "2026-11-25"],
      ["replied", "2026-11-26"],
      ["customer_reply", "2026-11-27"],
      ["quote_sent", "2026-11-30"],
    ] as const;
    for (const [version, [kind, happenedOn]] of actions.entries()) {
      await changeCrmLead({ leadId: id, kind, happenedOn, nextContactOn: null, version, note: "", requestId: `ex-${marker}-${version}` }, today);
      const due = await getCrmToday("2026-12-03");
      expect(due.some(item => item.id === id && item.label === "견적 회신 확인")).toBe(version !== 2);
    }
  });
  it("견적 연락일 보완 건을 같은 리드에서 옮기고 만기일에만 한 번 표시한다", async () => {
    const id = `crm-planning-${marker}`;
    await prisma.crmLead.create({ data: { id, title: "연락일 미정 견적", customerName: "가상 고객", email: "", phone: "", source: "phone", stage: "quote_sent", ownerId: owner.id, ownerName: owner.name } });
    const before = await getCrmTaskWorkspace(today);
    expect(before.needsPlan.filter(row => row.id === id)).toHaveLength(1);
    expect(before.due.some(row => row.id === id)).toBe(false);
    const draft = { kind: "schedule", leadId: id, requestId: `crm-new-day-${marker}`, version: 0, note: "", nextContactOn: "2026-12-01" };
    await Promise.all([changeCrmLead(draft, today), changeCrmLead(draft, today)]);
    const current = await getCrmTaskWorkspace(today);
    expect([...current.due, ...current.needsPlan].some(row => row.id === id)).toBe(false);
    expect((await getCrmTaskWorkspace("2026-12-01")).due.filter(row => row.id === id)).toHaveLength(1);
    expect(await prisma.crmActivity.count({ where: { leadId: id } })).toBe(1);
  });
  it("실제 행사가 끝난 수주만 재연락을 저장하고 프로젝트와 수주를 보존한다", async () => {
    const id = `crm-after-event-${marker}`;
    await prisma.crmLead.create({ data: { id, title: "행사 후 재접촉", customerName: "가상 고객", email: "", phone: "", source: "phone", stage: "won", projectId, ownerId: owner.id, ownerName: owner.name } });
    const draft = { kind: "schedule", leadId: id, requestId: `crm-repeat-${marker}`, version: 0, note: "", nextContactOn: today, afterEvent: true };
    await expect(changeCrmLead(draft, today)).rejects.toThrow("실제 행사일");
    await prisma.project.update({ where: { id: projectId }, data: { status: "completed", eventDate: "2026-11-28" } });
    menu.access.mockImplementation((_uid, k) => k !== "projects");
    try { await expect(changeCrmLead(draft, today)).rejects.toThrow("프로젝트 조회 권한"); }
    finally { menu.access.mockResolvedValue(true); }
    await changeCrmLead(draft, today);
    expect((await getCrmTaskWorkspace(today)).due).toContainEqual(expect.objectContaining({ id, afterEvent: true }));
    expect(await getCrmToday(today)).toContainEqual(expect.objectContaining({ id, nextContactOn: today, label: "행사 후 재연락" }));
    expect(await prisma.crmLead.findUnique({ where: { id } })).toMatchObject({ stage: "won", nextContactOn: null, afterEventContactOn: today });
    await changeCrmLead({ ...draft, kind: "called", requestId: `crm-repeat-call-${marker}`, happenedOn: today, nextContactOn: null, version: 1 }, today);
    expect(await prisma.crmLead.findUnique({ where: { id } })).toMatchObject({ stage: "won", projectId, nextContactOn: null });
    expect((await getCrmTaskWorkspace(today)).due.some(task => task.id === id)).toBe(false);
    expect(await prisma.project.findUnique({ where: { id: projectId } })).toMatchObject({ status: "completed", eventDate: "2026-11-28", deadline: "2026-12-25", revenue: 100000 });
  });
  it("60일 넘게 전에 예약한 연락도 최근 예정일 기준 이행률에 포함한다", async () => {
    const id = `crm-old-plan-${marker}`;
    const due = koreanDateKey(new Date(Date.now() - 4 * 86_400_000));
    await prisma.crmLead.create({ data: { id, title: "장기 예약 고객", customerName: "가상 고객", email: "", phone: "", source: "phone", stage: "contacted", ownerId: owner.id, ownerName: owner.name } });
    const common = { leadId: id, actorId: owner.id, requestHash: marker, note: "" };
    const before = (await getCrmView()).followThrough!;
    await prisma.crmActivity.createMany({ data: [
      { ...common, id: `old-plan-${marker}`, kind: "schedule", nextContactOn: due, recordedAt: new Date(Date.now() - 80 * 86_400_000) },
      { ...common, id: `old-contact-${marker}`, kind: "called", happenedOn: due, recordedAt: new Date(`${due}T12:00:00+09:00`) },
    ] });
    const after = (await getCrmView()).followThrough!;
    expect(after).toEqual({ total: before.total + 1, onTime: before.onTime + 1 });
  });
  it("KST 자정 이후 기한 지난 연락은 남고 CRM은 표시명이 달라도 담당 ID로 조회한다", async () => {
    const id = `crm-overdue-${marker}`;
    await prisma.crmLead.create({ data: { id, title: "지연된 영업 연락", customerName: "가상 고객", email: "", phone: "", source: "phone", stage: "contacted", ownerId: owner.id, ownerName: "과거 표시명", nextContactOn: "2026-12-01" } });
    const before = koreanDateKey(new Date("2026-12-01T14:59:59Z"));
    const after = koreanDateKey(new Date("2026-12-01T15:00:00Z"));
    expect((await getCrmTaskWorkspace(before)).due).toContainEqual(expect.objectContaining({ id, label: "오늘 연락" }));
    expect((await getCrmTaskWorkspace(after)).due).toContainEqual(expect.objectContaining({ id, label: "연락 기한 지남" }));
    expect((await getCrmToday("2026-12-03"))).toContainEqual(expect.objectContaining({ id, label: "연락 기한 지남" }));
  });
});
