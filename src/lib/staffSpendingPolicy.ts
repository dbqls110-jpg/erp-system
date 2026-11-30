export const STAFF_SPENDING_PEOPLE = [
  { key: "seokjun", name: "석준" },
  { key: "yujin", name: "유진" },
  { key: "seokhoon", name: "석훈" },
] as const;

export const MAX_STAFF_SPENDING_ESTIMATE = 2_147_483_647;

export function parseStaffSpendingEstimate(form: FormData) {
  const month = form.get("month");
  const staffKey = STAFF_SPENDING_PEOPLE.find(({ key }) => key === form.get("staff"))?.key;
  const input = form.get("amount");
  if (typeof month !== "string" || !/^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$/.test(month) || !staffKey) return null;
  if (typeof input !== "string" || !/^\d{1,10}$/.test(input)) return null;
  const amount = Number(input);
  return amount <= MAX_STAFF_SPENDING_ESTIMATE ? { month, staffKey, amount } : null;
}
