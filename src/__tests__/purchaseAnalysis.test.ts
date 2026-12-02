import { describe, expect, it } from "vitest";
import { buildPurchaseReport, parsePurchaseFilters, parsePurchaseMeta, purchaseCategoryHint, unsettledCost, type PurchaseRecord } from "@/lib/purchaseAnalysis";

const rows: PurchaseRecord[] = [
  { id: "rent", source: "project", label: "장비", memo: "", company: "노바웨이", category: "rental", bookedOn: "2026-11-27", usedOn: "2026-11-29", amount: 500, project: { id: "p", name: "행사", eventDate: "2026-11-29" }, payments: [
    { id: "split1", amount: 200, paidOn: "2026-11-27" }, { id: "split2", amount: 250, paidOn: "2026-12-02" }, { id: "unknown", amount: 50, paidOn: null },
  ] },
  { id: "late", source: "entry", label: "다과", memo: null, company: "노바웨이", category: null, bookedOn: "2026-11-28", usedOn: null, amount: 300, project: null, payments: [] },
  { id: "catering", source: "project", label: "케이터링", memo: null, company: "인포피아", category: "catering", bookedOn: "2026-11-29", usedOn: null, amount: 100, project: null, payments: [] },
];

describe("purchase analysis", () => {
  const nov = { year: 2026, month: 11, company: "all" } as const;
  it("sums each confirmed purchase once and links the matching project", () => {
    const report = buildPurchaseReport(rows, { ...nov, category: "rental", basis: "booked" });
    expect(report.total).toBe(500);
    expect(report.items[0]?.record.project).toMatchObject({ id: "p", eventDate: "2026-11-29" });
  });
  it("reports only actual payments in the selected month and keeps unknown dates separate", () => {
    const report = buildPurchaseReport(rows, { ...nov, basis: "paid" });
    expect(report.items.map(row => [row.key, row.amount])).toEqual([["split1", 200]]);
    expect(report.total).toBe(200);
    expect(report.undatedAmount).toBe(50);
    expect(buildPurchaseReport(rows, { ...nov, month: 12, basis: "paid" }).total).toBe(250);
  });
  it("does not infer use date or confirmed classification from title and separates candidates", () => {
    expect(buildPurchaseReport(rows, { ...nov, category: "catering", basis: "used" })).toMatchObject({ total: 0, undatedAmount: 100, candidates: [expect.objectContaining({ id: "late" })] });
    expect(purchaseCategoryHint("렌탈·다과", null)).toBeNull();
  });
  it("rejects invalid metadata, preserves missing dates, and does not count settled items", () => {
    expect(parsePurchaseFilters({ category: "rental", basis: "paid" })).toEqual({ category: "rental", basis: "paid" });
    expect(parsePurchaseMeta({ source: "project", id: "abc", category: "", usedOn: "" }, "2026-12-02")).toEqual({ source: "project", id: "abc", category: null, usedOn: null });
    expect(() => parsePurchaseMeta({ source: "entry", id: "abc", category: "rental", usedOn: "2026-02-30" }, "2026-12-02")).toThrow();
    expect(unsettledCost({ amount: 500, paid: 200, settled: false })).toBe(300);
    expect(unsettledCost({ amount: 500, paid: 200, settled: true })).toBe(0);
  });
});
