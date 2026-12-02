import { COMPANY_NAMES, normalizeCompany, type CompanyFinanceEntryType, type CompanyName } from "@/lib/companyFinance";
import { REVENUE_DATES_MISSING, revenueDateWhere } from "@/lib/revenueDates";

type SearchValue = string | string[] | undefined;
export type CompanyFinanceSearchParams = { year?: SearchValue; month?: SearchValue; company?: SearchValue; type?: SearchValue; q?: SearchValue; view?: SearchValue; category?: SearchValue; basis?: SearchValue };
export const COMPANY_FINANCE_TYPES = { revenue: "매출", cost: "매입", card: "카드값" } satisfies Record<CompanyFinanceEntryType, string>;
export const COMPANY_FINANCE_SEARCH_LIMIT = 80;
export type CompanyFinanceFilters = {
  year: number;
  month: number | null;
  company: CompanyName | "all" | "unassigned";
  type?: CompanyFinanceEntryType;
  q?: string;
};

function integerParam(value: SearchValue, min: number, max: number) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : null;
}

export function parseCompanyFinanceFilters(params: CompanyFinanceSearchParams, currentYear: number): CompanyFinanceFilters {
  const { type } = params;
  const q = typeof params.q === "string" ? params.q.normalize("NFKC").trim().slice(0, COMPANY_FINANCE_SEARCH_LIMIT) : "";
  return {
    year: integerParam(params.year, 2000, 2100) ?? currentYear,
    month: integerParam(params.month, 1, 12),
    company: params.company === "unassigned" ? "unassigned" : normalizeCompany(params.company) ?? "all",
    ...(type === "revenue" || type === "cost" || type === "card" ? { type } : {}),
    ...(q ? { q } : {}),
  };
}

export function companyFinanceHref(filters: CompanyFinanceFilters) {
  const params = new URLSearchParams({ year: String(filters.year) });
  if (filters.company !== "all") params.set("company", filters.company);
  if (filters.month !== null) params.set("month", String(filters.month));
  if (filters.type) params.set("type", filters.type);
  if (filters.q) params.set("q", filters.q);
  return `/company-finance?${params}`;
}

/** Both ledgers use the same half-open KST period; no UTC month-boundary drift. */
export function companyFinanceWhere(filters: CompanyFinanceFilters) {
  const month = filters.month ?? 1;
  const start = `${filters.year}-${String(month).padStart(2, "0")}-01`;
  const endYear = filters.month === null || month === 12 ? filters.year + 1 : filters.year;
  const endMonth = filters.month === null || month === 12 ? 1 : month + 1;
  const end = `${endYear}-${String(endMonth).padStart(2, "0")}-01`;
  const company = filters.company === "all" ? undefined
    : filters.company === "unassigned" ? { notIn: [...COMPANY_NAMES] } : filters.company;
  return {
    entries: {
      ...(company === undefined ? {} : { company }),
      OR: [
        { type: { not: "revenue" }, date: { gte: start, lt: end } },
        { type: "revenue", OR: [
          ...revenueDateWhere({ gte: start, lt: end }),
          { ...REVENUE_DATES_MISSING, date: { gte: start, lt: end } },
          { ...REVENUE_DATES_MISSING, date: "" },
        ] },
      ],
    },
    projectAmounts: {
      OR: [
        { kind: "revenue", OR: [...revenueDateWhere({ gte: start, lt: end }), REVENUE_DATES_MISSING] },
        { kind: { not: "revenue" }, createdAt: { gte: new Date(`${start}T00:00:00+09:00`), lt: new Date(`${end}T00:00:00+09:00`) } },
      ],
      ...(filters.company === "all" ? {} : {
        project: filters.company === "unassigned"
          ? { OR: [{ company: null }, { company: { notIn: [...COMPANY_NAMES] } }] }
          : { company: filters.company },
      }),
    },
  };
}

export function companyFinanceFilterLabel(filters: CompanyFinanceFilters) {
  const company = filters.company === "all" ? "전체 회사" : filters.company === "unassigned" ? "미배정" : filters.company;
  return [company, `${filters.year}년 ${filters.month === null ? "전체 월" : `${filters.month}월`}`,
    filters.type ? COMPANY_FINANCE_TYPES[filters.type] : null, filters.q ? `“${filters.q}”` : null].filter(Boolean).join(" · ");
}
