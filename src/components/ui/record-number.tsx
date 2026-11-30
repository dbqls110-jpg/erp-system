import { formatRecordNumber, type RecordNumberKind } from "@/lib/recordNumber";

export function RecordNumber({ kind, value }: { kind: RecordNumberKind; value: number | null | undefined }) {
  if (value == null) return null;
  return (
    <span className="inline-flex shrink-0 whitespace-nowrap rounded-md border border-border px-1.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
      {formatRecordNumber(kind, value)}
    </span>
  );
}
