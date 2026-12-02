export const PURCHASE_CATEGORIES = {
  rental: "렌탈", catering: "다과", print: "인쇄", labor: "인력", venue: "대관", other: "기타",
} as const;
export const PURCHASE_BASES = { booked: "기존 장부 기준", used: "실제 사용일 기준", paid: "실제 지급일 기준" } as const;
export type PurchaseCategory = keyof typeof PURCHASE_CATEGORIES;
export type PurchaseBasis = keyof typeof PURCHASE_BASES;
export type PurchaseCategoryFilter = PurchaseCategory | "unclassified" | "all";
export type PurchaseSource = "project" | "entry";

export type PurchaseRecord = {
  id: string; source: PurchaseSource; label: string | null; memo: string | null; company: string | null;
  category: PurchaseCategory | null; bookedOn: string; usedOn: string | null; amount: number;
  project: { id: string; name: string; eventDate: string | null } | null;
  payments: readonly { id: string; amount: number; paidOn: string | null }[];
};

type ReportFilters = { year: number; month: number | null; company: string; category?: PurchaseCategoryFilter; basis: PurchaseBasis; q?: string };
type Movement = { record: PurchaseRecord; key: string; amount: number; date: string | null };

export function isPurchaseCategory(value: unknown): value is PurchaseCategory {
  return typeof value === "string" && Object.hasOwn(PURCHASE_CATEGORIES, value);
}

export function parsePurchaseFilters(value: { category?: unknown; basis?: unknown }) {
  const category = value.category === "unclassified" || isPurchaseCategory(value.category) ? value.category : "all";
  const basis = value.basis === "used" || value.basis === "paid" ? value.basis : "booked";
  return { category, basis } satisfies { category: PurchaseCategoryFilter; basis: PurchaseBasis };
}

export function parsePurchaseMeta(input: unknown, today: string) {
  if (input === null || typeof input !== "object" || !("id" in input) || !("source" in input) || !("category" in input) || !("usedOn" in input)) throw Error("매입 항목을 다시 선택해 주세요.");
  const { id, source, category, usedOn } = input;
  if (typeof id !== "string" || !/^[\w-]{1,100}$/.test(id) || (source !== "project" && source !== "entry")) throw Error("매입 항목을 다시 선택해 주세요.");
  if (category !== "" && !isPurchaseCategory(category)) throw Error("매입 분류를 확인해 주세요.");
  if (usedOn !== "") {
    if (typeof usedOn !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(usedOn) || usedOn > today) throw Error("실제 사용일을 확인해 주세요.");
    const date = new Date(`${usedOn}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== usedOn) throw Error("실제 사용일을 확인해 주세요.");
  }
  return { id, source, category: category || null, usedOn: usedOn || null };
}

export function purchaseCategoryHint(title: string | null, memo: string | null): PurchaseCategory | null {
  const text = `${title ?? ""} ${memo ?? ""}`.normalize("NFKC").toLowerCase();
  const rental = /렌[탈털]|대여|임차|rental/.test(text);
  const catering = /다과|케이터링|catering|간식|커피|아메리카노|핑거푸드/.test(text);
  return rental === catering ? null : rental ? "rental" : "catering";
}

export function purchaseDateRange(year: number, month: number | null) {
  const start = `${year}-${String(month ?? 1).padStart(2, "0")}-01`;
  const rollover = month === null || month === 12;
  return { start, end: `${year + (rollover ? 1 : 0)}-${String(rollover ? 1 : month + 1).padStart(2, "0")}-01` };
}

export function buildPurchaseReport(records: readonly PurchaseRecord[], filters: ReportFilters) {
  const { start, end } = purchaseDateRange(filters.year, filters.month);
  const needle = filters.q?.trim().normalize("NFKC").toLocaleLowerCase("ko-KR");
  const matching = records.filter(row => (filters.company === "all" || row.company === filters.company || (filters.company === "unassigned" && row.company === null)) &&
    (!needle || [row.label, row.memo, row.project?.name].some(value => value?.normalize("NFKC").toLocaleLowerCase("ko-KR").includes(needle))));
  const candidates = isPurchaseCategory(filters.category) ? matching.filter(row => !row.category && row.bookedOn >= start && row.bookedOn < end &&
    purchaseCategoryHint(row.label, row.memo) === filters.category) : [];
  const movements = matching.flatMap<Movement>(row => {
    if (filters.category === "unclassified" ? row.category !== null : isPurchaseCategory(filters.category) && row.category !== filters.category) return [];
    if (filters.basis === "paid") return row.payments.map(p => ({ record: row, amount: p.amount, key: p.id, date: p.paidOn }));
    return [{ record: row, amount: row.amount, key: `${row.source}:${row.id}`, date: (filters.basis === "used" ? row.usedOn : row.bookedOn) || null }];
  });
  const items = movements.flatMap(row => row.date && row.date >= start && row.date < end ? [{ ...row, date: row.date }] : [])
    .sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
  const undated = movements.filter(row => !row.date);
  return { total: items.reduce((sum, item) => sum + item.amount, 0), items, undated, candidates,
    undatedAmount: undated.reduce((sum, row) => sum + row.amount, 0) };
}

export function unsettledCost({ amount, paid, settled }: { amount: number; paid: number; settled: boolean }) {
  return settled ? 0 : Math.max(0, amount - paid);
}
