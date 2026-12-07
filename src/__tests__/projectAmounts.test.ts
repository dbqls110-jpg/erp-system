import { describe, expect, it, vi } from "vitest";
import { calculateNetIncome } from "@/lib/financeMetrics";
import { deleteQuoteAmounts, recalculateProjectTotals, upsertQuoteAmounts } from "@/lib/projectAmounts";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

interface StoredAmount {
  id: string;
  projectId: string;
  kind: string;
  amount: number;
  label: string | null;
  sourceFileName: string | null;
  invoiceDate?: string | null;
  paidDate?: string | null;
  expectedPaymentDate?: string | null;
  payments?: Array<{ id: string }>;
}

function makeDb(initial: StoredAmount[]) {
  const rows = [...initial];
  const projectUpdate = vi.fn(async () => undefined);
  const projectAmount = {
    findMany: vi.fn(async () => rows.map(({ kind, amount }) => ({ kind, amount }))),
    findFirst: vi.fn(async ({ where }: { where: { projectId: string; kind: string; sourceFileName: string; label?: string } }) =>
      rows.find((row) => row.projectId === where.projectId && row.kind === where.kind && row.sourceFileName === where.sourceFileName && (where.label === undefined || row.label === where.label)) ?? null),
    deleteMany: vi.fn(async ({ where }: { where: { projectId: string; kind?: string; sourceFileName: string; label?: string } }) => {
      const retained = rows.filter((row) => row.payments?.length || !(row.projectId === where.projectId && row.sourceFileName === where.sourceFileName && (where.kind === undefined || row.kind === where.kind) && (where.label === undefined || row.label === where.label)));
      const count = rows.length - retained.length;
      rows.splice(0, rows.length, ...retained);
      return { count };
    }),
    create: vi.fn(async ({ data }: { data: Omit<StoredAmount, "id"> }) => {
      const row = { id: `amount-${rows.length + 1}`, ...data };
      rows.push(row);
      return row;
    }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Partial<StoredAmount> }) => {
      const row = rows.find((item) => item.id === where.id);
      if (!row) throw new Error("row not found");
      Object.assign(row, data);
      return row;
    }),
  };

  return {
    rows,
    projectUpdate,
    db: { projectAmount, project: { update: projectUpdate } },
  };
}

