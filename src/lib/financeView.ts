export type FinanceView = "budget" | "net-income" | "staff-spending";
export type FinancePeriod = { year: number; month: number };

export function financeHref(period: FinancePeriod, view: FinanceView) {
  const params = new URLSearchParams({ year: String(period.year), month: String(period.month) });
  if (view !== "budget") params.set("tab", view);
  return `/finance?${params}`;
}
