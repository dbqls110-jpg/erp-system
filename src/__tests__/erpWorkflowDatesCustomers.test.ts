import { describe, expect, it } from "vitest";
import { koreanDashboardPeriod } from "@/lib/dateFormat";
import { customerListHref, customerListQuery, parseCustomerListFilters } from "@/lib/customerList";

describe("ERP dates and customer filters", () => {
  it("uses the new Korean month and year while UTC is still in December", () => {
    expect(koreanDashboardPeriod(new Date("2026-12-31T15:01:00.000Z"))).toMatchObject({
      today: "2027-01-01", weekLater: "2027-01-08", year: 2027, month: 1, monthStart: "2027-01-01", monthEnd: "2027-01-31",
    });
    expect(koreanDashboardPeriod(new Date("2028-02-01T01:00:00.000Z")).monthEnd).toBe("2028-02-29");
  });
  it("keeps customer filters, sort and page size across pages, and resolves customer numbers", () => {
    const filters = parseCustomerListFilters({ category: "customer", status: "active", industry: "기획", q: "C-0008", sort: "name", size: "20", page: "2" });
    expect(customerListQuery(filters)).toMatchObject({ where: { category: "고객사", status: "거래중", industry: "기획", OR: expect.arrayContaining([{ recordNumber: { is: { number: 8 } } }]) }, orderBy: [{ name: "asc" }, { id: "asc" }], skip: 20, take: 20 });
    expect(customerListHref("/customers", filters, 3)).toContain("page=3");
    expect(customerListHref("/api/customers/export", filters, 1)).not.toContain("page=");
  });
  it("rejects invalid sort, huge page and unrecognized filters", () => {
    expect(parseCustomerListFilters({ category: "toString", sort: "id", size: "50000", page: "999999999", q: ["a", "b"] })).toEqual({ category: "all", status: "all", industry: "", q: "", sort: "updated", size: 10, page: 1 });
  });
});
