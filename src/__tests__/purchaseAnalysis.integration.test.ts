import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { buildPurchaseReport } from "@/lib/purchaseAnalysis";
import { loadPurchaseRecords, purchaseViewer, updatePurchaseMeta } from "@/lib/purchaseAnalysisData";
import { GET as downloadCustomers } from "@/app/api/customers/export/route";

const session = vi.hoisted(() => vi.fn());
const menu = vi.hoisted(() => ({ view: vi.fn(), edit: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/permissions", () => ({ canAccessMenu: menu.view, canEditMenu: menu.edit }));

const marker = randomUUID();
const ownerId = `analysis-${marker}`;
const projectId = `analysis-project-${marker}`;
const costId = `analysis-cost-${marker}`;
const revenueId = `analysis-rev-${marker}`;
const customerId = `analysis-cust-${marker}`;
const fiscal = { year: 2026, month: 11, company: "노바웨이" } as const;
let seeded = false;

describe.skipIf(process.env.ERP_PURCHASE_TEST !== "1")("purchase analysis on isolated PostgreSQL", () => {
  beforeAll(async () => {
    const database = new URL(process.env.DATABASE_URL ?? "");
    if (database.hostname !== "127.0.0.1" || database.port !== "55437" || database.pathname !== "/erp_crm_test") throw Error("Isolated fixture is required");
    await prisma.user.create({ data: { id: ownerId, email: `${marker}@example.invalid`, name: "재무 검증", role: "admin", active: true } });
    seeded = true;
    session.mockResolvedValue({ user: { id: ownerId } });
    menu.view.mockResolvedValue(true);
    menu.edit.mockResolvedValue(true);
    await prisma.project.create({ data: { id: projectId, name: "11월 렌탈 행사", company: "노바웨이", eventDate: "2026-11-29", revenue: 900, cost: 600 } });
    await prisma.projectAmount.createMany({ data: [
      { id: costId, projectId, label: "장비 렌탈", kind: "cost", amount: 600, createdAt: new Date("2026-11-27T12:00:00Z") },
      { id: revenueId, projectId, label: "매출", kind: "revenue", amount: 900 },
    ] });
    await prisma.projectCostPayment.createMany({ data: [
      { id: `pay-one-${marker}`, projectAmountId: costId, amount: 250, paidDate: "2026-11-30", createdById: ownerId, updatedById: ownerId },
      { id: `pay-two-${marker}`, projectAmountId: costId, amount: 350, paidDate: "2026-12-01", createdById: ownerId, updatedById: ownerId },
    ] });
    await prisma.customer.create({ data: { id: customerId, name: `검증 고객 ${marker}`, manager: "=1+1" } });
  });
  afterAll(async () => {
    if (seeded) {
      await prisma.projectCostPayment.deleteMany({ where: { projectAmountId: costId } });
      await prisma.project.deleteMany({ where: { id: projectId } });
      await prisma.customer.deleteMany({ where: { id: customerId } });
      await prisma.user.deleteMany({ where: { id: ownerId } });
    }
    await prisma.$disconnect();
  });

  it("keeps old costs uncategorized, edits only metadata, and counts split payments in their actual month", async () => {
    const viewer = await purchaseViewer();
    if (!viewer) throw Error("Expected authorized finance session");
    const initial = await loadPurchaseRecords(viewer, fiscal, "booked");
    expect(initial.records.find(row => row.id === costId)).toMatchObject({ category: null, usedOn: null, amount: 600 });
    await updatePurchaseMeta({ id: costId, source: "project", category: "rental", usedOn: "2026-11-29" });
    const booked = await loadPurchaseRecords(viewer, fiscal, "booked");
    expect(buildPurchaseReport(booked.records, { ...fiscal, basis: "booked", category: "rental", q: "11월 렌탈 행사" }).total).toBe(600);
    const cash = await loadPurchaseRecords(viewer, fiscal, "paid");
    expect(buildPurchaseReport(cash.records, { ...fiscal, basis: "paid", category: "rental", q: "11월 렌탈 행사" }).total).toBe(250);
    await expect(updatePurchaseMeta({ id: revenueId, source: "project", category: "rental", usedOn: "" })).rejects.toThrow();
    expect(await prisma.project.findUnique({ where: { id: projectId } })).toMatchObject({ cost: 600, revenue: 900 });
  });

  it("does not return linked project information or allow a change without project permission", async () => {
    menu.view.mockImplementation((_id, key) => key !== "projects");
    try {
      const viewer = await purchaseViewer();
      if (!viewer) throw Error("Expected authorized finance session");
      const result = await loadPurchaseRecords(viewer, fiscal, "booked");
      expect(result.records.find(row => row.id === costId)?.project).toBeNull();
      await expect(updatePurchaseMeta({ id: costId, source: "project", category: "other", usedOn: "" })).rejects.toThrow("권한");
    } finally { menu.view.mockResolvedValue(true); }
  });

  it("exports the matched customers as private XLSX and denies unauthorized downloads", async () => {
    const request = new Request(`http://localhost/api/customers/export?q=${marker}`);
    const file = await downloadCustomers(request);
    expect(file.status).toBe(200);
    expect(file.headers.get("cache-control")).toMatch(/no-store/);
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    expect(sheet.B2.v).toBe(`검증 고객 ${marker}`);
    expect(sheet.D2).toMatchObject({ t: "s", v: "=1+1" });
    expect(sheet.D2.f).toBeUndefined();
    menu.view.mockResolvedValue(false);
    try { expect((await downloadCustomers(request)).status).toBe(403); }
    finally { menu.view.mockResolvedValue(true); }
  });
});
