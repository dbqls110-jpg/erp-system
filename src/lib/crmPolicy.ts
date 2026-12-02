export class CrmInputError extends Error {}

export const CRM_STAGE_LABELS = { new: "신규", contacted: "상담 중", quote_sent: "견적 발송", won: "수주", closed: "종료" };
export type CrmStage = keyof typeof CRM_STAGE_LABELS;
export type CrmAttention = "overdue" | "today" | "unanswered" | "quote_waiting" | "unscheduled";
const dueLabels = { overdue: "연락 기한 지남", today: "오늘 연락", unanswered: "신규 미응답", quote_waiting: "견적 회신 확인" } as const;
export type CrmDueItem = { id: string; title: string; nextContactOn: string | null; label: typeof dueLabels[keyof typeof dueLabels] | "행사 후 재연락" };
export type CrmChangeKind = "quote_sent" | "called" | "replied" | "customer_reply" | "schedule" | "won" | "closed" | "reassign";
export type CrmExchange = { kind: "quote_sent" | "customer_reply"; happenedOn: string };
export const CRM_ACTIVITY_LABELS = {
  quote_sent: "견적 보냄", called: "전화함", replied: "답변함", customer_reply: "고객 회신 받음",
  schedule: "다음 연락일 변경", won: "수주", closed: "영업 종료", reassign: "담당 변경",
} satisfies Record<CrmChangeKind, string>;
type CrmAttentionInput = { stage: CrmStage; nextContactOn: string | null; lastExchange?: CrmExchange | null };
export type CrmTaskRow = { id: string; title: string; version: number; nextContactOn: string | null; label: string; afterEvent?: boolean };

export function crmNeedsNextContact(row: CrmAttentionInput) {
  return row.stage === "quote_sent" && !row.nextContactOn;
}

export function hasUnansweredQuote(row: CrmAttentionInput) {
  return row.stage === "quote_sent" && row.lastExchange?.kind === "quote_sent";
}

export function isCompletedEventLead(stage: CrmStage, project: { status: string; eventDate: string | null } | null | undefined, today: string) {
  // An event dated today may still be in progress. Never fill an unknown event date.
  return stage === "won" && project?.status === "completed" && Boolean(project.eventDate && project.eventDate < today);
}

export function crmLeadHref(leadId: string) {
  const id = encodeURIComponent(leadId);
  return `/inquiries?view=crm&lead=${id}#crm-row-${id}`;
}

export function crmAttention(row: CrmAttentionInput, today: string): CrmAttention | null {
  if (row.stage === "won" || row.stage === "closed") return null;
  if (row.nextContactOn) return row.nextContactOn < today ? "overdue" : row.nextContactOn === today ? "today" : null;
  if (row.stage === "new") return "unanswered";
  if (row.stage === "quote_sent" && row.lastExchange?.kind === "quote_sent") {
    const ageDays = (Date.parse(today) - Date.parse(row.lastExchange.happenedOn)) / 86_400_000;
    if (ageDays >= 3) return "quote_waiting";
  }
  return "unscheduled";
}

export function crmTodayItem(row: CrmAttentionInput & { id: string; title: string }, today: string): CrmDueItem | null {
  const bucket = crmAttention(row, today);
  if (!bucket || bucket === "unscheduled") return null;
  return { id: row.id, title: row.title, nextContactOn: row.nextContactOn, label: dueLabels[bucket] };
}

type CrmSearchRow = {
  customerName: string; title: string; phone: string; email: string;
  ownerName: string; lastNote: string; linkedProjectLabel?: string | null;
};

export function matchesCrmSearch(row: CrmSearchRow, query: string) {
  const normalize = (value: string) => value.trim().normalize("NFKC").toLocaleLowerCase("ko-KR");
  const needle = normalize(query);
  if (!needle) return true;
  if ([row.customerName, row.title, row.email, row.ownerName, row.lastNote, row.linkedProjectLabel ?? ""].some(value => normalize(value).includes(needle))) return true;
  const phone = needle.replace(/\D/g, "");
  return /^[\d\s()+.-]+$/.test(needle) && phone.length >= 4 && normalize(row.phone).replace(/\D/g, "").includes(phone);
}

function input(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new CrmInputError("입력 내용을 확인해 주세요.");
  return { ...value };
}
function field(value: unknown, max: number, required = false): string {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw new CrmInputError("필수 항목과 글자 수를 확인해 주세요.");
  return value.trim();
}
function id(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(value)) throw new CrmInputError("선택한 항목을 다시 확인해 주세요.");
  return value;
}
function date(value: unknown, required = false): string | null {
  if (!required && (value === null || value === "")) return null;
  if (typeof value !== "string" || !/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(value)) throw new CrmInputError("올바른 날짜를 선택해 주세요.");
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new CrmInputError("올바른 날짜를 선택해 주세요.");
  return value;
}

export function parseCrmRegistration(value: unknown) {
  const draft = input(value);
  if (draft.kind === "website") {
    if (typeof draft.sourceKey !== "string" || !/^customer:[a-f0-9]{64}$/.test(draft.sourceKey)) throw new CrmInputError("원본 홈페이지 문의를 확인해 주세요.");
    return { kind: "website", sourceKey: draft.sourceKey } as const;
  }
  if (draft.kind !== "manual" || (draft.channel !== "phone" && draft.channel !== "referral")) throw new CrmInputError("전화 또는 소개를 선택해 주세요.");
  const email = field(draft.email, 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new CrmInputError("이메일 주소를 확인해 주세요.");
  return { kind: "manual", channel: draft.channel, requestId: id(draft.requestId), title: field(draft.title, 160, true), customerName: field(draft.customerName, 120), phone: field(draft.phone, 40), email } as const;
}

export function parseCrmChange(value: unknown) {
  const draft = input(value);
  if (typeof draft.version !== "number" || !Number.isSafeInteger(draft.version) || draft.version < 0 || draft.version >= 2147483647) throw new CrmInputError("새로고침 후 다시 시도해 주세요.");
  const shared = { leadId: id(draft.leadId), requestId: id(draft.requestId), version: draft.version, note: field(draft.note, 1200) };
  if (draft.afterEvent === true && !["schedule", "called", "replied"].includes(String(draft.kind))) {
    throw new CrmInputError("행사 후 연락 종류를 확인해 주세요.");
  }
  if (draft.kind === "reassign") return { ...shared, kind: "reassign", ownerId: id(draft.ownerId) } as const;
  if (draft.kind === "won") return { ...shared, kind: "won", projectId: id(draft.projectId) } as const;
  if (draft.kind === "closed") return { ...shared, kind: "closed" } as const;
  const nextContactOn = date(draft.nextContactOn);
  const afterEvent = draft.afterEvent === true ? { afterEvent: true as const } : {};
  if (draft.kind === "schedule") return { ...shared, ...afterEvent, kind: "schedule", nextContactOn } as const;
  if (draft.kind === "quote_sent" || draft.kind === "called" || draft.kind === "replied" || draft.kind === "customer_reply") {
    const happenedOn = date(draft.happenedOn, true);
    if (!happenedOn) throw new CrmInputError("실제 연락 날짜를 입력해 주세요.");
    return { ...shared, ...afterEvent, kind: draft.kind, happenedOn, nextContactOn } as const;
  }
  throw new CrmInputError("연락 종류를 확인해 주세요.");
}
