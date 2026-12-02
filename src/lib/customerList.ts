import type { Prisma } from "@prisma/client";
import { parseRecordNumber } from "@/lib/recordNumber";

const categories = { customer: "고객사", partner: "협력사", supplier: "공급사" };
const statuses = { active: "거래중", pending: "보류", closed: "종료" };
type Params = Record<string, string | string[] | undefined>;
type CustomerListFilters = ReturnType<typeof parseCustomerListFilters>;

function keyFor<T extends string>(query: string, options: Record<T, string>) {
  return Object.keys(options).find((key): key is T => key === query) ?? "all";
}

export function parseCustomerListFilters(params: Params = {}) {
  const read = (value: Params[string], max = 120) => typeof value === "string" ? value.trim().slice(0, max) : "";
  const pageValue = read(params.page, 8);
  const page = /^\d{1,5}$/.test(pageValue) ? Math.max(1, Number(pageValue)) : 1;
  return { category: keyFor(read(params.category), categories), status: keyFor(read(params.status), statuses),
    industry: read(params.industry), q: read(params.q), sort: params.sort === "name" ? "name" : "updated",
    size: params.size === "20" ? 20 : params.size === "50" ? 50 : 10, page } as const;
}

export function customerListQuery(filters: CustomerListFilters) {
  const { category, status, industry, q, sort, size, page } = filters;
  const number = parseRecordNumber("customer", q);
  const where: Prisma.CustomerWhereInput = {
    ...(category === "all" ? {} : { category: categories[category] }),
    ...(status === "all" ? {} : { status: statuses[status] }),
    ...(industry ? { industry } : {}),
    ...(q ? { OR: [
      { name: { contains: q, mode: "insensitive" } },
      { manager: { contains: q, mode: "insensitive" } },
      { industry: { contains: q, mode: "insensitive" } },
      ...(number === null ? [] : [{ recordNumber: { is: { number } } }]),
    ] } : {}),
  };
  const orderBy: Prisma.CustomerOrderByWithRelationInput[] = [sort === "name" ? { name: "asc" } : { updatedAt: "desc" }, { id: "asc" }];
  return { where, orderBy, take: size, skip: (page - 1) * size };
}

export function customerListHref(path: "/customers" | "/api/customers/export", f: CustomerListFilters, page = f.page) {
  const params = new URLSearchParams();
  if (f.category !== "all") params.set("category", f.category);
  if (f.status !== "all") params.set("status", f.status);
  if (f.industry) params.set("industry", f.industry);
  if (f.q) params.set("q", f.q);
  if (f.sort !== "updated") params.set("sort", f.sort);
  if (f.size !== 10) params.set("size", String(f.size));
  if (page > 1) params.set("page", String(page));
  return params.size ? `${path}?${params}` : path;
}
