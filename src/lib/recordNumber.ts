const prefixes = {
  customer: "C",
  partner: "PT",
  project: "PJ",
};

export type RecordNumberKind = keyof typeof prefixes;

export function formatRecordNumber(kind: RecordNumberKind, value: number): string {
  return `${prefixes[kind]}-${String(value).padStart(4, "0")}`;
}

export function parseRecordNumber(kind: RecordNumberKind, search: string): number | null {
  const match = /^(C|PT|PJ)-([0-9]{4,10})$/i.exec(search.trim());
  if (!match || match[1].toUpperCase() !== prefixes[kind]) return null;
  const number = Number(match[2]);
  return number > 0 && number <= 2_147_483_647 ? number : null;
}
