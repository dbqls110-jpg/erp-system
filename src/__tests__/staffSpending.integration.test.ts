import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => vi.fn());
vi.mock("next-auth", () => ({ getServerSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/permissions", () => ({ canAccessMenu: vi.fn().mockResolvedValue(true) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { saveStaffSpendingEstimate } from "@/app/actions/finance";

const runDatabaseTests = process.env.ERP_STAFF_SPENDING_DB_TEST === "1";
const userId = `staff-estimate-admin-${randomUUID()}`;
const month = "2099-10";
const initial = { ok: false, message: "" };
let ownsFixture = false;

function form(staff: string, amount: string) {
  const fields = new FormData();
  fields.set("staff", staff);
  fields.set("amount", amount);
  fields.set("month", month);
  return fields;
}

describe.skipIf(!runDatabaseTests)("monthly staff spending: isolated PostgreSQL", () => {
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (url.hostname !== "127.0.0.1" || url.port !== "55437" || url.pathname !== "/erp_staff_spending_test") {
      throw new Error("Use the isolated staff spending database");
    }
    await prisma.user.create({ data: { id: userId, email: `${userId}@example.invalid`, role: "admin" } });
    session.mockResolvedValue({ user: { id: userId, role: "admin" } });
    ownsFixture = true;
  });

  afterAll(async () => {
    if (ownsFixture) {
      await prisma.staffSpendingEstimate.deleteMany({ where: { month, updatedById: userId } });
      await prisma.user.delete({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it("concurrent person writes stay independent; a later save updates rather than duplicates", async () => {
    const results = await Promise.all([
      saveStaffSpendingEstimate(initial, form("seokjun", "32000")),
      saveStaffSpendingEstimate(initial, form("yujin", "0")),
    ]);
    expect(results.every(({ ok }) => ok)).toBe(true);
    expect(await saveStaffSpendingEstimate(initial, form("seokjun", "45000"))).toMatchObject({ ok: true });
    const rows = await prisma.staffSpendingEstimate.findMany({ where: { month, updatedById: userId }, orderBy: { staffKey: "asc" }, select: { staffKey: true, amount: true } });
    expect(rows).toEqual([{ staffKey: "seokjun", amount: 45000 }, { staffKey: "yujin", amount: 0 }]);
    expect(await prisma.expense.count({ where: { userId } })).toBe(0);
  });

  it("removing the actual administrator role blocks a still-admin-looking session", async () => {
    await prisma.user.update({ where: { id: userId }, data: { role: "member" } });
    try {
      expect(await saveStaffSpendingEstimate(initial, form("seokhoon", "75000"))).toMatchObject({ ok: false });
      expect(await prisma.staffSpendingEstimate.findUnique({ where: { month_staffKey: { month, staffKey: "seokhoon" } } })).toBeNull();
    } finally {
      await prisma.user.update({ where: { id: userId }, data: { role: "admin" } });
    }
  });
});