describe("프로젝트 매출·매입 건 집계", () => {
  it("매출 2건과 매입 1건의 합계를 projects에 쓴다", async () => {
    const mock = makeDb([
      { id: "r1", projectId: "p1", kind: "revenue", amount: 1_000, label: "기본", sourceFileName: null },
      { id: "r2", projectId: "p1", kind: "revenue", amount: 250, label: "추가", sourceFileName: null },
      { id: "c1", projectId: "p1", kind: "cost", amount: 300, label: "기본", sourceFileName: null },
    ]);

    await expect(recalculateProjectTotals("p1", mock.db as never)).resolves.toEqual({ revenue: 1_250, cost: 300 });
    expect(mock.projectUpdate).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { revenue: 1_250, cost: 300 },
    });
  });

  it("건이 모두 없으면 두 합계를 null로 쓴다", async () => {
    const mock = makeDb([]);

    await expect(recalculateProjectTotals("p1", mock.db as never)).resolves.toEqual({ revenue: null, cost: null });
    expect(mock.projectUpdate).toHaveBeenCalledWith({
      where: { id: "p1" },
      data: { revenue: null, cost: null },
    });
  });

  it("같은 견적서 파일을 다시 반영해도 구분별 건 하나씩만 유지한다", async () => {
    const mock = makeDb([]);
    const analysis = { revenue: 10_000, cost: 6_000 };

    await upsertQuoteAmounts("p1", "견적서.pdf", analysis, mock.db as never);
    await upsertQuoteAmounts("p1", "견적서.pdf", { revenue: 12_000, cost: 7_000 }, mock.db as never);

    expect(mock.rows).toHaveLength(2);
    expect(mock.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "revenue", amount: 12_000, label: "견적서", sourceFileName: "견적서.pdf" }),
      expect.objectContaining({ kind: "cost", amount: 7_000, label: "견적서", sourceFileName: "견적서.pdf" }),
    ]));
  });

  it("견적서 금액을 재분석해도 직접 지정한 매출 날짜를 유지한다", async () => {
    const dates = { invoiceDate: "2026-10-20", paidDate: "2026-11-03", expectedPaymentDate: "2026-10-31" };
    const mock = makeDb([
      { id: "quote-revenue", projectId: "p1", kind: "revenue", amount: 10_000, label: "견적서", sourceFileName: "견적서.pdf", ...dates },
    ]);
    await upsertQuoteAmounts("p1", "견적서.pdf", { revenue: 12_000, cost: null }, mock.db as never);
    expect(mock.rows).toEqual([
      expect.objectContaining({ id: "quote-revenue", amount: 12_000, ...dates }),
    ]);
  });

  it("수정한 견적서에 한쪽 금액만 있으면 빠진 기존 금액을 제거하고 합계를 갱신한다", async () => {
    const mock = makeDb([
      { id: "quote-revenue", projectId: "p1", kind: "revenue", amount: 10_000, label: "견적서", sourceFileName: "내부용_견적서.xlsx" },
      { id: "quote-cost", projectId: "p1", kind: "cost", amount: 6_000, label: "견적서", sourceFileName: "내부용_견적서.xlsx" },
      { id: "manual-cost", projectId: "p1", kind: "cost", amount: 1_000, label: "추가 비용", sourceFileName: null },
    ]);

    await upsertQuoteAmounts("p1", "내부용_견적서.xlsx", { revenue: 12_000, cost: null }, mock.db as never);

    expect(mock.rows).toEqual([
      expect.objectContaining({ kind: "revenue", amount: 12_000, label: "견적서", sourceFileName: "내부용_견적서.xlsx" }),
      expect.objectContaining({ id: "manual-cost", amount: 1_000 }),
    ]);
    expect(mock.projectUpdate).toHaveBeenLastCalledWith({
      where: { id: "p1" },
      data: { revenue: 12_000, cost: 1_000 },
    });
  });

  it("견적서 삭제 시 해당 파일 금액만 제거하고 프로젝트 합계를 다시 계산한다", async () => {
    const mock = makeDb([
      { id: "quote-revenue", projectId: "p1", kind: "revenue", amount: 10_000, label: "견적서", sourceFileName: "내부용_견적서.xlsx" },
      { id: "other-quote", projectId: "p1", kind: "revenue", amount: 5_000, label: "견적서", sourceFileName: "다른_내부용_견적서.xlsx" },
    ]);

    await deleteQuoteAmounts("p1", "내부용_견적서.xlsx", mock.db as never);

    expect(mock.rows).toEqual([
      expect.objectContaining({ id: "other-quote", amount: 5_000 }),
    ]);
    expect(mock.projectUpdate).toHaveBeenLastCalledWith({
      where: { id: "p1" },
      data: { revenue: 5_000, cost: null },
    });
  });

  it("당기순이익은 영업이익의 81%를 원 미만 버림으로 계산한다", () => {
    expect(calculateNetIncome(1_700, 300)).toBe(1_134);
  });

  it("견적서 삭제 또는 매입 없는 재분석이 실제 지급 기록을 지우지 않는다", async () => {
    const original = { id: "cost-paid", projectId: "p1", kind: "cost", amount: 1000, label: "견적서", sourceFileName: "견적서.xlsx", payments: [{ id: "payment-1" }] };
    const mock = makeDb([original]);
    await deleteQuoteAmounts("p1", "견적서.xlsx", mock.db as never);
    expect(mock.db.projectAmount.deleteMany).toHaveBeenLastCalledWith({ where: { projectId: "p1", sourceFileName: "견적서.xlsx", label: "견적서", payments: { none: {} }, receipt: { is: null } } });
    await upsertQuoteAmounts("p1", "견적서.xlsx", { revenue: null, cost: null }, mock.db as never);
    expect(mock.rows).toEqual([original]);
    await upsertQuoteAmounts("p1", "견적서.xlsx", { revenue: null, cost: 1200 }, mock.db as never);
    expect(mock.rows).toEqual([{ ...original, amount: 1200 }]);
  });
});
