import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => vi.fn());
vi.mock("next-auth", () => ({ getServerSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/permissions", () => ({ requireMenuEdit: vi.fn(), canAccessMenu: vi.fn(async () => true) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { requestProjectAmountDeletion, saveProjectRevenueReceipt } from "@/app/actions/projectAmount";
import { deleteProjectCostPayment, saveProjectCostPayment, setProjectCostSettled } from "@/app/actions/projectCostPayment";
import { projectCashPosition } from "@/lib/financeMetrics";
import { prisma } from "@/lib/prisma";
import { deleteQuoteAmounts, upsertQuoteAmounts } from "@/lib/projectAmounts";

const projectId = `receipt-test-${randomUUID()}`;
const revenueId = `${projectId}-revenue`;
const costId = `${projectId}-cost`;
const owner = { id: `${projectId}-owner`, role: "admin", email: "dbqls110@gmail.com", active: true };
const filename = "내부용 견적서.xlsx";
const paidDate = "2026-11-27";
let fixtureReady = false;

function receiptInput(): FormData {
  const form = new FormData();
  form.set("actualReceivedAmount", "900,000");
  form.set("paidDate", paidDate);
  return form;
}

describe.skipIf(process.env.ERP_RECEIPT_DB_TEST !== "1")("실제 PostgreSQL 입금 기록과 매입 삭제", () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (url.hostname !== "127.0.0.1" || url.port !== "55437" || url.pathname !== "/erp_crm_test") throw new Error("Isolated receipt database required");
    fixtureReady = true;
    await prisma.project.create({ data: { id: projectId, name: "실제 입금 통합 테스트", revenue: 1_000_000, cost: 300_000,
      amounts: { create: [
        { id: revenueId, kind: "revenue", amount: 1_000_000, label: "견적서", sourceFileName: filename, invoiceDate: "2026-11-20" },
        { id: costId, kind: "cost", amount: 300_000 },
      ] },
    } });
  });
  beforeEach(() => { session.mockResolvedValue({ user: owner }); });
  afterAll(async () => {
    if (!fixtureReady) return;
    await prisma.projectRevenueReceipt.deleteMany({ where: { projectAmountId: revenueId } });
    await prisma.projectCostPayment.deleteMany({ where: { projectAmountId: costId } });
    await prisma.project.deleteMany({ where: { id: projectId } });
    await prisma.$disconnect();
  });

  it("동시 저장은 한 건만 남기고 장부·계산서·순이익 기준은 그대로 둔다", async () => {
    const saves = await Promise.all(Array.from({ length: 8 }, () => saveProjectRevenueReceipt(projectId, revenueId, receiptInput())));
    expect(saves.every(result => result.ok)).toBe(true);
    const row = await prisma.projectAmount.findUniqueOrThrow({ where: { id: revenueId }, include: { receipt: true } });
    expect(row).toMatchObject({ amount: 1_000_000, paidDate, invoiceDate: "2026-11-20", expectedPaymentDate: null, receipt: { amount: 900_000, updatedById: owner.id } });
    expect(await prisma.projectRevenueReceipt.count({ where: { projectAmountId: revenueId } })).toBe(1);
    expect(projectCashPosition([row], "2026-12-07")).toMatchObject({ received: 900_000, balance: 900_000 });
    expect(await prisma.project.findUniqueOrThrow({ where: { id: projectId } })).toMatchObject({ revenue: 1_000_000, cost: 300_000 });
  });

  it("견적 삭제·재분석으로 입금 기록이나 장부 매출을 잃지 않는다", async () => {
    expect(await saveProjectRevenueReceipt(projectId, revenueId, receiptInput())).toEqual({ ok: true });
    await deleteQuoteAmounts(projectId, filename);
    await upsertQuoteAmounts(projectId, filename, { revenue: null, cost: null });
    await upsertQuoteAmounts(projectId, filename, { revenue: 1_000_000, cost: null });
    expect(await prisma.projectAmount.findUniqueOrThrow({ where: { id: revenueId }, include: { receipt: true } })).toMatchObject({ amount: 1_000_000, paidDate, receipt: { amount: 900_000 } });
    expect(await requestProjectAmountDeletion(revenueId, projectId)).toEqual({ ok: false, reason: "revenue_receipt" });
    await expect(prisma.projectAmount.delete({ where: { id: revenueId } })).rejects.toMatchObject({ code: "P2003" });
  });

  it("박석영 팀장의 실제 입금액 수정이 저장되고 장부 매출은 그대로다", async () => {
    const park = { id: `${projectId}-park`, role: "manager", email: "qkrtjrdud952@gmail.com", active: true };
    session.mockResolvedValue({ user: park });
    const form = receiptInput();
    form.set("actualReceivedAmount", "870,000");
    form.set("paidDate", "2026-11-28");
    expect(await saveProjectRevenueReceipt(projectId, revenueId, form)).toEqual({ ok: true });
    expect(await prisma.projectAmount.findUniqueOrThrow({ where: { id: revenueId }, include: { receipt: true } })).toMatchObject({
      amount: 1_000_000, paidDate: "2026-11-28", invoiceDate: "2026-11-20", receipt: { amount: 870_000, updatedById: park.id },
    });
  });

  it("다른 계정, 다른 프로젝트, 매입 항목에 실제 입금이 저장되지 않는다", async () => {
    session.mockResolvedValue({ user: { ...owner, id: `${projectId}-other-admin`, email: "other-admin@example.test" } });
    await expect(saveProjectRevenueReceipt(projectId, revenueId, receiptInput())).rejects.toThrow("지정된 계정");
    session.mockResolvedValue({ user: owner });
    expect(await saveProjectRevenueReceipt(`${projectId}-other`, revenueId, receiptInput())).toMatchObject({ ok: false });
    expect(await saveProjectRevenueReceipt(projectId, costId, receiptInput())).toMatchObject({ ok: false });
    expect(await prisma.projectRevenueReceipt.count({ where: { projectAmountId: costId } })).toBe(0);
    expect((await prisma.projectAmount.findUniqueOrThrow({ where: { id: costId } })).paidDate).toBeNull();
  });

  it("정산을 풀어도 지급 기록은 남고, 명시적으로 기록을 지운 뒤에만 매입 삭제가 가능하다", async () => {
    const id = `${projectId}-payment`;
    await saveProjectCostPayment(projectId, costId, { id, amount: 100_000, paidDate, memo: "fixture", settle: true });
    await setProjectCostSettled(projectId, costId, false);
    expect(await requestProjectAmountDeletion(costId, projectId)).toEqual({ ok: false, reason: "payment_records" });
    expect(await prisma.projectAmount.findUniqueOrThrow({ where: { id: costId }, include: { payments: true } })).toMatchObject({ costSettled: false, payments: [{ id, amount: 100_000 }] });
    await deleteProjectCostPayment(projectId, costId, id);
    expect(await requestProjectAmountDeletion(costId, projectId)).toEqual({ ok: true });
    expect(await prisma.projectAmount.findUnique({ where: { id: costId } })).toBeNull();
  });
});
