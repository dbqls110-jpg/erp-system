import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const effects = vi.hoisted(() => ({
  session: vi.fn(), admin: vi.fn(), list: vi.fn(), expenses: vi.fn(), after: vi.fn(),
  redirect: vi.fn((url: string) => { throw new Error(url); }),
}));
vi.mock("next-auth", () => ({ getServerSession: effects.session }));
vi.mock("next/server", () => ({ after: effects.after }));
vi.mock("next/navigation", () => ({ redirect: effects.redirect }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/permissions", () => ({ requireMenuAccess: vi.fn(), canAccessMenu: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/financeSheet", () => ({ syncMissingMonthSheets: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  user: { findFirst: effects.admin }, staffSpendingEstimate: { findMany: effects.list },
  budget: { findUnique: vi.fn().mockResolvedValue(null) }, expense: { findMany: effects.expenses },
  fixedExpense: { findMany: vi.fn().mockResolvedValue([]) }, project: { findMany: vi.fn().mockResolvedValue([]) },
} }));

import FinancePage from "@/app/(app)/finance/page";

describe("finance staff spending view", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    effects.session.mockResolvedValue({ user: { id: "owner", role: "admin" } });
    effects.admin.mockResolvedValue({ id: "owner" });
    effects.list.mockResolvedValue([{ staffKey: "yujin", month: "2026-11", amount: 0, updatedAt: new Date("2026-11-30T01:02:03Z") }]);
    effects.expenses.mockResolvedValue([]);
  });

  it("keeps estimates separate from expenses, distinguishing an entered 0 from missing values", async () => {
    const page = await FinancePage({ searchParams: Promise.resolve({ year: "2026", month: "11", tab: "staff-spending" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("인원별 사용 금액");
    expect(html).toContain("유진");
    expect(html).toContain("석준");
    expect(html).toContain("석훈");
    expect(html).toContain("0원");
    expect(html).toContain("미입력");
    expect(html).toContain("카드 승인 내역 미연결");
    expect(html).toContain("year=2026&amp;month=10&amp;tab=staff-spending");
    expect(effects.list).toHaveBeenCalledWith({ where: { month: { gte: "2026-01", lte: "2026-12" } }, select: { staffKey: true, month: true, amount: true, updatedAt: true } });
    expect(effects.expenses).not.toHaveBeenCalled();
    expect(effects.after).not.toHaveBeenCalled();
  });

  it("shows each person's entered months by quarter and sums only the selected year", async () => {
    const updatedAt = new Date("2026-11-30T01:02:03Z");
    effects.list.mockResolvedValue([
      { staffKey: "yujin", month: "2026-01", amount: 60000, updatedAt },
      { staffKey: "yujin", month: "2026-02", amount: 10000, updatedAt },
      { staffKey: "yujin", month: "2026-11", amount: 20000, updatedAt },
      { staffKey: "seokhoon", month: "2026-11", amount: 500, updatedAt },
    ]);
    const html = renderToStaticMarkup(await FinancePage({ searchParams: Promise.resolve({ year: "2026", month: "11", tab: "staff-spending" }) }));
    expect(html).toContain("연간 합계");
    expect(html).toContain("70,000원");
    expect(html).toContain("90,000원");
    expect(html).not.toContain("90,500원");
  });

  it("does not read private estimates when the editor's current authority is gone", async () => {
    effects.admin.mockResolvedValueOnce(null);
    await expect(FinancePage({ searchParams: Promise.resolve({ year: "2026", month: "10", tab: "staff-spending" }) })).rejects.toThrow("/finance?year=2026&month=10");
    expect(effects.list).not.toHaveBeenCalled();
  });
});
